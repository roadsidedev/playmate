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
import { cn } from "@/lib/utils";

interface ChessFreePlayLobbyProps {
  onGameCreated: (gameId: string) => void;
}

const DIFFICULTY_OPTIONS = [
  {
    value: AIDifficulty.EASY,
    label: "Easy",
    description: "Great for learning chess basics.",
    selectedClass:
      "bg-green-500 text-white shadow-lg shadow-green-500/40 hover:bg-green-500/90",
  },
  {
    value: AIDifficulty.MEDIUM,
    label: "Medium",
    description: "A balanced challenge for casual players.",
    selectedClass:
      "bg-yellow-500 text-white shadow-lg shadow-yellow-500/40 hover:bg-yellow-500/90",
  },
  {
    value: AIDifficulty.HARD,
    label: "Hard",
    description: "Test yourself against our strongest AI.",
    selectedClass:
      "bg-red-500 text-white shadow-lg shadow-red-500/40 hover:bg-red-500/90",
  },
];

export function ChessFreePlayLobby({ onGameCreated }: ChessFreePlayLobbyProps) {
  const { socket, isConnected } = useExistingSocket();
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

    console.log("♟️ Creating chess practice game with params:", {
      rule_type: RuleType.CHESS_STANDARD,
      stake: "0",
      matchmaking_type: MatchmakingType.AUTO,
      game_mode: GameMode.FREE_PLAY,
      ai_difficulty: difficulty,
    });

    socket.emit("create_game", {
      rule_type: RuleType.CHESS_STANDARD,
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
    <div className="relative mx-auto max-w-xl space-y-4">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-display font-semibold text-[color:var(--text-primary)] sm:text-2xl">
          Chess Practice
        </h1>
        <p className="text-sm text-[color:var(--text-secondary)]">
          Play AI with FIDE rules
        </p>
      </div>

      {error && (
        <Card className="border border-error/60">
          <CardContent className="py-3 text-sm font-medium text-error">
            {error}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm">AI Difficulty</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 rounded-full bg-[color:var(--surface-muted)]/70 p-1 backdrop-blur-sm">
              {DIFFICULTY_OPTIONS.map((option) => {
                const isSelected = option.value === difficulty;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      "inline-flex flex-1 items-center justify-center rounded-full py-1.5 px-3 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--surface-base)]",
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
              <p className="text-xs text-[color:var(--text-secondary)] text-center">
                {activeDifficulty.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isConnected && (
              <span
                className="flex h-2 w-2 rounded-full bg-yellow-400 animate-pulse"
                title="Connecting..."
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
              {isCreating ? "Setting up..." : "Start Practice"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
