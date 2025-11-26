/**
 * Game ID Generator for CheckersEscrowV4 Contract
 * Generates unique contract game IDs for on-chain game creation
 */

/**
 * Generate a unique contract game ID
 * Uses timestamp + random number for uniqueness
 * @returns A BigInt suitable for the contract's uint256 gameId parameter
 */
export function generateContractGameId(): bigint {
  // Use timestamp (milliseconds) as base
  const timestampMs = BigInt(Date.now());

  // Add random component for additional uniqueness
  const randomComponent = BigInt(Math.floor(Math.random() * 1_000_000));

  // Combine: timestamp * 1_000_000 + random
  // This gives us millisecond precision + random uniqueness
  return timestampMs * 1_000_000n + randomComponent;
}

/**
 * Generate multiple unique contract game IDs
 * Useful when you need a batch
 */
export function generateContractGameIds(count: number): bigint[] {
  return Array.from({ length: count }, () => generateContractGameId());
}
