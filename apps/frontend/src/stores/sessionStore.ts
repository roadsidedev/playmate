"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type GameType = "checkers" | "chess" | "poker";
export type PlayMode = "pvp" | "practice";

interface SessionState {
  lastVisitDate: string | null;
  lastActivityAt: number | null;
  visitCount: number;
  lastGameType: GameType | null;
  lastMode: PlayMode | null;
  lastStake: string | null;
  lastRuleType: string | null;
  currentStreak: number;
  recordVisit: () => void;
  updatePreferences: (prefs: {
    gameType?: GameType;
    mode?: PlayMode;
    stake?: string;
    ruleType?: string;
  }) => void;
  recordGameResult: (result: "win" | "loss" | "draw", isFreePlay: boolean) => void;
  isFirstVisitOfDay: () => boolean;
  getGreeting: () => { time: string; isFirstVisit: boolean; streak: number };
  getLastActivity: () => { mode: PlayMode; gameType: GameType } | null;
  touchActivity: () => void;
}

const getTimeBasedGreeting = (): string => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 21) return "evening";
  return "night";
};

const getTodayDateString = (): string => {
  return new Date().toISOString().split("T")[0];
};

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => ({
      lastVisitDate: null,
      lastActivityAt: null,
      visitCount: 0,
      lastGameType: null,
      lastMode: null,
      lastStake: null,
      lastRuleType: null,
      currentStreak: 0,

      recordVisit: () => {
        const today = getTodayDateString();
        set((state) => ({
          lastVisitDate: today,
          lastActivityAt: Date.now(),
          visitCount: state.lastVisitDate === today ? state.visitCount : state.visitCount + 1,
        }));
      },

      recordGameResult: (result, isFreePlay) => {
        if (isFreePlay) return;
        set((state) => {
          if (result === "win") return { currentStreak: state.currentStreak > 0 ? state.currentStreak + 1 : 1 };
          if (result === "loss") return { currentStreak: state.currentStreak < 0 ? state.currentStreak - 1 : -1 };
          return { currentStreak: 0 };
        });
      },

      updatePreferences: (prefs) => {
        set((state) => ({
          ...(prefs.gameType !== undefined && { lastGameType: prefs.gameType }),
          ...(prefs.mode !== undefined && { lastMode: prefs.mode }),
          ...(prefs.stake !== undefined && { lastStake: prefs.stake }),
          ...(prefs.ruleType !== undefined && { lastRuleType: prefs.ruleType }),
        }));
      },

      isFirstVisitOfDay: () => {
        const today = getTodayDateString();
        return get().lastVisitDate !== today;
      },

      getGreeting: () => {
        const isFirst = get().isFirstVisitOfDay();
        return {
          time: getTimeBasedGreeting(),
          isFirstVisit: isFirst,
          streak: get().currentStreak,
        };
      },

      getLastActivity: () => {
        const { lastMode, lastGameType } = get();
        if (!lastMode || !lastGameType) return null;
        return { mode: lastMode, gameType: lastGameType };
      },

      touchActivity: () => {
        set({ lastActivityAt: Date.now() });
      },
    }),
    {
      name: "playmate-session",
    }
  )
);
