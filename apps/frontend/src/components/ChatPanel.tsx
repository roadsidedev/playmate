"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  message: string;
  timestamp: number;
}

interface ChatPanelProps {
  gameId: string;
  currentUserId: string;
  isOpen: boolean;
  onToggle: () => void;
  messages: ChatMessage[];
  onSendMessage: (message: string) => void;
  unreadCount?: number;
  player1Id?: string;
  player2Id?: string;
  player1WalletAddress?: string;
  player2WalletAddress?: string;
}

export function ChatPanel({
  gameId,
  currentUserId,
  isOpen,
  onToggle,
  messages,
  onSendMessage,
  unreadCount = 0,
  player1Id,
  player2Id,
  player1WalletAddress,
  player2WalletAddress,
}: ChatPanelProps) {
  const [inputMessage, setInputMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Drag state stored in refs — no setState during drag so React stays out of the hot path
  const isDraggingRef = useRef(false);
  const dragStartYRef = useRef(0);
  const currentHeightRef = useRef(35); // vh, committed on drag end
  const rafRef = useRef<number>(0);

  // Committed height drives React state only on drag end
  const [currentHeight, setCurrentHeight] = useState(35);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const formatAddress = (addr: string) =>
    addr.length > 10 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;

  const getSenderInfo = (senderId: string): { label: string; colorClass: string } => {
    if (senderId === player1Id) {
      const label = player1WalletAddress ? formatAddress(player1WalletAddress) : senderId.slice(0, 8);
      return { label, colorClass: "text-red-600" };
    }
    if (senderId === player2Id) {
      const label = player2WalletAddress ? formatAddress(player2WalletAddress) : senderId.slice(0, 8);
      return { label, colorClass: "text-blue-600" };
    }
    return { label: senderId.slice(0, 8), colorClass: "text-[color:var(--text-muted)]" };
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Handle keyboard visibility on mobile
  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => {
      if (inputRef.current && document.activeElement === inputRef.current) {
        setTimeout(() => {
          inputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 100);
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    isDraggingRef.current = true;
    dragStartYRef.current = e.touches[0].clientY;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!isDraggingRef.current || !panelRef.current) return;

    const deltaY = dragStartYRef.current - e.touches[0].clientY;

    // Cancel any pending rAF and schedule a new one — bypasses React reconciler entirely
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (!panelRef.current) return;
      const vh = window.innerHeight;
      const pct = Math.max(30, Math.min(75, currentHeightRef.current + (deltaY / vh) * 100));
      panelRef.current.style.height = `${pct}vh`;
    });
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    cancelAnimationFrame(rafRef.current);

    // Read the committed height from the DOM, snap it, then write back to React state (one render)
    if (panelRef.current) {
      const vh = window.innerHeight;
      const currentPx = panelRef.current.getBoundingClientRect().height;
      let newHeight = (currentPx / vh) * 100;

      if (newHeight < 25 || newHeight < 50) {
        newHeight = 35;
      } else if (newHeight < 65) {
        newHeight = 60;
      } else {
        newHeight = 75;
      }
      newHeight = Math.max(30, Math.min(75, newHeight));

      currentHeightRef.current = newHeight;
      setCurrentHeight(newHeight); // single React render on drag end
    }
  }, []);

  const handleSend = () => {
    if (inputMessage.trim()) {
      onSendMessage(inputMessage.trim());
      setInputMessage("");
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Determine panel height: only set on mobile, only when not on desktop
  const mobileHeight = typeof window !== "undefined" && window.innerWidth < 768
    ? `${currentHeight}vh`
    : undefined;

  return (
    <>
      {/* Chat Panel - Compact bottom sheet design */}
      {isOpen && (
        <div
          ref={panelRef}
          className={cn(
            "fixed z-[60] border border-[color:var(--card-border)] bg-[color:var(--card)] shadow-[0_20px_50px_rgba(0,0,0,0.3)] backdrop-blur-sm",
            "flex flex-col",
            "transition-[height] duration-300 ease-in-out",
            // Mobile: compact bottom sheet with dynamic height
            "bottom-0 left-0 right-0 max-h-[75vh] min-h-[280px] rounded-t-3xl",
            // Desktop: side panel on right (fixed height)
            "md:bottom-6 md:right-6 md:left-auto md:h-[420px] md:w-[350px] md:rounded-3xl md:transition-none"
          )}
          style={{ height: mobileHeight }}
        >
          {/* Draggable Handle - Bottom sheet indicator (mobile only) */}
          <div
            className="md:hidden pt-2 pb-1 flex items-center justify-center cursor-grab active:cursor-grabbing"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            role="button"
            aria-label="Drag to resize chat panel"
          >
            <div className="w-12 h-1 rounded-full bg-[color:var(--border)] opacity-50" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3 flex-shrink-0">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-[color:var(--primary)]" />
              <span className="font-semibold text-[color:var(--text-primary)]">Chat</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 rounded-full p-0 hover:bg-[color:var(--muted)] transition"
              onClick={onToggle}
              title="Close chat"
              aria-label="Close chat"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 chat-stack no-scrollbar">
            <AnimatePresence initial={false}>
              {messages.length === 0 ? (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex h-full items-center justify-center"
                >
                  <p className="text-sm text-[color:var(--text-muted)]">
                    No messages yet. Start the conversation!
                  </p>
                </motion.div>
              ) : (
                messages.map((msg, index) => {
                  const isMe = msg.sender_id === currentUserId;
                  const { label, colorClass } = getSenderInfo(msg.sender_id);
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ 
                        duration: 0.3,
                        delay: Math.min(index * 0.05, 0.3) // subtle stagger
                      }}
                      className={cn(
                        "flex flex-col gap-0.5",
                        isMe ? "items-end" : "items-start"
                      )}
                    >
                      {/* Sender label — only shown for opponent messages, above the bubble */}
                      {!isMe && (
                        <span className={cn("text-xs font-semibold px-1", colorClass)}>
                          {label}
                        </span>
                      )}
                      <div
                        className={cn(
                          "max-w-[85%] chat-bubble text-sm",
                          isMe
                            ? "bg-[color:var(--primary)] text-white rounded-2xl rounded-tr-sm shadow-sm"
                            : "bg-[color:var(--muted)] text-[color:var(--text-primary)] rounded-2xl rounded-tl-sm"
                        )}
                      >
                        <div className="whitespace-pre-wrap break-words">{msg.message}</div>
                      </div>
                      <div className="text-[10px] uppercase tracking-wider font-bold opacity-30 px-1 mt-1">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
            <div ref={messagesEndRef} />
          </div>

          {/* Input - Fixed at bottom */}
          <div className="border-t border-[color:var(--border)] p-3 md:p-4 flex-shrink-0 bg-[color:var(--card)]">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Type a message..."
                className="flex-1 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background)] px-4 py-2.5 text-sm text-[color:var(--text-primary)] placeholder:text-[color:var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--primary)] transition"
                maxLength={500}
              />
              <Button
                type="button"
                className="h-10 w-10 rounded-full p-0 flex-shrink-0"
                onClick={handleSend}
                disabled={!inputMessage.trim()}
                title="Send message"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-1.5 text-xs text-[color:var(--text-muted)] text-center hidden md:block">
              Supports emojis: 😊 🎮 👍 ❤️ 🔥
            </div>
          </div>
        </div>
      )}
    </>
  );
}
