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
          className="fixed bottom-6 left-1/2 z-40"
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
    <div className="rounded-full p-[3px] bg-neo-white/70 shadow-[0_8px_40px_rgba(0,0,0,0.15)] w-auto lg:w-[60vw] max-w-4xl transition-all duration-300">
      <div className="flex items-center gap-1 lg:gap-4 lg:justify-evenly rounded-full bg-neo-black px-2 py-2">
        {items.map(({ value, label, icon: Icon }) => {
          const isActive = activeItem === value;
          return (
            <button
              key={value}
              onClick={() => onNavigate(value)}
              className={cn(
                "relative flex h-14 w-14 items-center justify-center rounded-full transition-colors duration-200 active:scale-95 touch-manipulation",
                isActive ? "text-white" : "text-white/50 hover:text-white/80"
              )}
              aria-label={label}
            >
              {isActive && (
                <motion.div
                  layoutId={`activeNav-${layoutId}`}
                  className="absolute inset-0 rounded-full bg-[var(--brown-primary)]"
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                />
              )}
              <span className="relative z-10">
                <Icon className="h-6 w-6" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
