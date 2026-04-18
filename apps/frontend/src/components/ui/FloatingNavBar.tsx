"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import type { ComponentType, SVGProps } from "react";

type NavItem<T extends string> = {
  value: T;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

type Props<T extends string> = {
  items: NavItem<T>[];
  activeItem: T;
  onNavigate: (value: T) => void;
  isVisible?: boolean;
};

export function FloatingNavBar<T extends string>({
  items,
  activeItem,
  onNavigate,
  isVisible = true,
}: Props<T>) {
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        setInputFocused(true);
      }
    };
    const handleFocusOut = (e: FocusEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        setInputFocused(false);
      }
    };
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const show = isVisible && !inputFocused;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="nav"
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ duration: 0.3, ease: "backOut" }}
          className="fixed bottom-6 left-1/2 z-40 px-4 w-full"
          style={{ x: "-50%" }}
        >
          <NavPill items={items} activeItem={activeItem} onNavigate={onNavigate} layoutId="nav" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function NavPill<T extends string>({
  items,
  activeItem,
  onNavigate,
  layoutId,
}: Omit<Props<T>, "isVisible"> & { layoutId: string }) {
  return (
    <div className="rounded-full p-1 bg-white/20 backdrop-blur-2xl border-2 border-white shadow-[0_20px_50px_rgba(0,0,0,0.3)] transition-all duration-500 hover:shadow-[0_25px_60px_rgba(0,0,0,0.4)] max-w-2xl mx-auto sm:max-w-3xl md:max-w-4xl lg:max-w-5xl">
      <div className="flex items-center gap-0 sm:gap-0 md:gap-0 rounded-full bg-black/60 px-3 py-2 md:px-4 md:py-3 justify-between w-full">
        {items.map(({ value, label, icon: Icon }) => {
          const isActive = activeItem === value;
          return (
            <button
              key={value}
              onClick={() => onNavigate(value)}
              className={cn(
                "relative flex h-12 w-12 sm:h-14 sm:w-14 md:h-16 md:w-16 items-center justify-center rounded-full transition-all duration-300 active:scale-90 touch-manipulation group flex-shrink-0",
                isActive ? "text-white" : "text-white/50 hover:text-white/70"
              )}
              aria-label={label}
            >
              {isActive && (
                <motion.div
                  layoutId={`activeNav-${layoutId}`}
                  className="absolute inset-0 rounded-full bg-gradient-to-br from-[var(--brown-primary)] to-[#8B4513] shadow-[0_0_20px_rgba(139,69,19,0.4)]"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              )}
              <span className="relative z-10">
                <Icon className={cn("h-5 w-5 sm:h-6 sm:w-6 md:h-7 md:w-7 transition-transform duration-300 group-hover:scale-110", isActive && "scale-110")} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
