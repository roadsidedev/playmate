import { ethers } from "hardhat";
import * as dotenv from "dotenv";

dotenv.config();

/**
 * Deploy CheckersEscrowV4 with 4-role architecture
 *
 * NOTE: This script is for reference only. The contract has already been deployed via Remix IDE.
 * If you need to redeploy, ensure you have all 4 wallet addresses configured.
 */
async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("Deploying CheckersEscrowV4 with account:", deployer.address);
  console.log(
    "Account balance:",
    (await ethers.provider.getBalance(deployer.address)).toString(),
  );

  // Get environment variables for 4 role addresses
  const ADMIN_ADDRESS = process.env.ADMIN_ADDRESS;
  const SIGNER_ADDRESS = process.env.SIGNER_ADDRESS;
  const RELAYER_ADDRESS = process.env.RELAYER_ADDRESS;
  const FEE_COLLECTOR_ADDRESS = process.env.FEE_COLLECTOR_ADDRESS;

  // Validate all required addresses
  if (!ADMIN_ADDRESS) {
    throw new Error("ADMIN_ADDRESS not set in environment variables");
  }
  if (!SIGNER_ADDRESS) {
    throw new Error("SIGNER_ADDRESS not set in environment variables");
  }
  if (!RELAYER_ADDRESS) {
    throw new Error("RELAYER_ADDRESS not set in environment variables");
  }
  if (!FEE_COLLECTOR_ADDRESS) {
    throw new Error("FEE_COLLECTOR_ADDRESS not set in environment variables");
  }

  console.log("\n📋 Deployment Parameters:");
  console.log("─────────────────────────────────────");
  console.log("Admin Address:        ", ADMIN_ADDRESS);
  console.log("Signer Address:       ", SIGNER_ADDRESS);
  console.log("Relayer Address:      ", RELAYER_ADDRESS);
  console.log("Fee Collector Address:", FEE_COLLECTOR_ADDRESS);
  console.log("─────────────────────────────────────");

  // Deploy CheckersEscrowV4
  console.log("\n🚀 Deploying CheckersEscrowV4...");
  const CheckersEscrowV4 = await ethers.getContractFactory("CheckersEscrowV4");
  const escrow = await CheckersEscrowV4.deploy(
    ADMIN_ADDRESS,
    SIGNER_ADDRESS,
    RELAYER_ADDRESS,
    FEE_COLLECTOR_ADDRESS,
  );

  await escrow.waitForDeployment();
  const escrowAddress = await escrow.getAddress();

  console.log("\n✅ CheckersEscrowV4 deployed to:", escrowAddress);

  // Configure USDC token (Base Sepolia)
  const USDC_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
  const MIN_STAKE = ethers.parseUnits("1", 6); // 1 USDC minimum

  console.log("\n⚙️  Configuring USDC token...");
  const setTokenTx = await escrow.setTokenConfig(USDC_SEPOLIA, true, MIN_STAKE);
  await setTokenTx.wait();
  console.log("✅ USDC whitelisted with minimum stake: 1 USDC");

  // Output configuration for .env files
  console.log("\n📋 Add these to your .env files:");
  console.log("─────────────────────────────────────");
  console.log("# Backend (.env)");
  console.log(`CONTRACT_ADDRESS=${escrowAddress}`);
  console.log(`CHAIN_ID=84532`);
  console.log("");
  console.log("# Frontend (.env.local)");
  console.log(`NEXT_PUBLIC_CHECKERS_ESCROW_ADDRESS=${escrowAddress}`);
  console.log(`NEXT_PUBLIC_CHAIN_ID=84532`);
  console.log(`NEXT_PUBLIC_USDC_ADDRESS=${USDC_SEPOLIA}`);
  console.log("─────────────────────────────────────");

  // Wait for block confirmations before verification
  console.log("\n⏳ Waiting for block confirmations...");
  await escrow.deploymentTransaction()?.wait(5);

  console.log("\n🔍 To verify on Basescan, run:");
  console.log(
    `npx hardhat verify --network baseSepolia ${escrowAddress} ${ADMIN_ADDRESS} ${SIGNER_ADDRESS} ${RELAYER_ADDRESS} ${FEE_COLLECTOR_ADDRESS}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
