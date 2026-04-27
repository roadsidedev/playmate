"use client";

import { memo, useState, useMemo } from "react";
import {
  PokerBoardState,
  PokerAction,
  PokerPhase,
  PokerCard,
  PokerPlayerState,
} from "@playmate/shared-types";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";

interface PokerBoardProps {
  boardState: PokerBoardState | null;
  myPlayerId: string;
  disabled: boolean;
  onAction: (action: PokerAction, amount?: string) => void;
}

const SUIT_SYMBOLS: Record<string, string> = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};

const SUIT_COLORS: Record<string, string> = {
  hearts: "text-red-500",
  diamonds: "text-red-500",
  clubs: "text-gray-900",
  spades: "text-gray-900",
};

const PHASE_LABELS: Record<PokerPhase, string> = {
  [PokerPhase.WAITING]:   "WAITING",
  [PokerPhase.PRE_FLOP]:  "PRE-FLOP",
  [PokerPhase.FLOP]:      "FLOP",
  [PokerPhase.TURN]:      "TURN",
  [PokerPhase.RIVER]:     "RIVER",
  [PokerPhase.SHOWDOWN]:  "SHOWDOWN",
};

function CardFace({ card }: { card: PokerCard }) {
  const suit = SUIT_SYMBOLS[card.suit] ?? card.suit;
  const color = SUIT_COLORS[card.suit] ?? "text-gray-900";
  return (
    <div className="flex flex-col items-center justify-center w-10 h-14 bg-white border-2 border-gray-300 rounded-lg shadow-sm select-none">
      <span className={cn("text-sm font-bold leading-none", color)}>{card.rank}</span>
      <span className={cn("text-base leading-none", color)}>{suit}</span>
    </div>
  );
}

function CardBack() {
  return (
    <div className="w-10 h-14 bg-blue-700 border-2 border-gray-300 rounded-lg shadow-sm" />
  );
}

function PlayerSeat({
  player,
  isActive,
  isMe,
  atShowdown,
}: {
  player: PokerPlayerState;
  isActive: boolean;
  isMe: boolean;
  atShowdown: boolean;
}) {
  const showCards = isMe || atShowdown;
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition-all",
        isActive ? "border-yellow-400 bg-yellow-50" : "border-gray-200 bg-white/60",
        player.has_folded ? "opacity-40" : ""
      )}
    >
      <div className="text-xs font-bold truncate max-w-[80px]">
        {isMe ? "YOU" : player.player_id.slice(0, 6) + "…"}
      </div>
      <div className="flex gap-1">
        {player.hole_cards?.length
          ? player.hole_cards.map((c, i) =>
              showCards ? <CardFace key={i} card={c} /> : <CardBack key={i} />
            )
          : null}
      </div>
      <div className="text-[10px] text-gray-500">
        Stack: {(BigInt(player.stack ?? "0") / 1_000_000n).toString()} USDC
      </div>
      {BigInt(player.bet ?? "0") > 0n && (
        <div className="text-[10px] text-blue-600 font-semibold">
          Bet: {(BigInt(player.bet) / 1_000_000n).toString()}
        </div>
      )}
      {player.is_all_in && <div className="text-[9px] text-orange-500 font-bold">ALL-IN</div>}
      {player.has_folded && <div className="text-[9px] text-gray-400 font-bold">FOLDED</div>}
    </div>
  );
}

