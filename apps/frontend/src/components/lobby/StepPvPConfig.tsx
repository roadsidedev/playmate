"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Users, UserPlus, Loader2, DollarSign } from "lucide-react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { BrutalistInput } from "@/components/ui/neo/BrutalistInput";
import { MatchmakingType, RuleType } from "@playmate/shared-types";
import { useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useSocketStore } from "@/stores/socketStore";
import { cn } from "@/lib/utils";
import { useSessionStore, GameType } from "@/stores/sessionStore";
import { InviteCodeDisplay } from "@/components/InviteCodeDisplay";

const RULE_OPTIONS = [
  { value: RuleType.INTERNATIONAL, name: "International", flag: "🌐" },
  { value: RuleType.AMERICAN, name: "American", flag: "🇺🇸" },
  { value: RuleType.FRENCH, name: "French", flag: "🇫🇷" },
  { value: RuleType.BRAZILIAN, name: "Brazilian", flag: "🇧🇷" },
  { value: RuleType.TURKISH, name: "Turkish", flag: "🇹🇷" },
  { value: RuleType.RUSSIAN, name: "Russian", flag: "🇷🇺" },
];

const QUICK_STAKES = [5, 10, 25, 50];

interface StepPvPConfigProps {
  gameType: GameType;
  onBack: () => void;
  onFindOpponent: (config: {
    ruleType: RuleType;
    stake: number;
    matchmakingType: MatchmakingType;
  }) => void;
  onGenerateInvite: () => void;
  onJoinWithCode: (code: string) => void;
  isCreating?: boolean;
  createdGame?: { invite_code?: string } | null;
}

export function StepPvPConfig({
  gameType,
  onBack,
  onFindOpponent,
  onGenerateInvite,
  onJoinWithCode,
  isCreating,
  createdGame,
}: StepPvPConfigProps) {
  const { address } = useAccount();
  const { isAuthenticated, ensureWalletConnected } = usePrivyAuth();
  const { isVerified } = useSocketStore();
  const { updatePreferences } = useSessionStore();

  const [ruleType, setRuleType] = React.useState<RuleType>(
    gameType === "chess" ? RuleType.CHESS_STANDARD : RuleType.INTERNATIONAL
  );
  const [stake, setStake] = React.useState("10");
  const [isCustomStake, setIsCustomStake] = React.useState(false);
  const [matchmakingType, setMatchmakingType] = React.useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = React.useState("");
  const [showCodeInput, setShowCodeInput] = React.useState(false);

  const isCheckers = gameType === "checkers";
  // isReady requires wallet connection AND Privy JWT verified — prevents passing
  // an unverified socket into the competitive game creation flow.
  const isReady = isAuthenticated && !!address && isVerified;

  const handleFindOpponent = () => {
    if (!isReady) {
      ensureWalletConnected();
      return;
    }
    updatePreferences({ mode: "pvp", gameType, stake, ruleType });
    onFindOpponent({
      ruleType: isCheckers ? ruleType : RuleType.CHESS_STANDARD,
      stake: parseFloat(stake) || 10,
      matchmakingType,
    });
  };

  const handleGenerateInvite = () => {
    if (!isReady) {
      ensureWalletConnected();
      return;
    }
    onGenerateInvite();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-mono text-neo-black/60 hover:text-neo-black transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      </div>

      <div className="space-y-2">
        <motion.h2
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xl md:text-2xl font-black uppercase tracking-tight"
        >
          {isCheckers ? "Checkers" : "Chess"} PvP
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-sm text-neo-black/60 font-mono"
        >
          Set up your match
        </motion.p>
      </div>

      <AnimatePresence mode="wait">
        {isCheckers && (
          <motion.div
            key="rules"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-2"
          >
            <label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">
              Game Rules
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {RULE_OPTIONS.map((rule) => (
                <BrutalistButton
                  key={rule.value}
                  active={ruleType === rule.value}
                  onClick={() => setRuleType(rule.value as RuleType)}
                  className="h-10 text-xs"
                >
                  <span className="mr-1">{rule.flag}</span>
                  {rule.name}
                </BrutalistButton>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="space-y-2"
      >
        <label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">
          Stake (USDC)
        </label>
        <div className="flex flex-wrap gap-2">
          {QUICK_STAKES.map((amount) => {
            const isSelected = !isCustomStake && parseFloat(stake) === amount;
            return (
              <BrutalistButton
                key={amount}
                active={isSelected}
                onClick={() => {
                  setStake(amount.toString());
                  setIsCustomStake(false);
                }}
                className="h-10 px-4 min-w-[60px]"
              >
                ${amount}
              </BrutalistButton>
            );
          })}
        </div>
        <BrutalistInput
          type="number"
          value={isCustomStake ? stake : ""}
          onChange={(e) => {
            setStake(e.target.value);
            setIsCustomStake(true);
          }}
          placeholder="CUSTOM AMOUNT"
          className="w-full"
        />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="space-y-2"
      >
        <label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">
          Matchmaking
        </label>
        <div className="grid grid-cols-2 gap-2">
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              active={matchmakingType === MatchmakingType.AUTO}
              onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
              className="w-full h-12 gap-2"
            >
              <Users className="h-4 w-4" />
              Auto
            </BrutalistButton>
          </motion.div>
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
            <BrutalistButton
              active={matchmakingType === MatchmakingType.INVITE}
              onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
              className="w-full h-12 gap-2"
            >
              <UserPlus className="h-4 w-4" />
              Invite
            </BrutalistButton>
          </motion.div>
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
        {matchmakingType === MatchmakingType.INVITE ? (
          <motion.div
            key="invite"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-3 pt-4 border-t-2 border-neo-black"
          >
            {createdGame?.invite_code ? (
              <InviteCodeDisplay inviteCode={createdGame.invite_code} />
            ) : (
              <BrutalistButton
                onClick={handleGenerateInvite}
                disabled={isCreating}
                className="w-full h-12 bg-neo-black text-neo-white border-neo-black hover:bg-gray-800"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  "Generate Invite Code"
                )}
              </BrutalistButton>
            )}

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-neo-black/20" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-neo-platinum px-2 text-xs font-mono text-neo-black/50 uppercase">
                  or join existing
                </span>
              </div>
            </div>

            <div className="flex gap-2">
              <BrutalistInput
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 8))}
                placeholder="ENTER CODE"
                maxLength={8}
                className="flex-1 text-center tracking-widest uppercase"
              />
              <BrutalistButton
                onClick={() => onJoinWithCode(inviteCode)}
                disabled={inviteCode.length !== 8}
                className="w-24"
              >
                Join
              </BrutalistButton>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="auto"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <BrutalistButton
              onClick={handleFindOpponent}
              disabled={isCreating}
              className="w-full h-14 text-lg bg-[var(--brown-primary)] text-white border-neo-black hover:bg-[var(--brown-hover)] gap-2"
            >
              {isCreating ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Searching...
                </>
              ) : !isLoggedIn ? (
                "Login to Find Opponent"
              ) : (
                <>
                  <Users className="h-5 w-5" />
                  Find Opponent
                </>
              )}
            </BrutalistButton>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
