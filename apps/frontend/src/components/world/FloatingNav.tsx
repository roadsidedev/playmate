"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Gamepad2, Trophy, Radio, Sparkles, User } from "lucide-react";
import { useZone } from "@/hooks/useZone";
import { ZONE_LABELS, ZONE_ORDER } from "@/types/zone";
import type { ZoneId } from "@/types/zone";
import { cn } from "@/lib/utils";

const ZONE_ICONS: Record<ZoneId, React.ReactNode> = {
  lobby: <Gamepad2 className="w-5 h-5" />,
  tournaments: <Trophy className="w-5 h-5" />,
  live: <Radio className="w-5 h-5" />,
  practice: <Sparkles className="w-5 h-5" />,
  profile: <User className="w-5 h-5" />,
};

export function FloatingNav() {
  const { activeZone, navigateTo, isTransitioning, isInGame } = useZone();
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    if (isInGame) {
      setIsVisible(false);
      return;
    }
    setIsVisible(true);
  }, [isInGame]);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        setIsVisible(false);
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        setIsVisible(true);
      }
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);

    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const handleNavClick = useCallback((zone: ZoneId) => {
    console.log("[FloatingNav] handleNavClick fired:", { zone, activeZone, isTransitioning });
    if (zone === activeZone) {
      console.log("[FloatingNav] Blocked: zone === activeZone");
      return;
    }
    if (!isTransitioning) {
      console.log("[FloatingNav] Calling navigateTo:", zone);
      navigateTo(zone);
    } else {
      console.log("[FloatingNav] Blocked: isTransitioning is true");
    }
  }, [activeZone, isTransitioning, navigateTo]);

  return (
    <AnimatePresence>
      {isVisible && !isInGame && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ duration: 0.3, ease: "backOut" }}
          className="fixed bottom-6 left-1/2 px-4 w-max z-[99999] debug-nav-wrapper"
          style={{
            x: '-50%',
          }}
          onClick={(e) => {
            console.log("[FloatingNav] RAW click on wrapper:", { target: (e.target as HTMLElement).tagName, currentTarget: (e.currentTarget as HTMLElement).className });
          }}
          onPointerDown={(e) => {
            console.log("[FloatingNav] RAW pointerdown on wrapper:", { target: (e.target as HTMLElement).tagName, x: e.clientX, y: e.clientY });
          }}
        >
          <div id="tour-navigation" className="flex items-center gap-1 p-1.5 bg-neo-white border-2 border-neo-black shadow-[6px_6px_0px_0px_var(--neo-black)] rounded-full" style={{ maxWidth: '95vw' }}>
            {ZONE_ORDER.map((zone) => {
              const isActive = activeZone === zone;

              return (
                <button
                  key={zone}
                  onClick={(e) => {
                    console.log("[FloatingNav] Button onClick native:", zone, { target: (e.target as HTMLElement).tagName });
                    handleNavClick(zone);
                  }}
                  disabled={isTransitioning}
                  className={cn(
                    "relative flex items-center justify-center w-12 h-12 rounded-full transition-all duration-200 active:scale-95 touch-manipulation",
                    isActive
                      ? "bg-[var(--brown-primary)] text-white shadow-inner"
                      : "bg-transparent text-neo-black hover:bg-neo-platinum",
                    isTransitioning && "opacity-50 cursor-not-allowed"
                  )}
                  aria-label={ZONE_LABELS[zone]}
                >
                  <span className="relative z-10">{ZONE_ICONS[zone]}</span>

                  {isActive && (
                    <motion.div
                      layoutId="activeNavIndicator"
                      className="absolute inset-0 rounded-full border-2 border-neo-black bg-[var(--brown-primary)] pointer-events-none"
                      transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
