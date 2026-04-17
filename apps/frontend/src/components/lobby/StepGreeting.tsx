"use client";

import React from "react";
import { motion } from "framer-motion";
import { Gamepad2, Sparkles, Radio, Trophy } from "lucide-react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { useSessionStore } from "@/stores/sessionStore";
import { useUserProfile } from "@/lib/useUserProfile";
import type { GameType, PlayMode } from "@/stores/sessionStore";

interface StepGreetingProps {
  onSelectMode: (mode: PlayMode) => void;
  onSelectGameType: (type: GameType) => void;
  onGoToLive: () => void;
  onGoToTournament: () => void;
}

const greetingMessages = {
  morning: ["Rise and shine!", "Good morning!", "Morning, champion!"],
  afternoon: ["Good afternoon!", "Afternoon play awaits!"],
  evening: ["Good evening!", "Evening, competitor!"],
  night: ["Burning the midnight oil?", "Night owl detected!"],
};

function getRandomMessage(timeOfDay: string): string {
  const messages = greetingMessages[timeOfDay as keyof typeof greetingMessages] || greetingMessages.morning;
  return messages[Math.floor(Math.random() * messages.length)];
}

export function StepGreeting({
  onSelectMode,
  onSelectGameType,
  onGoToLive,
  onGoToTournament,
}: StepGreetingProps) {
  const { isFirstVisitOfDay, getGreeting, getLastActivity } = useSessionStore();
  const { displayName } = useUserProfile();

  const { time, isFirstVisit } = getGreeting();
  const lastActivity = getLastActivity();
  const greeting = getRandomMessage(time);

  const userName = displayName ? `, ${displayName}` : "";

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <motion.h2
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-2xl md:text-3xl font-black uppercase tracking-tight"
        >
          {greeting}{userName}!
        </motion.h2>
        {isFirstVisit && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-sm text-neo-black/60 font-mono"
          >
            Welcome to PlayMate — let&apos;s get you playing.
          </motion.p>
        )}
        {lastActivity && !isFirstVisit && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-sm text-neo-black/60 font-mono"
          >
            Last played: {lastActivity.gameType} ({lastActivity.mode})
          </motion.p>
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="space-y-3"
      >
        <p className="text-xs font-mono font-bold uppercase tracking-wider text-neo-black/50">
          What would you like to do?
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              onClick={() => onSelectMode("pvp")}
              className="w-full h-16 text-base gap-3 bg-[var(--brown-primary)] text-white border-neo-black"
            >
              <Gamepad2 className="h-6 w-6" />
              <span>Play PvP</span>
            </BrutalistButton>
          </motion.div>

          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              onClick={() => onSelectMode("practice")}
              className="w-full h-16 text-base gap-3 border-2"
            >
              <Sparkles className="h-6 w-6" />
              <span>Practice</span>
            </BrutalistButton>
          </motion.div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              onClick={onGoToLive}
              className="w-full h-14 gap-2 border-2 bg-neo-white"
            >
              <Radio className="h-5 w-5" />
              <span>Browse Live Games</span>
            </BrutalistButton>
          </motion.div>

          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              onClick={onGoToTournament}
              className="w-full h-14 gap-2 border-2 bg-neo-white"
            >
              <Trophy className="h-5 w-5" />
              <span>Create Tournament</span>
            </BrutalistButton>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
