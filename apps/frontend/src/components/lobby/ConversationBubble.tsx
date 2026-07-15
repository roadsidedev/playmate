"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface ConversationBubbleProps {
  sender: "system" | "user";
  children: React.ReactNode;
  className?: string;
  delay?: number;
  isTyping?: boolean;
}

export function ConversationBubble({
  sender,
  children,
  className,
  delay = 0,
  isTyping = false,
}: ConversationBubbleProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 24,
        delay,
      }}
      className={cn(
        "flex w-full items-end gap-2",
        sender === "system" ? "justify-start" : "justify-end"
      )}
    >
      <div
        className={cn(
          "max-w-[60%] md:max-w-[52%] px-5 py-4 md:px-7 md:py-5 text-base md:text-lg leading-relaxed transition-all duration-300",
          sender === "system"
            ? "bg-[color:var(--surface-elevated)]/90 backdrop-blur-sm text-[color:var(--text-primary)] rounded-2xl rounded-bl-md shadow-[0_4px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_24px_rgba(0,0,0,0.2)]"
            : "bg-gradient-to-br from-[var(--brown-primary)] to-[#5D2E0A] text-white rounded-2xl rounded-br-md shadow-[0_4px_20px_rgba(139,69,19,0.25)]",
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
  color?: string;
  disabled?: boolean;
  selected?: boolean;
  className?: string;
}

export function ChoiceChip({
  label,
  onClick,
  variant = "chip",
  color,
  disabled = false,
  selected = false,
  className,
}: ChoiceChipProps) {
  const variantStyles = {
    primary: "bg-gradient-to-br from-[var(--brown-primary)] to-[#5D2E0A] text-white border-transparent hover:shadow-lg",
    secondary: "bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)] border-[color:var(--divider)] hover:bg-[color:var(--surface-muted)]",
    chip: "bg-[color:var(--surface-elevated)]/80 backdrop-blur-sm text-[color:var(--text-primary)] border-[color:var(--divider)] hover:border-[color:var(--brown-primary)]/30 hover:bg-[color:var(--surface-elevated)]",
  };

  const colorStyle = color
    ? { backgroundColor: color, borderColor: color }
    : undefined;

  const selectedColorStyle = color && selected
    ? { backgroundColor: color, borderColor: color, boxShadow: `0 4px 12px ${color}55` }
    : undefined;

  return (
    <motion.button
      whileHover={{ scale: 1.03, translateY: -1 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      disabled={disabled}
      style={selected ? selectedColorStyle : colorStyle}
      className={cn(
        "h-10 md:h-13 px-5 md:px-7 border text-sm md:text-base font-semibold transition-all duration-200 rounded-xl md:rounded-2xl",
        color
          ? "text-white"
          : selected
            ? "bg-[var(--brown-primary)] text-white border-transparent shadow-[0_4px_12px_rgba(139,69,19,0.3)]"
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
      <span className="font-semibold tracking-tight">{text}</span>
    </ConversationBubble>
  );
}

function TypingText({
  text,
  delay = 0,
  onTypingChange,
}: {
  text: string;
  delay?: number;
  onTypingChange?: (isTyping: boolean) => void;
}) {
  const [displayed, setDisplayed] = React.useState("");

  useEffect(() => {
    setDisplayed("");
    onTypingChange?.(true);
    let i = 0;
    const startTimeout = setTimeout(() => {
      const timer = setInterval(() => {
        i++;
        setDisplayed(text.slice(0, i));
        if (i >= text.length) {
          clearInterval(timer);
          onTypingChange?.(false);
        }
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
  const [isTyping, setIsTyping] = useState(true);

  return (
    <ConversationBubble sender="system" delay={delay} isTyping={isTyping}>
      <span className="font-semibold tracking-tight">
        <TypingText text={text} delay={delay} onTypingChange={setIsTyping} />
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
    <ConversationBubble sender="system" delay={delay} isTyping>
      <div className="flex items-center gap-2.5">
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-[color:var(--text-muted)]/40"
              animate={{ y: [0, -4, 0] }}
              transition={{
                duration: 0.7,
                repeat: Infinity,
                delay: i * 0.15,
                ease: "easeInOut",
              }}
            />
          ))}
        </div>
        {text && <span className="font-mono text-xs text-[color:var(--text-muted)]/60">{text}</span>}
      </div>
    </ConversationBubble>
  );
}
