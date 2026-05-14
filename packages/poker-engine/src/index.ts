export { PokerEngine } from './engine';
export type { PokerActionResponse, PokerGameResult } from './engine';
export type { PlayerPayout, PotDefinition } from './pots';
export type { HandResult } from './evaluator';
export { evaluatePlayerHand, bestHandFromCards, bestOmahaHand, compareHands, handScore, rankToNumber } from './evaluator';
export { buildPots, computePayouts, serialisePots } from './pots';
export { createDeck, shuffleDeck, dealHoleCards, dealCommunityCards, holeCardCount } from './deck';

// Re-export poker types from shared-types for convenience
export {
  PokerBettingLimit,
  PokerPhase,
  PokerHandRank,
  PokerAction,
  RuleType,
} from '@playmate/shared-types';
export type {
  PokerCard,
  PokerPlayerState,
  PokerBoardState,
  PokerSidePot,
  PokerActionData,
  PokerPayoutEntry,
} from '@playmate/shared-types';
