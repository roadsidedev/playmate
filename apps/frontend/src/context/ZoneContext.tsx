"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { ZoneId } from "@/types/zone";

interface ZoneState {
  activeZone: ZoneId;
  previousZone: ZoneId | null;
  isTransitioning: boolean;
  isInGame: boolean;
  gameId: string | null;
}

interface ZoneContextValue extends ZoneState {
  setActiveZone: (zone: ZoneId) => void;
  goToGame: (gameId: string) => void;
  exitGame: () => void;
  canNavigate: () => boolean;
}

const ZoneContext = createContext<ZoneContextValue | null>(null);

const TRANSITION_DURATION = 0.45;

export function ZoneProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ZoneState>({
    activeZone: "lobby",
    previousZone: null,
    isTransitioning: false,
    isInGame: false,
    gameId: null,
  });

  const setActiveZone = useCallback((zone: ZoneId) => {
    console.log("[ZoneContext] setActiveZone called:", { zone, isTransitioning: state.isTransitioning, isInGame: state.isInGame, currentZone: state.activeZone });
    if (state.isTransitioning || state.isInGame) {
      console.log("[ZoneContext] setActiveZone BLOCKED:", { isTransitioning: state.isTransitioning, isInGame: state.isInGame });
      return;
    }

    setState((prev) => ({
      ...prev,
      previousZone: prev.activeZone,
      activeZone: zone,
      isTransitioning: true,
    }));

    setTimeout(() => {
      console.log("[ZoneContext] Transition complete, setting isTransitioning=false");
      setState((prev) => ({ ...prev, isTransitioning: false }));
    }, TRANSITION_DURATION * 1000);
  }, [state.isTransitioning, state.isInGame]);

  const goToGame = useCallback((gameId: string) => {
    setState((prev) => ({
      ...prev,
      previousZone: prev.activeZone,
      isInGame: true,
      gameId,
    }));
  }, []);

  const exitGame = useCallback(() => {
    setState((prev) => ({
      ...prev,
      activeZone: prev.previousZone || "lobby",
      isInGame: false,
      gameId: null,
      previousZone: null,
    }));
  }, []);

  const canNavigate = useCallback(() => {
    return !state.isTransitioning && !state.isInGame;
  }, [state.isTransitioning, state.isInGame]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    if (hash && hash !== "#game") {
      const zone = hash.replace("#", "") as ZoneId;
      if (["lobby", "tournaments", "live", "practice", "profile"].includes(zone)) {
        setState((prev) => ({ ...prev, activeZone: zone }));
      }
    }
  }, []);

  return (
    <ZoneContext.Provider
      value={{
        ...state,
        setActiveZone,
        goToGame,
        exitGame,
        canNavigate,
      }}
    >
      {children}
    </ZoneContext.Provider>
  );
}

export function useZoneContext() {
  const context = useContext(ZoneContext);
  if (!context) {
    throw new Error("useZoneContext must be used within a ZoneProvider");
  }
  return context;
}
