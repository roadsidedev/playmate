"use client";

import { useState, useEffect } from "react";
import { CheckersBoard } from "./CheckersBoard";
import { BoardState, Move, PlayerColor, GameStatus, Game } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "../lib/useSocket";

interface GameRoomProps {
  gameId: string;
  onBack: () => void;
}

export function GameRoom({ gameId, onBack }: GameRoomProps) {
  const { socket, isConnected } = useExistingSocket();
  const [game, setGame] = useState<Game | null>(null);
  const [boardState, setBoardState] = useState<BoardState | null>(null);
  const [currentTurn, setCurrentTurn] = useState<PlayerColor | null>(null);
  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [gameStatus, setGameStatus] = useState<GameStatus>(GameStatus.WAITING);
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string>("");

  // Fetch game state on mount
  useEffect(() => {
    if (!socket || !isConnected) return;

    const fetchGame = async () => {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/api/games/${gameId}`
        );
        if (!response.ok) throw new Error("Failed to fetch game");

        const result = await response.json();
        const gameData: Game = result.data || result; // Handle both formats
        setGame(gameData);
        setBoardState(gameData.board_state as BoardState);
        setCurrentTurn(gameData.current_turn as PlayerColor);
        setGameStatus(gameData.status as GameStatus);

        const userId = (socket as any).userId;
        if (gameData.player1_id === userId) {
          setPlayerColor(PlayerColor.RED);
        } else if (gameData.player2_id === userId) {
          setPlayerColor(PlayerColor.BLACK);
        }
      } catch (error) {
        console.error("Error fetching game:", error);
        setError("Failed to load game");
      }
    };

    fetchGame();
  }, [gameId, socket, isConnected]);

  // Listen for socket events
  useEffect(() => {
    if (!socket) return;

    socket.emit("join_game", { game_id: gameId });

    socket.on("game_started", (game: Game) => {
      console.log("Game started:", game);
      setGame(game);
      setGameStatus(GameStatus.PLAYING);
    });

    socket.on("move_made", (moveData: any) => {
      console.log("Move made:", moveData);
      if (moveData.board_state_after) {
        setBoardState(moveData.board_state_after as BoardState);
      }
      setCurrentTurn((prev) =>
        prev === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED
      );
    });

    socket.on("invalid_move", (reason: string) => {
      console.error("Invalid move:", reason);
      setError(`Invalid move: ${reason}`);
    });

    socket.on("game_ended", (game: Game) => {
      console.log("Game ended:", game);
      setGameStatus(GameStatus.COMPLETED);
      setWinner(game.winner_id || null);
    });

    socket.on("error", (error) => {
      console.error("Socket error:", error);
      setError(error.message || "An error occurred");
    });

    return () => {
      socket.emit("leave_game", { game_id: gameId });
      socket.off("game_started");
      socket.off("move_made");
      socket.off("invalid_move");
      socket.off("game_ended");
      socket.off("error");
    };
  }, [socket, gameId]);

  const handleMove = (move: Move) => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }

    socket.emit("make_move", {
      game_id: gameId,
      move,
    });
  };

  const isMyTurn = currentTurn === playerColor;

  // Loading state
  if (!game || !boardState || !playerColor) {
    return (
      <div className="min-h-screen bg-animated-gradient flex items-center justify-center p-4">
        <div className="glass-card rounded-3xl p-12 text-center max-w-md">
          <div className="text-6xl mb-4 animate-bounce-slow">🎮</div>
          <div className="space-y-3">
            <div className="h-6 bg-white bg-opacity-20 rounded-full w-2/3 mx-auto animate-pulse"></div>
            <div className="h-4 bg-white bg-opacity-20 rounded-full w-1/2 mx-auto animate-pulse"></div>
          </div>
          <p className="mt-6 text-white font-heading text-lg">Loading game...</p>
        </div>
      </div>
    );
  }

  const didIWin = winner === (playerColor === PlayerColor.RED ? game.player1_id : game.player2_id);

  return (
    <div className="min-h-screen bg-animated-gradient p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Error Display */}
        {error && (
          <div className="mb-4 glass-card border-2 border-red-300 rounded-2xl p-4 animate-pulse">
            <div className="flex items-center gap-3">
              <span className="text-3xl">❌</span>
              <span className="font-heading font-semibold text-red-800">{error}</span>
            </div>
          </div>
        )}

        {/* Connection Status */}
        {!isConnected && (
          <div className="mb-4 glass-card border-2 border-yellow-300 rounded-2xl p-4 animate-pulse">
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-spin-slow">⚠️</span>
              <span className="font-heading font-semibold text-yellow-800">Connection lost. Reconnecting...</span>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="glass-card rounded-3xl p-6 mb-6">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-display text-white mb-1 flex items-center gap-3">
                <span className="text-4xl animate-bounce-slow">⚔️</span>
                <span>Battle in Progress</span>
              </h1>
              <p className="text-purple-200 font-heading">
                Prize Pool: {((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC 💰
              </p>
            </div>
            <button
              onClick={onBack}
              className="px-6 py-3 rounded-xl bg-white bg-opacity-20 hover:bg-opacity-30 text-white font-heading font-semibold transition-all transform hover:scale-105 backdrop-blur-sm"
            >
              Leave
            </button>
          </div>
        </div>

        {/* 3-Panel Layout */}
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Panel - Opponent (3 cols) */}
          <div className="lg:col-span-3 space-y-4">
            {/* Opponent Card */}
            <div className="glass-card rounded-3xl p-6 border-2 border-white border-opacity-20">
              <div className="text-center">
                <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-gradient-to-br from-gray-600 to-black shadow-2xl border-4 border-white animate-float"></div>
                <h3 className="font-heading text-lg font-bold text-white mb-1">
                  Opponent
                </h3>
                <p className="text-sm text-purple-200 font-mono mb-4">
                  {game.player2_id?.slice(0, 6)}...{game.player2_id?.slice(-4)}
                </p>
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black bg-opacity-30 border border-white border-opacity-20">
                  <div className="w-4 h-4 bg-gradient-to-br from-gray-600 to-black rounded-full shadow-lg"></div>
                  <span className="text-white font-heading text-sm font-semibold">Black</span>
                </div>
              </div>
            </div>

            {/* Game Stats */}
            <div className="glass-card rounded-3xl p-6">
              <h4 className="font-heading font-bold text-white mb-4 flex items-center gap-2">
                <span className="text-xl">📊</span>
                <span>Game Info</span>
              </h4>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center p-3 rounded-xl bg-white bg-opacity-10">
                  <span className="text-purple-200 font-heading">💰 Stake</span>
                  <span className="font-heading font-bold text-white">
                    {(Number(game.stake) / 1_000_000).toFixed(2)} USDC
                  </span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-gradient-to-r from-green-400 to-emerald-500 bg-opacity-20">
                  <span className="text-green-200 font-heading">🏆 Prize</span>
                  <span className="font-heading font-bold text-green-300">
                    {((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC
                  </span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl bg-white bg-opacity-10">
                  <span className="text-purple-200 font-heading">🎯 Rules</span>
                  <span className="font-heading font-semibold text-white capitalize">
                    {game.rule_type}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Center Panel - Game Board (6 cols) */}
          <div className="lg:col-span-6 space-y-4">
            {/* Turn Indicator */}
            <div className="glass-card rounded-3xl p-5 text-center">
              <div className={`inline-flex items-center gap-4 px-8 py-4 rounded-2xl transition-all duration-500 transform ${
                isMyTurn
                  ? 'bg-gradient-to-r from-green-400 to-emerald-500 scale-105 shadow-2xl'
                  : 'bg-white bg-opacity-20'
              }`}>
                <div className={`w-5 h-5 rounded-full ${
                  currentTurn === PlayerColor.RED
                    ? 'bg-gradient-to-br from-red-400 to-pink-500'
                    : 'bg-gradient-to-br from-gray-600 to-black'
                } animate-pulse shadow-lg`}></div>
                <span className="font-heading font-bold text-white text-xl">
                  {isMyTurn ? '✨ Your Turn!' : '⏳ Opponent Thinking...'}
                </span>
              </div>
            </div>

            {/* Board with enhanced visual */}
            <div className="glass-card rounded-3xl p-6 shadow-2xl">
              <div className="relative">
                {/* Board background glow */}
                <div className="absolute inset-0 bg-gradient-to-br from-game-purple-500 to-game-pink-500 rounded-2xl blur-2xl opacity-20 animate-pulse"></div>

                {/* Actual board */}
                <div className="relative">
                  <CheckersBoard
                    boardState={boardState}
                    currentTurn={currentTurn}
                    playerColor={playerColor}
                    onMove={handleMove}
                    disabled={!isMyTurn || gameStatus !== GameStatus.PLAYING}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel - Player Info (3 cols) */}
          <div className="lg:col-span-3 space-y-4">
            {/* Your Card - Highlighted */}
            <div className="relative overflow-hidden glass-card rounded-3xl p-6 border-2 border-game-purple-400">
              {/* Spotlight effect */}
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-40 h-40 bg-game-purple-400 rounded-full blur-3xl opacity-30 animate-pulse"></div>

              <div className="relative text-center">
                <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-gradient-to-br from-red-400 to-pink-500 shadow-2xl border-4 border-white animate-float" style={{ animationDelay: '0.5s' }}></div>
                <h3 className="font-heading text-lg font-bold text-white mb-1">
                  You
                </h3>
                <p className="text-sm text-purple-200 font-mono mb-4">
                  {game.player1_id?.slice(0, 6)}...{game.player1_id?.slice(-4)}
                </p>
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white bg-opacity-20 border border-white border-opacity-30">
                  <div className="w-4 h-4 bg-gradient-to-br from-red-400 to-pink-500 rounded-full shadow-lg animate-pulse"></div>
                  <span className="text-white font-heading text-sm font-semibold">Red</span>
                </div>
              </div>
            </div>

            {/* Move History */}
            <div className="glass-card rounded-3xl p-6 max-h-96 flex flex-col">
              <h4 className="font-heading font-bold text-white mb-4 flex items-center gap-2">
                <span className="text-xl">📜</span>
                <span>Move History</span>
              </h4>
              <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar">
                <div className="text-center py-8">
                  <span className="text-4xl mb-2 block opacity-50">⚡</span>
                  <p className="text-sm text-purple-200 font-heading">No moves yet</p>
                  <p className="text-xs text-purple-300 mt-1">Make your first move!</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Game Over Modal */}
        {gameStatus === GameStatus.COMPLETED && (
          <div className="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className={`relative bg-gradient-to-br ${
              didIWin
                ? 'from-green-400 to-emerald-500'
                : 'from-gray-400 to-gray-600'
            } rounded-3xl p-8 max-w-md w-full shadow-2xl transform transition-all`}>
              {/* Decorative elements */}
              {didIWin && (
                <>
                  <div className="absolute top-4 left-4 text-4xl animate-bounce-slow">🎉</div>
                  <div className="absolute top-4 right-4 text-4xl animate-bounce-slow" style={{ animationDelay: '0.2s' }}>🎊</div>
                  <div className="absolute bottom-4 left-8 text-3xl animate-float">✨</div>
                  <div className="absolute bottom-4 right-8 text-3xl animate-float" style={{ animationDelay: '0.3s' }}>💫</div>
                </>
              )}

              <div className="relative z-10 text-center">
                <div className="text-8xl mb-4 animate-bounce-slow">
                  {didIWin ? '🏆' : '😢'}
                </div>
                <h2 className="text-4xl font-display text-white mb-4">
                  {didIWin ? "Victory!" : "Defeat"}
                </h2>
                <p className="text-white text-lg font-heading mb-6 bg-black bg-opacity-20 rounded-2xl p-4">
                  {didIWin
                    ? `Congratulations! You won ${((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC! 💰`
                    : "Better luck next time, champion!"}
                </p>
                <button
                  onClick={onBack}
                  className="btn-playful w-full py-4 rounded-2xl bg-white text-gray-800 font-heading text-xl font-bold shadow-xl hover:shadow-2xl transition-all"
                >
                  Back to Lobby
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
