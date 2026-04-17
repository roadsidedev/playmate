"use client";

import React from "react";
import { motion } from "framer-motion";
import { Sparkles, Shield, Brain, Zap, ArrowLeft } from "lucide-react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { AIDifficulty } from "@playmate/shared-types";
import { useSessionStore, GameType } from "@/stores/sessionStore";

interface StepPracticeSetupProps {
  onBack: () => void;
  onSelectDifficulty: (difficulty: AIDifficulty) => void;
  onGameTypeChange: (type: GameType) => void;
  currentGameType: GameType;
}

const difficultyConfig = [
  {
    difficulty: AIDifficulty.EASY,
    label: "Easy",
    description: "Great for learning",
    icon: Shield,
    color: "bg-[var(--success)]",
  },
  {
    difficulty: AIDifficulty.MEDIUM,
    label: "Medium",
    description: "A balanced challenge",
    icon: Brain,
    color: "bg-[var(--warning)]",
  },
  {
    difficulty: AIDifficulty.HARD,
    label: "Hard",
    description: "Test your limits",
    icon: Zap,
    color: "bg-[var(--error)]",
  },
];

export function StepPracticeSetup({
  onBack,
  onSelectDifficulty,
  onGameTypeChange,
  currentGameType,
}: StepPracticeSetupProps) {
  const { updatePreferences } = useSessionStore();

  const handleSelect = (difficulty: AIDifficulty) => {
    updatePreferences({ mode: "practice", gameType: currentGameType });
    onSelectDifficulty(difficulty);
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-mono text-neo-black/60 hover:text-neo-black transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      </div>

      <div className="space-y-2">
        <motion.h2
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xl md:text-2xl font-black uppercase tracking-tight"
        >
          Practice Mode
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-sm text-neo-black/60 font-mono"
        >
          No stake required — just you vs AI
        </motion.p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="flex gap-2"
      >
        <BrutalistButton
          active={currentGameType === "checkers"}
          onClick={() => onGameTypeChange("checkers")}
          className="flex-1 h-12 text-sm"
        >
          ⚫ Checkers
        </BrutalistButton>
        <BrutalistButton
          active={currentGameType === "chess"}
          onClick={() => onGameTypeChange("chess")}
          className="flex-1 h-12 text-sm"
        >
          ♟️ Chess
        </BrutalistButton>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="space-y-3"
      >
        <p className="text-xs font-mono font-bold uppercase tracking-wider text-neo-black/50">
          Select difficulty
        </p>
        <div className="grid grid-cols-3 gap-3">
          {difficultyConfig.map(({ difficulty, label, description, icon: Icon, color }) => (
            <motion.button
              key={difficulty}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleSelect(difficulty)}
              className={`${color} border-2 border-neo-black p-4 text-white transition-shadow hover:shadow-[4px_4px_0px_0px_var(--neo-black)] flex flex-col items-center gap-2`}
            >
              <Icon className="h-8 w-8" />
              <span className="font-black uppercase text-sm">{label}</span>
              <span className="text-xs opacity-80">{description}</span>
            </motion.button>
          ))}
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35 }}
        className="text-center"
      >
        <p className="text-xs font-mono text-neo-black/40 uppercase tracking-wider">
          No wallet needed for practice
        </p>
      </motion.div>
    </div>
  );
}
