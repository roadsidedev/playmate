import { ethers } from "hardhat";
import * as dotenv from "dotenv";
import * as fs from "fs";

dotenv.config();

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("============================================================");
  console.log("POKERESCROWV1 DEPLOYMENT - BASE SEPOLIA");
  console.log("============================================================");
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Balance: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);

  const ADMIN_ADDRESS = process.env.ADMIN_ADDRESS;
  const SIGNER_ADDRESS = process.env.SIGNER_ADDRESS;
  const RELAYER_ADDRESS = process.env.RELAYER_ADDRESS;
  const FEE_COLLECTOR_ADDRESS = process.env.FEE_COLLECTOR_ADDRESS;

  if (!ADMIN_ADDRESS) throw new Error("ADMIN_ADDRESS not set");
  if (!SIGNER_ADDRESS) throw new Error("SIGNER_ADDRESS not set");
  if (!RELAYER_ADDRESS) throw new Error("RELAYER_ADDRESS not set");
  if (!FEE_COLLECTOR_ADDRESS) throw new Error("FEE_COLLECTOR_ADDRESS not set");

  console.log("\nDeployment Parameters:");
  console.log("  Admin:         ", ADMIN_ADDRESS);
  console.log("  Signer:        ", SIGNER_ADDRESS);
  console.log("  Relayer:       ", RELAYER_ADDRESS);
  console.log("  Fee Collector: ", FEE_COLLECTOR_ADDRESS);

  // Deploy PokerEscrowV1
  console.log("\nDeploying PokerEscrowV1...");
  const PokerEscrowV1 = await ethers.getContractFactory("PokerEscrowV1");
  const pokerEscrow = await PokerEscrowV1.deploy(
    ADMIN_ADDRESS,
    SIGNER_ADDRESS,
    RELAYER_ADDRESS,
    FEE_COLLECTOR_ADDRESS
  );
  await pokerEscrow.waitForDeployment();
  const escrowAddress = await pokerEscrow.getAddress();

  console.log(`PokerEscrowV1 deployed to: ${escrowAddress}`);

  // Configure USDC token
  const USDC_ADDRESS = process.env.USDC_ADDRESS || "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
  const MIN_STAKE = process.env.MIN_STAKE_WEI || "5000000"; // 5 USDC

  console.log("\nConfiguring USDC token...");
  const setTokenTx = await pokerEscrow.setTokenConfig(USDC_ADDRESS, true, MIN_STAKE);
  await setTokenTx.wait();
  console.log(`USDC whitelisted with minimum stake: ${ethers.formatUnits(MIN_STAKE, 6)} USDC`);

  // Output results
  const results: string[] = [];
  const log = (msg: string) => {
    console.log(msg);
    results.push(msg);
  };

  log("");
  log("============================================================");
  log("DEPLOYMENT SUCCESSFUL - SAVE THESE ADDRESSES");
  log("============================================================");
  log(`POKER_ESCROW_ADDRESS=${escrowAddress}`);
  log(`USDC_ADDRESS=${USDC_ADDRESS}`);
  log("");
  log("# Backend (.env)");
  log(`POKER_ESCROW_ADDRESS=${escrowAddress}`);
  log(`CHAIN_ID=84532`);
  log("");
  log("# Frontend (.env.local)");
  log(`NEXT_PUBLIC_POKER_ESCROW_ADDRESS=${escrowAddress}`);
  log(`NEXT_PUBLIC_CHAIN_ID=84532`);
  log(`NEXT_PUBLIC_USDC_ADDRESS=${USDC_ADDRESS}`);
  log("");
  log(`Basescan: https://sepolia.basescan.org/address/${escrowAddress}#code`);

  // Wait for confirmations before verification
  console.log("\nWaiting for 5 block confirmations before verification...");
  const deployTx = pokerEscrow.deploymentTransaction();
  if (deployTx) {
    await deployTx.wait(5);
  }

  console.log("\nTo verify on BaseScan, run:");
  console.log(`npx hardhat verify --network baseSepolia ${escrowAddress} ${ADMIN_ADDRESS} ${SIGNER_ADDRESS} ${RELAYER_ADDRESS} ${FEE_COLLECTOR_ADDRESS}`);

  // Save deployment results
  const timestamp = new Date().toISOString();
  const deployLog = `\n\n# PokerEscrowV1 - Deployed ${timestamp}\n${results.join("\n")}\n`;
  fs.appendFileSync("deployed-addresses.txt", deployLog);
  console.log("\nAddresses appended to deployed-addresses.txt");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });