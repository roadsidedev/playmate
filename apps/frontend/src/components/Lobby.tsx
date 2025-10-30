"use client";

import { useState, useEffect } from "react";
import { RuleType, MatchmakingType } from "@skillpot/shared-types";
import { useExistingSocket } from "../lib/useSocket";

interface LobbyProps {
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

export function Lobby({ onGameCreated, onGameJoined }: LobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const [ruleType, setRuleType] = useState<RuleType>(RuleType.AMERICAN);
  const [stake, setStake] = useState("10");
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string>("");

  // Listen for socket events
  useEffect(() => {
    if (!socket) return;

    // Game created - join game room and notify parent
    socket.on("game_created", (game) => {
      console.log("Game created:", game);
      setIsCreating(false);
      onGameCreated(game.id);
    });

    // Game matched - notify parent to start game
    socket.on("game_matched", (game) => {
      console.log("Game matched:", game);
      setIsCreating(false);
      setIsJoining(false);
      onGameJoined(game.id);
    });

    // Error handling
    socket.on("error", (error) => {
      console.error("Socket error:", error);
      setError(error.message || "An error occurred");
      setIsCreating(false);
      setIsJoining(false);
    });

    return () => {
      socket.off("game_created");
      socket.off("game_matched");
      socket.off("error");
    };
  }, [socket, onGameCreated, onGameJoined]);

  const handleCreateGame = async () => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }

    try {
      setError("");
      setIsCreating(true);

      // Convert stake to smallest unit (6 decimals for USDC)
      const stakeInSmallestUnit = (parseFloat(stake) * 1_000_000).toString();

      socket.emit("create_game", {
        rule_type: ruleType,
        stake: stakeInSmallestUnit,
        matchmaking_type: matchmakingType,
      });
    } catch (error) {
      console.error("Error creating game:", error);
      setError("Failed to create game");
      setIsCreating(false);
    }
  };

  const handleJoinWithCode = async () => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }

    try {
      setError("");
      setIsJoining(true);

      socket.emit("join_game", {
        invite_code: inviteCode,
      });
    } catch (error) {
      console.error("Error joining game:", error);
      setError("Failed to join game");
      setIsJoining(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4 sm:space-y-6 px-4 sm:px-6">
      {/* Connection Status */}
      {!isConnected && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 sm:p-4 text-yellow-800 text-sm sm:text-base">
          ⚠️ Connecting to server...
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 sm:p-4 text-red-800 text-sm sm:text-base">
          {error}
        </div>
      )}

      {/* Create Game Section */}
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-lg sm:shadow-xl p-4 sm:p-6">
        <h2 className="text-xl sm:text-2xl font-bold mb-4 sm:mb-6 text-gray-800">Create Game</h2>

        <div className="space-y-4 sm:space-y-5">
          {/* Rule Type Selection */}
          <div>
            <label className="block text-sm sm:text-base font-medium text-gray-700 mb-2">
              Rule Variant
            </label>
            <select
              value={ruleType}
              onChange={(e) => setRuleType(e.target.value as RuleType)}
              className="w-full px-3 sm:px-4 py-2.5 sm:py-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white"
            >
              <option value={RuleType.AMERICAN}>American Checkers</option>
              <option value={RuleType.INTERNATIONAL}>International Draughts</option>
              <option value={RuleType.FRENCH}>French Checkers</option>
              <option value={RuleType.BRAZILIAN}>Brazilian Checkers</option>
              <option value={RuleType.TURKISH}>Turkish Checkers</option>
              <option value={RuleType.RUSSIAN}>Russian Checkers</option>
            </select>
          </div>

          {/* Stake Amount */}
          <div>
            <label className="block text-sm sm:text-base font-medium text-gray-700 mb-2">
              Stake Amount (USDC)
            </label>
            <input
              type="number"
              value={stake}
              onChange={(e) => setStake(e.target.value)}
              min="1"
              step="1"
              className="w-full px-3 sm:px-4 py-2.5 sm:py-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder="10"
            />
          </div>

          {/* Matchmaking Type */}
          <div>
            <label className="block text-sm sm:text-base font-medium text-gray-700 mb-2">
              Matchmaking Type
            </label>
            <div className="grid grid-cols-2 gap-2 sm:gap-4">
              <button
                onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
                className={`py-2.5 sm:py-3 px-3 sm:px-4 rounded-lg font-medium text-sm sm:text-base transition-colors ${
                  matchmakingType === MatchmakingType.AUTO
                    ? "bg-primary-600 text-white shadow-md"
                    : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                }`}
              >
                Auto-Match
              </button>
              <button
                onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
                className={`py-2.5 sm:py-3 px-3 sm:px-4 rounded-lg font-medium text-sm sm:text-base transition-colors ${
                  matchmakingType === MatchmakingType.INVITE
                    ? "bg-primary-600 text-white shadow-md"
                    : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                }`}
              >
                Invite Friend
              </button>
            </div>
          </div>

          <button
            onClick={handleCreateGame}
            disabled={!isConnected || isCreating}
            className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3 sm:py-4 px-6 text-sm sm:text-base rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl"
          >
            {isCreating ? "Creating..." : `Create Game & Stake ${stake} USDC`}
          </button>
        </div>
      </div>

      {/* Join with Invite Code */}
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-lg sm:shadow-xl p-4 sm:p-6">
        <h2 className="text-xl sm:text-2xl font-bold mb-4 sm:mb-6 text-gray-800">
          Join with Invite Code
        </h2>

        <div className="space-y-4">
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="Enter 8-character code"
            maxLength={8}
            className="w-full px-3 sm:px-4 py-2.5 sm:py-3 text-sm sm:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent uppercase text-center sm:text-left font-mono tracking-wider"
          />

          <button
            onClick={handleJoinWithCode}
            disabled={!isConnected || inviteCode.length !== 8 || isJoining}
            className="w-full bg-green-600 hover:bg-green-700 active:bg-green-800 text-white font-semibold py-3 sm:py-4 px-6 text-sm sm:text-base rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl"
          >
            {isJoining ? "Joining..." : "Join Game"}
          </button>
        </div>
      </div>
    </div>
  );
}
