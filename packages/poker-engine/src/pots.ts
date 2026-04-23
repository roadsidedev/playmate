import { PokerPlayerState, PokerSidePot } from '@playmate/shared-types';

// ─────────────────────────────────────────────────────────────────────────────
// Side pot builder
// ─────────────────────────────────────────────────────────────────────────────
//
// When a player is all-in for less than the full bet, they can only win up to
// their contribution × number of players. Excess goes into a side pot that
// only fully-staked players compete for.
//
// Algorithm:
//   1. Sort active (non-folded) players by total amount committed (bet).
//   2. Walk through commitment levels from smallest to largest.
//   3. For each level, collect contributions from everyone who committed at
//      least that much — even folded players gave up their chips to that point.
//   4. The all-in player at that level is removed from eligibility for higher pots.
//
// Returns pots in order: main pot first, then side pots from lowest to highest.

export interface PotDefinition {
  amount: bigint;
  eligible_player_ids: string[];
}

export function buildPots(players: PokerPlayerState[]): PotDefinition[] {
  // All players (including folded) contributed chips — folded players just
  // have no eligibility, but their chips still fill the pots.
  const contributions = players.map(p => ({ id: p.player_id, amount: BigInt(p.bet), folded: p.has_folded }));

  // Sort ascending by contribution so we process all-in levels in order.
  const activeLevels = contributions
    .filter(c => !c.folded)
    .map(c => c.amount)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const pots: PotDefinition[] = [];
  let previousLevel = BigInt(0);

  for (const level of activeLevels) {
    if (level <= previousLevel) continue;

    let potAmount = BigInt(0);
    for (const c of contributions) {
      const contrib = c.amount > level ? level : c.amount;
      const above   = contrib > previousLevel ? contrib - previousLevel : BigInt(0);
      potAmount += above;
    }

    if (potAmount > BigInt(0)) {
      pots.push({
        amount: potAmount,
        eligible_player_ids: contributions
          .filter(c => !c.folded && c.amount >= level)
          .map(c => c.id),
      });
    }

    previousLevel = level;
  }

  // Collect any remaining chips from players who bet more than the largest all-in
  // (no all-in edge case: everyone is in for the same amount).
  const maxLevel = contributions.reduce((m, c) => (c.amount > m ? c.amount : m), BigInt(0));
  if (maxLevel > previousLevel) {
    let remainder = BigInt(0);
    for (const c of contributions) {
      const above = c.amount > previousLevel ? c.amount - previousLevel : BigInt(0);
      remainder += above;
    }
    if (remainder > BigInt(0)) {
      pots.push({
        amount: remainder,
        eligible_player_ids: contributions
          .filter(c => !c.folded && c.amount >= maxLevel)
          .map(c => c.id),
      });
    }
  }

  // Merge consecutive pots with identical eligible sets
  const merged: PotDefinition[] = [];
  for (const pot of pots) {
    const last = merged[merged.length - 1];
    if (last && arraysEqual(last.eligible_player_ids, pot.eligible_player_ids)) {
      last.amount += pot.amount;
    } else {
      merged.push({ ...pot, eligible_player_ids: [...pot.eligible_player_ids] });
    }
  }

  return merged;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every(x => setA.has(x));
}

// ─────────────────────────────────────────────────────────────────────────────
// Payout computation
// ─────────────────────────────────────────────────────────────────────────────
//
// Given a Map of player_id → hand score (higher = better), distribute each
// pot to its eligible winner(s). Ties split the pot; any indivisible remainder
// goes to the first winner in seat order.

export interface PlayerPayout {
  player_id: string;
  amount: string; // BigInt as string
}

export function computePayouts(
  pots: PotDefinition[],
  handScores: Map<string, number>,  // player_id → numeric score
  seatOrder: string[]               // player_ids in seat order for remainder assignment
): PlayerPayout[] {
  const payouts = new Map<string, bigint>();

  for (const pot of pots) {
    const eligible = pot.eligible_player_ids.filter(id => handScores.has(id));
    if (eligible.length === 0) continue;

    const maxScore = Math.max(...eligible.map(id => handScores.get(id)!));
    const winners  = eligible.filter(id => handScores.get(id) === maxScore);

    // Sort winners by seat order so remainder goes to the earliest seat
    winners.sort((a, b) => seatOrder.indexOf(a) - seatOrder.indexOf(b));

    const share     = pot.amount / BigInt(winners.length);
    const remainder = pot.amount - share * BigInt(winners.length);

    for (let i = 0; i < winners.length; i++) {
      const id  = winners[i];
      const add = share + (i === 0 ? remainder : BigInt(0));
      payouts.set(id, (payouts.get(id) ?? BigInt(0)) + add);
    }
  }

  return [...payouts.entries()]
    .filter(([, amount]) => amount > BigInt(0))
    .map(([player_id, amount]) => ({ player_id, amount: amount.toString() }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Serialise pots for storage in PokerBoardState.side_pots
// ─────────────────────────────────────────────────────────────────────────────

export function serialisePots(pots: PotDefinition[]): PokerSidePot[] {
  return pots.map(p => ({
    amount:            p.amount.toString(),
    eligible_players:  p.eligible_player_ids,
  }));
}
