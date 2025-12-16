"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { MatchmakingType, RuleType } from "@onchain-checkers/shared-types";

import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Crown, Users, UserPlus, Loader2 } from "lucide-react";

interface ChessLobbyProps {
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

const QUICK_STAKES = [5, 10, 25, 50];

const SOLID_SELECTED_BUTTON_CLASSES =
  "border-transparent bg-gradient-to-br from-amber-500 to-orange-600 text-white !shadow-md shadow-amber-500/30 hover:from-amber-600 hover:to-orange-700 hover:!shadow-lg hover:shadow-amber-500/40 focus-visible:ring-amber-500";

export function ChessLobby({ onGameCreated, onGameJoined }: ChessLobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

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

  useEffect(() => {
    if (matchmakingType !== MatchmakingType.INVITE && createdGame) {
      setCreatedGame(null);
    }
  }, [matchmakingType, createdGame]);

  // Update socket ref when socket changes
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      if (game.matchmaking_type === "invite" && game.invite_code) {
        setIsCreating(false);
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
      }
    };

    const handleGameMatched = (game: any) => {
      setIsCreating(false);
      setIsJoining(false);
      onGameJoined(game.id);
    };

    const handleSocketError = (socketError: any) => {
      setError(socketError.message || "An error occurred");
      setIsCreating(false);
      setIsJoining(false);
    };

    currentSocket.on("game_created", handleGameCreated);
    currentSocket.on("game_matched", handleGameMatched);
    currentSocket.on("error", handleSocketError);

