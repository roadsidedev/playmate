"use client";

import { useCallback } from "react";
import { useZoneContext } from "@/context/ZoneContext";
import { useUpdateHash } from "./useHashSync";
import type { ZoneId } from "@/types/zone";

export function useZone() {
  const { activeZone, previousZone, isTransitioning, isInGame, gameId, setActiveZone, goToGame, exitGame, canNavigate } =
    useZoneContext();

  useUpdateHash(activeZone);

  const navigateTo = useCallback(
    (zone: ZoneId) => {
      if (canNavigate()) {
        setActiveZone(zone);
      }
    },
    [canNavigate, setActiveZone]
  );

  return {
    activeZone,
    previousZone,
    isTransitioning,
    isInGame,
    gameId,
    navigateTo,
    goToGame,
    exitGame,
    canNavigate,
  };
}