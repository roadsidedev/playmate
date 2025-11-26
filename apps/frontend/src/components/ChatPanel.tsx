"use client";

import { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
}

export function ChatPanel({
  gameId,
  currentUserId,
  isOpen,
  onToggle,
  messages,
  onSendMessage,
  unreadCount = 0,
}: ChatPanelProps) {
  const [inputMessage, setInputMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Draggable handle state (for resizing panel)
  const [isDragging, setIsDragging] = useState(false);
  const [dragStartY, setDragStartY] = useState(0);
  const [currentHeight, setCurrentHeight] = useState(35); // Default 35vh
  const [dragOffset, setDragOffset] = useState(0);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Handle keyboard visibility on mobile
  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => {
      // When keyboard opens on mobile, the viewport height changes
      // Scroll the input into view to ensure it's visible
      if (inputRef.current && document.activeElement === inputRef.current) {
        setTimeout(() => {
          inputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }, 100);
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen]);

  // Draggable handle handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    setIsDragging(true);
    setDragStartY(e.touches[0].clientY);
    setDragOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;

    const currentY = e.touches[0].clientY;
    const deltaY = dragStartY - currentY; // Positive = dragging up, negative = dragging down
    setDragOffset(deltaY);
  };

  const handleTouchEnd = () => {
    if (!isDragging) return;

    setIsDragging(false);

    // Calculate new height based on drag offset
    const viewportHeight = window.innerHeight;
    const dragPercentage = (dragOffset / viewportHeight) * 100;
    let newHeight = currentHeight + dragPercentage;

    // Snap to predefined heights
    if (newHeight < 25) {
      newHeight = 35; // Snap to default
    } else if (newHeight < 50) {
      newHeight = 35; // Snap to default
    } else if (newHeight < 65) {
      newHeight = 60; // Snap to medium
    } else {
      newHeight = 75; // Snap to large
    }

    // Ensure it stays within bounds
    newHeight = Math.max(30, Math.min(75, newHeight));

    setCurrentHeight(newHeight);
    setDragOffset(0);
  };

  // Calculate effective height with drag offset
  const getEffectiveHeight = () => {
    if (!isDragging) return `${currentHeight}vh`;

    const viewportHeight = window.innerHeight;
    const dragPercentage = (dragOffset / viewportHeight) * 100;
    const effectiveHeight = Math.max(
      30,
      Math.min(75, currentHeight + dragPercentage),
    );
    return `${effectiveHeight}vh`;
  };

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

  return (
    <>
      {/* Chat Panel - Compact bottom sheet design */}
      {isOpen && (
        <div
          className={cn(
            "fixed z-[60] border border-[color:var(--card-border)] bg-[color:var(--card)] shadow-[0_20px_50px_rgba(0,0,0,0.3)] backdrop-blur-sm",
            "flex flex-col",
            isDragging
              ? "transition-none"
              : "transition-all duration-300 ease-in-out",
            // Mobile: compact bottom sheet with dynamic height
            "bottom-0 left-0 right-0 max-h-[75vh] min-h-[280px] rounded-t-3xl",
            // Desktop: side panel on right (fixed height)
            "md:bottom-6 md:right-6 md:left-auto md:h-[420px] md:w-[350px] md:rounded-3xl",
          )}
          style={{
            height: window.innerWidth < 768 ? getEffectiveHeight() : undefined,
          }}
        >
          {/* Draggable Handle - Bottom sheet indicator (mobile only) */}
          <div
            className={cn(
              "md:hidden pt-2 pb-1 flex items-center justify-center cursor-grab active:cursor-grabbing",
              isDragging && "bg-[color:var(--muted)]/30",
            )}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            role="button"
            aria-label="Drag to resize chat panel"
          >
            <div
              className={cn(
                "w-12 h-1 rounded-full bg-[color:var(--border)] transition-opacity",
                isDragging ? "opacity-100" : "opacity-50",
              )}
            ></div>
          </div>

          {/* Header */}
          <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3 flex-shrink-0">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-[color:var(--primary)]" />
              <span className="font-semibold text-[color:var(--text-primary)]">
                Chat
              </span>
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
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <p className="text-sm text-[color:var(--text-muted)]">
                  No messages yet. Start the conversation!
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.sender_id === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col gap-1",
                      isMe ? "items-end" : "items-start",
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                        isMe
                          ? "bg-[color:var(--primary)] text-white"
                          : "bg-[color:var(--muted)] text-[color:var(--text-primary)]",
                      )}
                    >
                      {!isMe && (
                        <div className="mb-1 text-xs font-semibold opacity-70">
                          {msg.sender_name}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap break-words">
                        {msg.message}
                      </div>
                    </div>
                    <div className="text-xs text-[color:var(--text-muted)] px-1">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                );
              })
            )}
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
