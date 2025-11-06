"use client";

import { useEffect, useState, useCallback } from "react";
import { MatchmakingType, RuleType } from "@onchain-checkers/shared-types";

import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { CarouselSection } from "./CarouselSection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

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
  const [ruleType, setRuleType] = useState<RuleType>(RuleType.INTERNATIONAL);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);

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

  useEffect(() => {
    if (!socket) return;

    const handleGameCreated = (game: any) => {
      setIsCreating(false);

      if (game.matchmaking_type === "invite" && game.invite_code) {
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
      } else {
        onGameCreated(game.id);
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

    socket.on("game_created", handleGameCreated);
    socket.on("game_matched", handleGameMatched);
    socket.on("error", handleSocketError);

    return () => {
      socket.off("game_created", handleGameCreated);
      socket.off("game_matched", handleGameMatched);
      socket.off("error", handleSocketError);
    };
  }, [socket, onGameCreated, onGameJoined]);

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

      console.log("🎮 Creating game with params:", {
        rule_type: ruleType,
        stake: stakeInSmallestUnit,
        matchmaking_type: matchmakingType,
      });

      socket.emit("create_game", {
        rule_type: ruleType,
        stake: stakeInSmallestUnit,
        matchmaking_type: matchmakingType,
      });

      // Timeout handler - reset state if no response in 10 seconds
      const timeoutId = setTimeout(() => {
        setIsCreating(false);
        setError("Server took too long to respond. Please try again.");
      }, 10000);

      // Clear timeout when we get a response
      socket.once("game_created", () => clearTimeout(timeoutId));
      socket.once("error", () => clearTimeout(timeoutId));
    } catch (err) {
      console.error("Error creating game", err);
      setError("Failed to create game. Please try again.");
      setIsCreating(false);
    }
  }, [socket, isConnected, stake, ruleType, matchmakingType]);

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

      console.log("🎮 Joining game with invite code:", inviteCode);

      socket.emit("join_game", {
        invite_code: inviteCode,
      });

      // Timeout handler - reset state if no response in 10 seconds
      const timeoutId = setTimeout(() => {
        setIsJoining(false);
        setError("Server took too long to respond. Please try again.");
      }, 10000);

      // Clear timeout when we get a response
      socket.once("game_matched", () => clearTimeout(timeoutId));
      socket.once("error", () => clearTimeout(timeoutId));
    } catch (err) {
      console.error("Error joining game", err);
      setError("Failed to join game. Please try again.");
      setIsJoining(false);
    }
  }, [socket, isConnected, inviteCode]);

  return (
    <div className="space-y-6">
      {error && (
        <Card className="border border-[var(--error)]/60">
          <CardContent className="flex items-center gap-3 py-4 text-sm font-medium text-white">
            <span className="flex h-2 w-2 rounded-full bg-red-400 animate-pulse" />
            {error}
          </CardContent>
        </Card>
      )}

      {createdGame && createdGame.invite_code && (
        <InviteCodeDisplay inviteCode={createdGame.invite_code} />
      )}

      {/* Mobile: Carousel sections */}
      <div className="lg:hidden h-[calc(100vh-16rem)]">
        <CarouselSection
          sections={[
            <CreateMatchSection
              key="create"
              ruleType={ruleType}
              setRuleType={setRuleType}
              stake={stake}
              setStake={setStake}
              isCustomStake={isCustomStake}
              setIsCustomStake={setIsCustomStake}
              matchmakingType={matchmakingType}
              setMatchmakingType={setMatchmakingType}
              isConnected={isConnected}
              isCreating={isCreating}
              handleCreateGame={handleCreateGame}
            />,
            <JoinByInviteSection
              key="join"
              inviteCode={inviteCode}
              setInviteCode={setInviteCode}
              isConnected={isConnected}
              isJoining={isJoining}
              handleJoinWithCode={handleJoinWithCode}
            />,
          ]}
          sectionLabels={["Create a match", "Join by invite"]}
        />
      </div>

      {/* Desktop: Side-by-side grid */}
      <div className="hidden lg:grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="border border-[var(--glass-border)]">
          <CardHeader>
            <CardTitle>Create a match</CardTitle>
            <CardDescription>Choose your preferred rules, stake, and matchmaking mode.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Game rules</Label>
              <Select value={ruleType} onValueChange={(value) => setRuleType(value as RuleType)}>
                <SelectTrigger>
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
            </div>

            <div className="space-y-3">
              <Label>Stake amount (USDC)</Label>
              <Input
                type="number"
                min="1"
                step="1"
                value={stake}
                onChange={(event) => {
                  setStake(event.target.value);
                  setIsCustomStake(true);
                }}
                placeholder="10"
              />
              <div className="flex flex-wrap gap-2">
                {QUICK_STAKES.map((amount) => {
                  const isActive = stake === amount.toString() && !isCustomStake;
                  return (
                    <Button
                      key={amount}
                      type="button"
                      variant={isActive ? "primary" : "outline"}
                      size="sm"
                      className={cn(isActive && SOLID_SELECTED_BUTTON_CLASSES)}
                      onClick={() => {
                        setStake(amount.toString());
                        setIsCustomStake(false);
                      }}
                    >
                      {amount}
                    </Button>
                  );
                })}
                <Button
                  type="button"
                  variant={isCustomStake ? "primary" : "outline"}
                  size="sm"
                  className={cn(isCustomStake && SOLID_SELECTED_BUTTON_CLASSES)}
                  onClick={() => setIsCustomStake(true)}
                >
                  Custom
                </Button>
              </div>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Minimum stake is 1 USDC. Platform fees are applied on payouts.
              </p>
            </div>

            <div className="space-y-3">
              <Label>Choose opponent</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant={matchmakingType === MatchmakingType.AUTO ? "primary" : "outline"}
                  className={cn(
                    matchmakingType === MatchmakingType.AUTO && SOLID_SELECTED_BUTTON_CLASSES
                  )}
                  onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
                >
                  Auto Matchmaking
                </Button>
                <Button
                  type="button"
                  variant={matchmakingType === MatchmakingType.INVITE ? "primary" : "outline"}
                  className={cn(
                    matchmakingType === MatchmakingType.INVITE && SOLID_SELECTED_BUTTON_CLASSES
                  )}
                  onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
                >
                  Invite Only
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {matchmakingType === MatchmakingType.AUTO
                  ? "We will match you with the next available player."
                  : "Your invite code will appear after the game is created."}
              </div>
              <div className="flex items-center gap-2 sm:w-auto">
                {!isConnected && (
                  <span className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse" title="Connecting to server..." />
                )}
                <Button
                  size="lg"
                  className={cn("w-full sm:w-auto", SOLID_SELECTED_BUTTON_CLASSES)}
                  onClick={handleCreateGame}
                  disabled={!isConnected || isCreating}
                >
                  {isCreating ? "Creating match..." : "Play"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-[var(--glass-border)]">
          <CardHeader>
            <CardTitle>Join by invite</CardTitle>
            <CardDescription>Enter an invite code to jump straight into a game.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="invite-code">Invite code</Label>
              <Input
                id="invite-code"
                value={inviteCode}
                maxLength={8}
                onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                placeholder="ABCD1234"
                className="uppercase tracking-[0.3em] text-center text-lg font-mono"
              />
              <p className="text-xs text-center" style={{ color: "var(--text-secondary)" }}>
                Codes are eight characters long and ignore letter casing.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!isConnected && (
                <span className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse" title="Connecting to server..." />
              )}
              <Button
                variant="success"
                size="lg"
                className="flex-1"
                onClick={handleJoinWithCode}
                disabled={!isConnected || inviteCode.length !== 8 || isJoining}
              >
                {isJoining ? "Joining..." : "Join game"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

interface CreateMatchSectionProps {
  ruleType: RuleType;
  setRuleType: (value: RuleType) => void;
  stake: string;
  setStake: (value: string) => void;
  isCustomStake: boolean;
  setIsCustomStake: (value: boolean) => void;
  matchmakingType: MatchmakingType;
  setMatchmakingType: (value: MatchmakingType) => void;
  isConnected: boolean;
  isCreating: boolean;
  handleCreateGame: () => void;
}

function CreateMatchSection({
  ruleType,
  setRuleType,
  stake,
  setStake,
  isCustomStake,
  setIsCustomStake,
  matchmakingType,
  setMatchmakingType,
  isConnected,
  isCreating,
  handleCreateGame,
}: CreateMatchSectionProps) {
  return (
    <Card className="border border-[var(--glass-border)] h-full overflow-y-auto">
      <CardHeader>
        <CardTitle>Create a match</CardTitle>
        <CardDescription>Choose your preferred rules, stake, and matchmaking mode.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label>Game rules</Label>
          <Select value={ruleType} onValueChange={(value) => setRuleType(value as RuleType)}>
            <SelectTrigger>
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
        </div>

        <div className="space-y-3">
          <Label>Stake amount (USDC)</Label>
          <Input
            type="number"
            min="1"
            step="1"
            value={stake}
            onChange={(event) => {
              setStake(event.target.value);
              setIsCustomStake(true);
            }}
            placeholder="10"
          />
          <div className="flex flex-wrap gap-2">
            {QUICK_STAKES.map((amount) => {
              const isActive = stake === amount.toString() && !isCustomStake;
              return (
                <Button
                  key={amount}
                  type="button"
                  variant={isActive ? "primary" : "outline"}
                  size="sm"
                  className={cn(isActive && SOLID_SELECTED_BUTTON_CLASSES)}
                  onClick={() => {
                    setStake(amount.toString());
                    setIsCustomStake(false);
                  }}
                >
                  {amount}
                </Button>
              );
            })}
            <Button
              type="button"
              variant={isCustomStake ? "primary" : "outline"}
              size="sm"
              className={cn(isCustomStake && SOLID_SELECTED_BUTTON_CLASSES)}
              onClick={() => setIsCustomStake(true)}
            >
              Custom
            </Button>
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Minimum stake is 1 USDC. Platform fees are applied on payouts.
          </p>
        </div>

        <div className="space-y-3">
          <Label>Choose opponent</Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              type="button"
              variant={matchmakingType === MatchmakingType.AUTO ? "primary" : "outline"}
              className={cn(
                matchmakingType === MatchmakingType.AUTO && SOLID_SELECTED_BUTTON_CLASSES
              )}
              onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
            >
              Auto Matchmaking
            </Button>
            <Button
              type="button"
              variant={matchmakingType === MatchmakingType.INVITE ? "primary" : "outline"}
              className={cn(
                matchmakingType === MatchmakingType.INVITE && SOLID_SELECTED_BUTTON_CLASSES
              )}
              onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
            >
              Invite Only
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {matchmakingType === MatchmakingType.AUTO
              ? "We will match you with the next available player."
              : "Your invite code will appear after the game is created."}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {!isConnected && (
              <span className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse" title="Connecting to server..." />
            )}
            <Button
              size="lg"
              variant="primary"
              className={cn("flex-1 sm:flex-none sm:w-auto", SOLID_SELECTED_BUTTON_CLASSES)}
              onClick={handleCreateGame}
              disabled={!isConnected || isCreating}
            >
              {isCreating ? "Creating match..." : "Play"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

interface JoinByInviteSectionProps {
  inviteCode: string;
  setInviteCode: (value: string) => void;
  isConnected: boolean;
  isJoining: boolean;
  handleJoinWithCode: () => void;
}

function JoinByInviteSection({
  inviteCode,
  setInviteCode,
  isConnected,
  isJoining,
  handleJoinWithCode,
}: JoinByInviteSectionProps) {
  return (
    <Card className="border border-[var(--glass-border)] h-full overflow-y-auto">
      <CardHeader>
        <CardTitle>Join by invite</CardTitle>
        <CardDescription>Enter an invite code to jump straight into a game.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="invite-code">Invite code</Label>
          <Input
            id="invite-code"
            value={inviteCode}
            maxLength={8}
            onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
            placeholder="ABCD1234"
            className="uppercase tracking-[0.3em] text-center text-lg font-mono"
          />
          <p className="text-xs text-center" style={{ color: "var(--text-secondary)" }}>
            Codes are eight characters long and ignore letter casing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isConnected && (
            <span className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse" title="Connecting to server..." />
          )}
          <Button
            variant="success"
            size="lg"
            className="flex-1"
            onClick={handleJoinWithCode}
            disabled={!isConnected || inviteCode.length !== 8 || isJoining}
          >
            {isJoining ? "Joining..." : "Join game"}
          </Button>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/10 p-4 text-sm" style={{ color: "var(--text-secondary)" }}>
          Tip: you can also share a direct link. Anyone who opens it with their connected wallet will join instantly.
        </div>
      </CardContent>
    </Card>
  );
}
