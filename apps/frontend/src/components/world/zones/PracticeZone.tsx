"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { AIDifficulty, GameMode, MatchmakingType, RuleType } from "@playmate/shared-types";
import { useExistingSocket } from "@/lib/useSocket";
import { useZone } from "@/hooks/useZone";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";
import { Sparkles, Zap, Brain, Shield, Play, Loader2 } from "lucide-react";
import { ZONE_LABELS } from "@/types/zone";

interface PracticeZoneProps {
  zoneId: string;
}

interface AICardProps {
  difficulty: AIDifficulty;
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
  animation: "float" | "pulse" | "reactive";
  onSelect: (difficulty: AIDifficulty) => void;
  isLoading: boolean;
  isConnected: boolean;
}

function AICard({ difficulty, label, description, icon, color, animation, onSelect, isLoading, isConnected }: AICardProps) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 30, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
      transition={{ duration: 0.4, delay: difficulty === AIDifficulty.EASY ? 0 : difficulty === AIDifficulty.MEDIUM ? 0.1 : 0.2 }}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
      className="relative cursor-pointer"
      onClick={() => onSelect(difficulty)}
    >
      <motion.div
        animate={animation === "float" ? {
          y: [0, -8, 0],
        } : animation === "pulse" ? {
          scale: [1, 1.02, 1],
        } : isHovered ? {
          scale: 1.05,
        } : {}}
        transition={
          animation === "float" ? {
            duration: 3,
            repeat: Infinity,
            ease: "easeInOut",
          } : animation === "pulse" ? {
            duration: 2,
            repeat: Infinity,
            ease: "easeInOut",
          } : {
            duration: 0.15,
          }
        }
        className={cn(
          "relative border-2 border-neo-black bg-neo-white p-6 shadow-[4px_4px_0px_0px_var(--neo-black)] transition-shadow",
          "hover:shadow-[6px_6px_0px_0px_var(--neo-black)]"
        )}
        style={{ backgroundColor: color }}
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <motion.div
            className="relative"
            animate={
              animation === "float" ? {
                y: [0, -5, 0],
                rotate: [-2, 2, -2],
              } : animation === "pulse" ? {
                scale: [1, 1.1, 1],
              } : isHovered ? {
                scale: 1.1,
              } : {}
            }
            transition={
              animation === "float" ? {
                duration: 3,
                repeat: Infinity,
                ease: "easeInOut",
              } : animation === "pulse" ? {
                duration: 1.5,
                repeat: Infinity,
                ease: "easeInOut",
              } : {
                duration: 0.1,
              }
            }
          >
            {icon}
          </motion.div>

          <div>
            <h3 className="text-xl font-black font-mono uppercase tracking-wider text-neo-black">
              {label}
            </h3>
            <p className="mt-1 text-xs font-mono text-neo-black/70">
              {description}
            </p>
          </div>

          <motion.div
            className={cn(
              "w-full py-2 px-4 border-2 border-neo-black bg-neo-white font-bold text-sm flex items-center justify-center gap-2",
              !isConnected && "opacity-50"
            )}
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Play className="w-4 h-4" />
                PLAY
              </>
            )}
          </motion.div>
        </div>

        {animation === "pulse" && (
          <motion.div
            className="absolute -inset-1 border-2 border-neo-black rounded-lg pointer-events-none"
            animate={{
              opacity: [0.3, 0.6, 0.3],
              scale: [1, 1.02, 1]
            }}
            transition={{
              duration: 2,
              repeat: Infinity,
            }}
          />
        )}
      </motion.div>
    </motion.div>
  );
}

