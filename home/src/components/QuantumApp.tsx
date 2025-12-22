import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { Contract, ethers } from 'ethers';

import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../config/contracts';
import { Header } from './Header';
import '../styles/QuantumApp.css';

type TokenState = {
  tokenId: bigint;
  encryptedValue: string;
  decryptedValue?: number;
  nextClaim?: number;
  isDecrypting: boolean;
  isClaiming: boolean;
};

export function QuantumApp() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const signer = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [tokens, setTokens] = useState<TokenState[]>([]);
  const [isMinting, setIsMinting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [lastTx, setLastTx] = useState<string>('');
  const [claimedCipher, setClaimedCipher] = useState<string>('');
  const [claimedValue, setClaimedValue] = useState<number | null>(null);
  const [isDecryptingBalance, setIsDecryptingBalance] = useState(false);

  const tokensRef = useRef<TokenState[]>([]);
  useEffect(() => {
    tokensRef.current = tokens;
  }, [tokens]);

  const isReady = useMemo(() => isConnected && !!address, [isConnected, address]);
  const isContractReady = CONTRACT_ADDRESS !== ethers.ZeroAddress;

  const fetchPortfolio = useCallback(async () => {
    if (!publicClient || !address) return;
    if (!isContractReady) {
      setStatus('Contract address is not configured. Deploy to Sepolia and update the config file.');
      setTokens([]);
      setClaimedCipher('');
      return;
    }

    setIsRefreshing(true);
    setStatus('');

    try {
      const ownedIds = (await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'tokensOfOwner',
        args: [address],
      })) as bigint[];

      const previous = new Map(tokensRef.current.map((item) => [item.tokenId.toString(), item]));

      const updated = await Promise.all(
        ownedIds.map(async (tokenId) => {
          const [encryptedValue, nextClaimRaw] = await Promise.all([
            publicClient.readContract({
              address: CONTRACT_ADDRESS,
              abi: CONTRACT_ABI,
              functionName: 'encryptedQuantumValue',
              args: [tokenId],
            }) as Promise<string>,
            publicClient.readContract({
              address: CONTRACT_ADDRESS,
              abi: CONTRACT_ABI,
              functionName: 'nextClaimTimestamp',
              args: [tokenId],
            }) as Promise<bigint>,
          ]);

          const prior = previous.get(tokenId.toString());

          return {
            tokenId,
            encryptedValue,
            decryptedValue: prior?.decryptedValue,
            nextClaim: Number(nextClaimRaw),
            isDecrypting: false,
            isClaiming: false,
          };
        }),
      );

      setTokens(updated);

      const encryptedBalance = (await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'encryptedClaimedBalance',
        args: [address],
      })) as string;
      setClaimedCipher(encryptedBalance);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to load portfolio');
    } finally {
      setIsRefreshing(false);
    }
  }, [address, isContractReady, publicClient]);

  useEffect(() => {
    if (isReady) {
      fetchPortfolio();
    } else {
      setTokens([]);
      setClaimedCipher('');
      setClaimedValue(null);
    }
  }, [fetchPortfolio, isReady]);

  const mintToken = useCallback(async () => {
    if (!signer) {
      setStatus('Connect a wallet to mint.');
      return;
    }
    if (!isContractReady) {
      setStatus('Contract address is not configured.');
      return;
    }

    setIsMinting(true);
    setStatus('');

    try {
      const resolvedSigner = await signer;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, resolvedSigner);
      const tx = await contract.mintQuantumToken();
      setLastTx(tx.hash);

      await tx.wait();
      await fetchPortfolio();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Mint failed');
    } finally {
      setIsMinting(false);
    }
  }, [fetchPortfolio, signer]);

  const decryptCiphertext = useCallback(
    async (handle: string) => {
      if (!isContractReady) {
        throw new Error('Set the contract address before decrypting values.');
      }

      if (!instance || !address) {
        throw new Error('Encryption service is not ready yet');
      }

      const resolvedSigner = await signer;
      if (!resolvedSigner) {
        throw new Error('Connect a wallet to decrypt values');
      }

      const keypair = instance.generateKeypair();
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '7';
      const contractAddresses = [CONTRACT_ADDRESS];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);

      const signature = await resolvedSigner.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      const result = await instance.userDecrypt(
        [{ handle, contractAddress: CONTRACT_ADDRESS }],
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const decrypted = result[handle] ?? '0';
      return Number(decrypted);
    },
    [address, instance, signer],
  );

  const decryptTokenValue = useCallback(
    async (tokenId: bigint, encryptedValue: string) => {
      setTokens((prev) =>
        prev.map((token) =>
          token.tokenId === tokenId ? { ...token, isDecrypting: true, decryptedValue: token.decryptedValue } : token,
        ),
      );

      try {
        if (encryptedValue === ethers.ZeroHash) {
          setTokens((prev) => prev.map((token) => (token.tokenId === tokenId ? { ...token, decryptedValue: 0 } : token)));
          return;
        }

        const decrypted = await decryptCiphertext(encryptedValue);
        setTokens((prev) => prev.map((token) => (token.tokenId === tokenId ? { ...token, decryptedValue: decrypted } : token)));
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Decryption failed');
      } finally {
        setTokens((prev) => prev.map((token) => (token.tokenId === tokenId ? { ...token, isDecrypting: false } : token)));
      }
    },
    [decryptCiphertext],
  );

  const decryptBalance = useCallback(async () => {
    if (!claimedCipher || claimedCipher === ethers.ZeroHash) {
      setClaimedValue(0);
      return;
    }

    setIsDecryptingBalance(true);
    try {
      const decrypted = await decryptCiphertext(claimedCipher);
      setClaimedValue(decrypted);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to decrypt balance');
    } finally {
      setIsDecryptingBalance(false);
    }
  }, [claimedCipher, decryptCiphertext]);

  const claimQuantum = useCallback(
    async (tokenId: bigint) => {
      if (!signer) {
        setStatus('Connect a wallet to claim.');
        return;
      }
      if (!isContractReady) {
        setStatus('Contract address is not configured.');
        return;
      }

      setTokens((prev) => prev.map((token) => (token.tokenId === tokenId ? { ...token, isClaiming: true } : token)));
      setStatus('');

      try {
        const resolvedSigner = await signer;
        const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, resolvedSigner);
        const tx = await contract.claimQuantum(tokenId);
        setLastTx(tx.hash);

        await tx.wait();
        await fetchPortfolio();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Claim failed');
      } finally {
        setTokens((prev) => prev.map((token) => (token.tokenId === tokenId ? { ...token, isClaiming: false } : token)));
      }
    },
    [fetchPortfolio, signer],
  );

  const readyText = useMemo(() => {
    if (!isReady) {
      return 'Connect a wallet on Sepolia to mint and claim.';
    }
    if (!isContractReady) {
      return 'Deploy the contract and set CONTRACT_ADDRESS to continue.';
    }
    if (zamaLoading) {
      return 'Preparing the Zama relayer...';
    }
    if (zamaError) {
      return 'Encryption relay is unavailable.';
    }
    return 'Encrypted quantum rewards are ready.';
  }, [isContractReady, isReady, zamaError, zamaLoading]);

  return (
    <>
      <Header />
      <main className="app-main">
        <section className="hero">
          <div>
            <p className="eyebrow">Quantum Token Lab</p>
            <h1 className="hero-title">Mint encrypted NFTs, unlock daily quantum rewards.</h1>
            <p className="hero-subtitle">
              Every mint seals a secret number between 1 and 100 using fully homomorphic encryption. Only you can
              decrypt it and claim that amount once per day.
            </p>
            <div className="hero-actions">
              <button className="primary-button" onClick={mintToken} disabled={!isReady || isMinting}>
                {isMinting ? 'Minting...' : 'Mint Quantum NFT'}
              </button>
              <button className="ghost-button" onClick={fetchPortfolio} disabled={!isReady || isRefreshing}>
                {isRefreshing ? 'Refreshing...' : 'Refresh data'}
              </button>
            </div>
            <p className="status-line">{readyText}</p>
            {status ? <p className="status-line error">{status}</p> : null}
            {lastTx ? (
              <p className="status-line">
                Last transaction: <span className="mono">{lastTx}</span>
              </p>
            ) : null}
          </div>
          <div className="hero-card">
            <div className="stat-label">Encrypted total claimed</div>
            <div className="stat-value">
              {claimedValue !== null ? `${claimedValue} QT` : claimedCipher ? 'Locked' : '0'}
            </div>
            <div className="cipher-line">
              <span className="mono small">{claimedCipher ? truncateCipher(claimedCipher) : '0x0'}</span>
            </div>
            <div className="hero-actions">
              <button className="secondary-button" onClick={decryptBalance} disabled={!isReady || isDecryptingBalance}>
                {isDecryptingBalance ? 'Decrypting...' : 'Decrypt total'}
              </button>
            </div>
            <p className="mini">Only your wallet can decrypt the running total.</p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Your encrypted vault</p>
              <h2 className="panel-title">Quantum NFTs</h2>
            </div>
            <div className="chip">{tokens.length} owned</div>
          </div>

          {!isReady ? (
            <div className="empty-state">
              <p>Connect your wallet to see your encrypted NFTs.</p>
            </div>
          ) : tokens.length === 0 ? (
            <div className="empty-state">
              <p>No quantum NFTs yet. Mint one to roll a new secret value.</p>
            </div>
          ) : (
            <div className="token-grid">
              {tokens.map((token) => (
                <TokenCard
                  key={token.tokenId.toString()}
                  token={token}
                  onDecrypt={() => decryptTokenValue(token.tokenId, token.encryptedValue)}
                  onClaim={() => claimQuantum(token.tokenId)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function TokenCard({
  token,
  onDecrypt,
  onClaim,
}: {
  token: TokenState;
  onDecrypt: () => void;
  onClaim: () => void;
}) {
  const readyAtMs = token.nextClaim ? token.nextClaim * 1000 : 0;
  const canClaim = readyAtMs <= Date.now();

  return (
    <div className="token-card">
      <div className="token-header">
        <div>
          <p className="eyebrow">Token</p>
          <h3 className="token-title">#{token.tokenId.toString()}</h3>
        </div>
        <div className={`pill ${canClaim ? 'pill-ready' : ''}`}>{canClaim ? 'Ready to claim' : 'Cooling down'}</div>
      </div>

      <div className="cipher-block">
        <p className="label">Encrypted quantum</p>
        <p className="mono">{truncateCipher(token.encryptedValue)}</p>
      </div>

      <div className="value-row">
        <div>
          <p className="label">Decrypted value</p>
          <p className="value">
            {token.decryptedValue !== undefined ? `${token.decryptedValue} QT` : 'Hidden until you decrypt'}
          </p>
        </div>
        <button className="secondary-button" onClick={onDecrypt} disabled={token.isDecrypting}>
          {token.isDecrypting ? 'Decrypting...' : 'Decrypt'}
        </button>
      </div>

      <div className="footer-row">
        <div>
          <p className="label">Next claim</p>
          <p className="value">{readyAtMs === 0 ? 'Pending...' : renderCountdown(readyAtMs)}</p>
        </div>
        <button className="primary-button" onClick={onClaim} disabled={!canClaim || token.isClaiming}>
          {token.isClaiming ? 'Claiming...' : 'Claim quantum'}
        </button>
      </div>
    </div>
  );
}

function truncateCipher(value: string) {
  if (!value) return '';
  return value.length > 14 ? `${value.slice(0, 10)}...${value.slice(-4)}` : value;
}

function renderCountdown(targetMs: number) {
  if (targetMs <= Date.now()) {
    return 'Available now';
  }

  const totalSeconds = Math.floor((targetMs - Date.now()) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}
