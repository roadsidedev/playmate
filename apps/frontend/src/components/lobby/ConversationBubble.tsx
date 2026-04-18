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
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ 
        type: "spring",
        stiffness: 260,
        damping: 20,
        delay 
      }}
      className={cn(
        "flex w-full",
        sender === "system" ? "justify-start" : "justify-end"
      )}
    >
      <div
        className={cn(
          "max-w-[85%] md:max-w-[70%] px-4 py-3 md:px-6 md:py-4 text-base md:text-xl shadow-lg transition-all duration-300",
          sender === "system"
            ? "bg-white/95 backdrop-blur-md border-[3px] border-[#8B4513]/20 text-[#3d1f0a] rounded-[2rem] rounded-bl-[0.5rem]"
            : "bg-gradient-to-br from-[var(--brown-primary)] to-[#5D2E0A] text-white rounded-[2rem] rounded-br-[0.5rem] shadow-[0_10px_30px_rgba(139,69,19,0.3)]",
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
    primary: "bg-gradient-to-br from-[var(--brown-primary)] to-[#5D2E0A] text-white border-[#8B4513]/30 hover:shadow-lg",
    secondary: "bg-white text-[#3d1f0a] border-[#8B4513]/20 hover:bg-[#fff9f5]",
    chip: "bg-white/80 backdrop-blur-sm text-[#3d1f0a] border-[#8B4513]/10 hover:border-[#8B4513]/40 hover:bg-white",
  };

  return (
    <motion.button
      whileHover={{ scale: 1.05, translateY: -2 }}
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-10 md:h-14 px-4 md:px-8 border-[3px] text-sm md:text-lg font-bold transition-all duration-300 rounded-xl md:rounded-2xl shadow-sm",
        selected
          ? "bg-[var(--brown-primary)] text-white border-[#8B4513] shadow-[0_5px_15px_rgba(139,69,19,0.4)]"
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
      <span className="font-bold tracking-tight">{text}</span>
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
      <span className="font-bold tracking-tight">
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
