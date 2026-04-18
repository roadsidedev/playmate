"use client";

import { useMemo } from "react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { SettlementButton } from "./SettlementButton";
import { RotateCcw } from "lucide-react";
import { PlayerColor } from "@playmate/shared-types";

const DEFEAT_LINES = [
  "Study the board. Come back stronger.",
  "Every champion has a loss story. This is yours.",
  "Took an L. Gained XP.",
  "They got lucky. (Results may vary.)",
  "One game closer to getting it right.",
  "The comeback starts now.",
];

const DRAW_LINES = [
  "Stakes returned to both players.",
  "A battle of equals. Well played.",
  "Neither blinked. Respect.",
];

const FREE_WIN_LINES = [
  "Free play win — now try it with stakes.",
  "Clean sweep.",
  "Dialed in.",
];

interface GameOverModalProps {
  winner: string | null;
  didIWin: boolean;
  prizeAmount: number;
  /** Internal backend UUID — forwarded to SettlementButton for the sign-result API call */
  backendGameId?: string | null;
  /** On-chain numeric game ID — forwarded to SettlementButton for the smart-contract call */
  contractGameId?: string | null;
  playerColor: PlayerColor | null;
  isFreePlay: boolean;
  onReplay: () => void;
  onLobby: () => void;
}

export function GameOverModal({
  winner,
  didIWin,
  prizeAmount,
  backendGameId,
  contractGameId,
  playerColor,
  isFreePlay,
  onReplay,
  onLobby,
}: GameOverModalProps) {
  const isDraw = winner === null;

  const defeatLine = useMemo(() => DEFEAT_LINES[Math.floor(Math.random() * DEFEAT_LINES.length)], []);
  const drawLine = useMemo(() => DRAW_LINES[Math.floor(Math.random() * DRAW_LINES.length)], []);
  const freeWinLine = useMemo(() => FREE_WIN_LINES[Math.floor(Math.random() * FREE_WIN_LINES.length)], []);

  const winnerInfo = isDraw
    ? {
        headline: "DRAW",
        subline: drawLine,
        bgClass: "bg-neo-platinum",
        headerBg: "bg-neo-black",
        headerText: "text-neo-white",
        accentClass: "border-neo-black",
      }
    : didIWin
    ? {
        headline: "VICTORY",
        subline: prizeAmount > 0 ? `+$${prizeAmount.toFixed(2)} USDC` : freeWinLine,
        bgClass: "bg-neo-white",
        headerBg: "bg-[var(--brown-primary)]",
        headerText: "text-white",
        accentClass: "border-[var(--brown-primary)]",
      }
    : {
        headline: "DEFEAT",
        subline: defeatLine,
        bgClass: "bg-neo-platinum",
        headerBg: "bg-neo-black",
        headerText: "text-neo-white",
        accentClass: "border-neo-black",
      };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
      <style>{`
        @keyframes modalSlideUp {
          from { transform: translateY(32px); opacity: 0; }
          to   { transform: translateY(0);   opacity: 1; }
        }
        .game-over-panel {
          animation: modalSlideUp 0.25s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>

      <div className={`game-over-panel w-full max-w-sm border-2 border-neo-black shadow-[6px_6px_0px_0px_var(--neo-black)] font-mono overflow-hidden ${winnerInfo.bgClass}`}>

        {/* Header strip */}
        <div className={`${winnerInfo.headerBg} ${winnerInfo.headerText} px-6 py-4 flex items-center justify-between`}>
          <span className="text-xs font-bold uppercase tracking-[0.2em] opacity-70">
            {isFreePlay ? "Free Play" : "Competitive"}
          </span>
          <span className="text-sm font-bold uppercase tracking-widest">
            {winnerInfo.headline}
          </span>
        </div>

        {/* Hero section */}
        <div className="px-6 py-6 text-center border-b-2 border-neo-black space-y-2">
          {didIWin && !isDraw && prizeAmount > 0 ? (
            <>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-neo-black/50">Prize</p>
              <p className="text-5xl font-bold text-neo-black tabular-nums leading-none">
                ${prizeAmount.toFixed(2)}
              </p>
              <p className="text-sm font-bold text-neo-black/60 uppercase tracking-wider">USDC</p>
            </>
          ) : (
            <p className="font-sans text-base font-bold text-neo-black leading-snug">
              {winnerInfo.subline}
            </p>
          )}
        </div>

        {/* Subline for win with prize */}
        {didIWin && !isDraw && prizeAmount > 0 && (
          <div className="px-6 py-3 border-b-2 border-neo-black">
            <p className="font-sans text-xs text-neo-black/60 text-center">
              Payout processed automatically — no gas fees on your end.
            </p>
          </div>
        )}

        {/* Settlement */}
        {!isFreePlay && backendGameId && contractGameId && (
          <div className="px-6 py-4 border-b-2 border-neo-black">
            <SettlementButton
              backendGameId={backendGameId}
              contractGameId={contractGameId}
              winner={
                isDraw
                  ? "draw"
                  : didIWin
                  ? playerColor === PlayerColor.RED
                    ? "host"
                    : "opponent"
                  : playerColor === PlayerColor.RED
                  ? "opponent"
                  : "host"
              }
              isWinner={didIWin}
              onSuccess={() => {}}
            />
          </div>
        )}

        {/* CTAs */}
        <div className="flex gap-0 border-t-2 border-neo-black">
          <BrutalistButton
            className="flex-1 border-0 border-r-2 border-neo-black rounded-none h-14 text-sm"
            onClick={onReplay}
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            {isFreePlay ? "RESTART" : "REMATCH"}
          </BrutalistButton>
          <BrutalistButton
            className="flex-1 border-0 rounded-none h-14 text-sm bg-neo-black text-neo-white hover:bg-neo-black/80"
            onClick={onLobby}
          >
            LOBBY
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
