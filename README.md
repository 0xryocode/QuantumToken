# QuantumToken

QuantumToken is a privacy-first NFT and daily rewards system built on Zama FHEVM. Each ERC721 token mints with an
encrypted random "quantum value" between 1 and 100. Only the token owner can decrypt the value, and the owner can claim
that value once per day as an encrypted balance.

## Problem Statement

Most NFT attributes and reward mechanics are public on-chain. That makes randomness predictable, exposes user-specific
data, and creates incentives for gaming reward systems. QuantumToken solves this by keeping the core attribute encrypted
on-chain and enforcing daily claims directly in the contract.

## Advantages

- Privacy by default: quantum values and balances remain encrypted on-chain.
- Owner-only reveal: only the NFT owner can decrypt values via the Zama relayer.
- Verifiable randomness: randomness is generated on-chain by FHEVM, without off-chain oracles.
- ERC721 compatibility: standard wallet support with enumeration for easy indexing.
- Simple daily rewards: one claim per day per token, enforced with on-chain timestamps.
- Clear frontend separation: reads with viem, writes with ethers.

## How It Works

1. Mint: user mints an NFT and the contract generates an encrypted random value (1-100).
2. Store: the encrypted value is stored on-chain and access is restricted to the token owner.
3. Decrypt: the frontend requests decryption for the owner using the Zama relayer.
4. Claim: once per day, the owner claims the quantum value to an encrypted balance.

## Smart Contract Summary

- Contract: `QuantumToken` (ERC721Enumerable, FHEVM).
- Randomness: `FHE.randEuint8` -> modulo 100 -> +1 for range 1-100.
- Claim interval: 1 day.
- Encrypted storage: `_quantumValues` (euint8), `_claimedBalances` (euint64).

### Public Methods

- `mintQuantumToken()`: mint a token with an encrypted quantum value.
- `encryptedQuantumValue(tokenId)`: owner-only encrypted value lookup.
- `tokensOfOwner(owner)`: list of token IDs owned by a user.
- `nextClaimTimestamp(tokenId)`: earliest timestamp for next claim.
- `encryptedClaimedBalance(user)`: encrypted aggregate claimed amount.
- `claimQuantum(tokenId)`: claim daily quantum value for a token.

### Events

- `QuantumMinted(owner, tokenId, encryptedValue)`
- `QuantumClaimed(owner, tokenId, encryptedAmount, availableAt)`

### Errors

- `ClaimTooSoon(availableAt)`
- `NotTokenOwner()`

## Architecture

- On-chain: `contracts/QuantumToken.sol` stores encrypted values and enforces claims.
- Off-chain: Zama relayer handles decryption for the authenticated owner.
- Frontend: React + Vite app in `home/` using RainbowKit for wallets.

## Tech Stack

- Solidity 0.8.27, Hardhat, hardhat-deploy
- Zama FHEVM contracts and relayer SDK
- OpenZeppelin ERC721 + ERC721Enumerable
- React 19 + Vite 7 + TypeScript
- viem for reads, ethers v6 for writes
- wagmi + RainbowKit for wallet connections

## Repository Layout

- `contracts/`: smart contracts
- `deploy/`: deployment scripts
- `tasks/`: Hardhat tasks
- `test/`: tests
- `deployments/`: deployed addresses and ABIs
- `home/`: frontend app
- `docs/`: Zama reference documentation

## Development Workflow

### Prerequisites

- Node.js 20+
- npm

### Install Dependencies

```bash
npm install
```

### Configure Environment (Contracts Only)

Create `.env` in the repository root:

```bash
INFURA_API_KEY=your_infura_key
PRIVATE_KEY=0xyour_private_key
ETHERSCAN_API_KEY=optional_for_verify
```

Use a private key for deployments. Do not use a mnemonic.

### Compile and Test

```bash
npm run compile
npm run test
```

### Local Node and Tasks

Start a local node:

```bash
npx hardhat node
```

Deploy locally:

```bash
npx hardhat deploy --network anvil
```

Run tasks:

```bash
npx hardhat accounts --network anvil
npx hardhat task:quantum-address --network anvil
npx hardhat task:mint-quantum --network anvil
npx hardhat task:decrypt-quantum --tokenid 1 --network anvil
npx hardhat task:claim-quantum --tokenid 1 --network anvil
```

### Deploy to Sepolia

After local deploy and tasks/tests succeed:

```bash
npx hardhat deploy --network sepolia
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
```

## Frontend Setup

- Work inside `home/`.
- Install and run:

```bash
npm install
npm run dev
```

- The frontend targets Sepolia (no localhost network).
- Contract reads use viem; writes use ethers.
- Copy the ABI from `deployments/sepolia` into the frontend when updating bindings.
- The UI decrypts values through the Zama relayer for the authenticated owner.

## User Flow

1. Connect wallet.
2. Mint a Quantum NFT.
3. View NFTs and decrypt the quantum value.
4. Claim once per day and track encrypted balance.

## Privacy Model and Constraints

- Encrypted values are stored on-chain and never exposed in plaintext.
- Only the token owner can decrypt values.
- Claim eligibility is enforced on-chain by time, not by the frontend.
- The claimed balance is encrypted and tracked per wallet.

## Roadmap

- Batch claim support to reduce gas.
- Claim history and next-claim countdown in the UI.
- Optional claim cooldown configuration per collection.
- Metadata extensions and encrypted traits.
- Cross-chain deployments as FHEVM support expands.

## License

BSD-3-Clause-Clear. See `LICENSE`.
