"use client";

import { useState, useEffect } from "react";
import { RuleType, MatchmakingType } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "../lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";

interface LobbyProps {
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

const RULE_OPTIONS = [
  { value: RuleType.INTERNATIONAL, name: "International", flag: "🌍" },
  { value: RuleType.AMERICAN, name: "American", flag: "🇺🇸" },
  { value: RuleType.FRENCH, name: "French", flag: "🇫🇷" },
  { value: RuleType.BRAZILIAN, name: "Brazilian", flag: "🇧🇷" },
  { value: RuleType.TURKISH, name: "Turkish", flag: "🇹🇷" },
  { value: RuleType.RUSSIAN, name: "Russian", flag: "🇷🇺" },
];

const QUICK_STAKES = [5, 10, 25, 50];
const CUSTOM_STAKE = "custom";

export function Lobby({ onGameCreated, onGameJoined }: LobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const [ruleType, setRuleType] = useState<RuleType>(RuleType.INTERNATIONAL);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);

  // Check for invite code in URL on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const inviteParam = params.get("invite");
      if (inviteParam) {
        setInviteCode(inviteParam.toUpperCase());
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, []);

  // Listen for socket events
  useEffect(() => {
    if (!socket) return;

    socket.on("game_created", (game) => {
      console.log("Game created:", game);
      setIsCreating(false);

      if (game.matchmaking_type === "invite" && game.invite_code) {
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
      } else {
        onGameCreated(game.id);
      }
    });

    socket.on("game_matched", (game) => {
      console.log("Game matched:", game);
      setIsCreating(false);
      setIsJoining(false);
      onGameJoined(game.id);
    });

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
        <div className="glass rounded-xl p-4"
          style={{ borderColor: 'var(--warning)' }}>
          <div className="flex items-center gap-3">
            <div className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></div>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Connecting to server...
            </span>
          </div>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="glass rounded-xl p-4"
          style={{ borderColor: 'var(--error)' }}>
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {error}
            </span>
          </div>
        </div>
      )}

      {/* Invite Code Display */}
      {createdGame && createdGame.invite_code && (
        <div className="mb-6">
          <InviteCodeDisplay
            inviteCode={createdGame.invite_code}
            gameId={createdGame.id}
          />
        </div>
      )}

      {/* Main Grid - Create Game and Join with Code */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Game Section */}
        <div className="glass rounded-2xl p-6">
          <h2 className="text-2xl font-display font-bold mb-6"
            style={{ color: 'var(--text-primary)' }}>
            Create New Game
          </h2>

