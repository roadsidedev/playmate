"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "wagmi";
import {
  BoardState,
  ChessBoardState,
  PokerBoardState,
  ChessMove,
  GameMode,
  GameStatus,
  GameType,
  MatchmakingType,
  Move,
  PlayerColor,
  RuleType,
  getGameTypeFromRule,
} from "@playmate/shared-types";
import { GameEngine, getRuleConfig } from "@playmate/game-engine";
import { useChessEngine } from "@/hooks/useChessEngine";

import { CheckersBoard } from "./CheckersBoard";
import { ChessBoard } from "./ChessBoard";
import { PokerBoard } from "./PokerBoard";
import { ChatPanel } from "./ChatPanel";
import { DrawOfferDialog } from "./DrawOfferDialog";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";
import { AlertCircle, DoorOpen, Loader2, MessageCircle, Pause, Play, WifiOff, RotateCcw, Equal, X } from "lucide-react";
import { useGameSocket } from "@/hooks/useGameSocket";
import { useSessionStore } from "@/stores/sessionStore";
import { GameOverModal } from "./GameOverModal";
import { ForfeitDialog } from "./ForfeitDialog";
import { RematchDialog } from "./RematchDialog";

interface GameRoomProps {
  gameId: string;
  onBack: () => void;
  onGameCreated?: (gameId: string) => void;
  onCompetitiveGameStateChange?: (isActive: boolean) => void;
}

