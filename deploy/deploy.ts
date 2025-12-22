import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedQuantumToken = await deploy("QuantumToken", {
    from: deployer,
    log: true,
  });

  console.log(`QuantumToken contract: `, deployedQuantumToken.address);
};
export default func;
func.id = "deploy_quantumToken"; // id required to prevent reexecution
func.tags = ["QuantumToken"];
