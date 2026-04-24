import { PokerCard, RuleType } from '@playmate/shared-types';

const RANKS: PokerCard['rank'][] = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SUITS: PokerCard['suit'][] = ['spades','hearts','diamonds','clubs'];

export function createDeck(): PokerCard[] {
  const deck: PokerCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

// Seeded Fisher-Yates — deterministic for a given seed, enabling audit replay.
// Seed should be derived from gameId + timestamp so it's unpredictable to players
// but reproducible by the backend.
export function shuffleDeck(deck: PokerCard[], seed: number): PokerCard[] {
  const d = [...deck];
  let s = seed >>> 0;

  const next = (): number => {
    // LCG: Numerical Recipes constants
    s = Math.imul(s, 1664525) + 1013904223 >>> 0;
    return s / 0x100000000;
  };

  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// Number of hole cards per player for each variant
export function holeCardCount(ruleType: string): number {
  if (ruleType === RuleType.OMAHA) return 4;
  // Texas Hold'em = 2; Seven-Card Stud = 2 visible + dealt iteratively (simplified to 2 here)
  return 2;
}

// Returns hole cards per seat and the remaining deck.
// Cards are dealt round-robin (standard casino dealing).
export function dealHoleCards(
  deck: PokerCard[],
  playerCount: number,
  ruleType: string
): { holeCards: PokerCard[][]; remainingDeck: PokerCard[] } {
  const count = holeCardCount(ruleType);
  const holeCards: PokerCard[][] = Array.from({ length: playerCount }, () => []);

  let idx = 0;
  for (let round = 0; round < count; round++) {
    for (let seat = 0; seat < playerCount; seat++) {
      holeCards[seat].push(deck[idx++]);
    }
  }

  return { holeCards, remainingDeck: deck.slice(idx) };
}

// Deal community cards from the top of the remaining deck.
// In real poker a burn card precedes each community deal; we burn here too.
export function dealCommunityCards(
  deck: PokerCard[],
  count: number,
  burn: boolean = true
): { cards: PokerCard[]; remainingDeck: PokerCard[] } {
  let start = 0;
  if (burn && deck.length > count) start = 1; // burn top card
  return {
    cards: deck.slice(start, start + count),
    remainingDeck: deck.slice(start + count),
  };
}

// Seven-Card Stud: deal cards iteratively per street.
// This is a simplified model — full Stud has 5 streets (3rd–7th).
// For now, deal all 7 cards as hole cards upfront; the UI can reveal them.
export function dealStudCards(
  deck: PokerCard[],
  playerCount: number
): { holeCards: PokerCard[][]; remainingDeck: PokerCard[] } {
  const holeCards: PokerCard[][] = Array.from({ length: playerCount }, () => []);
  let idx = 0;
  for (let round = 0; round < 7; round++) {
    for (let seat = 0; seat < playerCount; seat++) {
      if (idx < deck.length) holeCards[seat].push(deck[idx++]);
    }
  }
  return { holeCards, remainingDeck: deck.slice(idx) };
}