          <div className="space-y-5">
            {/* Game Rules */}
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}>
                Game Rules
              </label>
              <div className="relative">
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as RuleType)}
                  className="w-full px-4 py-3 rounded-xl font-medium focus:outline-none focus:ring-2 transition-all appearance-none cursor-pointer"
                  style={{
                    background: 'var(--card-bg)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--card-border)',
                  }}
                >
                  {RULE_OPTIONS.map((rule) => (
                    <option key={rule.value} value={rule.value} style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                      {rule.flag} {rule.name}
                    </option>
                  ))}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
                  <svg className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Stake Amount */}
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}>
                Stake Amount (USDC)
              </label>
              <div className="relative">
                <input
                  type="number"
                  value={stake}
                  onChange={(e) => {
                    setStake(e.target.value);
                    setIsCustomStake(true);
                  }}
                  min="1"
                  step="1"
                  className="w-full px-4 py-3 rounded-xl font-semibold text-lg focus:outline-none focus:ring-2 transition-all"
                  style={{
                    background: 'var(--card-bg)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--card-border)',
                  }}
                  placeholder="10"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium"
                  style={{ color: 'var(--text-muted)' }}>
                  USDC
                </span>
              </div>

              {/* Quick stake buttons */}
              <div className="grid grid-cols-5 gap-2 mt-3">
                {QUICK_STAKES.map((amount) => (
                  <button
                    key={amount}
                    onClick={() => {
                      setStake(amount.toString());
                      setIsCustomStake(false);
                    }}
                    className={`py-2 px-3 rounded-lg text-sm font-semibold transition-all ${
                      stake === amount.toString() && !isCustomStake ? 'ring-2 ring-white/50' : ''
                    }`}
                    style={{
                      background: stake === amount.toString() && !isCustomStake
                        ? 'var(--btn-primary-bg)'
                        : 'var(--card-bg)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--card-border)',
                    }}
                  >
                    {amount}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setIsCustomStake(true);
                    // Focus on the input field
                    const input = document.querySelector('input[type="number"]') as HTMLInputElement;
                    if (input) input.focus();
                  }}
                  className={`py-2 px-3 rounded-lg text-sm font-semibold transition-all ${
                    isCustomStake ? 'ring-2 ring-white/50' : ''
                  }`}
                  style={{
                    background: isCustomStake
                      ? 'var(--btn-primary-bg)'
                      : 'var(--card-bg)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--card-border)',
                  }}
                >
                  Custom
                </button>
              </div>
            </div>

            {/* Matchmaking Type */}
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}>
                Choose Opponent
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
                  className={`p-4 rounded-xl transition-all ${
                    matchmakingType === MatchmakingType.AUTO ? "ring-2 ring-white/50" : ""
                  }`}
                  style={{
                    background: matchmakingType === MatchmakingType.AUTO
                      ? 'var(--btn-primary-bg)'
                      : 'var(--card-bg)',
                    border: '1px solid var(--card-border)',
                  }}
                >
                  <div className="text-sm font-semibold mb-1"
                    style={{ color: 'var(--text-primary)' }}>
                    Anyone Can Join
                  </div>
                  <div className="text-xs"
                    style={{ color: 'var(--text-secondary)' }}>
                    Public matchmaking
                  </div>
                </button>

                <button
                  onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
                  className={`p-4 rounded-xl transition-all ${
                    matchmakingType === MatchmakingType.INVITE ? "ring-2 ring-white/50" : ""
                  }`}
                  style={{
                    background: matchmakingType === MatchmakingType.INVITE
                      ? 'var(--btn-primary-bg)'
                      : 'var(--card-bg)',
                    border: '1px solid var(--card-border)',
                  }}
                >
                  <div className="text-sm font-semibold mb-1"
                    style={{ color: 'var(--text-primary)' }}>
                    Invite a Friend
                  </div>
                  <div className="text-xs"
                    style={{ color: 'var(--text-secondary)' }}>
                    Share game code
                  </div>
                </button>
              </div>
            </div>

            {/* Create Button */}
            <button
              onClick={handleCreateGame}
              disabled={!isConnected || isCreating}
              className="btn-primary w-full py-4 rounded-xl text-base font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreating ? "Creating Game..." : "Connect Wallet to Start"}
            </button>
          </div>
        </div>

        {/* Join with Code Section */}
        <div className="glass rounded-2xl p-6">
          <h2 className="text-2xl font-display font-bold mb-6"
            style={{ color: 'var(--text-primary)' }}>
            Join with Code
          </h2>

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}>
                Enter Game Code
              </label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="ABCD1234"
                maxLength={8}
                className="w-full px-4 py-3 text-2xl font-mono font-bold text-center rounded-xl focus:outline-none focus:ring-2 transition-all uppercase tracking-wider"
                style={{
                  background: 'var(--card-bg)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--card-border)',
                }}
              />
              <div className="text-center mt-2">
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Example Code:
                </span>
                <span className="text-xs font-mono font-bold ml-2"
                  style={{ color: 'var(--text-accent)' }}>
                  ABCD1234
                </span>
              </div>
            </div>

            <button
              onClick={handleJoinWithCode}
              disabled={!isConnected || inviteCode.length !== 8 || isJoining}
              className="w-full py-4 rounded-xl text-base font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: 'var(--success)',
                color: 'white',
              }}
            >
              {isJoining ? "Joining..." : "Join Game"}
            </button>

            {/* Visual separator */}
            <div className="pt-8">
              <div className="glass rounded-xl p-4">
                <div className="text-center">
                  <p className="text-sm font-medium mb-2"
                    style={{ color: 'var(--text-primary)' }}>
                    How it works
                  </p>
                  <p className="text-xs"
                    style={{ color: 'var(--text-secondary)' }}>
                    Ask your friend to create a game with "Invite a Friend" option.
                    They'll receive a code to share with you.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
