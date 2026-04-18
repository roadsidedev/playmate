"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Gamepad2, Trophy, Radio, Sparkles, User } from "lucide-react";
import { useZone } from "@/hooks/useZone";
import { ZONE_LABELS, ZONE_ORDER } from "@/types/zone";
import type { ZoneId } from "@/types/zone";
import { cn } from "@/lib/utils";

const ZONE_ICONS: Record<ZoneId, React.ReactNode> = {
  lobby: <Gamepad2 className="w-5 h-5 md:w-6 md:h-6" />,
  tournaments: <Trophy className="w-5 h-5 md:w-6 md:h-6" />,
  live: <Radio className="w-5 h-5 md:w-6 md:h-6" />,
  practice: <Sparkles className="w-5 h-5 md:w-6 md:h-6" />,
  profile: <User className="w-5 h-5 md:w-6 md:h-6" />,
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
    if (zone === activeZone) return;
    if (!isTransitioning) {
      navigateTo(zone);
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
          className="fixed bottom-6 left-1/2 px-4 w-max z-[99999]"
          style={{
            x: '-50%',
          }}
        >
          <div id="tour-navigation" className="flex items-center gap-1 md:gap-2 p-1.5 md:p-2.5 bg-neo-white border-2 border-neo-black shadow-[6px_6px_0px_0px_var(--neo-black)] rounded-full" style={{ maxWidth: '95vw' }}>
            {ZONE_ORDER.map((zone) => {
              const isActive = activeZone === zone;

              return (
                <button
                  key={zone}
                  onClick={() => handleNavClick(zone)}
                  disabled={isTransitioning}
                  className={cn(
                    "relative flex items-center justify-center w-12 h-12 md:w-16 md:h-16 rounded-full transition-all duration-200 active:scale-95 touch-manipulation",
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