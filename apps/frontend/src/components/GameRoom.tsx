"use client";

import { useState, useEffect } from "react";
import { CheckersBoard } from "./CheckersBoard";
import { BoardState, Move, PlayerColor, GameStatus, Game } from "@skillpot/shared-types";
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

    // Fetch initial game state via API
    const fetchGame = async () => {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/api/games/${gameId}`
        );
        if (!response.ok) throw new Error("Failed to fetch game");

        const gameData: Game = await response.json();
        setGame(gameData);
        setBoardState(gameData.board_state as BoardState);
        setCurrentTurn(gameData.current_turn as PlayerColor);
        setGameStatus(gameData.status as GameStatus);

        // Determine player color based on userId
        // Note: In real implementation, get userId from Farcaster auth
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

    // Join game room
    socket.emit("join_game", { game_id: gameId });

    // Game started
    socket.on("game_started", (game: Game) => {
      console.log("Game started:", game);
      setGame(game);
      setGameStatus(GameStatus.PLAYING);
    });

    // Move made by opponent
    socket.on("move_made", (moveData: any) => {
      console.log("Move made:", moveData);
      // Update board state from move data
      if (moveData.board_state_after) {
        setBoardState(moveData.board_state_after as BoardState);
      }
      // Toggle turn
      setCurrentTurn((prev) =>
        prev === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED
      );
    });

    // Invalid move
    socket.on("invalid_move", (reason: string) => {
      console.error("Invalid move:", reason);
      setError(`Invalid move: ${reason}`);
    });

    // Game ended
    socket.on("game_ended", (game: Game) => {
      console.log("Game ended:", game);
      setGameStatus(GameStatus.COMPLETED);
      setWinner(game.winner_id || null);
    });

    // Error handling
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

    // Send move to server
    socket.emit("make_move", {
      game_id: gameId,
      move,
    });

    // Optimistically update UI (will be reverted if invalid)
    // In production, you might want to wait for server confirmation
  };

  const isMyTurn = currentTurn === playerColor;

  // Loading state
  if (!game || !boardState || !playerColor) {
    return (
      <div className="max-w-6xl mx-auto bg-white rounded-xl sm:rounded-2xl shadow-xl p-6 sm:p-12 text-center">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-1/3 mx-auto"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2 mx-auto"></div>
        </div>
        <p className="mt-4 text-sm sm:text-base text-gray-600">Loading game...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-2 sm:px-4">
      {/* Error Display */}
      {error && (
        <div className="mb-3 sm:mb-4 bg-red-50 border border-red-200 rounded-lg p-3 sm:p-4 text-red-800 text-sm sm:text-base">
          {error}
        </div>
      )}

      {/* Connection Status */}
      {!isConnected && (
        <div className="mb-3 sm:mb-4 bg-yellow-50 border border-yellow-200 rounded-lg p-3 sm:p-4 text-yellow-800 text-sm sm:text-base">
          ⚠️ Connection lost. Reconnecting...
        </div>
      )}

      <div className="bg-white rounded-xl sm:rounded-2xl shadow-lg sm:shadow-xl overflow-hidden">
        {/* Game Info Header */}
        <div className="bg-gradient-to-r from-primary-600 to-primary-700 p-4 sm:p-6 text-white">
          <div className="flex justify-between items-center gap-2 sm:gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg sm:text-2xl font-bold truncate">Game in Progress</h2>
              <p className="text-xs sm:text-sm text-primary-100 truncate">Game ID: {gameId.slice(0, 8)}...</p>
            </div>
            <button
              onClick={onBack}
              className="bg-white text-primary-600 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-sm sm:text-base font-medium hover:bg-primary-50 transition-colors whitespace-nowrap"
            >
              Leave
            </button>
          </div>
        </div>

        {/* Game Board */}
        <div className="p-3 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            {/* Mobile: Top Info Bar - Hidden on Desktop */}
            <div className="lg:hidden grid grid-cols-2 gap-3">
              <div className="bg-gray-100 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Stake</p>
                <p className="text-sm sm:text-base font-semibold">
                  {(Number(game.stake) / 1_000_000).toFixed(2)} USDC
                </p>
              </div>
              <div className="bg-green-50 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Prize</p>
                <p className="text-sm sm:text-base font-semibold text-green-700">
                  {((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC
                </p>
              </div>
            </div>

            {/* Desktop: Left Panel - Opponent Info */}
            <div className="hidden lg:block space-y-4">
              <div className="bg-gray-100 rounded-lg p-4">
                <h3 className="font-semibold text-gray-700 mb-2">Opponent</h3>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-black rounded-full"></div>
                  <span className="text-sm text-gray-600">Black</span>
                </div>
                <p className="text-xs text-gray-500 mt-2">0xabcd...1234</p>
              </div>

              <div className="bg-gray-100 rounded-lg p-4">
                <h3 className="font-semibold text-gray-700 mb-2">Game Info</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Stake:</span>
                    <span className="font-medium">
                      {(Number(game.stake) / 1_000_000).toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Prize:</span>
                    <span className="font-medium text-green-600">
                      {((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Rule:</span>
                    <span className="font-medium">{game.rule_type}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Center - Board */}
            <div className="space-y-3 sm:space-y-4 lg:col-span-1">
              {/* Turn Indicator */}
              <div className="bg-gray-100 rounded-lg p-3 sm:p-4 text-center">
                <p className="text-xs sm:text-sm text-gray-600 mb-2">Current Turn</p>
                <div
                  className={`inline-flex items-center space-x-2 px-3 sm:px-4 py-2 rounded-lg text-sm sm:text-base ${
                    isMyTurn
                      ? "bg-green-100 text-green-800 font-semibold"
                      : "bg-gray-200 text-gray-600"
                  }`}
                >
                  <div
                    className={`w-3 h-3 rounded-full ${
                      currentTurn === PlayerColor.RED ? "bg-red-500" : "bg-black"
                    }`}
                  ></div>
                  <span className="font-medium">
                    {isMyTurn ? "Your Turn" : "Opponent's Turn"}
                  </span>
                </div>
              </div>

              {/* Board */}
              <div className="w-full">
                <CheckersBoard
                  boardState={boardState}
                  currentTurn={currentTurn || PlayerColor.RED}
                  playerColor={playerColor}
                  onMove={handleMove}
                  disabled={!isMyTurn || gameStatus !== GameStatus.PLAYING}
                />
              </div>
            </div>

            {/* Right Panel - Your Info (Hidden on Mobile, shown below board) */}
            <div className="hidden lg:block space-y-4">
              <div className="bg-primary-50 rounded-lg p-4 border-2 border-primary-200">
                <h3 className="font-semibold text-primary-800 mb-2">You</h3>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                  <span className="text-sm text-primary-700">Red</span>
                </div>
                <p className="text-xs text-primary-600 mt-2">0x1234...5678</p>
              </div>

              <div className="bg-gray-100 rounded-lg p-4">
                <h3 className="font-semibold text-gray-700 mb-2">Move History</h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  <p className="text-sm text-gray-500">No moves yet</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Game Over Modal */}
        {gameStatus === GameStatus.COMPLETED && (
          <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center">
            <div className="bg-white rounded-2xl p-8 max-w-md w-full">
              <h2 className="text-3xl font-bold text-center mb-4">
                {winner === (game.player1_id === (socket as any).userId ? game.player1_id : game.player2_id)
                  ? "You Won! 🎉"
                  : "You Lost 😢"}
              </h2>
              <p className="text-center text-gray-600 mb-6">
                {winner === (game.player1_id === (socket as any).userId ? game.player1_id : game.player2_id)
                  ? `Congratulations! You won ${((Number(game.stake) * 2 * 0.995) / 1_000_000).toFixed(2)} USDC`
                  : "Better luck next time!"}
              </p>
              <button
                onClick={onBack}
                className="w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
