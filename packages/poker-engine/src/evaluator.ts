import { PokerCard, PokerHandRank } from '@playmate/shared-types';

// ─────────────────────────────────────────────────────────────────────────────
// Card utilities
// ─────────────────────────────────────────────────────────────────────────────

export function rankToNumber(rank: PokerCard['rank']): number {
  if (rank === 'J') return 11;
  if (rank === 'Q') return 12;
  if (rank === 'K') return 13;
  if (rank === 'A') return 14;
  return parseInt(rank, 10);
}

// ─────────────────────────────────────────────────────────────────────────────
// 5-card hand evaluation
// ─────────────────────────────────────────────────────────────────────────────

export interface HandResult {
  rank: PokerHandRank;
  // Left-to-right comparison: higher number wins at each position.
  // Encodes category-specific tiebreakers (e.g. quad rank, kicker).
  tiebreakers: number[];
}

// Returns the high card of a straight, or null if no straight.
// Handles the A-2-3-4-5 wheel (ace plays low = 1).
function straightHighCard(ranks: number[]): number | null {
  const unique = [...new Set(ranks)].sort((a, b) => b - a);
  if (unique.length < 5) return null;

  // Standard consecutive check
  for (let i = 0; i <= unique.length - 5; i++) {
    const slice = unique.slice(i, i + 5);
    if (slice[0] - slice[4] === 4) return slice[0];
  }

  // Wheel: A-2-3-4-5
  if (unique.includes(14) && unique.includes(2) && unique.includes(3) &&
      unique.includes(4) && unique.includes(5)) {
    return 5;
  }
  return null;
}

export function evaluateFiveCards(cards: PokerCard[]): HandResult {
  const ranks = cards.map(c => rankToNumber(c.rank));
  const suits = cards.map(c => c.suit);
  const sorted = [...ranks].sort((a, b) => b - a);

  const isFlush = suits.every(s => s === suits[0]);
  const straightHigh = straightHighCard(ranks);

  // Frequency map: rank → count, sorted by count desc then rank desc
  const freq = new Map<number, number>();
  for (const r of ranks) freq.set(r, (freq.get(r) ?? 0) + 1);
  const entries = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const groups = entries.map(([r]) => r);  // ranks sorted by group size then rank
  const counts = entries.map(([, c]) => c);

  if (isFlush && straightHigh !== null) {
    return straightHigh === 14
      ? { rank: PokerHandRank.ROYAL_FLUSH,   tiebreakers: [14] }
      : { rank: PokerHandRank.STRAIGHT_FLUSH, tiebreakers: [straightHigh] };
  }
  if (counts[0] === 4) {
    return { rank: PokerHandRank.FOUR_OF_A_KIND, tiebreakers: [groups[0], groups[1]] };
  }
  if (counts[0] === 3 && counts[1] === 2) {
    return { rank: PokerHandRank.FULL_HOUSE, tiebreakers: [groups[0], groups[1]] };
  }
  if (isFlush) {
    return { rank: PokerHandRank.FLUSH, tiebreakers: sorted };
  }
  if (straightHigh !== null) {
    return { rank: PokerHandRank.STRAIGHT, tiebreakers: [straightHigh] };
  }
  if (counts[0] === 3) {
    return { rank: PokerHandRank.THREE_OF_A_KIND, tiebreakers: [groups[0], groups[1], groups[2]] };
  }
  if (counts[0] === 2 && counts[1] === 2) {
    const [high, low] = groups[0] > groups[1] ? [groups[0], groups[1]] : [groups[1], groups[0]];
    return { rank: PokerHandRank.TWO_PAIR, tiebreakers: [high, low, groups[2]] };
  }
  if (counts[0] === 2) {
    return { rank: PokerHandRank.ONE_PAIR, tiebreakers: [groups[0], groups[1], groups[2], groups[3]] };
  }
  return { rank: PokerHandRank.HIGH_CARD, tiebreakers: sorted };
}

// ─────────────────────────────────────────────────────────────────────────────
// Hand comparison
// ─────────────────────────────────────────────────────────────────────────────

// Returns > 0 if a beats b, < 0 if b beats a, 0 if equal
export function compareHands(a: HandResult, b: HandResult): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  const len = Math.min(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    if (a.tiebreakers[i] !== b.tiebreakers[i]) return a.tiebreakers[i] - b.tiebreakers[i];
  }
  return 0;
}

// A numeric score that can be stored in a Map for O(1) winner lookup.
// Higher = better hand. Encodes rank (× 10^10) + tiebreakers.
export function handScore(result: HandResult): number {
  let score = result.rank * 1e10;
  for (let i = 0; i < result.tiebreakers.length; i++) {
    score += result.tiebreakers[i] * Math.pow(15, result.tiebreakers.length - 1 - i);
  }
  return score;
}

// ─────────────────────────────────────────────────────────────────────────────
// Best hand from N cards (Hold'em / Stud)
// ─────────────────────────────────────────────────────────────────────────────

function combinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [
    ...combinations(rest, k - 1).map(c => [first, ...c]),
    ...combinations(rest, k),
  ];
}

// Best 5-card hand from 5, 6, or 7 cards (Texas Hold'em, Seven-Card Stud)
export function bestHandFromCards(cards: PokerCard[]): HandResult {
  if (cards.length === 5) return evaluateFiveCards(cards);
  let best: HandResult | null = null;
  for (const combo of combinations(cards, 5)) {
    const result = evaluateFiveCards(combo);
    if (!best || compareHands(result, best) > 0) best = result;
  }
  return best!;
}

// ─────────────────────────────────────────────────────────────────────────────
// Omaha: must use exactly 2 of 4 hole cards + exactly 3 of 5 community cards
// ─────────────────────────────────────────────────────────────────────────────

export function bestOmahaHand(holeCards: PokerCard[], communityCards: PokerCard[]): HandResult {
  let best: HandResult | null = null;
  for (const holePair of combinations(holeCards, 2)) {
    for (const communityTriple of combinations(communityCards, 3)) {
      const result = evaluateFiveCards([...holePair, ...communityTriple]);
      if (!best || compareHands(result, best) > 0) best = result;
    }
  }
  return best!;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public dispatch: evaluate player hand given variant
// ─────────────────────────────────────────────────────────────────────────────

export function evaluatePlayerHand(
  holeCards: PokerCard[],
  communityCards: PokerCard[],
  ruleType: string
): HandResult {
  const allCards = [...holeCards, ...communityCards];

  if (ruleType === 'omaha') {
    if (communityCards.length < 3) {
      // Pre-showdown placeholder
      return { rank: PokerHandRank.HIGH_CARD, tiebreakers: [0] };
    }
    return bestOmahaHand(holeCards, communityCards);
  }

  if (ruleType === 'seven_card_stud') {
    // Each player has up to 7 hole cards, no community cards
    if (holeCards.length < 5) return { rank: PokerHandRank.HIGH_CARD, tiebreakers: [0] };
    return bestHandFromCards(holeCards.slice(0, 7));
  }

  // Texas Hold'em default
  if (allCards.length < 5) return { rank: PokerHandRank.HIGH_CARD, tiebreakers: [0] };
  return bestHandFromCards(allCards);
}
