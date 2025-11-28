"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { MatchmakingType, RuleType } from "@onchain-checkers/shared-types";
import { useCreateCompetitiveGame } from "@/lib/useCreateCompetitiveGame";
import { useJoinCompetitiveGame } from "@/lib/useJoinCompetitiveGame";
import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { LoadingWave } from "./LoadingWave";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Users, UserPlus, Loader2 } from "lucide-react";
import { useAccount } from "wagmi";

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

const SOLID_SELECTED_BUTTON_CLASSES =
  "border-transparent bg-[color:var(--success)] text-white !shadow-md hover:brightness-105 hover:!shadow-lg focus-visible:ring-[color:var(--success)]";

export function Lobby({ onGameCreated, onGameJoined }: LobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);
  const { address } = useAccount();

  const [ruleType, setRuleType] = useState<RuleType>(RuleType.INTERNATIONAL);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string; contract_game_id?: string } | null>(null);
  const [isWaitingForJoinBackend, setIsWaitingForJoinBackend] = useState(false);

  // High-level hooks for create and join flows
  const {
    createCompetitiveGame,
    step: createStep,
    isCreatingOnChain,
    isApproving: isApprovingCreate,
    error: createError,
  } = useCreateCompetitiveGame();

  const {
    joinCompetitiveGame,
    step: joinStep,
    isProcessing: isJoiningOnChain,
    error: joinError,
  } = useJoinCompetitiveGame();

  // Game to join details
  const [gameToJoin, setGameToJoin] = useState<any | null>(null);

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

  // Socket event handlers for game matching
  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      console.log("📨 Received game_created from backend:", game);

      // Only show invite code for invite games (for display purposes)
      if (game.matchmaking_type === "invite" && game.invite_code) {
        setCreatedGame({ 
          id: game.id, 
          invite_code: game.invite_code,
          contract_game_id: game.contract_game_id 
        });
      }
      // For automatch games, keep waiting for game_matched
      // The on-chain creation is handled inside useCreateCompetitiveGame hook
    };

    const handleGameMatched = (game: any) => {
      console.log("📨 Received game_matched from backend:", game);
      onGameJoined(game.id);
    };

    const handleSocketError = (socketError: any) => {
      console.error("❌ Socket error:", socketError);
      setError(socketError.message || "An error occurred");
      setIsWaitingForJoinBackend(false);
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

  // Listen for game_matched event after join completes
  useEffect(() => {
    if (joinStep === 'complete' && socket && gameToJoin && !isWaitingForJoinBackend) {
      console.log("✅ Contract game joined, waiting for backend match...");
      setIsWaitingForJoinBackend(true);

      // Set timeout in case backend doesn't respond
      const timeoutId = setTimeout(() => {
        setIsWaitingForJoinBackend(false);
        setError("Server took too long to respond. Your on-chain join succeeded. Please refresh and try again.");
      }, 10000);

      const handleGameMatched = () => {
        clearTimeout(timeoutId);
        setIsWaitingForJoinBackend(false);
        setGameToJoin(null);
      };

      const handleError = () => {
        clearTimeout(timeoutId);
        setIsWaitingForJoinBackend(false);
        setGameToJoin(null);
      };

      socket.once("game_matched", handleGameMatched);
      socket.once("error", handleError);

      return () => {
        clearTimeout(timeoutId);
        socket.off("game_matched", handleGameMatched);
        socket.off("error", handleError);
      };
    }
  }, [joinStep, socket, gameToJoin, isWaitingForJoinBackend]);

  // Display errors from hooks
  useEffect(() => {
    if (createError) {
      setError(createError);
    }
  }, [createError]);

  useEffect(() => {
    if (joinError) {
      setError(joinError);
    }
  }, [joinError]);

  const handleCreateGame = useCallback(async () => {
    if (!address) {
      setError("Please connect your wallet first.");
      return;
    }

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
      const normalizedStake = Math.max(parseFloat(stake) || 0, 1);

      console.log("🎮 Starting game creation flow:", {
        rule_type: ruleType,
        stake: normalizedStake,
        matchmaking_type: matchmakingType,
      });

      // Use high-level hook to handle approval → contract creation
      await createCompetitiveGame({
        stakeUSDC: normalizedStake,
        isPrivate: false,
        ruleType,
        matchmakingType,
      });

      // After this completes, the useEffect above will notify backend
    } catch (err) {
      console.error("Error creating game", err);
      setError(err instanceof Error ? err.message : "Failed to create game. Please try again.");
    }
  }, [address, socket, isConnected, stake, ruleType, matchmakingType, createCompetitiveGame]);

  const handleJoinWithCode = useCallback(async () => {
    if (!address) {
      setError("Please connect your wallet first.");
      return;
    }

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
      console.log("🎮 Fetching game details for invite code:", inviteCode);

      // Step 1: Fetch game details from backend
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const response = await fetch(`${apiUrl}/api/games/by-invite/${inviteCode}`);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Game not found');
      }

      const data = await response.json();
      const gameDetails = data.data;

      console.log("📋 Game details:", gameDetails);

      if (!gameDetails.contract_game_id) {
        throw new Error("Game does not have a contract game ID. This game cannot be joined on-chain.");
      }

      // Store game details for later use
      setGameToJoin(gameDetails);

      // Parse stake amount correctly - backend returns stakeUSDC as formatted USDC amount
      const stakeUSDC = typeof gameDetails.stakeUSDC === "number"
        ? gameDetails.stakeUSDC
        : Number(gameDetails.stakeUSDC ?? Number(gameDetails.stake) / 1_000_000);

      // Step 2: Use high-level hook to handle approval → contract join
      await joinCompetitiveGame({
        backendGameId: gameDetails.id,
        contractGameId: gameDetails.contract_game_id,
        stakeUSDC,
        inviteCode,
      });

      // After this completes, the useEffect above will notify backend
    } catch (err) {
      console.error("Error joining game", err);
      setError(err instanceof Error ? err.message : "Failed to join game. Please try again.");
      setGameToJoin(null);
    }
  }, [address, socket, isConnected, inviteCode, joinCompetitiveGame]);

  const isCreating = isCreatingOnChain;
  const isJoining = isJoiningOnChain || isWaitingForJoinBackend;

  const showLoadingWave = matchmakingType === MatchmakingType.AUTO && createStep === 'complete';

  return (
    <div className="space-y-4">
      {showLoadingWave && <LoadingWave />}
      {error && (
        <Card className="border border-[var(--error)]/60">
          <CardContent className="flex items-center gap-3 py-3 text-sm font-medium text-white">
            <span className="flex h-2 w-2 rounded-full bg-red-400 animate-pulse" />
            {error}
          </CardContent>
        </Card>
      )}

      {/* Rules Selection */}
      <Card className="glass">
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm">Game Rules</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <Select value={ruleType} onValueChange={(value) => setRuleType(value as RuleType)}>
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Select rule set" />
            </SelectTrigger>
            <SelectContent>
              {RULE_OPTIONS.map((rule) => (
                <SelectItem key={rule.value} value={rule.value}>
                  <span className="mr-2">{rule.flag}</span>
                  {rule.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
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
                  !isCustomStake && parseFloat(stake) === amount && SOLID_SELECTED_BUTTON_CLASSES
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

      {/* Matchmaking Selection */}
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
                matchmakingType === MatchmakingType.AUTO && SOLID_SELECTED_BUTTON_CLASSES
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
                matchmakingType === MatchmakingType.INVITE && SOLID_SELECTED_BUTTON_CLASSES
              )}
            >
              <UserPlus className="h-4 w-4" />
              <span className="font-semibold text-xs">Invite</span>
            </Button>
          </div>

          {matchmakingType === MatchmakingType.AUTO && (
            <Button
              onClick={handleCreateGame}
              disabled={isCreating || !isConnected || !address}
              size="lg"
              className={cn("w-full font-bold", SOLID_SELECTED_BUTTON_CLASSES)}
            >
              {isCreating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {createStep === 'requesting_backend' && 'Creating game...'}
                  {createStep === 'approving' && 'Approving USDC...'}
                  {createStep === 'creating' && 'Creating on-chain...'}
                  {createStep === 'notifying' && 'Finalizing...'}
                  {createStep === 'complete' && 'Searching...'}
                  {createStep === 'idle' && 'Preparing...'}
                </>
              ) : (
                "Find Match"
              )}
            </Button>
          )}

          {matchmakingType === MatchmakingType.INVITE && !createdGame && (
            <Button
              onClick={handleCreateGame}
              disabled={isCreating || !isConnected || !address}
              size="lg"
              className={cn("w-full font-bold", SOLID_SELECTED_BUTTON_CLASSES)}
            >
              {isCreating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {createStep === 'requesting_backend' && 'Creating game...'}
                  {createStep === 'approving' && 'Approving USDC...'}
                  {createStep === 'creating' && 'Creating on-chain...'}
                  {createStep === 'notifying' && 'Finalizing...'}
                  {createStep === 'complete' && 'Waiting...'}
                  {createStep === 'idle' && 'Preparing...'}
                </>
              ) : (
                "Create Invite"
              )}
            </Button>
          )}

          {matchmakingType === MatchmakingType.INVITE && createdGame?.invite_code && (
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
              onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 8))}
              placeholder="ABCD1234"
              maxLength={8}
              className="font-mono text-center tracking-wider uppercase h-9 text-sm"
            />
            <Button
              onClick={handleJoinWithCode}
              disabled={isJoining || inviteCode.length !== 8 || !isConnected || !address}
              size="sm"
              className="shrink-0"
            >
              {isJoining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  {joinStep === 'approving' && 'Approve'}
                  {joinStep === 'joining' && 'Joining'}
                  {joinStep === 'complete' && 'Done'}
                  {joinStep === 'idle' && 'Join'}
                </>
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
