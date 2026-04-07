"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount } from "wagmi";
import {
  BoardState,
  ChessBoardState,
  GameMode,
  GameStatus,
  MatchmakingType,
  Move,
  PlayerColor,
  RuleType,
  ChessMove,
} from "@playmate/shared-types";

import { CheckersBoard } from "./CheckersBoard";
import { ChessBoard } from "./ChessBoard";
import { MoveValidator, getRuleConfig } from "@playmate/game-engine";
import { ChessEngine } from "@playmate/chess-engine";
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
    chatMessages, rematchRequestedBy, setRematchRequestedBy,
    isNewGameCreated, setIsNewGameCreated, emit, isConnected, applyGameSnapshot,
    applyOptimisticMove,
  } = useGameSocket(gameId);

  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [showForfeitDialog, setShowForfeitDialog] = useState<boolean>(false);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [optimisticMessages, setOptimisticMessages] = useState<Array<{ id: string; sender_id: string; sender_name: string; message: string; timestamp: number }>>([]);

  const isChessGame = useMemo(() => game?.rule_type === RuleType.CHESS_STANDARD, [game?.rule_type]);

  // Local game engine instances for computing optimistic board state
  const checkersValidator = useMemo(() => {
    if (!game?.rule_type || game.rule_type === RuleType.CHESS_STANDARD) return null;
    return new MoveValidator(getRuleConfig(game.rule_type));
  }, [game?.rule_type]);

  const chessEngine = useMemo(() => {
    if (!isChessGame) return null;
    return new ChessEngine();
  }, [isChessGame]);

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

  // Reset pending move when turn changes
  useEffect(() => {
    if (currentTurn !== playerColor) setPendingMove(null);
  }, [currentTurn, playerColor]);

  const commitMove = useCallback((move: Move) => {
    if (pendingMove) return false;
    // Apply optimistic board update immediately so the UI feels instant
    if (playerColor && boardState && currentTurn) {
      const nextTurn = playerColor === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;
      if (isChessGame && chessEngine) {
        // Chess: don't apply optimistic for promotion moves (incomplete until piece chosen)
        const isPromotion = (move as any).promotion !== undefined;
        if (!isPromotion) {
          const result = chessEngine.applyMoveWithContinuation(boardState as ChessBoardState, move, playerColor);
          if (result.success) applyOptimisticMove(move, result.newBoardState, nextTurn);
        }
      } else if (!isChessGame && checkersValidator) {
        const nextBoard = checkersValidator.applyMove(boardState as BoardState, move, playerColor);
        if (nextBoard) applyOptimisticMove(move, nextBoard, nextTurn);
      }
    }
    emit("make_move", { game_id: gameId, move });
    return true;
  }, [emit, gameId, pendingMove, playerColor, boardState, currentTurn, isChessGame, chessEngine, checkersValidator, applyOptimisticMove]);

  const handleMoveSelected = useCallback((move: Move | null) => {
    if (move) {
      const committed = commitMove(move);
      if (committed) setPendingMove(move);
    } else {
      setPendingMove(null);
    }
  }, [commitMove]);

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

  const handleSendMessage = useCallback((message: string) => {
    // Add optimistic message immediately so it appears without waiting for server echo
    const optimistic = {
      id: `optimistic-${Date.now()}`,
      sender_id: address || "",
      sender_name: address ? `${address.slice(0, 6)}...` : "You",
      message,
      timestamp: Date.now(),
    };
    setOptimisticMessages(prev => [...prev, optimistic]);
    emit("chat_message", { game_id: gameId, message });
  }, [address, emit, gameId]);

  // Deduplicate optimistic messages when the server echo arrives
  const deduplicatedMessages = useCallback(() => {
    if (optimisticMessages.length === 0) return chatMessages;
    return [
      ...chatMessages,
      ...optimisticMessages.filter(opt =>
        !chatMessages.some(m =>
          m.sender_id === opt.sender_id &&
          m.message === opt.message &&
          Math.abs(m.timestamp - opt.timestamp) < 5000
        )
      ),
    ].sort((a, b) => a.timestamp - b.timestamp);
  }, [chatMessages, optimisticMessages]);

  // Prune optimistic messages that have been confirmed by the server
  useEffect(() => {
    if (optimisticMessages.length === 0) return;
    setOptimisticMessages(prev =>
      prev.filter(opt =>
        !chatMessages.some(m =>
          m.sender_id === opt.sender_id &&
          m.message === opt.message &&
          Math.abs(m.timestamp - opt.timestamp) < 5000
        )
      )
    );
  }, [chatMessages, optimisticMessages.length]);

  const handleExitMatch = () => {
    if (game?.game_mode === GameMode.COMPETITIVE && gameStatus === GameStatus.PLAYING) {
      setShowForfeitDialog(true);
      return;
    }
    emit("leave_game", { game_id: gameId });
    onBack();
  };

  const gameData = useMemo(() => {
    if (!game || !boardState || !playerColor) return null;
    const isMyTurn = currentTurn === playerColor;
    const isRedPlayer = playerColor === PlayerColor.RED;
    const didIWin = winner === (isRedPlayer ? game.player1_id : game.player2_id);
    const prizeAmount = (Number(game.stake) * 2 * 0.995) / 1_000_000 || 0;
    return { isMyTurn, didIWin, prizeAmount, isRedPlayer };
  }, [game, boardState, playerColor, currentTurn, winner]);

  const turnIndicatorText = useMemo(() => {
    if (!gameData || !game || !playerColor) return "";
    const { isMyTurn, didIWin, isRedPlayer } = gameData;
    const isFreePlay = game.game_mode === GameMode.FREE_PLAY;
    return gameStatus === GameStatus.COMPLETED
      ? winner === null ? "MATCH DRAW" : didIWin ? "YOU WON" : "YOU LOST"
      : isMyTurn ? `YOUR TURN (${isRedPlayer ? "Red" : "Blue"})`
      : isFreePlay && isRedPlayer && gameStatus === GameStatus.PLAYING ? "AI THINKING..." : "OPPONENT'S TURN";
  }, [gameData, game, playerColor, gameStatus, winner]);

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

  const { isMyTurn, didIWin, prizeAmount } = gameData;

  return (
    <div className="min-h-screen bg-neo-platinum pb-20 font-mono">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3 px-2 py-4 md:gap-6 md:justify-center md:min-h-[calc(100vh-10rem)]">
        {error && <div className="w-full max-w-2xl border-2 border-red-500 bg-red-100 dark:bg-red-900 px-4 py-3 text-sm font-bold text-red-700 dark:text-red-300 flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</div>}
        {!isConnected && <div className="w-full max-w-2xl border-2 border-yellow-500 bg-yellow-100 dark:bg-yellow-900 px-4 py-3 text-sm font-bold text-yellow-700 dark:text-yellow-300 flex items-center gap-2"><WifiOff className="h-4 w-4" />CONNECTION LOST - RECONNECTING...</div>}
        {game?.game_mode !== GameMode.FREE_PLAY && !opponentConnected && gameStatus === GameStatus.PLAYING && <div className="w-full max-w-2xl border-2 border-gray-500 bg-gray-100 dark:bg-gray-800 px-4 py-3 text-sm font-bold text-gray-700 dark:text-gray-300 flex items-center gap-2"><WifiOff className="h-4 w-4" />OPPONENT DISCONNECTED</div>}

        {/* Top Header: Turn Indicator & Replay */}
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-3">
          <div className={cn("flex-1 min-w-[140px] border-2 border-neo-black px-4 py-2 text-center text-sm font-bold uppercase tracking-wider", gameStatus === GameStatus.PAUSED ? "bg-yellow-100 dark:bg-yellow-700" : isMyTurn ? "bg-red-500 text-white shadow-neo" : "bg-neo-white")}>{turnIndicatorText}</div>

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
            <ChessBoard boardState={boardState as ChessBoardState} currentTurn={currentTurn!} playerColor={playerColor!}
              disabled={gameStatus !== GameStatus.PLAYING || !isMyTurn || !!pendingMove}
              pendingMove={pendingMove} lastMove={lastMove} onMoveSelected={handleMoveSelected} />
          ) : (
            <CheckersBoard boardState={boardState as BoardState} ruleType={game?.rule_type!} currentTurn={currentTurn!} playerColor={playerColor!}
              disabled={gameStatus !== GameStatus.PLAYING || !isMyTurn || !!pendingMove}
              pendingMove={pendingMove} lastMove={lastMove} activeCapturePosition={activeCapturePosition}
              onMoveSelected={handleMoveSelected} />
          )}
        </div>

        {/* Bottom Controls: Pause, Exit, Chat */}
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-3">
          {gameStatus === GameStatus.PAUSED ? (
            <BrutalistButton onClick={() => emit("resume_game", { game_id: gameId })} className="flex-1 min-w-[140px] bg-green-200 dark:bg-green-800 dark:border-green-500">
              <Play className="h-5 w-5 mr-2" />
              RESUME
            </BrutalistButton>
          ) : gameStatus === GameStatus.PLAYING ? (
            <BrutalistButton onClick={() => emit("pause_game", { game_id: gameId })} className="flex-1 min-w-[140px] bg-yellow-100 dark:bg-yellow-700 dark:border-yellow-500">
              <Pause className="h-5 w-5 mr-2" />
              PAUSE
            </BrutalistButton>
          ) : null}

          <BrutalistButton onClick={handleExitMatch} className="flex-1 min-w-[140px] bg-red-100 dark:bg-red-800 border-red-900 dark:border-red-500">
            <DoorOpen className="h-5 w-5 mr-2" />
            EXIT
          </BrutalistButton>

          {/* Chat Toggle */}
          {game?.game_mode === GameMode.COMPETITIVE && address && !isChatOpen && (
            <BrutalistButton className="flex-1 min-w-[140px] bg-neo-white relative" onClick={() => { setIsChatOpen(true); setUnreadChatCount(0); }}>
              <MessageCircle className="h-5 w-5 mr-2" />
              <span className="text-sm font-bold">CHAT</span>
              {unreadChatCount > 0 && <span className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center border-2 border-neo-black bg-red-500 text-xs font-bold text-white">{unreadChatCount}</span>}
            </BrutalistButton>
          )}
        </div>
      </div>

      {/* Modals */}
      {gameStatus === GameStatus.COMPLETED && <GameOverModal winner={winner} didIWin={didIWin} prizeAmount={prizeAmount} contractGameId={game?.contract_game_id} playerColor={playerColor} isFreePlay={game?.game_mode === GameMode.FREE_PLAY} onReplay={handleReplay} onLobby={handleExitMatch} />}
      {showForfeitDialog && <ForfeitDialog onCancel={() => setShowForfeitDialog(false)} onConfirm={() => { emit("forfeit_game", { game_id: gameId }); setShowForfeitDialog(false); }} />}
      <RematchDialog rematchRequestedBy={rematchRequestedBy} address={address} onDecline={() => { emit("decline_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onAccept={() => { emit("accept_rematch", { game_id: gameId }); setRematchRequestedBy(null); }} onCancel={() => { setRematchRequestedBy(null); handleExitMatch(); }} />

      {/* Chat */}
      {game?.game_mode === GameMode.COMPETITIVE && address && <ChatPanel gameId={gameId} currentUserId={address} isOpen={isChatOpen} onToggle={() => { setIsChatOpen(!isChatOpen); if (!isChatOpen) setUnreadChatCount(0); }} messages={deduplicatedMessages()} onSendMessage={handleSendMessage} unreadCount={unreadChatCount} />}
    </div>
  );
}