    return () => {
      currentSocket.off("game_created", handleGameCreated);
      currentSocket.off("game_matched", handleGameMatched);
      currentSocket.off("error", handleSocketError);
    };
  }, [isConnected, onGameCreated, onGameJoined]);

  const handleCreateGame = useCallback(() => {
    if (!socket) {
      setError("Connection not initialized. Please refresh the page.");
      return;
    }

    if (!isConnected) {
      setError("Connecting to server... Please wait a moment and try again.");
      return;
    }

    try {
      setError("");
      setIsCreating(true);

      const normalizedStake = Math.max(parseFloat(stake) || 0, 1);
      const stakeInSmallestUnit = (normalizedStake * 1_000_000).toString();

      console.log("♟️ Creating chess game with params:", {
        rule_type: RuleType.CHESS_STANDARD,
        stake: stakeInSmallestUnit,
        matchmaking_type: matchmakingType,
      });

      socket.emit("create_game", {
        rule_type: RuleType.CHESS_STANDARD,
        stake: stakeInSmallestUnit,
        matchmaking_type: matchmakingType,
      });

      const timeoutId = setTimeout(() => {
        setIsCreating(false);
        setError("Server took too long to respond. Please try again.");
      }, 10000);

      socket.once("game_created", () => clearTimeout(timeoutId));
      socket.once("error", () => clearTimeout(timeoutId));
    } catch (err) {
      console.error("Error creating chess game", err);
      setError("Failed to create game. Please try again.");
      setIsCreating(false);
    }
  }, [socket, isConnected, stake, matchmakingType]);

  const handleJoinWithCode = useCallback(() => {
    if (!socket) {
      setError("Connection not initialized. Please refresh the page.");
      return;
    }

    if (!isConnected) {
      setError("Connecting to server... Please wait a moment and try again.");
      return;
    }

    if (inviteCode.length !== 8) {
      setError("Invite code must be 8 characters");
      return;
    }

    try {
      setError("");
      setIsJoining(true);

      console.log("♟️ Joining chess game with invite code:", inviteCode);

      socket.emit("join_game", {
        invite_code: inviteCode,
      });

      const timeoutId = setTimeout(() => {
        setIsJoining(false);
        setError("Server took too long to respond. Please try again.");
      }, 10000);

      socket.once("game_matched", () => clearTimeout(timeoutId));
      socket.once("error", () => clearTimeout(timeoutId));
    } catch (err) {
      console.error("Error joining chess game", err);
      setError("Failed to join game. Please try again.");
      setIsJoining(false);
    }
  }, [socket, isConnected, inviteCode]);

  return (
    <div className="space-y-4">
      {error && (
        <Card className="border border-[var(--error)]/60">
          <CardContent className="flex items-center gap-3 py-3 text-sm font-medium text-white">
            <span className="flex h-2 w-2 rounded-full bg-red-400 animate-pulse" />
            {error}
          </CardContent>
        </Card>
      )}

      {/* Unified Match Configuration Card */}
      <Card className="glass-enhanced border-0 shadow-2xl shadow-black/10">
        <CardHeader className="pb-4 pt-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 shadow-md">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <CardTitle className="text-base">Match Configuration</CardTitle>
              <CardDescription className="text-xs">Standard Chess • FIDE Rules</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-0">
          
          {/* Stakes - Poker Chip Style */}
          <div className="space-y-3">
            <label className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
              Stake (USDC)
            </label>
            <div className="grid grid-cols-4 gap-3">
              {QUICK_STAKES.map((amount) => {
                const isSelected = !isCustomStake && parseFloat(stake) === amount;
                return (
                  <Button
                    key={amount}
                    type="button"
                    variant="glass-circle"
                    size="icon"
                    onClick={() => {
                      setStake(amount.toString());
                      setIsCustomStake(false);
                    }}
                    className={cn(
                      "h-[85px] w-[85px] rounded-full text-sm font-semibold",
                      isSelected
                        ? "glass-circle-selected-amber text-white scale-110 shadow-[0_8px_25px_rgba(245,158,11,0.5)]"
                        : "glass-circle text-[color:var(--text-primary)] border border-white/20"
                    )}
                  >
                    <span className="drop-shadow-sm text-base font-bold">${amount}</span>
                  </Button>
                );
              })}
            </div>

            {/* Custom Stake Input */}
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)] text-sm font-semibold">
                $
              </span>
              <Input
                type="number"
                value={isCustomStake ? stake : ""}
                onChange={(e) => {
                  setStake(e.target.value);
                  setIsCustomStake(true);
                }}
                placeholder="Custom amount"
                min="1"
                step="1"
                className="pl-6 h-10 text-sm font-semibold"
              />
            </div>
          </div>

          {/* Matchmaking Tabs */}
          <div className="space-y-3">
            <label className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
              Matchmaking
            </label>
            <div className="flex gap-2 bg-[color:var(--surface-muted)]/40 p-1.5 rounded-lg">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
                className={cn(
                  "h-auto flex-1 gap-1.5 rounded-md px-3 py-2.5 text-sm font-semibold transition-all duration-200 hover:bg-transparent",
                  matchmakingType === MatchmakingType.AUTO
                    ? "bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/30 focus-visible:ring-amber-500 focus-visible:ring-offset-[color:var(--surface-base)]"
                    : "text-[color:var(--text-secondary)] hover:text-[color:var(--text-primary)] focus-visible:ring-amber-400/50 focus-visible:ring-offset-[color:var(--surface-base)]"
                )}
              >
                <Users className="h-4 w-4" />
                <span>Auto</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
                className={cn(
                  "h-auto flex-1 gap-1.5 rounded-md px-3 py-2.5 text-sm font-semibold transition-all duration-200 hover:bg-transparent",
                  matchmakingType === MatchmakingType.INVITE
                    ? "bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/30 focus-visible:ring-amber-500 focus-visible:ring-offset-[color:var(--surface-base)]"
                    : "text-[color:var(--text-secondary)] hover:text-[color:var(--text-primary)] focus-visible:ring-amber-400/50 focus-visible:ring-offset-[color:var(--surface-base)]"
                )}
              >
                <UserPlus className="h-4 w-4" />
                <span>Invite</span>
              </Button>
            </div>
          </div>

          {/* Conditional Sections Based on Matchmaking Type */}
          {matchmakingType === MatchmakingType.INVITE && (
            <div className="space-y-3 pt-2 border-t border-[color:var(--border)]/30">
              <label className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
                Share Your Invite Code
              </label>
              {!createdGame ? (
                <Button
                  onClick={handleCreateGame}
                  disabled={isCreating || !isConnected}
                  size="lg"
                  className={cn("w-full font-bold", SOLID_SELECTED_BUTTON_CLASSES)}
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Invite"
                  )}
                </Button>
              ) : (
                <InviteCodeDisplay inviteCode={createdGame.invite_code!} />
              )}
            </div>
          )}

          {/* Auto Matchmaking - Find Match Button */}
          {matchmakingType === MatchmakingType.AUTO && (
            <Button
              onClick={handleCreateGame}
              disabled={isCreating || !isConnected}
              size="lg"
              className={cn("w-full font-bold mt-2", SOLID_SELECTED_BUTTON_CLASSES)}
            >
              {isCreating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Searching...
                </>
              ) : (
                "Find Match"
              )}
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Join Code Section - Demoted */}
      <Card className="glass border-dashed opacity-90">
        <CardHeader className="pb-3 pt-4">
          <CardTitle className="text-sm">Join by Code</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex gap-2">
            <Input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 8))}
              placeholder="ABCD1234"
              maxLength={8}
              className="font-mono text-center tracking-wider uppercase h-9 text-sm"
            />
            <Button
              onClick={handleJoinWithCode}
              disabled={isJoining || inviteCode.length !== 8 || !isConnected}
              size="sm"
              className="shrink-0"
            >
              {isJoining ? <Loader2 className="h-4 w-4 animate-spin" /> : "Join"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
