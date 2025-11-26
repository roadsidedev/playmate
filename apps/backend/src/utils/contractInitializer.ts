/**
 * Contract Initializer - Ensures CheckersEscrowV4 is properly configured at startup
 *
 * Responsibilities:
 * - Whitelist supported tokens (USDC, USDT, DAI, etc.)
 * - Set minimum stake amounts for each token
 * - Verify contract state is correct
 */

import { ethers } from "ethers";
import { createLogger } from "./logger";

const logger = createLogger("ContractInitializer");

export interface TokenConfig {
  address: string;
  minStakeAmount: bigint;
  decimals: number;
}

const SUPPORTED_TOKENS: Record<string, TokenConfig> = {
  USDC: {
    address: (
      process.env.NEXT_PUBLIC_USDC_ADDRESS ||
      process.env.USDC_ADDRESS ||
      ""
    ).toLowerCase(),
    minStakeAmount: ethers.parseUnits("1", 6), // 1 USDC
    decimals: 6,
  },
  USDT: {
    address: (process.env.USDT_ADDRESS || "").toLowerCase(),
    minStakeAmount: ethers.parseUnits("1", 6), // 1 USDT
    decimals: 6,
  },
  DAI: {
    address: (process.env.DAI_ADDRESS || "").toLowerCase(),
    minStakeAmount: ethers.parseUnits("1", 18), // 1 DAI
    decimals: 18,
  },
};

/**
 * Initialize the contract with proper token configuration
 */
export async function initializeContract(): Promise<void> {
  try {
    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    const adminPrivateKey = process.env.ADMIN_PRIVATE_KEY;

    if (!contractAddress) {
      logger.warn(
        "❌ CONTRACT_ADDRESS not set - skipping contract initialization",
      );
      return;
    }

    if (!rpcUrl) {
      logger.warn("❌ RPC_URL not set - skipping contract initialization");
      return;
    }

    if (!adminPrivateKey) {
      logger.warn(
        "❌ ADMIN_PRIVATE_KEY not set - skipping contract initialization",
      );
      return;
    }

    logger.info("🚀 Starting CheckersEscrowV4 contract initialization...", {
      contractAddress,
      chainId: process.env.CHAIN_ID,
    });

    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const adminWallet = new ethers.Wallet(adminPrivateKey, provider);

    // Verify wallet connectivity
    const walletAddress = await adminWallet.getAddress();
    const walletBalance = await provider.getBalance(walletAddress);

    logger.info("✅ Admin wallet connected", {
      address: walletAddress,
      balance: ethers.formatEther(walletBalance),
    });

    // Import ABI (use the one from contractHelpers)
    const { CHECKERS_ESCROW_V4_ABI } = await import("./contractHelpers");

    const contract = new ethers.Contract(
      contractAddress,
      CHECKERS_ESCROW_V4_ABI,
      adminWallet,
    );

    // Configure supported tokens
    for (const [tokenName, tokenConfig] of Object.entries(SUPPORTED_TOKENS)) {
      if (!tokenConfig.address) {
        logger.debug(`⏭️ Skipping ${tokenName} - address not configured`);
        continue;
      }

      try {
        logger.info(`🔍 Checking token configuration: ${tokenName}`, {
          address: tokenConfig.address,
        });

        // Check if token is already whitelisted
        const isWhitelisted = await contract.isTokenWhitelisted(
          tokenConfig.address,
        );

        if (isWhitelisted) {
          logger.info(`✅ Token already whitelisted: ${tokenName}`);
          continue;
        }

        // Whitelist the token
        logger.info(`📝 Whitelisting token: ${tokenName}`, {
          minStake: ethers.formatUnits(
            tokenConfig.minStakeAmount,
            tokenConfig.decimals,
          ),
        });

        const tx = await contract.setTokenConfig(
          tokenConfig.address,
          true, // Enable token
          tokenConfig.minStakeAmount,
        );

        logger.info(`⏳ Waiting for transaction confirmation...`, {
          txHash: tx.hash,
        });

        const receipt = await tx.wait();

        logger.info(`✅ Token whitelisted successfully: ${tokenName}`, {
          txHash: receipt?.hash,
          blockNumber: receipt?.blockNumber,
        });
      } catch (error) {
        logger.error(`❌ Failed to configure token ${tokenName}:`, {
          error: error instanceof Error ? error.message : "Unknown error",
        });
        // Don't throw - allow other tokens to be configured
      }
    }

    logger.info("✅ Contract initialization complete");
  } catch (error) {
    logger.error("❌ Contract initialization failed:", {
      error: error instanceof Error ? error.message : "Unknown error",
      stack: error instanceof Error ? error.stack : undefined,
    });
    throw error;
  }
}

/**
 * Verify contract is properly initialized (used for health checks)
 */
export async function verifyContractInitialization(): Promise<boolean> {
  try {
    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;

    if (!contractAddress || !rpcUrl) {
      return false;
    }

    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const { CHECKERS_ESCROW_V4_ABI } = await import("./contractHelpers");

    const contract = new ethers.Contract(
      contractAddress,
      CHECKERS_ESCROW_V4_ABI,
      provider,
    );

    // Check if at least USDC is whitelisted
    const usdcAddress =
      process.env.NEXT_PUBLIC_USDC_ADDRESS || process.env.USDC_ADDRESS;
    if (!usdcAddress) {
      logger.warn("USDC address not configured");
      return false;
    }

    const isUsdcWhitelisted = await contract.isTokenWhitelisted(usdcAddress);
    return isUsdcWhitelisted;
  } catch (error) {
    logger.error("Failed to verify contract initialization:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return false;
  }
}