export const PokerBoard = memo(function PokerBoard({ boardState, myPlayerId, disabled, onAction }: PokerBoardProps) {
  const [raiseAmount, setRaiseAmount] = useState<string>("");

  const myIndex = useMemo(
    () => boardState?.players.findIndex(p => p.player_id === myPlayerId) ?? -1,
    [boardState, myPlayerId]
  );

  if (!boardState) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400 text-sm">
        Loading table…
      </div>
    );
  }

  const { phase, community_cards, pot, side_pots, players, active_seat, current_bet, big_blind } = boardState;
  const isMyTurn = active_seat >= 0 && players[active_seat]?.player_id === myPlayerId;
  const actionDisabled = disabled || !isMyTurn;
  const atShowdown = phase === PokerPhase.SHOWDOWN;

  const myPlayer = myIndex >= 0 ? players[myIndex] : null;
  const callAmount = myPlayer ? BigInt(current_bet) - BigInt(myPlayer.bet ?? "0") : 0n;
  const canCheck = callAmount === 0n;
  const canCall = callAmount > 0n;
  const totalPot = BigInt(pot) + players.reduce((acc, p) => acc + BigInt(p.bet ?? "0"), 0n);

  const minRaise = BigInt(current_bet) + BigInt(big_blind);

  return (
    <div className="flex flex-col gap-4">
      {/* Phase label */}
      <div className="text-center">
        <span className="inline-block px-4 py-1 rounded-full bg-gray-800 text-white text-xs font-bold tracking-widest">
          {PHASE_LABELS[phase] ?? phase.toUpperCase()}
        </span>
      </div>

      {/* Community cards */}
      <div className="flex justify-center gap-2 min-h-[60px]">
        {community_cards.map((c, i) => <CardFace key={i} card={c} />)}
        {Array.from({ length: 5 - community_cards.length }).map((_, i) => (
          <div key={i} className="w-10 h-14 rounded-lg border-2 border-dashed border-gray-200 bg-gray-50" />
        ))}
      </div>

      {/* Pot */}
      <div className="text-center text-sm font-semibold text-gray-700">
        Pot: {(totalPot / 1_000_000n).toString()} USDC
        {side_pots.length > 0 && (
          <span className="ml-2 text-[11px] text-gray-400">
            ({side_pots.length} side {side_pots.length === 1 ? "pot" : "pots"})
          </span>
        )}
      </div>

      {/* Player seats */}
      <div className="grid grid-cols-3 gap-2">
        {players.map((p, i) => (
          <PlayerSeat
            key={p.player_id}
            player={p}
            isActive={active_seat === i}
            isMe={p.player_id === myPlayerId}
            atShowdown={atShowdown}
          />
        ))}
      </div>

      {/* Action panel */}
      {!atShowdown && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2 justify-center">
            <BrutalistButton
              disabled={actionDisabled}
              className="flex-1 h-10 text-xs bg-red-100"
              onClick={() => onAction(PokerAction.FOLD)}
            >
              FOLD
            </BrutalistButton>

            {canCheck ? (
              <BrutalistButton
                disabled={actionDisabled}
                className="flex-1 h-10 text-xs bg-green-100"
                onClick={() => onAction(PokerAction.CHECK)}
              >
                CHECK
              </BrutalistButton>
            ) : (
              <BrutalistButton
                disabled={actionDisabled}
                className="flex-1 h-10 text-xs bg-blue-100"
                onClick={() => onAction(PokerAction.CALL)}
              >
                CALL {(callAmount / 1_000_000n).toString()}
              </BrutalistButton>
            )}

            <BrutalistButton
              disabled={actionDisabled || !raiseAmount}
              className="flex-1 h-10 text-xs bg-yellow-100"
              onClick={() => {
                const amt = raiseAmount ? (BigInt(raiseAmount) * 1_000_000n).toString() : undefined;
                onAction(PokerAction.RAISE, amt);
                setRaiseAmount("");
              }}
            >
              RAISE
            </BrutalistButton>

            <BrutalistButton
              disabled={actionDisabled}
              className="flex-1 h-10 text-xs bg-orange-100"
              onClick={() => onAction(PokerAction.ALL_IN)}
            >
              ALL-IN
            </BrutalistButton>
          </div>

          {/* Raise input */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={(Number(minRaise) / 1_000_000).toString()}
              step="1"
              placeholder={`Min raise: ${(minRaise / 1_000_000n).toString()} USDC`}
              value={raiseAmount}
              onChange={e => setRaiseAmount(e.target.value)}
              disabled={actionDisabled}
              className="flex-1 px-3 py-2 text-sm border-2 border-gray-300 rounded-lg focus:outline-none focus:border-yellow-400 disabled:opacity-40"
            />
            <span className="text-xs text-gray-500">USDC</span>
          </div>
        </div>
      )}
    </div>
  );
});
