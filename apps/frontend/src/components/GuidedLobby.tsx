"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { MatchmakingType, PokerBettingLimit, RuleType, AIDifficulty, GameMode } from "@playmate/shared-types";
import { cn } from "@/lib/utils";
import { useAccount } from "wagmi";
import { useSessionStore } from "@/stores/sessionStore";
import { useExistingSocket } from "@/lib/useSocket";
import { useCreateCompetitiveGame } from "@/lib/useCreateCompetitiveGame";
import { useJoinCompetitiveGame } from "@/lib/useJoinCompetitiveGame";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useSocketStore } from "@/stores/socketStore";
import { useUserProfile } from "@/lib/useUserProfile";
import {
  getMateRulesReaction,
  getMateStakeReaction,
  formatGameSummary,
  capitalize,
  getTimeOfDay,
  getPersonalizedGreeting,
  type MateContext,
} from "@/lib/matePersonality";
import { WallpaperWrapper } from "./ui/WallpaperWrapper";
import {
  ConversationBubble,
  UserResponseBubble,
  SystemMessageBubble,
  ChoiceChip,
  LoadingBubble,
} from "./lobby/ConversationBubble";

const SESSION_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours

const RULE_OPTIONS = [
  { value: RuleType.INTERNATIONAL, name: "International", flag: "🌐" },
  { value: RuleType.AMERICAN, name: "American", flag: "🇺🇸" },
  { value: RuleType.FRENCH, name: "French", flag: "🇫🇷" },
  { value: RuleType.BRAZILIAN, name: "Brazilian", flag: "🇧🇷" },
  { value: RuleType.TURKISH, name: "Turkish", flag: "🇹🇷" },
  { value: RuleType.RUSSIAN, name: "Russian", flag: "🇷🇺" },
];

const QUICK_STAKES = [5, 10, 25, 50];

const SEARCHING_QUIPS = [
  "Finding you an opponent…",
  "I'll try not to match you with a shark.",
  "Someone out there is warming up right now.",
  "Scanning the field…",
  "The arena awaits.",
];

const POKER_SEARCHING_QUIPS = [
  "Opening the table…",
  "Shuffling up and dealing soon.",
  "Finding players for your table…",
  "Setting up the felt…",
];

const INVITE_QUIPS = [
  "Generating your invite code…",
  "Building the portal…",
  "Almost ready.",
];

type ConversationState =
  | "greeting"
  | "mode-choice"
  | "friend-choice"
  | "join-code-entry"
  | "game-choice"
  | "rules-choice"
  | "stake-choice"
  | "matchmaking-choice"
  | "invite-action"
  | "practice-game-choice"
  | "practice-rules-choice"
  | "practice-difficulty"
  | "poker-variant-choice"
  | "poker-table-size-choice"
  | "poker-limit-choice"
  | "practice-poker-variant"
  | "practice-poker-table-size"
  | "practice-poker-limit"
  | "searching"
  | "confirm-match"
  | "complete";

const STEP_LABELS: Partial<Record<ConversationState, string>> = {
  "greeting": "Start",
  "mode-choice": "Mode",
  "friend-choice": "Invite",
  "join-code-entry": "Code",
  "game-choice": "Game",
  "rules-choice": "Rules",
  "stake-choice": "Stake",
  "matchmaking-choice": "Match",
  "confirm-match": "Confirm",
  "invite-action": "Invite",
  "practice-game-choice": "Game",
  "practice-rules-choice": "Rules",
  "practice-difficulty": "Difficulty",
  "poker-variant-choice": "Variant",
  "poker-table-size-choice": "Table",
  "poker-limit-choice": "Limit",
  "practice-poker-variant": "Variant",
  "practice-poker-table-size": "Table",
  "practice-poker-limit": "Limit",
};

interface ConversationMessage {
  id: string;
  type: "system" | "user" | "choices" | "loading";
  content?: string;
  choices?: { label: string; value: string; variant?: "primary" | "secondary" | "chip"; color?: string }[];
  selectedValue?: string;
}