export function GameRoom({ gameId, onBack, onGameCreated, onCompetitiveGameStateChange }: GameRoomProps) {
  const { address } = useAccount();
  const {
    game, boardState, currentTurn, gameStatus, winner, error, setError,
    drawOfferedBy, opponentConnected, lastMove, activeCapturePosition,
    moveSequence,
    chatMessages, rematchRequestedBy, setRematchRequestedBy,
    isNewGameCreated, setIsNewGameCreated, emit, isConnected, applyGameSnapshot,
    applyOptimisticMove,
  } = useGameSocket(gameId);

  const { applyChessMove } = useChessEngine();
  const { recordGameResult } = useSessionStore();
  const recordedForGameRef = useRef<string | null>(null);

  // Checkers engine instance — recreated only when rule type changes (not used for chess/poker)
  const engineRef = useRef<GameEngine | null>(null);
  useEffect(() => {
    if (game?.rule_type) {
      const gt = getGameTypeFromRule(game.rule_type as RuleType);
      if (gt === GameType.CHECKERS) {
        engineRef.current = new GameEngine(getRuleConfig(game.rule_type));
      }
    }
  }, [game?.rule_type]);

  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [showForfeitDialog, setShowForfeitDialog] = useState<boolean>(false);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const prevMessageCountRef = useRef<number>(0);
  // True once any source (socket or previous HTTP fetch) has provided board state.
  // Prevents the HTTP fallback from overwriting a more recent socket-delivered state
  // mid-flight and reverting the player's first optimistic move.
  const boardStateReceivedRef = useRef(false);

  const gameType = useMemo(
    () => game?.rule_type ? getGameTypeFromRule(game.rule_type as RuleType) : GameType.CHECKERS,
    [game?.rule_type]
  );
  const isChessGame = gameType === GameType.CHESS;
  const isPokerGame = gameType === GameType.POKER;

  // Keep boardStateReceivedRef in sync with the live boardState so the async
  // fetchGame body can check it after its await without a stale closure.
  useEffect(() => {
    if (boardState) boardStateReceivedRef.current = true;
  }, [boardState]);

  // Handle newly created game from rematch/replay
  useEffect(() => {
    if (isNewGameCreated && onGameCreated) {
      onGameCreated(isNewGameCreated);
      setIsNewGameCreated(null);
    }
  }, [isNewGameCreated, onGameCreated, setIsNewGameCreated]);

  // Fetch initial game state if needed (HTTP fallback for slow sockets).
  // Guard against applying a stale HTTP response after the socket has already
  // delivered a more recent state — that race caused the first move to appear
  // to revert when the HTTP response arrived after game_started had fired.
  const fetchGame = useCallback(async () => {
    if (!gameId || isFetching || game) return;
    setIsFetching(true);
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
      const response = await fetch(`${baseUrl}/api/games/${gameId}`);
      if (response.ok && !boardStateReceivedRef.current) {
        const result = await response.json();
        applyGameSnapshot(result?.data ?? result);
      }
    } catch (err) {
      console.error("Error fetching game:", err);
    } finally {
      setIsFetching(false);
    }
  }, [gameId, isFetching, game, applyGameSnapshot]);

  useEffect(() => { fetchGame(); }, [fetchGame]);

  // If playerColor can't be resolved from the initial snapshot (wallet address missing),
  // re-fetch via HTTP after 2 s to pick up the updated game record.
  useEffect(() => {
    if (!game || gameStatus !== GameStatus.PLAYING || playerColor !== null || !address) return;
    const t = setTimeout(async () => {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
        const res = await fetch(`${baseUrl}/api/games/${gameId}`);
        if (res.ok) {
          const result = await res.json();
          applyGameSnapshot(result?.data ?? result);
        }
      } catch {
        // silent — next render cycle will retry via socket
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [game, gameStatus, playerColor, address, gameId, applyGameSnapshot]);

  // Determine player color
  useEffect(() => {
    if (!game) return;
    if (game.game_mode === GameMode.FREE_PLAY) {
      setPlayerColor(PlayerColor.RED);
      return;
    }
    if (!address) return;
    const normalizedAddress = address.toLowerCase();
    if (game.player1_wallet_address?.toLowerCase() === normalizedAddress) setPlayerColor(PlayerColor.RED);
    else if (game.player2_wallet_address?.toLowerCase() === normalizedAddress) setPlayerColor(PlayerColor.BLACK);
  }, [address, game]);

  // Record competitive result once per game for streak tracking
  useEffect(() => {
    if (gameStatus !== GameStatus.COMPLETED || gameId === recordedForGameRef.current || !game || !playerColor) return;
    recordedForGameRef.current = gameId;
    const isFreePlay = game.game_mode === GameMode.FREE_PLAY;
    const myId = playerColor === PlayerColor.RED ? game.player1_id : game.player2_id;
    const result = winner === null ? "draw" : winner === myId ? "win" : "loss";
    recordGameResult(result, isFreePlay);
  }, [gameStatus, gameId, game, playerColor, winner, recordGameResult]);

  // Increment unread badge when new messages arrive and chat is closed
  useEffect(() => {
    const newCount = chatMessages.length;
    if (newCount > prevMessageCountRef.current && !isChatOpen) {
      const latestMsg = chatMessages[newCount - 1];
      const currentPlayerId = playerColor === PlayerColor.RED ? game?.player1_id : game?.player2_id;
      if (latestMsg && latestMsg.sender_id !== currentPlayerId) {
        setUnreadChatCount(prev => prev + 1);
      }
    }
    prevMessageCountRef.current = newCount;
  }, [chatMessages, isChatOpen, playerColor, game]);

  // Reset pending move when turn changes
  useEffect(() => {
    if (currentTurn !== playerColor) setPendingMove(null);
  }, [currentTurn, playerColor]);

  // Notify parent of competitive game activity so browser navigation guards work
  useEffect(() => {
    if (!onCompetitiveGameStateChange || game?.game_mode !== GameMode.COMPETITIVE) return;
    const isActive = gameStatus === GameStatus.PLAYING || gameStatus === GameStatus.PAUSED;
    onCompetitiveGameStateChange(isActive);
    return () => {
      onCompetitiveGameStateChange(false);
    };
  }, [game?.game_mode, gameStatus, onCompetitiveGameStateChange]);

  const commitMove = useCallback((move: Move) => {
    if (pendingMove) return false;
    emit("make_move", { game_id: gameId, move });
    return true;
  }, [emit, gameId, pendingMove]);

  // Stable memoized handler — prevents inline arrow recreating on every render
  // and defeating React.memo on CheckersBoard / ChessBoard.
  const handleMoveSelected = useCallback((m: Move | null) => {
    if (!m) {
      setPendingMove(null);
      return;
    }

    // Full optimistic update: apply board change AND flip currentTurn immediately.
    // The turn indicator switches to "OPPONENT'S TURN" at 0ms latency while server
    // validation happens in parallel. Server's move_made overwrites with authoritative state.
    // On invalid_move the hook rolls back boardState, currentTurn, and activeCapturePosition.
    if (boardState && playerColor) {
      const flippedTurn = playerColor === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;

      if (isChessGame) {
        const newBoard = applyChessMove(boardState as ChessBoardState, m as ChessMove, playerColor);
        // Pass move as 3rd arg so lastMove is set at T=0ms — eliminates shadow replay
        applyOptimisticMove(newBoard, flippedTurn, m, null);
      } else if (engineRef.current) {
        // Use applyMoveWithContinuation so we know if the turn stays (continuation capture)
        const result = engineRef.current.applyMoveWithContinuation(
          boardState as BoardState, m, playerColor, activeCapturePosition
        );
        if (result.isValid && result.newBoard) {
          // If more captures are available, the player keeps their turn
          const nextTurn = result.capturesAvailable ? playerColor : flippedTurn;
          applyOptimisticMove(result.newBoard, nextTurn, m, result.capturePosition ?? null);
        }
      }
    }

    commitMove(m);
    setPendingMove(m);
  }, [commitMove, boardState, playerColor, isChessGame, applyChessMove,
      applyOptimisticMove, activeCapturePosition]);

  const handleReplay = useCallback(() => {
    if (game?.game_mode === GameMode.COMPETITIVE && gameStatus === GameStatus.COMPLETED) {
      emit("request_rematch", { game_id: gameId });
      setRematchRequestedBy(address || null);
    } else if (game?.game_mode === GameMode.FREE_PLAY) {
      emit("create_game", {
        rule_type: game.rule_type, stake: "0",
        matchmaking_type: MatchmakingType.AUTO, game_mode: GameMode.FREE_PLAY,
        ai_difficulty: game.ai_difficulty || undefined,
      });
    }
  }, [game, gameStatus, emit, gameId, address, setRematchRequestedBy]);

  const handleExitMatch = () => {
    if (
      game?.game_mode === GameMode.COMPETITIVE &&
      (gameStatus === GameStatus.PLAYING || gameStatus === GameStatus.PAUSED)
    ) {
      setShowForfeitDialog(true);
      return;
    }
    emit("leave_game", { game_id: gameId });
    onBack();
  };

  // Mobile fix: don't gate board rendering on playerColor — wagmi address loads slowly on mobile.
  // Derive gameData as soon as game + boardState are ready; default color to RED while address resolves.
  const gameData = useMemo(() => {
    if (!game || !boardState) return null;
    // True once the effect above has matched address → playerColor
    const colorConfirmed = playerColor !== null;
    const effectiveColor = playerColor ?? PlayerColor.RED;
    const isMyTurn = colorConfirmed && currentTurn === effectiveColor;
    const isFreePlay = game.game_mode === GameMode.FREE_PLAY;
    const isRedPlayer = effectiveColor === PlayerColor.RED;
    const didIWin = winner === (isRedPlayer ? game.player1_id : game.player2_id);
    const prizeAmount = (Number(game.stake) * 2 * 0.995) / 1_000_000 || 0;

    const turnIndicatorText = gameStatus === GameStatus.COMPLETED
      ? winner === null ? "MATCH DRAW" : didIWin ? "YOU WON" : "YOU LOST"
      : !colorConfirmed && !isFreePlay ? "LOADING PLAYER..."
      : isMyTurn ? `YOUR TURN (${isRedPlayer ? "Red" : "Blue"})`
      : isFreePlay && isRedPlayer && gameStatus === GameStatus.PLAYING ? "AI THINKING..." : "OPPONENT'S TURN";

    return { isMyTurn, didIWin, prizeAmount, turnIndicatorText, effectiveColor, colorConfirmed };
  }, [game, boardState, playerColor, currentTurn, winner, gameStatus]);

  if (!gameData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neo-platinum px-4 font-sans">
        <div className="bg-neo-white/60 p-12 text-center rounded-[2.5rem] shadow-continuous border border-neo-black-solid/5 backdrop-blur-md">
          <Loader2 className="h-12 w-12 animate-spin mx-auto mb-6 text-brand-brown" />
          <p className="text-xl font-black uppercase tracking-[0.2em] text-neo-black-solid/60">Initializing Game Engine...</p>
        </div>
      </div>
    );
  }

  const { isMyTurn, didIWin, prizeAmount, turnIndicatorText, effectiveColor, colorConfirmed } = gameData;

  return (
    <div className="min-h-screen bg-neo-platinum pb-24 font-sans">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-2 py-6 md:gap-8 md:justify-center md:min-h-[calc(100vh-12rem)]">
        {error && (
          <div className="w-full max-w-2xl bg-danger p-5 rounded-2xl shadow-lg border-none animate-in fade-in slide-in-from-top-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-white flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-black text-white uppercase tracking-[0.2em]">Game Error</p>
                <p className="text-sm text-white/90 mt-1">{error}</p>
              </div>
              <button onClick={() => setError("")} className="text-white/70 hover:text-white transition-colors flex-shrink-0" aria-label="Dismiss error">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        {!isConnected && (
          <div className="w-full max-w-2xl bg-warning p-5 rounded-2xl shadow-lg border-none animate-in fade-in slide-in-from-top-4">
            <div className="flex items-center gap-3">
              <WifiOff className="h-6 w-6 text-neo-black-solid flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-black text-neo-black-solid uppercase tracking-[0.2em]">Connection Lost</p>
                <p className="text-sm text-neo-black-solid/70 mt-1">Reconnecting automatically. Your stake is held securely on-chain.</p>
              </div>
            </div>
          </div>
        )}
        {game?.game_mode !== GameMode.FREE_PLAY && !opponentConnected && gameStatus === GameStatus.PLAYING && (
          <div className="w-full max-w-2xl bg-neo-white/40 backdrop-blur-sm p-5 rounded-2xl shadow-lg border border-neo-black-solid/5">
            <div className="flex items-center gap-3">
              <WifiOff className="h-5 w-5 text-neo-black flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-bold text-neo-black uppercase tracking-wider">Opponent Disconnected</p>
                <p className="font-sans text-xs text-neo-black/70 mt-0.5">Waiting for them to reconnect. Your stake is held securely on-chain.</p>
              </div>
            </div>
          </div>
        )}

        {/* Top Header: Turn Indicator + Draw Offer + Rematch/Replay */}
        <div className="flex w-full max-w-2xl items-center gap-2">
          {/* Turn indicator — shrinks to share space with action buttons */}
          <div
            className={cn(
              "flex-1 min-w-0 px-3 py-2 text-center text-xs font-black uppercase tracking-wide rounded-2xl shadow-soft border border-neo-black-solid/5 transition-all duration-500",
              gameStatus === GameStatus.PAUSED ? "bg-warning/20 text-neo-black-solid"
              : gameStatus === GameStatus.COMPLETED ? "bg-neo-white/80"
              : currentTurn !== null ? "text-white shadow-lg scale-105"
              : "bg-neo-white/60"
            )}
            style={
              gameStatus !== GameStatus.PAUSED && gameStatus !== GameStatus.COMPLETED && currentTurn !== null
                ? { backgroundColor: currentTurn === PlayerColor.RED ? "var(--piece-red-end)" : "var(--piece-blue-end)" }
                : undefined
            }
          >{turnIndicatorText}</div>

          {/* Draw offer — competitive + actively playing + no pending draw */}
          {game?.game_mode === GameMode.COMPETITIVE && gameStatus === GameStatus.PLAYING && !drawOfferedBy && colorConfirmed && (
            <BrutalistButton
              className="h-9 px-3 text-xs gap-1 flex-none"
              onClick={() => emit("offer_draw", { game_id: gameId })}
              title="Offer Draw"
              aria-label="Offer draw"
            >
              <Equal className="h-4 w-4" />
              <span>DRAW</span>
            </BrutalistButton>
          )}

          {/* Replay / Rematch */}
          {(game?.game_mode === GameMode.FREE_PLAY || gameStatus === GameStatus.COMPLETED) && (
            <BrutalistButton onClick={handleReplay} className="h-9 px-3 text-xs gap-1 flex-none">
              <RotateCcw className="h-4 w-4" />
              <span>{game?.game_mode === GameMode.FREE_PLAY ? "REPLAY" : "REMATCH"}</span>
            </BrutalistButton>
          )}
        </div>

        {/* Board */}
        <div className="relative bg-neo-white/60 backdrop-blur-xl p-2 md:p-8 rounded-[3rem] shadow-continuous w-full max-w-[min(96vw,512px)] md:max-w-2xl border border-neo-black-solid/5">
          {isPokerGame ? (
            <PokerBoard
              boardState={boardState as unknown as PokerBoardState}
              myPlayerId={playerColor === PlayerColor.RED ? (game?.player1_id ?? "") : (game?.player2_id ?? "")}
              disabled={gameStatus !== GameStatus.PLAYING}
              onAction={(action, amount) => emit("make_move", { game_id: gameId, move: { action, amount } as any })}
            />
          ) : isChessGame ? (
            <ChessBoard boardState={boardState as ChessBoardState} currentTurn={currentTurn!} playerColor={effectiveColor}
              disabled={gameStatus !== GameStatus.PLAYING || !isMyTurn || !!pendingMove || !colorConfirmed}
              pendingMove={pendingMove} lastMove={lastMove} moveSequence={moveSequence}
              onMoveSelected={handleMoveSelected as (m: import("@playmate/shared-types").ChessMove | null) => void} />
          ) : (
            <CheckersBoard boardState={boardState as BoardState} ruleType={game?.rule_type!} currentTurn={currentTurn!} playerColor={effectiveColor}
              disabled={gameStatus !== GameStatus.PLAYING || !isMyTurn || !!pendingMove || !colorConfirmed}
              pendingMove={pendingMove} lastMove={lastMove} activeCapturePosition={activeCapturePosition}
              moveSequence={moveSequence} onMoveSelected={handleMoveSelected} />
          )}
        </div>

        {/* Bottom Controls: Pause/Resume · Exit · Chat — all on one row, no wrapping */}
        <div className="flex w-full max-w-2xl items-center gap-2">
          {gameStatus === GameStatus.PAUSED ? (
            <BrutalistButton onClick={() => emit("resume_game", { game_id: gameId })} className="flex-1 h-12 text-sm bg-success/20 border-none shadow-soft">
              <Play className="h-5 w-5 mr-2" />
              RESUME
            </BrutalistButton>
          ) : gameStatus === GameStatus.PLAYING ? (
            <BrutalistButton onClick={() => emit("pause_game", { game_id: gameId })} className="flex-1 h-12 text-sm bg-warning/20 border-none shadow-soft">
              <Pause className="h-5 w-5 mr-2" />
              PAUSE
            </BrutalistButton>
          ) : null}

          <BrutalistButton onClick={handleExitMatch} className="flex-1 h-12 text-sm bg-danger/10 border-none shadow-soft">
            <DoorOpen className="h-5 w-5 mr-2" />
            EXIT
          </BrutalistButton>

          {/* Chat — icon-only square button, always fits alongside Pause + Exit */}
          {game?.game_mode === GameMode.COMPETITIVE && address && !isChatOpen && (
            <button
              className="relative h-12 w-12 flex-none rounded-2xl bg-neo-white/60 backdrop-blur-sm flex items-center justify-center shadow-soft border border-neo-black-solid/5 hover:bg-neo-white hover:-translate-y-1 hover:shadow-glow active:scale-95 transition-all duration-300"
              onClick={() => { setIsChatOpen(true); setUnreadChatCount(0); }}
              aria-label="Open chat"
              title="Chat"
            >
              <MessageCircle className="h-6 w-6" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-danger text-[10px] font-black text-white shadow-lg ring-2 ring-white">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Modals */}
      {gameStatus === GameStatus.COMPLETED && <GameOverModal winner={winner} didIWin={didIWin} prizeAmount={prizeAmount} backendGameId={gameId} contractGameId={game?.contract_game_id} playerColor={effectiveColor} isFreePlay={game?.game_mode === GameMode.FREE_PLAY} onReplay={handleReplay} onLobby={handleExitMatch} />}
      {showForfeitDialog && <ForfeitDialog onCancel={() => setShowForfeitDialog(false)} onConfirm={() => { emit("forfeit_game", { game_id: gameId }); setShowForfeitDialog(false); }} />}
      <RematchDialog rematchRequestedBy={rematchRequestedBy} address={address} onDecline={() => { emit("decline_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onAccept={() => { emit("accept_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onCancel={() => { setRematchRequestedBy(null); handleExitMatch(); }} />
      <DrawOfferDialog
        drawOfferedBy={drawOfferedBy}
        currentPlayerId={playerColor === PlayerColor.RED ? game?.player1_id : game?.player2_id}
        onOffer={() => emit("offer_draw", { game_id: gameId })}
        onAccept={() => emit("accept_draw", { game_id: gameId })}
        onDecline={() => emit("decline_draw", { game_id: gameId })}
      />

      {/* Chat */}
      {game?.game_mode === GameMode.COMPETITIVE && address && <ChatPanel gameId={gameId} currentUserId={address} isOpen={isChatOpen} onToggle={() => { setIsChatOpen(!isChatOpen); if (!isChatOpen) setUnreadChatCount(0); }} messages={chatMessages} onSendMessage={(m) => emit("chat_message", { game_id: gameId, message: m })} unreadCount={unreadChatCount} player1Id={game?.player1_id} player2Id={game?.player2_id ?? undefined} player1WalletAddress={game?.player1_wallet_address ?? undefined} player2WalletAddress={game?.player2_wallet_address ?? undefined} />}
    </div>
  );
}