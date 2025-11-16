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
}

export function ChatPanel({
  gameId,
  currentUserId,
  isOpen,
  onToggle,
  messages,
  onSendMessage,
}: ChatPanelProps) {
  const [inputMessage, setInputMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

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
      {/* Chat Toggle Button */}
      {!isOpen && (
        <Button
          type="button"
          variant="ghost"
          className="fixed bottom-24 right-4 md:bottom-6 md:right-6 z-50 h-14 w-14 rounded-full border-2 border-[color:var(--primary)] bg-[color:var(--card)] shadow-xl transition hover:bg-[color:var(--primary)]/10 hover:scale-110"
          onClick={onToggle}
          title="Open chat"
          aria-label="Open chat"
        >
          <MessageCircle className="h-6 w-6 text-[color:var(--primary)]" />
        </Button>
      )}

      {/* Chat Panel */}
      {isOpen && (
        <div
          className={cn(
            "fixed z-50 border border-[color:var(--card-border)] bg-[color:var(--card)] shadow-[0_20px_50px_rgba(0,0,0,0.3)] backdrop-blur-sm",
            "flex flex-col",
            // Mobile: bottom sheet style
            "bottom-0 left-0 right-0 h-[60vh] rounded-t-3xl md:rounded-3xl",
            // Desktop: side panel
            "md:bottom-6 md:right-6 md:left-auto md:h-[500px] md:w-[350px]"
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-[color:var(--primary)]" />
              <span className="font-semibold text-[color:var(--text-primary)]">Chat</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 rounded-full p-0"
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
                      isMe ? "items-end" : "items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                        isMe
                          ? "bg-[color:var(--primary)] text-white"
                          : "bg-[color:var(--muted)] text-[color:var(--text-primary)]"
                      )}
                    >
                      {!isMe && (
                        <div className="mb-1 text-xs font-semibold opacity-70">
                          {msg.sender_name}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap break-words">{msg.message}</div>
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

          {/* Input */}
          <div className="border-t border-[color:var(--border)] p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Type a message..."
                className="flex-1 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background)] px-4 py-2 text-sm text-[color:var(--text-primary)] placeholder:text-[color:var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--ring)]"
                maxLength={500}
              />
              <Button
                type="button"
                className="h-10 w-10 rounded-full p-0"
                onClick={handleSend}
                disabled={!inputMessage.trim()}
                title="Send message"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-2 text-xs text-[color:var(--text-muted)] text-center">
              Supports emojis: 😊 🎮 👍 ❤️ 🔥
            </div>
          </div>
        </div>
      )}
    </>
  );
}
