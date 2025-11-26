import { ethers } from "ethers";
import { createLogger } from "../utils/logger";
import type { WinnerSignature } from "@onchain-checkers/shared-types";

const logger = createLogger("SignatureService");

export class SignatureService {
  private wallet: ethers.Wallet;

  constructor() {
    const privateKey = process.env.SIGNATURE_PRIVATE_KEY;

    if (!privateKey) {
      throw new Error("SIGNATURE_PRIVATE_KEY not set in environment");
    }

    this.wallet = new ethers.Wallet(privateKey);
    logger.info(
      `Signature service initialized with address: ${this.wallet.address}`,
    );
  }

  /**
   * Sign a winner report for on-chain verification
   */
  async signWinnerReport(
    gameId: string,
    winnerAddress: string,
  ): Promise<WinnerSignature> {
    try {
      // Create message hash (same format as in smart contract)
      const messageHash = ethers.solidityPackedKeccak256(
        ["uint256", "address"],
        [gameId, winnerAddress],
      );

      // Sign the message
      const signature = await this.wallet.signMessage(
        ethers.getBytes(messageHash),
      );

      const result: WinnerSignature = {
        gameId,
        winner: winnerAddress,
        signature,
        timestamp: Date.now(),
      };

      logger.info(
        `Signed winner report for game ${gameId}, winner: ${winnerAddress}`,
      );

      return result;
    } catch (error) {
      logger.error("Error signing winner report:", error);
      throw new Error("Failed to sign winner report");
    }
  }

  /**
   * Verify a signature (for testing purposes)
   */
  async verifySignature(
    gameId: string,
    winner: string,
    signature: string,
  ): Promise<boolean> {
    try {
      const messageHash = ethers.solidityPackedKeccak256(
        ["uint256", "address"],
        [gameId, winner],
      );

      const recoveredAddress = ethers.verifyMessage(
        ethers.getBytes(messageHash),
        signature,
      );

      return (
        recoveredAddress.toLowerCase() === this.wallet.address.toLowerCase()
      );
    } catch (error) {
      logger.error("Error verifying signature:", error);
      return false;
    }
  }

  /**
   * Get the authorized signer address
   */
  getSignerAddress(): string {
    return this.wallet.address;
  }
}
