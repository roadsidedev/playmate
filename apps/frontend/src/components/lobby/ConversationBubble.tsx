"use client";

import React, { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

interface ConversationBubbleProps {
  sender: "system" | "user";
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export function ConversationBubble({
  sender,
  children,
  className,
  delay = 0,
}: ConversationBubbleProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut", delay }}
      className={cn(
        "flex",
        sender === "system" ? "justify-start" : "justify-end"
      )}
    >
      <div
        className={cn(
          "max-w-[85%] sm:max-w-[75%] px-3 py-2 text-sm",
          sender === "system"
            ? "bg-neo-platinum/60 border border-neo-black/20 rounded-lg rounded-bl-sm"
            : "bg-[var(--brown-primary)] text-white rounded-lg rounded-br-sm",
          className
        )}
      >
        {children}
      </div>
    </motion.div>
  );
}

interface ChoiceChipProps {
  label: string;
  onClick: () => void;
  variant?: "primary" | "secondary" | "chip";
  disabled?: boolean;
  selected?: boolean;
  className?: string;
}

export function ChoiceChip({
  label,
  onClick,
  variant = "chip",
  disabled = false,
  selected = false,
  className,
}: ChoiceChipProps) {
  const variantStyles = {
    primary: "bg-[var(--brown-primary)] text-white border-neo-black hover:bg-[var(--brown-hover)]",
    secondary: "bg-neo-white text-neo-black border-neo-black hover:bg-neo-platinum",
    chip: "bg-neo-white text-neo-black border-neo-black/30 hover:bg-neo-platinum hover:border-neo-black",
  };

  return (
    <motion.button
      whileTap={!disabled ? { scale: 0.96 } : {}}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-8 sm:h-10 px-3 sm:px-4 border text-xs sm:text-sm font-mono font-bold transition-colors",
        selected
          ? "bg-[var(--brown-primary)] text-white border-[var(--brown-primary)]"
          : variantStyles[variant],
        disabled && !selected && "opacity-30 pointer-events-none",
        className
      )}
    >
      {label}
    </motion.button>
  );
}

interface UserResponseBubbleProps {
  text: string;
  delay?: number;
}

export function UserResponseBubble({ text, delay = 0 }: UserResponseBubbleProps) {
  return (
    <ConversationBubble sender="user" delay={delay}>
      <span className="font-mono text-xs sm:text-sm font-semibold">{text}</span>
    </ConversationBubble>
  );
}

function TypingText({ text, delay = 0 }: { text: string; delay?: number }) {
  const [displayed, setDisplayed] = React.useState("");

  useEffect(() => {
    setDisplayed("");
    let i = 0;
    const startTimeout = setTimeout(() => {
      const timer = setInterval(() => {
        i++;
        setDisplayed(text.slice(0, i));
        if (i >= text.length) clearInterval(timer);
      }, 20);
      return () => clearInterval(timer);
    }, delay * 1000);
    return () => clearTimeout(startTimeout);
  }, [text, delay]);

  return (
    <>
      {displayed}
      {displayed.length < text.length && (
        <motion.span
          animate={{ opacity: [1, 0] }}
          transition={{ duration: 0.5, repeat: Infinity, ease: "linear" }}
          className="inline-block w-px h-[0.85em] bg-current align-text-bottom ml-px"
        />
      )}
    </>
  );
}

interface SystemMessageBubbleProps {
  text: string;
  delay?: number;
}

export function SystemMessageBubble({ text, delay = 0 }: SystemMessageBubbleProps) {
  return (
    <ConversationBubble sender="system" delay={delay}>
      <span className="font-mono text-xs sm:text-sm font-bold italic">
        <TypingText text={text} delay={delay} />
      </span>
    </ConversationBubble>
  );
}

interface LoadingBubbleProps {
  text?: string;
  delay?: number;
}

export function LoadingBubble({ text = "Loading...", delay = 0 }: LoadingBubbleProps) {
  return (
    <ConversationBubble sender="system" delay={delay}>
      <div className="flex items-center gap-2">
        <div className="flex gap-1">
          <div className="w-1.5 h-1.5 bg-neo-black/40 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
          <div className="w-1.5 h-1.5 bg-neo-black/40 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
          <div className="w-1.5 h-1.5 bg-neo-black/40 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
        </div>
        {text && <span className="font-mono text-xs text-neo-black/60">{text}</span>}
      </div>
    </ConversationBubble>
  );
}
