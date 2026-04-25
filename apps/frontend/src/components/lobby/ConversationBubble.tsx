"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

// Chess knight SVG path for Mate avatar
function MateAvatar({ isTyping = false }: { isTyping?: boolean }) {
  return (
    <motion.div
      className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center"
      style={{ background: "var(--brown-primary, #8B4513)" }}
      animate={
        isTyping
          ? { scale: [1, 1.08, 1], transition: { duration: 0.6, repeat: Infinity } }
          : { y: [0, -2, 0], transition: { duration: 4, repeat: Infinity, ease: "easeInOut" } }
      }
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="white"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Chess knight silhouette */}
        <path d="M19 22H5v-2h14v2M13 2V2C11 2 9.5 2.5 8 4c-1 1-1.5 2.5-1.5 4 0 1 .2 2 .6 2.8L5 14h9l-1-2h2l1-3c.5-1 .5-2.5 0-4-.5-1.5-1.5-2.5-3-3z" />
      </svg>
    </motion.div>
  );
}

interface ConversationBubbleProps {
  sender: "system" | "user";
  children: React.ReactNode;
  className?: string;
  delay?: number;
  showAvatar?: boolean;
  isTyping?: boolean;
}

export function ConversationBubble({
  sender,
  children,
  className,
  delay = 0,
  showAvatar = false,
  isTyping = false,
}: ConversationBubbleProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 20,
        delay,
      }}
      className={cn(
        "flex w-full items-end gap-2",
        sender === "system" ? "justify-start" : "justify-end"
      )}
    >
      {sender === "system" && showAvatar && (
        <MateAvatar isTyping={isTyping} />
      )}
      {sender === "system" && !showAvatar && (
        <div className="w-7 shrink-0" />
      )}
      <div
        className={cn(
          "max-w-[58%] md:max-w-[50%] px-4 py-3 md:px-6 md:py-4 text-base md:text-xl shadow-lg transition-all duration-300",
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
    primary: "bg-gradient-to-br from-[var(--brown-primary)] to-[#5D2E0A] text-white border-[#8B4513]/30 hover:shadow-lg",
    secondary: "bg-white text-[#3d1f0a] border-[#8B4513]/20 hover:bg-[#fff9f5]",
    chip: "bg-white/80 backdrop-blur-sm text-[#3d1f0a] border-[#8B4513]/10 hover:border-[#8B4513]/40 hover:bg-white",
  };

  const colorStyle = color
    ? { backgroundColor: color, borderColor: color }
    : undefined;

  const selectedColorStyle = color && selected
    ? { backgroundColor: color, borderColor: color, boxShadow: `0 5px 15px ${color}66` }
    : undefined;

  return (
    <motion.button
      whileHover={{ scale: 1.05, translateY: -2 }}
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      disabled={disabled}
      style={selected ? selectedColorStyle : colorStyle}
      className={cn(
        "h-10 md:h-14 px-4 md:px-8 border-[3px] text-sm md:text-lg font-bold transition-all duration-300 rounded-xl md:rounded-2xl shadow-sm",
        color
          ? "text-white"
          : selected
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
  showAvatar?: boolean;
}

export function SystemMessageBubble({ text, delay = 0, showAvatar = true }: SystemMessageBubbleProps) {
  const [isTyping, setIsTyping] = useState(true);

  return (
    <ConversationBubble sender="system" delay={delay} showAvatar={showAvatar} isTyping={isTyping}>
      <span className="font-bold tracking-tight">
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
    <ConversationBubble sender="system" delay={delay} showAvatar isTyping>
      <div className="flex items-center gap-2.5">
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: "rgba(61,31,10,0.4)" }}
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
        {text && <span className="font-mono text-xs text-[#3d1f0a]/60">{text}</span>}
      </div>
    </ConversationBubble>
  );
}
