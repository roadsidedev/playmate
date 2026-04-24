import {
  PokerBoardState,
  PokerBettingLimit,
  PokerPhase,
  PokerPlayerState,
  PokerAction,
  RuleType,
} from '@playmate/shared-types';

import { createDeck, shuffleDeck, dealHoleCards, dealCommunityCards, dealStudCards } from './deck';
import { evaluatePlayerHand, handScore } from './evaluator';
import { buildPots, computePayouts, serialisePots, PlayerPayout } from './pots';

// ─────────────────────────────────────────────────────────────────────────────
// Public response types
// ─────────────────────────────────────────────────────────────────────────────

export interface PokerGameResult {
  isGameOver: boolean;
  winners: PlayerPayout[];
  reason: 'showdown' | 'fold'; // fold = all but one player folded
}

export interface PokerActionResponse {
  success: boolean;
  newBoardState: PokerBoardState;
  error?: string;
  phaseChanged?: boolean;
  gameEnded?: boolean;
  gameResult?: PokerGameResult;
}

// ─────────────────────────────────────────────────────────────────────────────
// PokerEngine — stateless; board state is passed in and out on every call
// ─────────────────────────────────────────────────────────────────────────────

export class PokerEngine {

  // ───────────────────────────────────────────────────────────────────────────
  // Initialisation
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Create the initial board state for a new hand.
   *
   * @param playerIds   Ordered list of player IDs (index = seat index)
   * @param stackSize   Starting stack for each player in token base units
   * @param bettingLimit No-limit, pot-limit, or fixed-limit
   * @param ruleType    Texas Hold'em, Omaha, or Seven-Card Stud
   * @param seed        Deterministic shuffle seed (derived from gameId + timestamp)
   */
  initializeGame(
    playerIds: string[],
    stackSize: string,
    bettingLimit: PokerBettingLimit,
    ruleType: string,
    seed: number,
  ): PokerBoardState {
    if (playerIds.length < 2 || playerIds.length > 9) {
      throw new Error(`Invalid player count: ${playerIds.length}. Must be 2–9.`);
    }

    const stack = BigInt(stackSize);
    const bigBlind  = stack / BigInt(100);   // 1% of buy-in
    const smallBlind = bigBlind / BigInt(2);  // 0.5% of buy-in

    // Build + shuffle deck
    const shuffled = shuffleDeck(createDeck(), seed);

    // Deal hole cards
    let remainingDeck = shuffled;
    let holeCards: ReturnType<typeof dealHoleCards>['holeCards'];

    if (ruleType === RuleType.SEVEN_CARD_STUD) {
      const result = dealStudCards(shuffled, playerIds.length);
      holeCards = result.holeCards;
      remainingDeck = result.remainingDeck;
    } else {
      const result = dealHoleCards(shuffled, playerIds.length, ruleType);
      holeCards = result.holeCards;
      remainingDeck = result.remainingDeck;
    }

    // Seat positions
    const dealerSeat = 0;
    const isHeadsUp  = playerIds.length === 2;
    // Heads-up: dealer = small blind (seat 0), big blind = seat 1
    // 3+ players: small blind = seat 1, big blind = seat 2
    const sbSeat = isHeadsUp ? 0 : 1;
    const bbSeat = isHeadsUp ? 1 : 2;

    // Build players
    const players: PokerPlayerState[] = playerIds.map((id, i) => ({
      player_id:  id,
      seat_index: i,
      stack:      stack.toString(),
      bet:        '0',
      has_folded: false,
      is_all_in:  false,
      has_acted:  false,
      hole_cards: holeCards[i],
    }));

    // Post blinds (Seven-Card Stud uses antes instead — simplified: use same blind logic)
    players[sbSeat] = this._postBlind(players[sbSeat], smallBlind);
    players[bbSeat] = this._postBlind(players[bbSeat], bigBlind);

    // Pre-flop: first to act = seat after BB; heads-up: dealer/SB acts first
    const firstToAct = isHeadsUp
      ? sbSeat
      : this._nextActiveSeat(players, bbSeat);

    // Seven-Card Stud skips community card phases — go straight to pre_flop
    const phase = ruleType === RuleType.SEVEN_CARD_STUD
      ? PokerPhase.PRE_FLOP
      : PokerPhase.PRE_FLOP;

    return {
      phase,
      rule_type:         ruleType,
      community_cards:   [],
      pot:               '0',
      side_pots:         [],
      current_bet:       bigBlind.toString(),
      players,
      dealer_seat:       dealerSeat,
      small_blind_seat:  sbSeat,
      big_blind_seat:    bbSeat,
      small_blind:       smallBlind.toString(),
      big_blind:         bigBlind.toString(),
      active_seat:       firstToAct,
      betting_limit:     bettingLimit,
      deck:              remainingDeck,
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Action processing
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Validate and apply a player action. Returns a new board state.
   * The caller (GameService) should store the new state and broadcast it.
   */
  applyActionWithContinuation(
    board: PokerBoardState,
    action: PokerAction,
    seatIndex: number,
    raiseAmount?: string,
  ): PokerActionResponse {
    // ── Guard: correct seat
    if (board.active_seat !== seatIndex) {
      return { success: false, newBoardState: board, error: 'Not your turn.' };
    }

    const player = board.players[seatIndex];
    if (!player || player.has_folded || player.is_all_in) {
      return { success: false, newBoardState: board, error: 'Seat not eligible to act.' };
    }

    const legal = this.getLegalActions(board, seatIndex);
    if (!legal.includes(action)) {
      return { success: false, newBoardState: board, error: `Action '${action}' is not legal here.` };
    }

    // Deep-clone the state so we never mutate the input
    let state = this._cloneBoard(board);
    const p   = state.players[seatIndex];

    switch (action) {
      case PokerAction.FOLD:
        p.has_folded = true;
        p.has_acted  = true;
        break;

      case PokerAction.CHECK:
        p.has_acted = true;
        break;

      case PokerAction.CALL: {
        const currentBet = BigInt(state.current_bet);
        const playerBet  = BigInt(p.bet);
        const callAmount = currentBet - playerBet;
        const stack      = BigInt(p.stack);

        if (callAmount >= stack) {
          // Calling would put us all-in
          p.bet       = (playerBet + stack).toString();
          p.stack     = '0';
          p.is_all_in = true;
        } else {
          p.bet   = currentBet.toString();
          p.stack = (stack - callAmount).toString();
        }
        p.has_acted = true;
        break;
      }

      case PokerAction.RAISE: {
        if (!raiseAmount) {
          return { success: false, newBoardState: board, error: 'Raise amount required.' };
        }
        const raiseErr = this._validateRaise(state, seatIndex, raiseAmount);
        if (raiseErr) return { success: false, newBoardState: board, error: raiseErr };

        const raise      = BigInt(raiseAmount);
        const playerBet  = BigInt(p.bet);
        const addAmount  = raise - playerBet;   // additional chips going in
        p.stack          = (BigInt(p.stack) - addAmount).toString();
        p.bet            = raise.toString();
        state.current_bet = raise.toString();
        p.has_acted       = true;

        // Everyone else must act again
        for (const other of state.players) {
          if (other.seat_index !== seatIndex && !other.has_folded && !other.is_all_in) {
            other.has_acted = false;
          }
        }
        break;
      }

      case PokerAction.ALL_IN: {
        const stack     = BigInt(p.stack);
        const playerBet = BigInt(p.bet);
        const totalBet  = playerBet + stack;

        p.bet       = totalBet.toString();
        p.stack     = '0';
        p.is_all_in = true;
        p.has_acted = true;

        // If all-in raises the current bet, others must act again
        if (totalBet > BigInt(state.current_bet)) {
          state.current_bet = totalBet.toString();
          for (const other of state.players) {
            if (other.seat_index !== seatIndex && !other.has_folded && !other.is_all_in) {
              other.has_acted = false;
            }
          }
        }
        break;
      }
    }

    // ── Check: only one player left (everyone else folded)
    const activePlayers = state.players.filter((pl: PokerPlayerState) => !pl.has_folded);
    if (activePlayers.length === 1) {
      const finalState = this._collectBetsIntoPot(state);
      const result = this._awardFoldWin(finalState);
      return { success: true, newBoardState: finalState, gameEnded: true, gameResult: result };
    }

    // ── Advance active seat or end betting round
    if (this._isRoundOver(state)) {
      return this._endBettingRound(state);
    }

    state.active_seat = this._nextActiveSeat(state.players, seatIndex);
    return { success: true, newBoardState: state };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Legal action generator
  // ───────────────────────────────────────────────────────────────────────────

  getLegalActions(board: PokerBoardState, seatIndex: number): PokerAction[] {
    const player = board.players[seatIndex];
    if (!player || player.has_folded || player.is_all_in) return [];

    const actions: PokerAction[] = [PokerAction.FOLD];
    const currentBet = BigInt(board.current_bet);
    const playerBet  = BigInt(player.bet);
    const stack      = BigInt(player.stack);

    if (playerBet === currentBet) {
      actions.push(PokerAction.CHECK);
    } else {
      // Must call or fold (or raise/all-in)
      if (stack > BigInt(0)) actions.push(PokerAction.CALL);
    }

    // Can raise if there are chips above a call + big blind
    const minRaise = currentBet + BigInt(board.big_blind);
    if (stack + playerBet > minRaise) {
      actions.push(PokerAction.RAISE);
    }

    if (stack > BigInt(0)) actions.push(PokerAction.ALL_IN);

    return actions;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Game end check (called externally after each action if needed)
  // ───────────────────────────────────────────────────────────────────────────

  checkGameEnd(board: PokerBoardState): PokerGameResult {
    const active = board.players.filter(p => !p.has_folded);
    if (active.length === 1) return this._awardFoldWin(board);

    if (board.phase === PokerPhase.SHOWDOWN) {
      return this._resolveShowdown(board);
    }

    return { isGameOver: false, winners: [], reason: 'showdown' };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Private helpers
  // ───────────────────────────────────────────────────────────────────────────

  private _postBlind(player: PokerPlayerState, amount: bigint): PokerPlayerState {
    const stack = BigInt(player.stack);
    const post  = amount > stack ? stack : amount;
    return {
      ...player,
      bet:       post.toString(),
      stack:     (stack - post).toString(),
      is_all_in: post === stack,
      has_acted: false,
    };
  }

  private _validateRaise(
    board: PokerBoardState,
    seatIndex: number,
    raiseAmount: string
  ): string | null {
    const player     = board.players[seatIndex];
    const raise      = BigInt(raiseAmount);
    const currentBet = BigInt(board.current_bet);
    const bigBlind   = BigInt(board.big_blind);
    const playerBet  = BigInt(player.bet);
    const stack      = BigInt(player.stack);
    const minRaise   = currentBet + bigBlind;

    if (raise < minRaise) {
      return `Minimum raise is ${minRaise.toString()}.`;
    }
    if (raise - playerBet > stack) {
      return `Insufficient chips. Max raise is ${(playerBet + stack).toString()}.`;
    }

    // Pot-limit check
    if (board.betting_limit === PokerBettingLimit.POT_LIMIT) {
      const potSize = BigInt(board.pot) +
        board.players.reduce((acc, p) => acc + BigInt(p.bet), BigInt(0));
      const maxRaise = currentBet + potSize + (currentBet - playerBet);
      if (raise > maxRaise) {
        return `Pot-limit: max raise is ${maxRaise.toString()}.`;
      }
    }

    // Fixed-limit check
    if (board.betting_limit === PokerBettingLimit.FIXED_LIMIT) {
      const fixedAmount = (board.phase === PokerPhase.TURN || board.phase === PokerPhase.RIVER)
        ? BigInt(board.big_blind) * BigInt(2)
        : BigInt(board.big_blind);
      const expectedRaise = currentBet + fixedAmount;
      if (raise !== expectedRaise) {
        return `Fixed-limit: raise must be exactly ${expectedRaise.toString()}.`;
      }
    }

    return null;
  }

  // Round is over when every non-folded, non-all-in player has acted
  // AND all such players' bets match current_bet.
  private _isRoundOver(board: PokerBoardState): boolean {
    const contested = board.players.filter(p => !p.has_folded && !p.is_all_in);
    if (contested.length === 0) return true;
    return contested.every(
      p => p.has_acted && p.bet === board.current_bet
    );
  }

  private _endBettingRound(board: PokerBoardState): PokerActionResponse {
    const state = this._collectBetsIntoPot(board);

    const nextPhase = this._nextPhase(state.phase, state.rule_type);

    if (nextPhase === null) {
      // River is done → showdown
      const showdownState: PokerBoardState = { ...state, phase: PokerPhase.SHOWDOWN, active_seat: -1 };
      const result = this._resolveShowdown(showdownState);
      return { success: true, newBoardState: showdownState, phaseChanged: true, gameEnded: true, gameResult: result };
    }

    // Deal community cards for the new phase
    let newDeck  = state.deck ?? [];
    let newCommunity = [...state.community_cards];
    let newPhase = nextPhase;

    if (state.rule_type !== RuleType.SEVEN_CARD_STUD) {
      if (nextPhase === PokerPhase.FLOP) {
        const { cards, remainingDeck } = dealCommunityCards(newDeck, 3);
        newCommunity = cards;
        newDeck = remainingDeck;
      } else if (nextPhase === PokerPhase.TURN || nextPhase === PokerPhase.RIVER) {
        const { cards, remainingDeck } = dealCommunityCards(newDeck, 1);
        newCommunity = [...newCommunity, ...cards];
        newDeck = remainingDeck;
      }
    }

    // Reset per-round player state
    const players = state.players.map(p => ({
      ...p,
      bet:       '0',
      has_acted: false,
    }));

    // First to act post-flop: first active seat left of dealer
    const firstToAct = this._nextActiveSeat(players, state.dealer_seat);

    const newState: PokerBoardState = {
      ...state,
      phase:            newPhase,
      community_cards:  newCommunity,
      players,
      current_bet:      '0',
      active_seat:      firstToAct,
      deck:             newDeck,
    };

    return { success: true, newBoardState: newState, phaseChanged: true };
  }

  private _nextPhase(current: PokerPhase, ruleType: string): PokerPhase | null {
    // Seven-Card Stud has no community card phases — go straight to showdown after pre-flop
    if (ruleType === RuleType.SEVEN_CARD_STUD) {
      return current === PokerPhase.PRE_FLOP ? null : null;
    }

    switch (current) {
      case PokerPhase.PRE_FLOP: return PokerPhase.FLOP;
      case PokerPhase.FLOP:     return PokerPhase.TURN;
      case PokerPhase.TURN:     return PokerPhase.RIVER;
      case PokerPhase.RIVER:    return null; // triggers showdown
      default:                  return null;
    }
  }

  // Move all current-round bets into the accumulated pot
  private _collectBetsIntoPot(board: PokerBoardState): PokerBoardState {
    const roundTotal = board.players.reduce(
      (acc, p) => acc + BigInt(p.bet), BigInt(0)
    );
    const newPot = (BigInt(board.pot) + roundTotal).toString();

    // Rebuild side pots based on current bets
    const potDefs = buildPots(board.players);
    const sidePots = serialisePots(potDefs);

    return {
      ...board,
      pot:      newPot,
      side_pots: sidePots,
      current_bet: '0',
    };
  }

  private _resolveShowdown(board: PokerBoardState): PokerGameResult {
    const activePlayers = board.players.filter(p => !p.has_folded);

    // Evaluate each player's best hand
    const scores = new Map<string, number>();
    for (const p of activePlayers) {
      if (p.hole_cards && p.hole_cards.length > 0) {
        const result = evaluatePlayerHand(p.hole_cards, board.community_cards, board.rule_type);
        scores.set(p.player_id, handScore(result));
      }
    }

    // Build pots from cumulative committed chips (pot + current round bets)
    const allBets = board.players.map(p => ({
      ...p,
      // At showdown, pot is already collected; reconstruct full commitment for side-pot calc
      bet: p.bet,
    }));
    const potDefs = buildPots(allBets);

    // If pot is fully collected and side_pots are pre-built, use them
    const potsToUse = potDefs.length > 0 ? potDefs : [{
      amount: BigInt(board.pot),
      eligible_player_ids: activePlayers.map(p => p.player_id),
    }];

    const seatOrder = board.players.map(p => p.player_id);
    const winners   = computePayouts(potsToUse, scores, seatOrder);

    return { isGameOver: true, winners, reason: 'showdown' };
  }

  private _awardFoldWin(board: PokerBoardState): PokerGameResult {
    const winner = board.players.find(p => !p.has_folded);
    if (!winner) return { isGameOver: true, winners: [], reason: 'fold' };

    const totalPot = (
      BigInt(board.pot) +
      board.players.reduce((acc, p) => acc + BigInt(p.bet), BigInt(0))
    ).toString();

    return {
      isGameOver: true,
      winners:    [{ player_id: winner.player_id, amount: totalPot }],
      reason:     'fold',
    };
  }

  // Next seat that can still act (not folded, not all-in), wrapping around
  private _nextActiveSeat(players: PokerPlayerState[], fromSeat: number): number {
    const n = players.length;
    for (let offset = 1; offset <= n; offset++) {
      const seat = (fromSeat + offset) % n;
      const p    = players[seat];
      if (p && !p.has_folded && !p.is_all_in) return seat;
    }
    return -1; // all remaining players are all-in or only one left
  }

  private _cloneBoard(board: PokerBoardState): PokerBoardState {
    return {
      ...board,
      community_cards: [...board.community_cards],
      side_pots:       board.side_pots.map(sp => ({ ...sp, eligible_players: [...sp.eligible_players] })),
      players:         board.players.map(p => ({
        ...p,
        hole_cards: p.hole_cards ? [...p.hole_cards] : undefined,
      })),
      deck: board.deck ? [...board.deck] : undefined,
    };
  }
}
