"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { MatchmakingType, RuleType } from "@onchain-checkers/shared-types";

import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  "border-transparent bg-[color:var(--success)] text-white !shadow-md hover:brightness-105 hover:!shadow-lg focus-visible:ring-[color:var(--success)]";

export function ChessLobby({ onGameCreated, onGameJoined }: ChessLobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(
    MatchmakingType.AUTO,
  );
  const [inviteCode, setInviteCode] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{
    id: string;
    invite_code?: string;
  } | null>(null);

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

      {/* Game Info */}
      <Card className="glass">
        <CardHeader className="pb-2 pt-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 shadow-md">
              <Crown className="h-4 w-4 text-white" />
            </div>
            <div>
              <CardTitle className="text-base">Standard Chess</CardTitle>
              <CardDescription className="text-xs">FIDE Rules</CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Stake Selection */}
      <Card className="glass">
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm">Stake (USDC)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="grid grid-cols-4 gap-1.5">
            {QUICK_STAKES.map((amount) => (
              <Button
                key={amount}
                variant="outline"
                size="sm"
                onClick={() => {
                  setStake(amount.toString());
                  setIsCustomStake(false);
                }}
                className={cn(
                  "font-semibold text-sm transition-all",
                  !isCustomStake &&
                    parseFloat(stake) === amount &&
                    SOLID_SELECTED_BUTTON_CLASSES,
                )}
              >
                ${amount}
              </Button>
            ))}
          </div>

          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)] text-sm">
              $
            </span>
            <Input
              type="number"
              value={isCustomStake ? stake : ""}
              onChange={(e) => {
                setStake(e.target.value);
                setIsCustomStake(true);
              }}
              placeholder="Custom"
              min="1"
              step="1"
              className="pl-6 h-9 text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* Opponent Selection */}
      <Card className="glass">
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm">Matchmaking</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
              className={cn(
                "h-auto flex-col gap-1 py-2.5 transition-all",
                matchmakingType === MatchmakingType.AUTO &&
                  SOLID_SELECTED_BUTTON_CLASSES,
              )}
            >
              <Users className="h-4 w-4" />
              <span className="font-semibold text-xs">Auto</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
              className={cn(
                "h-auto flex-col gap-1 py-2.5 transition-all",
                matchmakingType === MatchmakingType.INVITE &&
                  SOLID_SELECTED_BUTTON_CLASSES,
              )}
            >
              <UserPlus className="h-4 w-4" />
              <span className="font-semibold text-xs">Invite</span>
            </Button>
          </div>

          {matchmakingType === MatchmakingType.AUTO && (
            <Button
              onClick={handleCreateGame}
              disabled={isCreating || !isConnected}
              size="lg"
              className="w-full font-bold bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700"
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

          {matchmakingType === MatchmakingType.INVITE && !createdGame && (
            <Button
              onClick={handleCreateGame}
              disabled={isCreating || !isConnected}
              size="lg"
              className="w-full font-bold bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700"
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
          )}

          {matchmakingType === MatchmakingType.INVITE &&
            createdGame?.invite_code && (
              <InviteCodeDisplay inviteCode={createdGame.invite_code} />
            )}
        </CardContent>
      </Card>

      {/* Join with Invite Code */}
      <Card className="glass">
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm">Join by Code</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex gap-2">
            <Input
              type="text"
              value={inviteCode}
              onChange={(e) =>
                setInviteCode(e.target.value.toUpperCase().slice(0, 8))
              }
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
              {isJoining ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Join"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
