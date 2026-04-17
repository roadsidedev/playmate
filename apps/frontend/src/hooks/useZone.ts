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
      console.log("[useZone] navigateTo called:", { zone, canNavigate: canNavigate(), activeZone, isTransitioning, isInGame });
      if (canNavigate()) {
        console.log("[useZone] canNavigate=true, calling setActiveZone");
        setActiveZone(zone);
      } else {
        console.log("[useZone] canNavigate=false, blocked");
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
