"use client";

import React from "react";
import { motion } from "framer-motion";
import { Users, Bot, ArrowLeft } from "lucide-react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import type { GameType } from "@/stores/sessionStore";

interface StepModeSelectProps {
  onBack: () => void;
  onSelectGame: (type: GameType) => void;
}

export function StepGameSelect({ onBack, onSelectGame }: StepModeSelectProps) {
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
          Choose your game
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-sm text-neo-black/60 font-mono"
        >
          Pick Checkers or Chess to start
        </motion.p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
          <button
            onClick={() => onSelectGame("checkers")}
            className="w-full h-32 border-4 border-neo-black bg-[var(--brown-primary)] hover:bg-[var(--brown-hover)] text-white transition-colors flex flex-col items-center justify-center gap-3 shadow-[6px_6px_0px_0px_var(--neo-black)]"
          >
            <span className="text-5xl">⚫</span>
            <span className="text-lg font-black uppercase tracking-wider">Checkers</span>
          </button>
        </motion.div>

        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
          <button
            onClick={() => onSelectGame("chess")}
            className="w-full h-32 border-4 border-neo-black bg-[var(--success)] hover:bg-[#15803d] text-white transition-colors flex flex-col items-center justify-center gap-3 shadow-[6px_6px_0px_0px_var(--neo-black)]"
          >
            <span className="text-5xl">♟️</span>
            <span className="text-lg font-black uppercase tracking-wider">Chess</span>
          </button>
        </motion.div>
      </motion.div>
    </div>
  );
}
