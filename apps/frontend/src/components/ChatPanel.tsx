"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { PhysicsWallpaper } from "@/components/PhysicsWallpaper";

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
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

  const isDraggingRef = useRef(false);
  const dragStartYRef = useRef(0);
  const currentHeightRef = useRef(35);
  const rafRef = useRef<number>(0);

  const [currentHeight, setCurrentHeight] = useState(35);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const nameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const msg of messages) {
      if (!map.has(msg.sender_id) && msg.sender_name) {
        map.set(msg.sender_id, msg.sender_name);
      }
    }
    if (player1Id && !map.has(player1Id)) {
      map.set(player1Id, player1WalletAddress ? player1WalletAddress.slice(0, 6) : "Player 1");
    }
    if (player2Id && !map.has(player2Id)) {
      map.set(player2Id, player2WalletAddress ? player2WalletAddress.slice(0, 6) : "Player 2");
    }
    return map;
  }, [messages, player1Id, player2Id, player1WalletAddress, player2WalletAddress]);

  const getSenderName = (senderId: string): string => {
    return nameMap.get(senderId) ?? senderId.slice(0, 8);
  };

  const getSenderColor = (senderId: string): string => {
    if (senderId === player1Id) return "text-red-500";
    if (senderId === player2Id) return "text-blue-500";
    return "text-[color:var(--text-muted)]";
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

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
      setCurrentHeight(newHeight);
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

  const mobileHeight = typeof window !== "undefined" && window.innerWidth < 768
    ? `${currentHeight}vh`
    : undefined;

  const messageGroups = useMemo(() => {
    const groups: { senderId: string; messages: ChatMessage[] }[] = [];
    for (const msg of messages) {
      const last = groups[groups.length - 1];
      if (last && last.senderId === msg.sender_id) {
        last.messages.push(msg);
      } else {
        groups.push({ senderId: msg.sender_id, messages: [msg] });
      }
    }
    return groups;
  }, [messages]);

  return (
    <>
      {isOpen && (
        <div
          ref={panelRef}
          className={cn(
            "fixed z-[60] border border-[color:var(--card-border)] bg-[color:var(--card)] shadow-[0_20px_50px_rgba(0,0,0,0.3)] backdrop-blur-sm",
            "flex flex-col",
            "transition-[height] duration-300 ease-in-out",
            "bottom-0 left-0 right-0 max-h-[75vh] min-h-[280px] rounded-t-3xl",
            "md:bottom-6 md:right-6 md:left-auto md:h-[420px] md:w-[350px] md:rounded-3xl md:transition-none"
          )}
          style={{ height: mobileHeight }}
        >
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

          <div className="flex-1 overflow-y-auto px-3 py-2 chat-stack no-scrollbar relative">
            {/* Chat wallpaper background - WhatsApp style */}
            <div 
              className="absolute inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat opacity-40"
              style={{
                backgroundImage: 'url(/chat-wallpaper.png)',
              }}
            />
            
            {/* Physics wallpaper layered behind chat messages */}
            <PhysicsWallpaper className="opacity-30" />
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
                messageGroups.map((group, groupIdx) => {
                  const isMe = group.senderId === currentUserId;
                  const senderName = getSenderName(group.senderId);
                  const senderColor = getSenderColor(group.senderId);
                  const initials = getInitials(senderName);

                  return (
                    <motion.div
                      key={`${group.senderId}-${groupIdx}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className={cn(
                        "flex gap-2 mb-3",
                        isMe ? "flex-row-reverse" : "flex-row"
                      )}
                    >
                      {/* Avatar */}
                      <div className="flex-shrink-0 mt-auto">
                        <div className={cn(
                          "w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white",
                          isMe ? "bg-[color:var(--primary)]" : "bg-[color:var(--muted)]"
                        )}>
                          {initials}
                        </div>
                      </div>

                      {/* Message bubbles */}
                      <div className={cn(
                        "flex flex-col",
                        isMe ? "items-end" : "items-start"
                      )}>
                        {/* Sender name — only on first message of group, for opponent */}
                        {!isMe && (
                          <span className={cn("text-[11px] font-semibold mb-0.5 px-1", senderColor)}>
                            {senderName}
                          </span>
                        )}

                        {group.messages.map((msg, i) => {
                          const isFirst = i === 0;
                          const isLast = i === group.messages.length - 1;
                          const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          });

                          return (
                            <div
                              key={msg.id}
                              className={cn(
                                "max-w-[75%] text-sm px-3 py-1.5",
                                isMe
                                  ? "bg-[color:var(--primary)] text-white"
                                  : "bg-[color:var(--muted)] text-[color:var(--text-primary)]",
                                isFirst && isLast && "rounded-2xl",
                                isFirst && !isLast && (isMe ? "rounded-2xl rounded-br-md" : "rounded-2xl rounded-bl-md"),
                                !isFirst && isLast && (isMe ? "rounded-2xl rounded-tr-md" : "rounded-2xl rounded-tl-md"),
                                !isFirst && !isLast && "rounded-lg",
                                i > 0 && "-mt-1"
                              )}
                            >
                              <div className="whitespace-pre-wrap break-words inline-block">{msg.message}</div>
                              <span className={cn(
                                "text-[9px] ml-2 inline-block align-bottom opacity-50",
                                isMe ? "text-white" : "text-[color:var(--text-muted)]"
                              )}>
                                {timeStr}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
            <div ref={messagesEndRef} />
          </div>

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
          </div>
        </div>
      )}
    </>
  );
}