export function PracticeZone({ zoneId }: PracticeZoneProps) {
  const { socket, isConnected } = useExistingSocket();
  const { goToGame } = useZone();
  const [selectedDifficulty, setSelectedDifficulty] = useState<AIDifficulty>(AIDifficulty.MEDIUM);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gameTab, setGameTab] = useState<"checkers" | "chess">("checkers");

  const handleSelectDifficulty = (difficulty: AIDifficulty) => {
    setSelectedDifficulty(difficulty);
    handleCreateGame(difficulty);
  };

  const handleCreateGame = (difficulty: AIDifficulty) => {
    if (!socket || !isConnected) {
      setError("Connecting to server...");
      return;
    }

    setIsCreating(true);
    setError(null);

    const currentSocket = socket;
    const ruleType = gameTab === "chess" ? RuleType.CHESS_STANDARD : RuleType.AMERICAN;

    currentSocket.emit("create_game", {
      rule_type: ruleType,
      stake: "0",
      matchmaking_type: MatchmakingType.AUTO,
      game_mode: GameMode.FREE_PLAY,
      ai_difficulty: difficulty,
    });

    const timeoutId = setTimeout(() => {
      setIsCreating(false);
      setError("Server took too long.");
      currentSocket.off("game_created", onGameCreated);
      currentSocket.off("error", onCreateError);
    }, 10000);

    const onGameCreated = (createdGame: any) => {
      clearTimeout(timeoutId);
      setIsCreating(false);
      currentSocket.off("error", onCreateError);
      if (createdGame?.id) {
        goToGame(createdGame.id);
      }
    };

    const onCreateError = (err: any) => {
      clearTimeout(timeoutId);
      setIsCreating(false);
      setError(err.message || "Failed to create game.");
      currentSocket.off("game_created", onGameCreated);
    };

    currentSocket.on("game_created", onGameCreated);
    currentSocket.on("error", onCreateError);
  };

  const aiCards = [
    {
      difficulty: AIDifficulty.EASY,
      label: "EASY",
      description: "Great for learning the basics",
      icon: <Shield className="w-16 h-16 text-[var(--success)]" strokeWidth={1.5} />,
      color: "oklch(0.92 0.04 145)",
      animation: "float" as const,
    },
    {
      difficulty: AIDifficulty.MEDIUM,
      label: "MEDIUM",
      description: "A balanced challenge",
      icon: <Brain className="w-16 h-16 text-[var(--warning)]" strokeWidth={1.5} />,
      color: "oklch(0.92 0.08 75)",
      animation: "pulse" as const,
    },
    {
      difficulty: AIDifficulty.HARD,
      label: "HARD",
      description: "Test your skills to the max",
      icon: <Zap className="w-16 h-16 text-[var(--error)]" strokeWidth={1.5} />,
      color: "oklch(0.88 0.18 25)",
      animation: "reactive" as const,
    },
  ];

  return (
    <div className="w-full h-full overflow-auto">
      <div className="p-4 md:p-6">
        <div className="flex items-center gap-2 mb-6">
          <Sparkles className="w-6 h-6 text-[var(--brown-primary)]" />
          <h2 className="text-lg font-bold uppercase tracking-wider">
            {ZONE_LABELS.practice}
          </h2>
        </div>

        <div className="flex gap-2 mb-8">
          <BrutalistButton
            active={gameTab === "checkers"}
            onClick={() => setGameTab("checkers")}
            className={cn(
              "flex-1 h-12 text-sm font-bold border-2",
              gameTab === "checkers" && "bg-[var(--brown-primary)] text-white border-neo-black"
            )}
          >
            ⚫ CHECKERS
          </BrutalistButton>
          <BrutalistButton
            active={gameTab === "chess"}
            onClick={() => setGameTab("chess")}
            className={cn(
              "flex-1 h-12 text-sm font-bold border-2",
              gameTab === "chess" && "bg-[var(--success)] text-white border-[#15803d]"
            )}
          >
            ♟️ CHESS
          </BrutalistButton>
        </div>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 border-2 border-neo-black bg-[var(--error)] p-4 font-mono text-sm text-white"
          >
            {error}
          </motion.div>
        )}

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="text-center mb-8"
        >
          <h3 className="text-sm font-mono font-bold uppercase text-neo-black/60 mb-2">
            Select AI Difficulty
          </h3>
          <p className="text-xs text-neo-black/50">
            Click any card to start playing instantly
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
          {aiCards.map((card) => (
            <AICard
              key={card.difficulty}
              difficulty={card.difficulty}
              label={card.label}
              description={card.description}
              icon={card.icon}
              color={card.color}
              animation={card.animation}
              onSelect={handleSelectDifficulty}
              isLoading={isCreating}
              isConnected={isConnected}
            />
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mt-12 text-center"
        >
          <p className="text-xs font-mono text-neo-black/40 uppercase tracking-wider">
            Practice mode • No stake required • Instant play
          </p>
        </motion.div>
      </div>
    </div>
  );
}
