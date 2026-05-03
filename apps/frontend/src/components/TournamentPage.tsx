"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AnimatePresence } from "framer-motion";
import {
  ConversationBubble,
  UserResponseBubble,
  SystemMessageBubble,
  ChoiceChip,
  LoadingBubble,
} from "./lobby/ConversationBubble";
import { CreateTournamentWizard } from "./CreateTournamentWizard";
import { TournamentDetails } from "./TournamentDetails";
import { BrutalistButton } from "./ui/neo/BrutalistButton";
import { Trophy, Wand2, Settings } from "lucide-react";
import { WallpaperWrapper } from "./ui/WallpaperWrapper";
import { getTournamentFormatExplainer } from "@/lib/matePersonality";

type TournamentConvState =
  | "welcome"
  | "mode-choice"
  | "name"
  | "game-type"
  | "format"
  | "players"
  | "entry-fee"
  | "prize"
  | "access"
  | "start-time"
  | "end-time"
  | "review"
  | "creating"
  | "complete"
  | "register-game"
  | "register-browse";

interface TournamentPageProps {
  onTournamentCreated: () => void;
}

export function TournamentPage({ onTournamentCreated }: TournamentPageProps) {
  const [showWizard, setShowWizard] = useState(false);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{
    id: string;
    type: "system" | "user" | "choices" | "loading";
    content?: string;
    choices?: { label: string; value: string; variant?: "primary" | "secondary" | "chip" }[];
  }>>([]);
  const [convState, setConvState] = useState<TournamentConvState>("welcome");
  const [formData, setFormData] = useState({
    name: "",
    gameType: "checkers",
    format: "single_elimination",
    maxPlayers: "8",
    entryFee: "10",
    prizePool: "80",
    access: "public",
    startTime: "",
    startDate: "",
    startTime24h: "",
    endDate: "",
    endTime24h: "",
  });
  const [customInput, setCustomInput] = useState("");
  const [customDate, setCustomDate] = useState("");
  const [customTime, setCustomTime] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const addMessage = useCallback((msg: typeof messages[number]) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const addSystemMessage = useCallback((text: string) => {
    addMessage({ id: crypto.randomUUID(), type: "system", content: text });
  }, [addMessage]);

  const addUserMessage = useCallback((text: string) => {
    addMessage({ id: crypto.randomUUID(), type: "user", content: text });
  }, [addMessage]);

  const addChoices = useCallback((text: string, choices: { label: string; value: string; variant?: "primary" | "secondary" | "chip" }[]) => {
    addMessage({ id: crypto.randomUUID(), type: "choices", content: text, choices });
  }, [addMessage]);

  const addLoading = useCallback((text?: string) => {
    addMessage({ id: crypto.randomUUID(), type: "loading", content: text });
  }, [addMessage]);

  const handleChoice = useCallback((value: string) => {
    const lastChoicesMsg = [...messages].reverse().find((m) => m.type === "choices");
    const choiceLabel = lastChoicesMsg?.choices?.find((c) => c.value === value)?.label || value;
    addUserMessage(choiceLabel);

    switch (convState) {
      case "mode-choice":
        if (value === "wizard") {
          setShowWizard(true);
          return;
        }
        if (value === "register") {
          setTimeout(() => {
            addSystemMessage("Let's find you a tournament to join.");
            addChoices("Which game are you looking for?", [
              { label: "⚫ Checkers", value: "checkers" },
              { label: "♟️ Chess", value: "chess" },
              { label: "🎲 Any", value: "any" },
            ]);
            setConvState("register-game");
          }, 300);
          break;
        }
        setTimeout(() => {
          addSystemMessage("Let's create your tournament step by step. What should we call it?");
          setConvState("name");
        }, 300);
        break;

      case "register-game": {
        const gameFilter = value;
        addMessage({ id: crypto.randomUUID(), type: "loading", content: "Searching open tournaments..." });
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
        fetch(`${apiUrl}/api/tournaments?status=registration&limit=20`)
          .then((res) => res.json())
          .then((data) => {
            const all: Array<{ id: string; name: string; gameType: string; playerCount: number; maxPlayers: number; entryFee: string }> = data.data || [];
            const filtered = gameFilter === "any" ? all : all.filter((t) => t.gameType === gameFilter);
            if (filtered.length === 0) {
              setMessages((prev) => [
                ...prev.filter((m) => m.type !== "loading"),
                { id: crypto.randomUUID(), type: "system", content: "No open tournaments right now. Want to create one?" },
                {
                  id: crypto.randomUUID(), type: "choices", content: "", choices: [
                    { label: "Create a Tournament", value: "guided", variant: "primary" as const },
                    { label: "Search Again", value: "search-any" },
                  ],
                },
              ]);
              setConvState("mode-choice");
            } else {
              setMessages((prev) => [
                ...prev.filter((m) => m.type !== "loading"),
                {
                  id: crypto.randomUUID(), type: "choices", content: "Here are the open tournaments — pick one:",
                  choices: filtered.map((t) => ({
                    label: `${t.gameType === "chess" ? "♟️" : "⚫"} ${t.name} · ${t.playerCount}/${t.maxPlayers} · ${Number(t.entryFee) > 0 ? `$${t.entryFee}` : "FREE"}`,
                    value: t.id,
                  })),
                },
              ]);
              setConvState("register-browse");
            }
          })
          .catch(() => {
            setMessages((prev) => [
              ...prev.filter((m) => m.type !== "loading"),
              { id: crypto.randomUUID(), type: "system", content: "Couldn't load tournaments. Try again?" },
            ]);
          });
        break;
      }

      case "register-browse":
        if (value === "search-any") {
          setTimeout(() => {
            addChoices("Which game are you looking for?", [
              { label: "⚫ Checkers", value: "checkers" },
              { label: "♟️ Chess", value: "chess" },
              { label: "🎲 Any", value: "any" },
            ]);
            setConvState("register-game");
          }, 300);
          break;
        }
        addSystemMessage("Great pick. Let's get you signed up.");
        setTimeout(() => {
          setSelectedTournamentId(value);
        }, 500);
        break;

      case "name":
        setFormData((prev) => ({ ...prev, name: value }));
        setTimeout(() => {
          addChoices("Which game?", [
            { label: "⚫ Checkers", value: "checkers" },
            { label: "♟️ Chess", value: "chess" },
          ]);
          setConvState("game-type");
        }, 300);
        break;

      case "game-type":
        setFormData((prev) => ({ ...prev, gameType: value }));
        setTimeout(() => {
          addChoices("Tournament format?", [
            { label: "Single Elimination", value: "single_elimination", variant: "primary" },
            { label: "Round Robin", value: "round_robin" },
            { label: "Swiss", value: "swiss" },
          ]);
          setConvState("format");
        }, 300);
        break;

      case "format":
        setFormData((prev) => ({ ...prev, format: value }));
        setTimeout(() => {
          const explainer = getTournamentFormatExplainer(value);
          if (explainer) addSystemMessage(explainer);
          
          setTimeout(() => {
            addChoices("Max players?", [
              { label: "4", value: "4" },
              { label: "8", value: "8" },
              { label: "16", value: "16" },
              { label: "32", value: "32" },
            ]);
            setConvState("players");
          }, explainer ? 600 : 0);
        }, 300);
        break;

      case "players":
        setFormData((prev) => ({ ...prev, maxPlayers: value }));
        setTimeout(() => {
          addChoices("Entry fee (USDC)?", [
            { label: "Free", value: "0" },
            { label: "$5", value: "5" },
            { label: "$10", value: "10" },
            { label: "$25", value: "25" },
            { label: "Custom", value: "custom" },
          ]);
          setConvState("entry-fee");
        }, 300);
        break;

      case "entry-fee":
        if (value === "custom") {
          addSystemMessage("Type your custom entry fee below.");
          setFormData((prev) => ({ ...prev, entryFee: "0" }));
          setConvState("prize");
          setTimeout(() => {
            addChoices("Prize pool (USDC)?", [
              { label: "$50", value: "50" },
              { label: "$100", value: "100" },
              { label: "$250", value: "250" },
              { label: "Custom", value: "custom" },
            ]);
            setConvState("prize");
          }, 300);
          return;
        }
        setFormData((prev) => ({ ...prev, entryFee: value }));
        const prizeFromFee = (parseInt(value) * 8 * 0.9).toFixed(0);
        setTimeout(() => {
          addChoices("Prize pool (USDC)?", [
            { label: `$${prizeFromFee}`, value: prizeFromFee, variant: "primary" },
            { label: "$100", value: "100" },
            { label: "$250", value: "250" },
            { label: "Custom", value: "custom" },
          ]);
          setConvState("prize");
        }, 300);
        break;

      case "prize":
        if (value === "custom") {
          addSystemMessage("Type your custom prize pool below.");
          return;
        }
        setFormData((prev) => ({ ...prev, prizePool: value }));
        setTimeout(() => {
          addChoices("Who can join?", [
            { label: "🌍 Public", value: "public", variant: "primary" },
            { label: "🔒 Private (invite only)", value: "private" },
          ]);
          setConvState("access");
        }, 300);
        break;

      case "access":
        setFormData((prev) => ({ ...prev, access: value }));
        setTimeout(() => {
          addSystemMessage("When should it start? Provide date and time (or leave blank for immediate).");
          setConvState("start-time");
        }, 300);
        break;

      case "start-time":
        let parsedStart = { date: "", time: "" };
        if (value !== "now") {
            try { parsedStart = JSON.parse(value); } catch(e) {}
        }
        setFormData((prev) => ({ ...prev, startDate: parsedStart.date, startTime24h: parsedStart.time }));
        setTimeout(() => {
          addSystemMessage("When should it end? Provide date and time (or leave blank for no specific end time).");
          setConvState("end-time");
        }, 300);
        break;

      case "end-time":
        let parsedEnd = { date: "", time: "" };
        if (value !== "none") {
            try { parsedEnd = JSON.parse(value); } catch(e) {}
        }
        setFormData((prev) => {
            const nextData = { ...prev, endDate: parsedEnd.date, endTime24h: parsedEnd.time };
            setTimeout(() => {
                addSystemMessage(`Here's your tournament:\n\n📋 ${nextData.name}\n🎮 ${nextData.gameType}\n📊 ${nextData.format}\n👥 ${nextData.maxPlayers} players\n💰 $${nextData.entryFee} entry / $${nextData.prizePool} prize\n🔓 ${nextData.access}\n⏰ Start: ${nextData.startDate ? nextData.startDate + ' ' + nextData.startTime24h : "Immediately"}\n⏳ End: ${nextData.endDate ? nextData.endDate + ' ' + nextData.endTime24h : "Not set"}`);
                addChoices("Ready to create?", [
                  { label: "Create Tournament", value: "create", variant: "primary" },
                  { label: "Edit Details", value: "edit" },
                ]);
                setConvState("review");
            }, 300);
            return nextData;
        });
        break;

      case "review":
        if (value === "create") {
          addLoading("Creating tournament on-chain...");
          setConvState("creating");
          // TODO: wire up actual tournament creation
          setTimeout(() => {
            addSystemMessage("Tournament created! 🎉");
            setConvState("complete");
            onTournamentCreated();
          }, 3000);
        } else {
          // Go back to name
          setConvState("name");
          addSystemMessage("What should we call it?");
        }
        break;
    }
  }, [convState, messages, formData, addUserMessage, addSystemMessage, addChoices, addMessage, onTournamentCreated, addLoading]);

  const handleUndo = useCallback(() => {
    setMessages(prev => {
      const lastUserIdx = prev.map(m => m.type).lastIndexOf("user");
      if (lastUserIdx === -1) return prev;
      return prev.slice(0, lastUserIdx);
    });

    switch (convState) {
      case "game-type":
        setConvState("name");
        setTimeout(() => addSystemMessage("Let's create your tournament step by step. What should we call it?"), 100);
        break;
      case "format":
        setConvState("game-type");
        setTimeout(() => addChoices("Which game?", [
          { label: "⚫ Checkers", value: "checkers" },
          { label: "♟️ Chess", value: "chess" },
        ]), 100);
        break;
      case "players":
        setConvState("format");
        setTimeout(() => addChoices("Tournament format?", [
          { label: "Single Elimination", value: "single_elimination", variant: "primary" },
          { label: "Round Robin", value: "round_robin" },
          { label: "Swiss", value: "swiss" },
        ]), 100);
        break;
      case "entry-fee":
        setConvState("players");
        setTimeout(() => addChoices("Max players?", [
          { label: "4", value: "4" }, { label: "8", value: "8" },
          { label: "16", value: "16" }, { label: "32", value: "32" },
        ]), 100);
        break;
      case "prize":
        setConvState("entry-fee");
        setTimeout(() => addChoices("Entry fee (USDC)?", [
          { label: "Free", value: "0" }, { label: "$5", value: "5" },
          { label: "$10", value: "10" }, { label: "$25", value: "25" },
          { label: "Custom", value: "custom" },
        ]), 100);
        break;
      case "access":
        setConvState("prize");
        const prizeFromFee = (parseInt(formData.entryFee || "0") * 8 * 0.9).toFixed(0);
        setTimeout(() => addChoices("Prize pool (USDC)?", [
          { label: `$${prizeFromFee}`, value: prizeFromFee, variant: "primary" },
          { label: "$100", value: "100" }, { label: "$250", value: "250" },
          { label: "Custom", value: "custom" },
        ]), 100);
        break;
      case "start-time":
        setConvState("access");
        setTimeout(() => addChoices("Who can join?", [
          { label: "🌍 Public", value: "public", variant: "primary" },
          { label: "🔒 Private (invite only)", value: "private" },
        ]), 100);
        break;
      case "end-time":
        setConvState("start-time");
        setTimeout(() => addSystemMessage("When should it start? Provide date and time (or leave blank for immediate)."), 100);
        setCustomDate(""); setCustomTime("");
        break;
      case "review":
        setConvState("end-time");
        setTimeout(() => addSystemMessage("When should it end? Provide date and time (or leave blank for no specific end time)."), 100);
        setCustomDate(""); setCustomTime("");
        break;
      case "name":
      case "register-game":
        setConvState("mode-choice");
        setTimeout(() => addChoices("What would you like to do?", [
          { label: "Guided Setup", value: "guided", variant: "primary" },
          { label: "Advanced Wizard", value: "wizard" },
          { label: "Join a Tournament", value: "register" },
        ]), 100);
        break;
      case "register-browse":
        setConvState("register-game");
        setTimeout(() => addChoices("Which game are you looking for?", [
          { label: "⚫ Checkers", value: "checkers" },
          { label: "♟️ Chess", value: "chess" },
          { label: "🎲 Any", value: "any" },
        ]), 100);
        break;
    }
  }, [convState, formData]);

  // Welcome message
  useEffect(() => {
    if (convState !== "welcome") return;

    addSystemMessage("Welcome to Tournaments! 🏆");
    setTimeout(() => {
      addChoices("What would you like to do?", [
        { label: "Guided Setup", value: "guided", variant: "primary" },
        { label: "Advanced Wizard", value: "wizard" },
        { label: "Join a Tournament", value: "register" },
      ]);
      setConvState("mode-choice");
    }, 400);
  }, [convState, addSystemMessage, addChoices]);

  if (selectedTournamentId) {
    return (
      <div className="w-full max-w-4xl mx-auto">
        <div className="mb-4">
          <button
            onClick={() => setSelectedTournamentId(null)}
            className="flex items-center gap-2 text-sm font-mono text-neo-black/60 hover:text-neo-black transition-colors"
          >
            ← Back to tournaments
          </button>
        </div>
        <TournamentDetails
          tournamentId={selectedTournamentId}
          onBack={() => setSelectedTournamentId(null)}
          onMatchSelected={() => {}}
        />
      </div>
    );
  }

  if (showWizard) {
    return (
      <div className="w-full max-w-4xl mx-auto">
        <div className="mb-4 flex items-center justify-between">
          <button
            onClick={() => setShowWizard(false)}
            className="flex items-center gap-2 text-sm font-mono text-neo-black/60 hover:text-neo-black transition-colors"
          >
            ← Back
          </button>
          <span className="text-xs font-mono text-neo-black/50 uppercase">Advanced Mode</span>
        </div>
        <CreateTournamentWizard />
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col" style={{ height: 'calc(100dvh - 10.5rem)' }}>
      {convState !== "welcome" && convState !== "mode-choice" && convState !== "creating" && convState !== "complete" && (
        <div className="flex justify-start mb-2 px-4">
          <button
            onClick={handleUndo}
            className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-neo-black/50 hover:text-neo-black transition-colors bg-white/50 px-3 py-1.5 rounded-full shadow-sm backdrop-blur-sm border border-neo-black/5"
          >
            ← Undo
          </button>
        </div>
      )}
      <WallpaperWrapper className="bg-transparent backdrop-blur-sm rounded-[3rem] border-none shadow-[0_10px_30px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col flex-1">
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <AnimatePresence>
            {messages.map((msg) => {
              if (msg.type === "system") {
                return (
                  <SystemMessageBubble key={msg.id} text={msg.content || ""} />
                );
              }
              if (msg.type === "user") {
                return (
                  <UserResponseBubble key={msg.id} text={msg.content || ""} />
                );
              }
              if (msg.type === "loading") {
                return (
                  <LoadingBubble key={msg.id} text={msg.content} />
                );
              }
              if (msg.type === "choices" && msg.choices) {
                return (
                  <div key={msg.id} className="space-y-2">
                    {msg.content && (
                      <SystemMessageBubble text={msg.content} />
                    )}
                    <div className="flex flex-wrap gap-2 justify-end">
                      {msg.choices.map((choice) => (
                        <ChoiceChip
                          key={choice.value}
                          label={choice.label}
                          onClick={() => handleChoice(choice.value)}
                          variant={choice.variant}
                        />
                      ))}
                    </div>
                  </div>
                );
              }
              return null;
            })}
          </AnimatePresence>
          <div ref={messagesEndRef} />
        </div>

        {/* Custom input for name, custom stake, custom prize */}
        {(convState === "name" || convState === "entry-fee" || convState === "prize") && (
          <div className="border-t-2 border-neo-black/10 p-3 flex gap-2">
            <input
              type={convState === "name" ? "text" : "number"}
              placeholder={
                convState === "name" ? "Tournament name..." :
                convState === "entry-fee" ? "Entry fee (USDC)..." : "Prize pool (USDC)..."
              }
              className="flex-1 h-10 px-3 border-2 border-neo-black/30 bg-neo-white text-sm font-mono focus:border-neo-black focus:outline-none"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && customInput.trim()) {
                  handleChoice(customInput.trim());
                  setCustomInput("");
                }
              }}
            />
            <button
              onClick={() => {
                if (customInput.trim()) {
                  handleChoice(customInput.trim());
                  setCustomInput("");
                }
              }}
              disabled={!customInput.trim()}
              className="h-10 px-4 border-2 border-neo-black bg-neo-black text-neo-white text-xs font-mono font-bold uppercase disabled:opacity-40"
            >
              Send
            </button>
          </div>
        )}

        {(convState === "start-time" || convState === "end-time") && (
          <div className="border-t-2 border-neo-black/10 p-3 flex gap-2 items-center flex-wrap bg-white/30 backdrop-blur-md">
            <input 
              type="date" 
              value={customDate} 
              onChange={(e) => setCustomDate(e.target.value)} 
              className="flex-1 h-10 px-3 border-2 border-neo-black/30 bg-neo-white text-sm font-mono focus:border-neo-black focus:outline-none min-w-[120px]" 
            />
            <input 
              type="time" 
              value={customTime} 
              onChange={(e) => setCustomTime(e.target.value)} 
              className="flex-1 h-10 px-3 border-2 border-neo-black/30 bg-neo-white text-sm font-mono focus:border-neo-black focus:outline-none min-w-[100px]" 
            />
            <button 
              onClick={() => {
                const isStart = convState === "start-time";
                if (!customDate && !customTime) {
                    handleChoice(isStart ? "now" : "none");
                    setCustomDate(""); setCustomTime("");
                } else if (customDate && customTime) {
                    handleChoice(JSON.stringify({ date: customDate, time: customTime }));
                    setCustomDate(""); setCustomTime("");
                } else {
                    addSystemMessage("Please provide both date and time, or leave both empty.");
                }
              }} 
              className="h-10 px-4 border-2 border-neo-black bg-neo-black text-neo-white text-xs font-mono font-bold uppercase transition-all hover:bg-neo-white hover:text-neo-black min-w-[120px]"
            >
              {(!customDate && !customTime) ? "Skip (Leave blank)" : "Confirm"}
            </button>
          </div>
        )}
      </WallpaperWrapper>
    </div>
  );
}
