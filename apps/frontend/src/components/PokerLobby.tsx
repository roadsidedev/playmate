"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { MatchmakingType, PokerBettingLimit, RuleType } from "@playmate/shared-types";
import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { BrutalistInput } from "@/components/ui/neo/BrutalistInput";
import { cn } from "@/lib/utils";
import { Loader2, Users, UserPlus, DollarSign } from "lucide-react";

interface PokerLobbyProps {
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

const QUICK_STAKES = [5, 10, 25, 50];

const VARIANTS: { value: RuleType; label: string }[] = [
  { value: RuleType.TEXAS_HOLDEM,    label: "Texas Hold'em" },
  { value: RuleType.OMAHA,           label: "Omaha" },
  { value: RuleType.SEVEN_CARD_STUD, label: "Seven-Card Stud" },
];

const LIMITS: { value: PokerBettingLimit; label: string }[] = [
  { value: PokerBettingLimit.NO_LIMIT,    label: "No Limit" },
  { value: PokerBettingLimit.POT_LIMIT,   label: "Pot Limit" },
  { value: PokerBettingLimit.FIXED_LIMIT, label: "Fixed Limit" },
];

export function PokerLobby({ onGameCreated, onGameJoined }: PokerLobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);

  const [ruleType, setRuleType] = useState<RuleType>(RuleType.TEXAS_HOLDEM);
  const [bettingLimit, setBettingLimit] = useState<PokerBettingLimit>(PokerBettingLimit.NO_LIMIT);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      if (game.matchmaking_type === "invite" && game.invite_code) {
        setIsCreating(false);
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
      } else {
        setIsCreating(false);
        onGameCreated(game.id);
      }
    };

    const handleGameMatched = (game: any) => {
      setIsCreating(false);
      setIsJoining(false);
      onGameJoined(game.id);
    };

    const handleError = (err: any) => {
      setError(err.message || "An error occurred");
      setIsCreating(false);
      setIsJoining(false);
    };

    currentSocket.on("game_created", handleGameCreated);
    currentSocket.on("game_matched", handleGameMatched);
    currentSocket.on("error", handleError);

    return () => {
      currentSocket.off("game_created", handleGameCreated);
      currentSocket.off("game_matched", handleGameMatched);
      currentSocket.off("error", handleError);
    };
  }, [isConnected, onGameCreated, onGameJoined]);

  const handleCreateGame = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected. Please wait and try again.");
      return;
    }
    setError("");
    setIsCreating(true);
    const stakeInSmallestUnit = (Math.max(parseFloat(stake) || 0, 1) * 1_000_000).toString();
    socket.emit("create_game", {
      rule_type: ruleType,
      stake: stakeInSmallestUnit,
      matchmaking_type: matchmakingType,
      max_players: maxPlayers,
      betting_limit: bettingLimit,
    });
    const tid = setTimeout(() => { setIsCreating(false); setError("Server timeout. Please try again."); }, 10000);
    socket.once("game_created", () => clearTimeout(tid));
    socket.once("error", () => clearTimeout(tid));
  }, [socket, isConnected, ruleType, bettingLimit, maxPlayers, stake, matchmakingType]);

  const handleJoinWithCode = useCallback(() => {
    if (!socket || !isConnected) { setError("Not connected."); return; }
    if (inviteCode.length !== 8) { setError("Invite code must be 8 characters."); return; }
    setError("");
    setIsJoining(true);
    socket.emit("join_game", { invite_code: inviteCode });
    const tid = setTimeout(() => { setIsJoining(false); setError("Server timeout. Please try again."); }, 10000);
    socket.once("game_matched", () => clearTimeout(tid));
    socket.once("error", () => clearTimeout(tid));
  }, [socket, isConnected, inviteCode]);

  return (
    <div className="space-y-6 p-2">
      {error && (
        <div className="border-2 border-red-500 bg-red-100 p-3 text-sm font-bold text-red-700">
          ERROR: {error}
        </div>
      )}

      {/* Variant */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-widest">Variant</label>
        <div className="flex gap-2 flex-wrap">
          {VARIANTS.map(v => (
            <button
              key={v.value}
              onClick={() => setRuleType(v.value)}
              className={cn(
                "px-3 py-1.5 text-xs font-bold border-2 rounded transition-colors",
                ruleType === v.value ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 hover:border-gray-500"
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Betting limit */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-widest">Betting Limit</label>
        <div className="flex gap-2 flex-wrap">
          {LIMITS.map(l => (
            <button
              key={l.value}
              onClick={() => setBettingLimit(l.value)}
              className={cn(
                "px-3 py-1.5 text-xs font-bold border-2 rounded transition-colors",
                bettingLimit === l.value ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 hover:border-gray-500"
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* Max players */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-widest">Seats (2–9)</label>
        <div className="flex gap-2 flex-wrap">
          {[2, 3, 4, 5, 6, 7, 8, 9].map(n => (
            <button
              key={n}
              onClick={() => setMaxPlayers(n)}
              className={cn(
                "w-9 h-9 text-xs font-bold border-2 rounded transition-colors",
                maxPlayers === n ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 hover:border-gray-500"
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {/* Stake */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-widest">Buy-In (USDC)</label>
        <div className="flex gap-2 flex-wrap items-center">
          {QUICK_STAKES.map(s => (
            <button
              key={s}
              onClick={() => { setStake(String(s)); setIsCustomStake(false); }}
              className={cn(
                "px-3 py-1.5 text-xs font-bold border-2 rounded transition-colors",
                !isCustomStake && stake === String(s) ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 hover:border-gray-500"
              )}
            >
              ${s}
            </button>
          ))}
          <button
            onClick={() => setIsCustomStake(true)}
            className={cn(
              "px-3 py-1.5 text-xs font-bold border-2 rounded transition-colors",
              isCustomStake ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300 hover:border-gray-500"
            )}
          >
            Custom
          </button>
        </div>
        {isCustomStake && (
          <BrutalistInput
            type="number"
            min="1"
            step="1"
            placeholder="Enter amount"
            value={stake}
            onChange={e => setStake(e.target.value)}
            className="w-32"
          />
        )}
      </div>

      {/* Matchmaking type */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-widest">Matchmaking</label>
        <div className="flex gap-2">
          <button
            onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold border-2 rounded transition-colors",
              matchmakingType === MatchmakingType.AUTO ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300"
            )}
          >
            <Users className="h-3.5 w-3.5" /> Find Opponent
          </button>
          <button
            onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold border-2 rounded transition-colors",
              matchmakingType === MatchmakingType.INVITE ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300"
            )}
          >
            <UserPlus className="h-3.5 w-3.5" /> Invite Friend
          </button>
        </div>
      </div>

      {/* Action */}
      {createdGame?.invite_code ? (
        <InviteCodeDisplay inviteCode={createdGame.invite_code} />
      ) : (
        <BrutalistButton
          onClick={handleCreateGame}
          disabled={isCreating || !isConnected}
          className="w-full h-12"
        >
          {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : "CREATE TABLE"}
        </BrutalistButton>
      )}

      {/* Join with invite code */}
      <div className="border-t-2 border-gray-200 pt-4 space-y-3">
        <label className="block text-xs font-bold uppercase tracking-widest">Join with Invite Code</label>
        <div className="flex gap-2">
          <BrutalistInput
            placeholder="ABCD1234"
            maxLength={8}
            value={inviteCode}
            onChange={e => setInviteCode(e.target.value.toUpperCase())}
            className="flex-1"
          />
          <BrutalistButton
            onClick={handleJoinWithCode}
            disabled={isJoining || !isConnected || inviteCode.length !== 8}
            className="h-10 px-4"
          >
            {isJoining ? <Loader2 className="h-4 w-4 animate-spin" /> : "JOIN"}
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