interface GuidedLobbyProps {
  onNavigate: (view: "live" | "tournaments") => void;
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

export function GuidedLobby({ onNavigate, onGameCreated, onGameJoined }: GuidedLobbyProps) {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [convState, setConvState] = useState<ConversationState>("greeting");
  const [config, setConfig] = useState({
    mode: "" as "pvp" | "practice",
    gameType: "" as "checkers" | "chess" | "poker",
    ruleType: "" as RuleType,
    stake: 10,
    matchmakingType: MatchmakingType.AUTO,
    difficulty: "" as AIDifficulty,
    customStake: "",
    isInviteMode: false,
    bettingLimit: PokerBettingLimit.NO_LIMIT,
    maxPlayers: 6,
  });
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [lastActivity, setLastActivity] = useState(Date.now());
  const [history, setHistory] = useState<Array<{
    messages: ConversationMessage[];
    convState: ConversationState;
    config: typeof config;
  }>>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef(0);
  const pendingMatchActionRef = useRef<{
    type: "auto" | "invite";
    params: { stakeUSDC: number; isPrivate: boolean; ruleType: RuleType; matchmakingType: MatchmakingType };
  } | null>(null);

  const {
    recordVisit,
    getGreeting,
    getLastActivity,
    updatePreferences,
    lastGameType,
    lastRuleType,
    lastStake,
    lastMode,
    currentStreak,
    visitCount,
  } = useSessionStore();
  const { socket, isConnected } = useExistingSocket();
  const { isVerified, requestSignature } = useSocketStore();
  const { address } = useAccount();
  const { isAuthenticated, ensureWalletConnected } = usePrivyAuth();
  const { displayName } = useUserProfile();

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
  const { data: userStats } = useQuery<{
    totalGames: number;
    totalWins: number;
    totalLosses: number;
    winRate: number;
    currentStreak: number;
    longestStreak: number;
  }>({
    queryKey: ["userStats", address],
    queryFn: () =>
      fetch(`${apiUrl}/api/users/${address}/stats`).then((r) => r.json()),
    enabled: !!address,
    staleTime: 60_000,
  });

  // Keep a ref so handleChoice can read latest context without dep-array churn
  const mateCtxRef = useRef<MateContext>({
    winStreak: 0,
    totalGames: 0,
    winRate: 0,
    preferredGame: null,
    visitCount: 0,
    timeOfDay: "morning",
    lastStake: null,
    displayName: null,
  });
  useEffect(() => {
    mateCtxRef.current = {
      winStreak: currentStreak,
      totalGames: userStats?.totalGames ?? 0,
      winRate: userStats?.winRate ?? 0,
      preferredGame: lastGameType,
      visitCount,
      timeOfDay: getTimeOfDay(),
      lastStake,
      displayName,
    };
  }, [currentStreak, userStats, lastGameType, visitCount, lastStake, displayName]);

  const {
    createCompetitiveGame,
    isCreatingOnChain,
    isApproving: isApprovingCreate,
    backendGameId: creatingBackendGameId,
    error: createGameError,
  } = useCreateCompetitiveGame();

  const { joinCompetitiveGame } = useJoinCompetitiveGame();

  const trackActivity = useCallback(() => {
    setLastActivity(Date.now());
  }, []);

  const addMessage = useCallback((msg: ConversationMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const addSystemMessage = useCallback((text: string, delay = 0) => {
    addMessage({ id: crypto.randomUUID(), type: "system", content: text });
  }, [addMessage]);

  const addUserMessage = useCallback((text: string) => {
    addMessage({ id: crypto.randomUUID(), type: "user", content: text });
  }, [addMessage]);

  const addChoices = useCallback((text: string, choices: { label: string; value: string; variant?: "primary" | "secondary" | "chip"; color?: string }[]) => {
    addMessage({ id: crypto.randomUUID(), type: "choices", content: text, choices });
  }, [addMessage]);

  const addLoading = useCallback((text?: string) => {
    addMessage({ id: crypto.randomUUID(), type: "loading", content: text });
  }, [addMessage]);

  const selectChoice = useCallback((msgId: string, value: string) => {
    setMessages((prev) => prev.map((m) => m.id === msgId ? { ...m, selectedValue: value } : m));
  }, []);

  const resetConversation = useCallback(() => {
    sessionIdRef.current += 1;
    setMessages([]);
    setConvState("greeting");
    setConfig({
      mode: "" as "pvp" | "practice",
      gameType: "" as "checkers" | "chess" | "poker",
      ruleType: "" as RuleType,
      stake: 10,
      matchmakingType: MatchmakingType.AUTO,
      difficulty: "" as AIDifficulty,
      customStake: "",
      isInviteMode: false,
      bettingLimit: PokerBettingLimit.NO_LIMIT,
      maxPlayers: 6,
    });
    setCreatedGame(null);
    setInviteCode("");
    setHistory([]);
  }, []);

  const handleUndo = useCallback(() => {
    sessionIdRef.current += 1;
    setHistory(prev => {
      if (prev.length === 0) return prev;
      const snapshot = prev[prev.length - 1];
      setMessages(snapshot.messages);
      setConvState(snapshot.convState);
      setConfig(snapshot.config);
      return prev.slice(0, -1);
    });
  }, []);

  // Get contextual back label based on current state
  const getBackLabel = useCallback((): string => {
    switch (convState) {
      case "mode-choice":
        return "← Start Over";
      case "friend-choice":
        return "← Back to Mode";
      case "join-code-entry":
        return "← Back to Mode";
      case "game-choice":
        return config.isInviteMode ? "← Back to Invite" : config.mode === "practice" ? "← Back to Mode" : "← Back to Mode";
      case "practice-game-choice":
        return "← Back to Mode";
      case "rules-choice":
        return "← Back to Game";
      case "practice-rules-choice":
        return "← Back to Game";
      case "practice-difficulty":
        return "← Back to Rules";
      case "stake-choice":
        return "← Back to Rules";
      case "matchmaking-choice":
        return "← Back to Stake";
      case "invite-action":
        return "← Back to Stake";
      case "confirm-match":
        return "← Cancel";
      case "poker-variant-choice":
        return "← Back to Game";
      case "poker-table-size-choice":
        return "← Back to Variant";
      case "poker-limit-choice":
        return "← Back to Table Size";
      default:
        return "← Back";
    }
  }, [convState, config.isInviteMode, config.mode]);

  // Session timeout: reset after 2hrs inactivity
  useEffect(() => {
    const interval = setInterval(() => {
      if (Date.now() - lastActivity > SESSION_TIMEOUT_MS) {
        resetConversation();
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [lastActivity, resetConversation]);

  // Record visit on mount
  useEffect(() => {
    recordVisit();
  }, [recordVisit]);

  // Socket listener for game_created — only used as a safety net for free_play games.
  // Competitive games fire game_created before onchain; game_updated and game_started handle those.
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      if (game.game_mode !== "free_play") return;
    };

    socket.on("game_created", handleGameCreated);
    return () => { socket.off("game_created", handleGameCreated); };
  }, [socket, isConnected]);

  // After onchain completes, backend emits game_updated with the invite code set.
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleGameUpdated = (game: any) => {
      if (creatingBackendGameId && game.id !== creatingBackendGameId) return;
      if (game.matchmaking_type === "invite" && game.invite_code) {
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
        addSystemMessage("Code locked in. Send it to your opponent.");
        setConvState("invite-action");
      }
    };

    socket.on("game_updated", handleGameUpdated);
    return () => { socket.off("game_updated", handleGameUpdated); };
  }, [socket, isConnected, creatingBackendGameId, addSystemMessage]);

  // For competitive games, navigate once the match actually starts (auto-matched or invite accepted).
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleGameStarted = (game: any) => {
      if (game.game_mode === "free_play") return;
      addSystemMessage("Got one.");
      setTimeout(() => {
        addSystemMessage("Setting things up.");
        setTimeout(() => onGameCreated(game.id), 700);
      }, 600);
    };

    socket.on("game_started", handleGameStarted);
    return () => { socket.off("game_started", handleGameStarted); };
  }, [socket, isConnected, onGameCreated, addSystemMessage]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Surface errors from useCreateCompetitiveGame into the conversation.
  useEffect(() => {
    if (!createGameError) return;
    addSystemMessage(`Something went wrong: ${createGameError}`);
    // Return to mode-choice so the user can retry without being stuck on "searching".
    setConvState("mode-choice");
  }, [createGameError, addSystemMessage]);

  // Resume deferred match creation once ALL preconditions are satisfied:
  // - Privy authentication complete
  // - wagmi address synced (may lag behind Privy by one render cycle)
  // - Socket verified by backend (Privy JWT validated server-side)
  // - Socket connected
  useEffect(() => {
    const pending = pendingMatchActionRef.current;
    if (!pending || !isAuthenticated || !address || !isVerified || !isConnected || !socket) return;
    pendingMatchActionRef.current = null;
    addLoading(
      pending.type === "auto"
        ? SEARCHING_QUIPS[Math.floor(Math.random() * SEARCHING_QUIPS.length)]
        : INVITE_QUIPS[Math.floor(Math.random() * INVITE_QUIPS.length)]
    );
    setConvState("searching");
    createCompetitiveGame(pending.params);
  }, [isAuthenticated, address, isVerified, isConnected, socket, addLoading, createCompetitiveGame]);


  // === GREETING ===
  useEffect(() => {
    if (convState !== "greeting") return;

    const { time, isFirstVisit, streak } = getGreeting();
    const lastActivity = getLastActivity();
    const sid = sessionIdRef.current;

    // Quick-resume: returning user with full pvp preferences saved (not poker — too many options)
    const hasQuickResume =
      !isFirstVisit &&
      lastMode === "pvp" &&
      lastGameType &&
      lastGameType !== "poker" &&
      lastRuleType &&
      lastStake;

    const resumeLabel = hasQuickResume
      ? `▶ ${capitalize(lastRuleType!)} ${capitalize(lastGameType!)} · $${lastStake}`
      : null;

    const mainChoices = [
      hasQuickResume
        ? { label: resumeLabel!, value: "quick-resume", variant: "primary" as const }
        : { label: "Play PvP", value: "pvp", variant: "primary" as const },
      ...(hasQuickResume ? [{ label: "New game", value: "pvp" }] : []),
      { label: "Play with Friend", value: "invite-friend" },
      { label: "Practice", value: "practice" },
      { label: "Create Tournament", value: "tournament" },
      { label: "Join Tournament 🏆", value: "register-tournament" },
      { label: "What's PlayMate?", value: "whats-playmate", variant: "chip" as const },
    ];

    const showChoices = (delay: number) => {
      setTimeout(() => {
        if (sessionIdRef.current !== sid) return;
        addChoices("What would you like to do?", mainChoices);
        setConvState("mode-choice");
      }, delay);
    };

    if (isFirstVisit) {
      const msgs = getPersonalizedGreeting(time, true, streak, displayName, null);
      addSystemMessage(msgs[0]);
      setTimeout(() => {
        if (sessionIdRef.current !== sid) return;
        addSystemMessage(msgs[1]);
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addSystemMessage(msgs[2]);
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addSystemMessage(msgs[3]);
            showChoices(900);
          }, 1000);
        }, 1100);
      }, 900);
      return;
    }

    // Return visitor — streak + activity awareness
    const returnMsgs = getPersonalizedGreeting(time, false, streak, displayName, lastActivity);
    addSystemMessage(returnMsgs[0]);

    showChoices(500);
  }, [convState]);

  // === HANDLE CHOICES ===
  const handleChoice = useCallback((value: string) => {
    trackActivity();

    // Snapshot state before transition so undo can restore it
    const snap = { messages: messages.map(m => ({ ...m })), convState, config: { ...config } };
    setHistory(prev => [...prev, snap]);
    const sid = ++sessionIdRef.current;

    // Highlight the selected chip in the last choices message
    const lastChoicesMsg = [...messages].reverse().find((m) => m.type === "choices");
    if (lastChoicesMsg) {
      selectChoice(lastChoicesMsg.id, value);
    }

    switch (convState) {
      case "mode-choice":
        if (value === "quick-resume") {
          setConfig((prev) => ({
            ...prev,
            mode: "pvp",
            gameType: (lastGameType ?? "checkers") as "checkers" | "chess" | "poker",
            ruleType: (lastRuleType ?? RuleType.INTERNATIONAL) as RuleType,
            stake: Number(lastStake) || 10,
            matchmakingType: MatchmakingType.AUTO,
          }));
          const summary = formatGameSummary(
            lastGameType ?? "checkers",
            lastRuleType ?? "",
            Number(lastStake) || 10
          );
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addSystemMessage(`${summary} — auto match. Ready?`);
            setTimeout(() => {
              if (sessionIdRef.current !== sid) return;
              addChoices("", [
                { label: "Let's go", value: "confirm", variant: "primary" },
                { label: "Cancel", value: "cancel" },
              ]);
              setConvState("confirm-match");
            }, 500);
          }, 300);
          break;
        }
        if (value === "whats-playmate") {
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addSystemMessage("PlayMate is a skill-based P2P competition platform where players stake USDC, compete, and get paid automatically based on performance.");
            setTimeout(() => {
              if (sessionIdRef.current !== sid) return;
              addSystemMessage("No middlemen. No waiting. The smart contract handles payouts the moment a match ends.");
              setTimeout(() => {
                if (sessionIdRef.current !== sid) return;
                addSystemMessage("Right now: Chess, Checkers, Poker. More games coming.");
                setTimeout(() => {
                  if (sessionIdRef.current !== sid) return;
                  addChoices("Ready to play?", [
                    { label: "Play PvP", value: "pvp", variant: "primary" },
                    { label: "Play with Friend", value: "invite-friend" },
                    { label: "Practice", value: "practice" },
                    { label: "Create Tournament", value: "tournament" },
                    { label: "Join Tournament 🏆", value: "register-tournament" },
                  ]);
                }, 1000);
              }, 1000);
            }, 900);
          }, 300);
          break;
        }
        if (value === "register-tournament") {
          addSystemMessage("Let's find you a tournament to join.");
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            onNavigate("tournaments");
          }, 700);
          return;
        }
        if (value === "tournament") {
          addSystemMessage("Let's set up your tournament.");
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            onNavigate("tournaments");
          }, 700);
          return;
        }
        if (value === "invite-friend") {
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("Play with a friend — create or join?", [
              { label: "Create Game", value: "create-invite", variant: "primary" },
              { label: "Join with Code", value: "join-code" },
            ]);
            setConvState("friend-choice");
          }, 300);
          break;
        }
        setConfig((prev) => ({ ...prev, mode: value as "pvp" | "practice" }));
        updatePreferences({ mode: value as "pvp" | "practice" });
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          if (value === "practice") {
            addChoices("Practice mode. No pressure. Mostly.", [
              { label: "⚫ Checkers", value: "checkers" },
              { label: "♟️ Chess", value: "chess" },
              { label: "🃏 Poker", value: "poker" },
            ]);
            setConvState("practice-game-choice");
          } else {
            addChoices("Which game?", [
              { label: "⚫ Checkers", value: "checkers" },
              { label: "♟️ Chess", value: "chess" },
              { label: "🃏 Poker", value: "poker" },
            ]);
            setConvState("game-choice");
          }
        }, 300);
        break;

      case "friend-choice":
        if (value === "create-invite") {
          setConfig((prev) => ({ ...prev, isInviteMode: true }));
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("Which game?", [
              { label: "⚫ Checkers", value: "checkers" },
              { label: "♟️ Chess", value: "chess" },
              { label: "🃏 Poker", value: "poker" },
            ]);
            setConvState("game-choice");
          }, 300);
        } else if (value === "join-code") {
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addSystemMessage("Drop the invite code below.");
            setConvState("join-code-entry");
          }, 300);
        }
        break;

      case "game-choice":
        setConfig((prev) => ({ ...prev, gameType: value as "checkers" | "chess" | "poker" }));
        updatePreferences({ gameType: value as any });
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          if (value === "checkers") {
            addChoices("Pick your rules.", RULE_OPTIONS.map((r) => ({
              label: `${r.flag} ${r.name}`,
              value: r.value,
            })));
            setConvState("rules-choice");
          } else if (value === "poker") {
            addChoices("Which variant?", [
              { label: "Texas Hold'em", value: RuleType.TEXAS_HOLDEM },
              { label: "Omaha", value: RuleType.OMAHA },
              { label: "Seven-Card Stud", value: RuleType.SEVEN_CARD_STUD },
            ]);
            setConvState("poker-variant-choice");
          } else {
            addChoices("How much are you playing for?", [
              ...QUICK_STAKES.map((a) => ({ label: `$${a}`, value: a.toString() })),
              { label: "Custom", value: "custom" },
            ]);
            setConvState("stake-choice");
          }
        }, 300);
        break;

      case "poker-variant-choice":
        setConfig((prev) => ({ ...prev, ruleType: value as RuleType }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          const variantReactions: Record<string, string> = {
            texas_holdem: "The classic. Two hole cards, five community. Most popular for a reason.",
            omaha: "Four hole cards, must use exactly two. More action, bigger hands.",
            seven_card_stud: "No community cards. Seven dealt per player — three down, four up. Old school.",
          };
          const reaction = variantReactions[value] || null;
          if (reaction) addSystemMessage(reaction);
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("How many seats?", [
              { label: "Heads-up (2)", value: "2" },
              { label: "3-handed", value: "3" },
              { label: "6-max", value: "6" },
              { label: "Full ring (9)", value: "9" },
            ]);
            setConvState("poker-table-size-choice");
          }, reaction ? 600 : 0);
        }, 300);
        break;

      case "poker-table-size-choice":
        setConfig((prev) => ({ ...prev, maxPlayers: Number(value) }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addChoices("Betting structure?", [
            { label: "No Limit", value: PokerBettingLimit.NO_LIMIT, variant: "primary" },
            { label: "Pot Limit", value: PokerBettingLimit.POT_LIMIT },
            { label: "Fixed Limit", value: PokerBettingLimit.FIXED_LIMIT },
          ]);
          setConvState("poker-limit-choice");
        }, 300);
        break;

      case "poker-limit-choice":
        setConfig((prev) => ({ ...prev, bettingLimit: value as PokerBettingLimit }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addSystemMessage("Buy-in sets your starting stack. Blinds are 1% of your buy-in.");
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("How much are you buying in for?", [
              ...QUICK_STAKES.map((a) => ({ label: `$${a}`, value: a.toString() })),
              { label: "Custom", value: "custom" },
            ]);
            setConvState("stake-choice");
          }, 600);
        }, 300);
        break;

      case "rules-choice":
        setConfig((prev) => ({ ...prev, ruleType: value as RuleType }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          const reaction = getMateRulesReaction(value, mateCtxRef.current);
          if (reaction) addSystemMessage(reaction);
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("How much are you playing for?", [
              ...QUICK_STAKES.map((a) => ({ label: `$${a}`, value: a.toString() })),
              { label: "Custom", value: "custom" },
            ]);
            setConvState("stake-choice");
          }, reaction ? 500 : 0);
        }, 300);
        break;

      case "stake-choice": {
        if (value === "custom") {
          setConfig((prev) => ({ ...prev, customStake: "10" }));
          addSystemMessage(config.gameType === "poker" ? "Enter your buy-in amount below." : "Enter your stake below.");
          setConvState("matchmaking-choice");
          return;
        }
        const newStake = Number(value);
        setConfig((prev) => ({ ...prev, stake: newStake }));
        if (config.isInviteMode) {
          handleGenerateInvite(newStake);
        } else {
          const reaction = getMateStakeReaction(newStake, mateCtxRef.current, config.gameType);
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            if (reaction) addSystemMessage(reaction);
            setTimeout(() => {
              if (sessionIdRef.current !== sid) return;
              addChoices("Matchmaking or invite?", [
                { label: "Auto Match", value: "auto", variant: "primary" },
                { label: "Invite Friend", value: "invite" },
              ]);
              setConvState("matchmaking-choice");
            }, reaction ? 500 : 0);
          }, 300);
        }
        break;
      }

      case "matchmaking-choice":
        if (value === "auto") {
          setConfig((prev) => ({ ...prev, matchmakingType: MatchmakingType.AUTO }));
          // Route through confirmation before firing matchmaking
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            const summary = formatGameSummary(config.gameType, config.ruleType, config.stake);
            addSystemMessage(`${summary} · Auto Match — confirm?`);
            setTimeout(() => {
              if (sessionIdRef.current !== sid) return;
              addChoices("", [
                { label: "Let's go", value: "confirm", variant: "primary" },
                { label: "Cancel", value: "cancel" },
              ]);
              setConvState("confirm-match");
            }, 500);
          }, 300);
        } else {
          setConfig((prev) => ({ ...prev, matchmakingType: MatchmakingType.INVITE }));
          handleGenerateInvite();
        }
        break;

      case "confirm-match":
        if (value === "confirm") {
          handleFindOpponent();
        } else {
          handleUndo();
        }
        break;

      case "practice-game-choice":
        setConfig((prev) => ({ ...prev, gameType: value as "checkers" | "chess" | "poker" }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          if (value === "checkers") {
            addChoices("Pick your rules.", RULE_OPTIONS.map((r) => ({
              label: `${r.flag} ${r.name}`,
              value: r.value,
            })));
            setConvState("practice-rules-choice");
          } else if (value === "poker") {
            addChoices("Which variant?", [
              { label: "Texas Hold'em", value: RuleType.TEXAS_HOLDEM },
              { label: "Omaha", value: RuleType.OMAHA },
              { label: "Seven-Card Stud", value: RuleType.SEVEN_CARD_STUD },
            ]);
            setConvState("practice-poker-variant");
          } else {
            addChoices("Pick your difficulty:", [
              { label: "Easy", value: "easy", color: "#3B82F6" },
              { label: "Medium", value: "medium", color: "#EAB308" },
              { label: "Hard", value: "hard", color: "#EF4444" },
            ]);
            setConvState("practice-difficulty");
          }
        }, 300);
        break;

      case "practice-rules-choice":
        setConfig((prev) => ({ ...prev, ruleType: value as RuleType }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addChoices("Pick your difficulty:", [
            { label: "Easy", value: "easy", color: "#3B82F6" },
            { label: "Medium", value: "medium", color: "#EAB308" },
            { label: "Hard", value: "hard", color: "#EF4444" },
          ]);
          setConvState("practice-difficulty");
        }, 300);
        break;

      case "practice-poker-variant":
        setConfig((prev) => ({ ...prev, ruleType: value as RuleType }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          const variantReactions: Record<string, string> = {
            texas_holdem: "The classic. Two hole cards, five community.",
            omaha: "Four hole cards, must use exactly two.",
            seven_card_stud: "No community cards. Old school.",
          };
          const reaction = variantReactions[value] || null;
          if (reaction) addSystemMessage(reaction);
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("How many seats?", [
              { label: "Heads-up (2)", value: "2" },
              { label: "3-handed", value: "3" },
              { label: "6-max", value: "6" },
              { label: "Full ring (9)", value: "9" },
            ]);
            setConvState("practice-poker-table-size");
          }, reaction ? 600 : 0);
        }, 300);
        break;

      case "practice-poker-table-size":
        setConfig((prev) => ({ ...prev, maxPlayers: Number(value) }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addChoices("Betting structure?", [
            { label: "No Limit", value: PokerBettingLimit.NO_LIMIT, variant: "primary" },
            { label: "Pot Limit", value: PokerBettingLimit.POT_LIMIT },
            { label: "Fixed Limit", value: PokerBettingLimit.FIXED_LIMIT },
          ]);
          setConvState("practice-poker-limit");
        }, 300);
        break;

      case "practice-poker-limit":
        setConfig((prev) => ({ ...prev, bettingLimit: value as PokerBettingLimit }));
        setTimeout(() => {
          if (sessionIdRef.current !== sid) return;
          addSystemMessage("You're playing with $1,000 play money. Blinds are $5/$10.");
          setTimeout(() => {
            if (sessionIdRef.current !== sid) return;
            addChoices("Pick your difficulty:", [
              { label: "Easy", value: "easy", color: "#3B82F6" },
              { label: "Medium", value: "medium", color: "#EAB308" },
              { label: "Hard", value: "hard", color: "#EF4444" },
            ]);
            setConvState("practice-difficulty");
          }, 600);
        }, 300);
        break;

      case "practice-difficulty":
        setConfig((prev) => ({ ...prev, difficulty: value as AIDifficulty }));
        handleStartPractice(value as AIDifficulty);
        break;

      case "invite-action":
        if (value === "copy") {
          if (createdGame?.invite_code) {
            navigator.clipboard.writeText(createdGame.invite_code);
            addSystemMessage("Code copied to clipboard!");
          }
        } else if (value === "join") {
          addSystemMessage("Enter a code to join a match.");
        }
        break;
    }
  }, [convState, messages, config, createdGame, trackActivity, selectChoice, addSystemMessage, addChoices, updatePreferences, onNavigate, lastGameType, lastRuleType, lastStake]);

  const handleFindOpponent = useCallback(async () => {
    const ruleType = config.gameType === "checkers"
      ? (config.ruleType || RuleType.INTERNATIONAL)
      : config.gameType === "poker"
      ? (config.ruleType || RuleType.TEXAS_HOLDEM)
      : RuleType.CHESS_STANDARD;
    const params = {
      stakeUSDC: config.stake,
      isPrivate: false,
      ruleType,
      matchmakingType: MatchmakingType.AUTO,
      ...(config.gameType === "poker" ? { bettingLimit: config.bettingLimit, maxPlayers: config.maxPlayers } : {}),
    };

    // Guard: Privy auth + wagmi address must both be present.
    // wagmi syncs its address from Privy asynchronously, so checking both prevents
    // the hook's internal `if (!address) return` guard from silently aborting.
    if (!isAuthenticated || !address) {
      pendingMatchActionRef.current = { type: "auto", params };
      ensureWalletConnected();
      addSystemMessage("Opening sign-in…");
      return;
    }

    if (!socket || !isConnected) {
      addSystemMessage("Connecting…");
      return;
    }

    // Inline wallet verification — mirrors Lobby.tsx exactly.
    // If the socket hasn't been verified yet, request it now rather than passively
    // waiting; this ensures we proceed in the same call frame rather than relying
    // on the resume effect (which would require a full re-render cycle).
    if (!isVerified) {
      if (requestSignature) {
        try {
          await requestSignature();
        } catch {
          addSystemMessage("Wallet verification failed. Please try again.");
          return;
        }
      } else {
        // Socket not yet ready; park the action and let the resume effect handle it.
        pendingMatchActionRef.current = { type: "auto", params };
        return;
      }
    }

    const quips = config.gameType === "poker" ? POKER_SEARCHING_QUIPS : SEARCHING_QUIPS;
    addLoading(quips[Math.floor(Math.random() * quips.length)]);
    setConvState("searching");

    await createCompetitiveGame(params);
  }, [isAuthenticated, address, isVerified, requestSignature, ensureWalletConnected, socket, isConnected, createCompetitiveGame, config, addSystemMessage, addLoading]);

  const handleGenerateInvite = useCallback(async (stakeOverride?: number) => {
    const ruleType = config.gameType === "chess"
      ? RuleType.CHESS_STANDARD
      : config.gameType === "poker"
      ? (config.ruleType || RuleType.TEXAS_HOLDEM)
      : (config.ruleType || RuleType.INTERNATIONAL);
    const params = {
      stakeUSDC: stakeOverride ?? config.stake,
      isPrivate: true,
      ruleType,
      matchmakingType: MatchmakingType.INVITE,
      ...(config.gameType === "poker" ? { bettingLimit: config.bettingLimit, maxPlayers: config.maxPlayers } : {}),
    };

    if (!isAuthenticated || !address) {
      pendingMatchActionRef.current = { type: "invite", params };
      ensureWalletConnected();
      addSystemMessage("Opening sign-in…");
      return;
    }

    if (!socket || !isConnected) {
      addSystemMessage("Connecting…");
      return;
    }

    if (!isVerified) {
      if (requestSignature) {
        try {
          await requestSignature();
        } catch {
          addSystemMessage("Wallet verification failed. Please try again.");
          return;
        }
      } else {
        pendingMatchActionRef.current = { type: "invite", params };
        return;
      }
    }

    addLoading(INVITE_QUIPS[Math.floor(Math.random() * INVITE_QUIPS.length)]);
    setConvState("searching");

    await createCompetitiveGame(params);
  }, [isAuthenticated, address, isVerified, requestSignature, ensureWalletConnected, socket, isConnected, createCompetitiveGame, config, addSystemMessage, addLoading]);

  const handleStartPractice = useCallback(
    (difficulty: AIDifficulty) => {
      if (!socket || !isConnected) {
        addSystemMessage("Connecting…");
        return;
      }

      const ruleType = config.gameType === "chess"
        ? RuleType.CHESS_STANDARD
        : config.gameType === "poker"
        ? (config.ruleType || RuleType.TEXAS_HOLDEM)
        : (config.ruleType || RuleType.AMERICAN);

      addLoading("Setting up your practice match…");

      socket.emit("create_game", {
        rule_type: ruleType,
        stake: "0",
        matchmaking_type: MatchmakingType.AUTO,
        game_mode: GameMode.FREE_PLAY,
        ai_difficulty: difficulty,
        ...(config.gameType === "poker" ? {
          betting_limit: config.bettingLimit || PokerBettingLimit.NO_LIMIT,
          max_players: config.maxPlayers || 2,
        } : {}),
      });

      socket.once("game_created", (game: any) => {
        onGameCreated(game.id);
      });
    },
    [socket, isConnected, config, onGameCreated, addSystemMessage, addLoading]
  );

  const handleJoinWithCode = useCallback(async () => {
    if (inviteCode.length !== 8) return;

    if (!isAuthenticated || !address) {
      ensureWalletConnected();
      return;
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const response = await fetch(`${apiUrl}/api/games/by-invite/${inviteCode}`);

    if (!response.ok) return;

    const data = await response.json();
    const gameDetails = data.data;

    if (!gameDetails?.contract_game_id) return;

    const stakeUSDC =
      typeof gameDetails.stakeUSDC === "number"
        ? gameDetails.stakeUSDC
        : Number(gameDetails.stakeUSDC ?? Number(gameDetails.stake) / 1_000_000);

    await joinCompetitiveGame({
      backendGameId: gameDetails.id,
      contractGameId: gameDetails.contract_game_id,
      stakeUSDC,
      inviteCode,
    });
  }, [inviteCode, isAuthenticated, ensureWalletConnected, joinCompetitiveGame]);

  const handleConfirmCustomStake = useCallback(() => {
    if (!config.stake || config.stake <= 0) return;
    const snap = { messages: messages.map(m => ({ ...m })), convState, config: { ...config } };
    setHistory(prev => [...prev, snap]);
    setConfig(prev => ({ ...prev, customStake: "" }));
    if (config.isInviteMode) {
      handleGenerateInvite(config.stake);
    } else {
      const sid = ++sessionIdRef.current;
      setTimeout(() => {
        if (sessionIdRef.current !== sid) return;
        addChoices("Matchmaking or invite?", [
          { label: "Auto Match", value: "auto", variant: "primary" },
          { label: "Invite Friend", value: "invite" },
        ]);
      }, 300);
    }
  }, [config, convState, messages, addChoices, handleGenerateInvite]);

  const isCreating = isCreatingOnChain || isApprovingCreate;

  // === RENDER ===
  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col" style={{ height: 'calc(100dvh - 10rem)' }}>
      <WallpaperWrapper className="bg-white/[0.02] backdrop-blur-3xl rounded-[3rem] border border-white/5 shadow-[0_30px_100px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col flex-1 transition-all duration-700">
        {/* Back button + breadcrumb trail - HIDDEN, now inline with choices */}
        {/* Kept for reference but no longer rendered */}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">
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
                  <div key={msg.id} className="space-y-4">
                    {msg.content && (
                      <SystemMessageBubble text={msg.content} />
                    )}
                    <div className="flex flex-wrap gap-2.5 justify-end">
                      {msg.choices.map((choice) => (
                        <ChoiceChip
                          key={choice.value}
                          label={choice.label}
                          onClick={() => handleChoice(choice.value)}
                          variant={choice.variant}
                          color={choice.color}
                          selected={msg.selectedValue === choice.value}
                          disabled={!!msg.selectedValue && msg.selectedValue !== choice.value}
                        />
                      ))}
                    </div>
                    {/* Contextual inline back chip */}
                    {history.length > 0 && convState !== "searching" && convState !== "complete" && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 300, damping: 25, delay: 0.1 }}
                        className="flex justify-end pt-2"
                      >
                        <ChoiceChip
                          label={getBackLabel()}
                          onClick={handleUndo}
                          variant="chip"
                          className="text-xs md:text-sm opacity-75 hover:opacity-100"
                        />
                      </motion.div>
                    )}
                  </div>
                );
              }
              return null;
            })}
          </AnimatePresence>
          <div ref={messagesEndRef} />
        </div>

        {/* Bottom input area for custom stake */}
        {config.customStake !== "" && (
          <div className="border-t border-neo-black-solid/5 p-4 flex gap-2 bg-neo-black-solid/[0.02]">
            <input
              type="number"
              placeholder="Stake amount..."
              defaultValue={config.customStake}
              className="flex-1 h-12 px-4 border border-neo-black-solid/10 bg-neo-white/50 text-sm font-sans rounded-xl focus:border-brand-brown focus:ring-2 focus:ring-brand-brown/20 focus:outline-none transition-all"
              onChange={(e) => setConfig((prev) => ({ ...prev, stake: Number(e.target.value) || 0 }))}
              onKeyDown={(e) => e.key === "Enter" && handleConfirmCustomStake()}
            />
            <button
              onClick={handleConfirmCustomStake}
              disabled={!config.stake || config.stake <= 0}
              className="h-12 px-4 bg-neo-black-solid text-neo-white rounded-xl disabled:opacity-30 transition-all hover:bg-neo-black-solid/90 hover:shadow-glow active:scale-95"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {convState === "invite-action" && createdGame?.invite_code && (
          <div className="border-t border-neo-black-solid/5 p-4 space-y-2 bg-neo-black-solid/[0.02]">
            <div className="flex items-center justify-between bg-neo-white/80 p-4 rounded-xl border border-neo-black-solid/5 shadow-sm">
              <span className="font-mono text-lg font-bold tracking-widest">{createdGame.invite_code}</span>
              <button
                onClick={() => navigator.clipboard.writeText(createdGame.invite_code!)}
                className="text-xs font-mono font-bold uppercase text-neo-black/60 hover:text-neo-black"
              >
                Copy
              </button>
            </div>
          </div>
        )}

        {(convState === "join-code-entry" || (convState === "invite-action" && createdGame?.invite_code)) && (
          <div className={convState === "join-code-entry" ? "border-t border-neo-black-solid/5 p-4 bg-neo-black-solid/[0.02]" : "px-4 pb-4"}>
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 8))}
                placeholder="ENTER CODE TO JOIN"
                maxLength={8}
                className="flex-1 h-12 px-4 border border-neo-black-solid/10 bg-neo-white/50 text-sm font-sans text-center tracking-[0.2em] uppercase rounded-xl focus:border-brand-brown focus:ring-2 focus:ring-brand-brown/20 focus:outline-none transition-all"
              />
              <button
                onClick={handleJoinWithCode}
                disabled={inviteCode.length !== 8}
                className="h-12 px-8 bg-neo-black-solid text-neo-white text-xs font-sans font-bold uppercase rounded-xl disabled:opacity-30 transition-all hover:bg-neo-black-solid/90 hover:shadow-glow active:scale-95"
              >
                Join
              </button>
            </div>
          </div>
        )}
      </WallpaperWrapper>
    </div>
  );
}
