// Main exports
export { GameEngine } from "./engine";
export type { GameResult } from "./engine";
export { MoveValidator } from "./validator";

// Rule configurations
export { RULE_CONFIGS, getRuleConfig } from "./rules/configs";

// Utilities
export {
  initializeBoard,
  getPieceAt,
  removePieceAt,
  isValidPosition,
  shouldPromoteToKing,
  cloneBoard,
  getPiecesByColor,
  hasAnyPieces,
  getDistance,
  getDirection,
  getPositionsBetween,
} from "./utils/board";

// Re-export types from shared-types for convenience
export type {
  BoardState,
  Move,
  Position,
  Piece,
  RuleConfig,
  PlayerColor,
  ValidMove,
} from "@skillpot/shared-types";

export { RuleType, PlayerColor as Color, PieceType } from "@skillpot/shared-types";
