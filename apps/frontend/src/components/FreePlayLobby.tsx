"use client";

import { useState } from "react";
import {
  AIDifficulty,
  GameMode,
  MatchmakingType,
  RuleType,
} from "@onchain-checkers/shared-types";

import { useExistingSocket } from "@/lib/useSocket";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface FreePlayLobbyProps {
  onGameCreated: (gameId: string) => void;
}

const RULE_OPTIONS = [
  {
    value: RuleType.INTERNATIONAL,
    name: "International",
    flag: "🌍",
    description: "10x10 board with flying kings",
  },
  {
    value: RuleType.AMERICAN,
    name: "American",
    flag: "🇺🇸",
    description: "Classic 8x8 checkers",
  },
  {
    value: RuleType.FRENCH,
    name: "French",
    flag: "🇫🇷",
    description: "10x10 board, French rules",
  },
  {
    value: RuleType.BRAZILIAN,
    name: "Brazilian",
    flag: "🇧🇷",
    description: "8x8 board, Brazilian draughts",
  },
  {
    value: RuleType.TURKISH,
    name: "Turkish",
    flag: "🇹🇷",
    description: "Horizontal and vertical moves",
  },
  {
    value: RuleType.RUSSIAN,
    name: "Russian",
    flag: "🇷🇺",
    description: "8x8 board, shashki rules",
  },
];

const DIFFICULTY_OPTIONS = [
  {
    value: AIDifficulty.EASY,
    label: "Easy",
    description: "Great for learning the basics.",
    selectedClass:
      "bg-green-500 text-white shadow-lg shadow-green-500/40 hover:bg-green-500/90",
  },
  {
    value: AIDifficulty.MEDIUM,
    label: "Medium",
    description: "A balanced challenge.",
    selectedClass:
      "bg-yellow-500 text-white shadow-lg shadow-yellow-500/40 hover:bg-yellow-500/90",
  },
  {
    value: AIDifficulty.HARD,
    label: "Hard",
    description: "Test yourself against our toughest AI.",
    selectedClass:
      "bg-red-500 text-white shadow-lg shadow-red-500/40 hover:bg-red-500/90",
  },
];

export function FreePlayLobby({ onGameCreated }: FreePlayLobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const [ruleType, setRuleType] = useState<RuleType>(RuleType.AMERICAN);
  const [difficulty, setDifficulty] = useState<AIDifficulty>(AIDifficulty.HARD);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeDifficulty = DIFFICULTY_OPTIONS.find(
    (option) => option.value === difficulty,
  );

  const handleCreateGame = () => {
    if (!socket) {
      setError("Connection not initialized. Please refresh the page.");
      return;
    }

    if (!isConnected) {
      setError("Connecting to server... Please wait a moment and try again.");
      return;
    }

    setIsCreating(true);
    setError(null);

    console.log("🎮 Creating practice game with params:", {
      rule_type: ruleType,
      stake: "0",
      matchmaking_type: MatchmakingType.AUTO,
      game_mode: GameMode.FREE_PLAY,
      ai_difficulty: difficulty,
    });

    socket.emit("create_game", {
      rule_type: ruleType,
      stake: "0",
      matchmaking_type: MatchmakingType.AUTO,
      game_mode: GameMode.FREE_PLAY,
      ai_difficulty: difficulty,
    });

    socket.once("game_created", (game) => {
      setIsCreating(false);
      onGameCreated(game.id);
    });

    socket.once("error", (err) => {
      setIsCreating(false);
      setError(err.message || "Failed to create game. Please try again.");
    });

    // Timeout handler - reset state if no response in 10 seconds
    const timeoutId = setTimeout(() => {
      setIsCreating(false);
      setError("Server took too long to respond. Please try again.");
    }, 10000);

    // Clear timeout when game is created
    socket.once("game_created", () => clearTimeout(timeoutId));
  };

  return (
    <div className="relative mx-auto max-w-xl space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-display font-semibold text-[color:var(--text-primary)]">
          Practice mode
        </h1>
      </div>

      {error && (
        <Card className="border border-error/60">
          <CardContent className="py-4 text-sm font-medium text-error">
            {error}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Set up your match</CardTitle>
          <CardDescription>
            Pick a ruleset and difficulty, then start playing instantly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label>Game rules</Label>
            <Select
              value={ruleType}
              onValueChange={(value) => setRuleType(value as RuleType)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select rule set" />
              </SelectTrigger>
              <SelectContent>
                {RULE_OPTIONS.map((rule) => (
                  <SelectItem key={rule.value} value={rule.value}>
                    <div className="flex flex-col gap-1 text-left">
                      <span className="text-sm font-semibold text-[color:var(--text-primary)]">
                        <span className="mr-2" role="img" aria-hidden>
                          {rule.flag}
                        </span>
                        {rule.name}
                      </span>
                      <span className="text-xs text-[color:var(--text-muted)]">
                        {rule.description}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3">
            <Label>AI difficulty</Label>
            <div className="flex items-center gap-2 rounded-full bg-[color:var(--surface-muted)]/70 p-1 backdrop-blur-sm">
              {DIFFICULTY_OPTIONS.map((option) => {
                const isSelected = option.value === difficulty;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      "inline-flex flex-1 items-center justify-center rounded-full py-2 px-4 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--surface-base)]",
                      isSelected
                        ? option.selectedClass
                        : "bg-[color:var(--surface-muted)] text-[color:var(--text-secondary)] shadow-none hover:bg-[color:var(--surface-muted)]/80",
                    )}
                    onClick={() => setDifficulty(option.value)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {activeDifficulty?.description && (
              <p className="text-sm text-[color:var(--text-secondary)] text-center">
                {activeDifficulty.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isConnected && (
              <span
                className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse"
                title="Connecting to server..."
              />
            )}
            <Button
              type="button"
              variant="success"
              size="lg"
              className="flex-1"
              disabled={!isConnected || isCreating}
              onClick={handleCreateGame}
            >
              {isCreating ? "Setting up..." : "Start practice"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
