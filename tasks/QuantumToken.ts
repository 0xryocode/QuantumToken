import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:quantum-address", "Prints the QuantumToken address").setAction(async function (
  _taskArguments: TaskArguments,
  hre,
) {
  const { deployments } = hre;
  const deployment = await deployments.get("QuantumToken");

  console.log(`QuantumToken: ${deployment.address}`);
});

task("task:mint-quantum", "Mints a Quantum NFT with a random encrypted value").setAction(async function (
  _taskArguments: TaskArguments,
  hre,
) {
  const { deployments, ethers } = hre;
  const deployment = await deployments.get("QuantumToken");
  const [signer] = await ethers.getSigners();
  const contract = await ethers.getContractAt("QuantumToken", deployment.address);

  const tx = await contract.connect(signer).mintQuantumToken();
  console.log(`Submitting mint tx: ${tx.hash}`);

  const receipt = await tx.wait();
  console.log(`Mint confirmed in block ${receipt?.blockNumber ?? "?"}`);

  const tokens = await contract.tokensOfOwner(signer.address);
  const tokenId = tokens.length > 0 ? tokens[tokens.length - 1] : undefined;
  console.log(`Latest token for ${signer.address}: ${tokenId?.toString() ?? "n/a"}`);
});

task("task:decrypt-quantum", "Decrypts the quantum value for a token")
  .addParam("tokenid", "Token id to decrypt")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;
    const tokenId = BigInt(taskArguments.tokenid);

    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("QuantumToken");
    const [signer] = await ethers.getSigners();
    const contract = await ethers.getContractAt("QuantumToken", deployment.address);

    const encryptedValue = await contract.encryptedQuantumValue(tokenId);
    const decrypted = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      encryptedValue,
      deployment.address,
      signer,
    );

    console.log(`Token ${tokenId} encrypted value: ${encryptedValue}`);
    console.log(`Token ${tokenId} decrypted quantum value: ${decrypted}`);
  });

task("task:claim-quantum", "Claims today's quantum tokens for a token id")
  .addParam("tokenid", "Token id to claim")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const tokenId = BigInt(taskArguments.tokenid);

    const deployment = await deployments.get("QuantumToken");
    const [signer] = await ethers.getSigners();
    const contract = await ethers.getContractAt("QuantumToken", deployment.address);

    const tx = await contract.connect(signer).claimQuantum(tokenId);
    console.log(`Submitting claim tx: ${tx.hash}`);

    const receipt = await tx.wait();
    console.log(`Claim confirmed in block ${receipt?.blockNumber ?? "?"}`);
  });
