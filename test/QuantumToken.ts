import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { QuantumToken, QuantumToken__factory } from "../types";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("QuantumToken")) as QuantumToken__factory;
  const contract = (await factory.deploy()) as QuantumToken;
  const contractAddress = await contract.getAddress();

  return { contract, contractAddress };
}

describe("QuantumToken", function () {
  let signers: Signers;
  let contract: QuantumToken;
  let contractAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      this.skip();
    }

    ({ contract, contractAddress } = await deployFixture());
  });

  it("mints an NFT with an encrypted quantum value", async function () {
    const mintTx = await contract.connect(signers.alice).mintQuantumToken();
    await mintTx.wait();

    const tokenIds = await contract.tokensOfOwner(signers.alice.address);
    expect(tokenIds.length).to.eq(1);

    const tokenId = tokenIds[0];
    const encryptedValue = await contract.encryptedQuantumValue(tokenId);
    expect(encryptedValue).to.not.eq(ethers.ZeroHash);

    const clearValue = Number(
      await fhevm.userDecryptEuint(FhevmType.euint8, encryptedValue, contractAddress, signers.alice),
    );

    expect(clearValue).to.be.greaterThan(0);
    expect(clearValue).to.be.at.most(100);
  });

  it("lets owners claim once per day and updates encrypted balances", async function () {
    const mintTx = await contract.connect(signers.alice).mintQuantumToken();
    await mintTx.wait();

    const [tokenId] = await contract.tokensOfOwner(signers.alice.address);
    const encryptedValue = await contract.encryptedQuantumValue(tokenId);
    const mintedValue = BigInt(
      await fhevm.userDecryptEuint(FhevmType.euint8, encryptedValue, contractAddress, signers.alice),
    );

    const firstClaim = await contract.connect(signers.alice).claimQuantum(tokenId);
    await firstClaim.wait();

    const encryptedBalance = await contract.encryptedClaimedBalance(signers.alice.address);
    const balanceAfterFirstClaim = BigInt(
      await fhevm.userDecryptEuint(FhevmType.euint64, encryptedBalance, contractAddress, signers.alice),
    );
    expect(balanceAfterFirstClaim).to.eq(mintedValue);

    await expect(contract.connect(signers.alice).claimQuantum(tokenId)).to.be.revertedWithCustomError(
      contract,
      "ClaimTooSoon",
    );

    await time.increase(24 * 60 * 60 + 1);

    const secondClaim = await contract.connect(signers.alice).claimQuantum(tokenId);
    await secondClaim.wait();

    const encryptedBalanceAfterSecond = await contract.encryptedClaimedBalance(signers.alice.address);
    const balanceAfterSecondClaim = BigInt(
      await fhevm.userDecryptEuint(FhevmType.euint64, encryptedBalanceAfterSecond, contractAddress, signers.alice),
    );

    expect(balanceAfterSecondClaim).to.eq(mintedValue * 2n);
  });
});
