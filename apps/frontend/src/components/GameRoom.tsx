"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "wagmi";
import {
  BoardState,
  ChessBoardState,
  ChessMove,
  GameMode,
  GameStatus,
  MatchmakingType,
  Move,
  PlayerColor,
  RuleType,
} from "@playmate/shared-types";
import { GameEngine, getRuleConfig } from "@playmate/game-engine";
import { useChessEngine } from "@/hooks/useChessEngine";

import { CheckersBoard } from "./CheckersBoard";
import { ChessBoard } from "./ChessBoard";
import { ChatPanel } from "./ChatPanel";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";
import { AlertCircle, DoorOpen, Loader2, MessageCircle, Pause, Play, WifiOff, RotateCcw, Equal, Check, X } from "lucide-react";
import { useGameSocket } from "@/hooks/useGameSocket";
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
  // Checkers engine instance — recreated only when rule type changes
  const engineRef = useRef<GameEngine | null>(null);
  useEffect(() => {
    if (game?.rule_type && game.rule_type !== RuleType.CHESS_STANDARD) {
      engineRef.current = new GameEngine(getRuleConfig(game.rule_type));
    }
  }, [game?.rule_type]);

  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [showForfeitDialog, setShowForfeitDialog] = useState<boolean>(false);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const prevMessageCountRef = useRef<number>(0);

  const isChessGame = useMemo(() => game?.rule_type === RuleType.CHESS_STANDARD, [game?.rule_type]);

  // Handle newly created game from rematch/replay
  useEffect(() => {
    if (isNewGameCreated && onGameCreated) {
      onGameCreated(isNewGameCreated);
      setIsNewGameCreated(null);
    }
  }, [isNewGameCreated, onGameCreated, setIsNewGameCreated]);

  // Fetch initial game state if needed
  const fetchGame = useCallback(async () => {
    if (!gameId || isFetching || game) return;
    setIsFetching(true);
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
      const response = await fetch(`${baseUrl}/api/games/${gameId}`);
      if (response.ok) {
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
      <div className="min-h-screen flex items-center justify-center bg-neo-platinum px-4 font-mono">
        <div className="border-2 border-neo-black bg-neo-white px-6 py-8 text-center shadow-neo">
          <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4" />
          <p className="text-xl font-bold uppercase tracking-wider">Loading System...</p>
        </div>
      </div>
    );
  }

  const { isMyTurn, didIWin, prizeAmount, turnIndicatorText, effectiveColor, colorConfirmed } = gameData;

  return (
    <div className="min-h-screen bg-neo-platinum pb-20 font-mono">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3 px-2 py-4 md:gap-6 md:justify-center md:min-h-[calc(100vh-10rem)]">
        {error && (
          <div className="w-full max-w-2xl border-2 border-neo-black bg-[var(--error)] p-4 shadow-neo-sm font-mono">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-white flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white uppercase tracking-wider">Game Error</p>
                <p className="font-sans text-xs text-white/80 mt-0.5">{error}</p>
              </div>
              <button onClick={() => setError("")} className="text-white/70 hover:text-white transition-colors flex-shrink-0" aria-label="Dismiss error">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        {!isConnected && (
          <div className="w-full max-w-2xl border-2 border-neo-black bg-[var(--warning)] p-4 shadow-neo-sm font-mono">
            <div className="flex items-center gap-3">
              <WifiOff className="h-5 w-5 text-neo-black flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-neo-black uppercase tracking-wider">Connection Lost</p>
                <p className="font-sans text-xs text-neo-black/70 mt-0.5">Reconnecting automatically. Your stake is held securely on-chain.</p>
              </div>
            </div>
          </div>
        )}
        {game?.game_mode !== GameMode.FREE_PLAY && !opponentConnected && gameStatus === GameStatus.PLAYING && (
          <div className="w-full max-w-2xl border-2 border-neo-black bg-neo-platinum p-4 shadow-neo-sm font-mono">
            <div className="flex items-center gap-3">
              <WifiOff className="h-5 w-5 text-neo-black flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-bold text-neo-black uppercase tracking-wider">Opponent Disconnected</p>
                <p className="font-sans text-xs text-neo-black/70 mt-0.5">Waiting for them to reconnect. Your stake is held securely on-chain.</p>
              </div>
            </div>
          </div>
        )}

        {/* Top Header: Turn Indicator & Replay */}
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-3">
          <div className={cn("flex-1 min-w-[140px] border-2 border-neo-black px-4 py-2 text-center text-sm font-bold uppercase tracking-wider", gameStatus === GameStatus.PAUSED ? "bg-[var(--warning)]/30" : gameStatus === GameStatus.COMPLETED ? "bg-neo-white" : currentTurn === PlayerColor.RED ? "bg-[var(--piece-red-end)] text-white shadow-neo" : currentTurn === PlayerColor.BLACK ? "bg-[var(--piece-blue-end)] text-white shadow-neo" : "bg-neo-white")}>{turnIndicatorText}</div>

          {(game?.game_mode === GameMode.FREE_PLAY || gameStatus === GameStatus.COMPLETED) && (
            <BrutalistButton onClick={handleReplay} className="flex-1 min-w-[140px]">
              <RotateCcw className="h-5 w-5 mr-2" />
              REPLAY
            </BrutalistButton>
          )}
        </div>

        {/* Board */}
        <div className="relative border-4 border-neo-black bg-neo-white p-1 md:p-6 shadow-neo w-full max-w-[min(96vw,512px)] md:max-w-2xl">
          {isChessGame ? (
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

        {/* Bottom Controls: Pause, Exit, Chat */}
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-3">
          {gameStatus === GameStatus.PAUSED ? (
            <BrutalistButton onClick={() => emit("resume_game", { game_id: gameId })} className="flex-1 min-w-[140px] bg-[var(--success)]/20">
              <Play className="h-5 w-5 mr-2" />
              RESUME
            </BrutalistButton>
          ) : gameStatus === GameStatus.PLAYING ? (
            <BrutalistButton onClick={() => emit("pause_game", { game_id: gameId })} className="flex-1 min-w-[140px] bg-[var(--warning)]/20">
              <Pause className="h-5 w-5 mr-2" />
              PAUSE
            </BrutalistButton>
          ) : null}

          <BrutalistButton onClick={handleExitMatch} className="flex-1 min-w-[140px] bg-[var(--error)]/10">
            <DoorOpen className="h-5 w-5 mr-2" />
            EXIT
          </BrutalistButton>

          {/* Chat Toggle */}
          {game?.game_mode === GameMode.COMPETITIVE && address && !isChatOpen && (
            <BrutalistButton className="flex-1 min-w-[140px] bg-neo-white relative" onClick={() => { setIsChatOpen(true); setUnreadChatCount(0); }}>
              <MessageCircle className="h-5 w-5 mr-2" />
              <span className="text-sm font-bold">CHAT</span>
              {unreadChatCount > 0 && <span className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center border-2 border-neo-black bg-[var(--error)] text-xs font-bold text-white">{unreadChatCount}</span>}
            </BrutalistButton>
          )}
        </div>
      </div>

      {/* Modals */}
      {gameStatus === GameStatus.COMPLETED && <GameOverModal winner={winner} didIWin={didIWin} prizeAmount={prizeAmount} contractGameId={game?.contract_game_id} playerColor={effectiveColor} isFreePlay={game?.game_mode === GameMode.FREE_PLAY} onReplay={handleReplay} onLobby={handleExitMatch} />}
      {showForfeitDialog && <ForfeitDialog onCancel={() => setShowForfeitDialog(false)} onConfirm={() => { emit("forfeit_game", { game_id: gameId }); setShowForfeitDialog(false); }} />}
      <RematchDialog rematchRequestedBy={rematchRequestedBy} address={address} onDecline={() => { emit("decline_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onAccept={() => { emit("accept_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onCancel={() => { setRematchRequestedBy(null); handleExitMatch(); }} />

      {/* Chat */}
      {game?.game_mode === GameMode.COMPETITIVE && address && <ChatPanel gameId={gameId} currentUserId={address} isOpen={isChatOpen} onToggle={() => { setIsChatOpen(!isChatOpen); if (!isChatOpen) setUnreadChatCount(0); }} messages={chatMessages} onSendMessage={(m) => emit("chat_message", { game_id: gameId, message: m })} unreadCount={unreadChatCount} player1Id={game?.player1_id} player2Id={game?.player2_id ?? undefined} player1WalletAddress={game?.player1_wallet_address ?? undefined} player2WalletAddress={game?.player2_wallet_address ?? undefined} />}
    </div>
  );
}