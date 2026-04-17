"use client";

import { useEffect, useRef } from "react";
import { useZoneContext } from "@/context/ZoneContext";
import type { ZoneId } from "@/types/zone";

const VALID_ZONES: ZoneId[] = ["lobby", "tournaments", "live", "practice", "profile"];

export function useHashSync() {
  const { setActiveZone, isInGame, canNavigate } = useZoneContext();
  const initialized = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || isInGame) return;

    const handleHashChange = () => {
      const hash = window.location.hash;
      const zone = hash.replace("#", "") as ZoneId;

      if (VALID_ZONES.includes(zone)) {
        if (canNavigate()) {
          setActiveZone(zone);
        }
      }
    };

    window.addEventListener("hashchange", handleHashChange);

    if (!initialized.current) {
      initialized.current = true;
      const initialHash = window.location.hash;
      if (initialHash) {
        handleHashChange();
      }
    }

    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [setActiveZone, isInGame, canNavigate]);
}

export function useUpdateHash(zone: ZoneId) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.location.hash !== `#${zone}`) {
      window.history.replaceState(null, "", `#${zone}`);
    }
  }, [zone]);
}