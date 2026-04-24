/**
 * EIP-712 signing service for PokerEscrowV1.
 *
 * Signs PokerResult(uint256 gameId, bytes32 payoutHash, uint256 deadline)
 * where payoutHash = keccak256(abi.encode(recipients[], amounts[])).
 */

import { ethers } from 'ethers';
import { createLogger } from '../utils/logger';
import { DEFAULT_CHAIN_ID, DEFAULT_SIGNATURE_VALIDITY_MINUTES } from '../config/constants';

const logger = createLogger('PokerGameResultSigner');

export interface SignedPokerResult {
  gameId: string;
  payoutHash: string;
  deadline: string;
  signature: string;
  signer: string;
  recipients: string[];
  amounts: string[];
}

export class PokerGameResultSigner {
  private wallet: ethers.Wallet;
  private domain: ethers.TypedDataDomain;
  private signatureValidityMinutes: number;

  private readonly types = {
    PokerResult: [
      { name: 'gameId',     type: 'uint256' },
      { name: 'payoutHash', type: 'bytes32'  },
      { name: 'deadline',   type: 'uint256' },
    ],
  };

  constructor(config: {
    chainId: number;
    contractAddress: string;
    signerPrivateKey: string;
    signatureValidityMinutes?: number;
  }) {
    this.wallet = new ethers.Wallet(config.signerPrivateKey);
    this.signatureValidityMinutes = config.signatureValidityMinutes ?? DEFAULT_SIGNATURE_VALIDITY_MINUTES;

    this.domain = {
      name:              'PokerPvPEscrow',
      version:           '1',
      chainId:           config.chainId,
      verifyingContract: config.contractAddress,
    };

    logger.info('PokerGameResultSigner initialized', {
      signer:   this.wallet.address,
      chainId:  config.chainId,
      contract: config.contractAddress,
    });
  }

  /**
   * Sign a poker game result.
   * @param gameId       On-chain game ID (uint256)
   * @param recipients   Wallet addresses receiving payouts
   * @param amounts      Gross payout amounts in token base units (parallel to recipients)
   */
  async signPokerResult(
    gameId: bigint | string | number,
    recipients: string[],
    amounts: bigint[]
  ): Promise<SignedPokerResult> {
    const gameIdBigInt = BigInt(gameId);

    const deadline = BigInt(
      Math.floor(Date.now() / 1000) + this.signatureValidityMinutes * 60
    );

    // Compute payoutHash = keccak256(abi.encode(recipients[], amounts[]))
    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
      ['address[]', 'uint256[]'],
      [recipients, amounts]
    );
    const payoutHash = ethers.keccak256(encoded);

    const message = {
      gameId:     gameIdBigInt,
      payoutHash: payoutHash as `0x${string}`,
      deadline,
    };

    const signature = await this.wallet.signTypedData(this.domain, this.types, message);

    logger.info('Poker result signed', {
      gameId:     gameIdBigInt.toString(),
      payoutHash,
      deadline:   deadline.toString(),
      recipients: recipients.length,
      signer:     this.wallet.address,
    });

    return {
      gameId:     gameIdBigInt.toString(),
      payoutHash,
      deadline:   deadline.toString(),
      signature,
      signer:     this.wallet.address,
      recipients,
      amounts:    amounts.map(a => a.toString()),
    };
  }

  getSignerAddress(): string {
    return this.wallet.address;
  }
}

export function createPokerSignerFromEnv(): PokerGameResultSigner {
  const contractAddress = process.env.POKER_ESCROW_ADDRESS;
  const signerPrivateKey = process.env.SIGNER_PRIVATE_KEY || process.env.PRIVATE_KEY;
  const chainId = parseInt(process.env.CHAIN_ID || String(DEFAULT_CHAIN_ID));
  const signatureValidityMinutes = parseInt(
    process.env.SIGNATURE_VALIDITY_MINUTES || String(DEFAULT_SIGNATURE_VALIDITY_MINUTES)
  );

  if (!contractAddress) {
    throw new Error('POKER_ESCROW_ADDRESS environment variable is required');
  }
  if (!signerPrivateKey) {
    throw new Error('SIGNER_PRIVATE_KEY (or PRIVATE_KEY) environment variable is required');
  }

  return new PokerGameResultSigner({ chainId, contractAddress, signerPrivateKey, signatureValidityMinutes });
}
