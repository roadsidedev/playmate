import { useEffect, useState, useCallback, useRef } from "react";
import { MatchmakingType, RuleType } from "@playmate/shared-types";
import { useCreateCompetitiveGame } from "@/lib/useCreateCompetitiveGame";
import { useJoinCompetitiveGame } from "@/lib/useJoinCompetitiveGame";
import { useExistingSocket } from "@/lib/useSocket";
import { InviteCodeDisplay } from "./InviteCodeDisplay";
import { LoadingWave } from "./LoadingWave";
import { Button } from "@/components/ui/button";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { BrutalistInput } from "@/components/ui/neo/BrutalistInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Users, UserPlus, Loader2, DollarSign, AlertCircle, X } from "lucide-react";
import { useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useSocketStore } from "@/stores/socketStore";

interface LobbyProps {
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

const RULE_OPTIONS = [
  { value: RuleType.INTERNATIONAL, name: "International", flag: "🌍" },
  { value: RuleType.AMERICAN, name: "American", flag: "🇺🇸" },
  { value: RuleType.FRENCH, name: "French", flag: "🇫🇷" },
  { value: RuleType.BRAZILIAN, name: "Brazilian", flag: "🇧🇷" },
  { value: RuleType.TURKISH, name: "Turkish", flag: "🇹🇷" },
  { value: RuleType.RUSSIAN, name: "Russian", flag: "🇷🇺" },
];

const QUICK_STAKES = [5, 10, 25, 50];

export function Lobby({ onGameCreated, onGameJoined }: LobbyProps) {
  const { socket, isConnected } = useExistingSocket();
  const { isVerified, requestSignature } = useSocketStore();
  const socketRef = useRef(socket);
  const { address } = useAccount();
  const { ensureWalletConnected } = usePrivyAuth();

  const [ruleType, setRuleType] = useState<RuleType>(RuleType.INTERNATIONAL);
  const [stake, setStake] = useState("10");
  const [isCustomStake, setIsCustomStake] = useState(false);
  const [matchmakingType, setMatchmakingType] = useState<MatchmakingType>(MatchmakingType.AUTO);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string>("");
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string; contract_game_id?: string } | null>(null);
  const [isWaitingForJoinBackend, setIsWaitingForJoinBackend] = useState(false);
  const [cancelledRefundTx, setCancelledRefundTx] = useState<{ txHash?: string; error?: string } | null>(null);

  // High-level hooks for create and join flows
  const {
    createCompetitiveGame,
    step: createStep,
    isCreatingOnChain,
    isApproving: isApprovingCreate,
    error: createError,
  } = useCreateCompetitiveGame();

  const {
    joinCompetitiveGame,
    step: joinStep,
    isProcessing: isJoiningOnChain,
    error: joinError,
  } = useJoinCompetitiveGame();

  // Game to join details
  const [gameToJoin, setGameToJoin] = useState<any | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const inviteParam = params.get("invite");
      if (inviteParam) {
        setInviteCode(inviteParam.toUpperCase());
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, []);

  useEffect(() => {
    if (matchmakingType !== MatchmakingType.INVITE && createdGame) {
      setCreatedGame(null);
    }
  }, [matchmakingType, createdGame]);

  // Update socket ref when socket changes
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Socket event handlers for game matching
  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      console.log("📨 Received game_created from backend:", game);
    };

    const handleGameUpdated = (game: any) => {
      console.log("📨 Received game_updated from backend:", game);
      // Invite code is only surfaced once the on-chain tx has confirmed and the
      // backend has persisted the contract_game_id — preserving the funding guardrail.
      if (game.matchmaking_type === "invite" && game.invite_code && game.contract_game_id) {
        setCreatedGame({
          id: game.id,
          invite_code: game.invite_code,
          contract_game_id: game.contract_game_id,
        });
      }
    };

    const handleGameMatched = (game: any) => {
      onGameJoined(game.id);
    };

    const handleGameCancelled = (data: {
      game_id: string;
      contract_game_id: string;
      tx_hash?: string;
      refund_error?: string;
      reason: string;
    }) => {
      setCreatedGame(null);
      if (data.tx_hash) {
        setCancelledRefundTx({ txHash: data.tx_hash });
        setError("No opponent found — your stake has been refunded automatically.");
      } else {
        setCancelledRefundTx({ error: data.refund_error });
        setError("No opponent found. Automatic refund failed — please contact support.");
      }
    };

    const handleSocketError = (socketError: any) => {
      setError(socketError.message || "An error occurred");
      setIsWaitingForJoinBackend(false);
    };

    currentSocket.on("game_created", handleGameCreated);
    currentSocket.on("game_updated", handleGameUpdated);
    currentSocket.on("game_matched", handleGameMatched);
    currentSocket.on("game_cancelled", handleGameCancelled);
    currentSocket.on("error", handleSocketError);

    return () => {
      currentSocket.off("game_created", handleGameCreated);
      currentSocket.off("game_updated", handleGameUpdated);
      currentSocket.off("game_matched", handleGameMatched);
      currentSocket.off("game_cancelled", handleGameCancelled);
      currentSocket.off("error", handleSocketError);
    };
  }, [isConnected, onGameCreated, onGameJoined]);

  // Listen for game_matched event after join completes
  useEffect(() => {
    if (joinStep === 'complete' && socket && gameToJoin && !isWaitingForJoinBackend) {
      setIsWaitingForJoinBackend(true);
      const timeoutId = setTimeout(() => {
        setIsWaitingForJoinBackend(false);
        setError("Server took too long to respond. Please refresh.");
      }, 10000);

      const handleGameMatched = () => {
        clearTimeout(timeoutId);
        setIsWaitingForJoinBackend(false);
        setGameToJoin(null);
      };

      const handleError = () => {
        clearTimeout(timeoutId);
        setIsWaitingForJoinBackend(false);
        setGameToJoin(null);
      };

      socket.once("game_matched", handleGameMatched);
      socket.once("error", handleError);

      return () => {
        clearTimeout(timeoutId);
        socket.off("game_matched", handleGameMatched);
        socket.off("error", handleError);
      };
    }
  }, [joinStep, socket, gameToJoin, isWaitingForJoinBackend]);

  useEffect(() => {
    if (createError) setError(createError);
  }, [createError]);

  useEffect(() => {
    if (joinError) setError(joinError);
  }, [joinError]);

  const handleCreateGame = useCallback(async () => {
    if (!address) {
      ensureWalletConnected();
      return;
    }
    if (!socket || !isConnected) {
      setError("Connecting to server...");
      return;
    }

    try {
      setError("");
      
      // Ensure wallet is verified for competitive games
      if (!isVerified) {
        if (requestSignature) {
          try {
            await requestSignature();
          } catch (err) {
            setError("Wallet verification required for competitive games.");
            return;
          }
        } else {
          setError("Socket not ready. Please try again in a moment.");
          return;
        }
      }

      const normalizedStake = Math.max(parseFloat(stake) || 0, 1);
      await createCompetitiveGame({
        stakeUSDC: normalizedStake,
        isPrivate: false,
        ruleType,
        matchmakingType,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create game.");
    }
  }, [address, socket, isConnected, isVerified, requestSignature, stake, ruleType, matchmakingType, createCompetitiveGame, ensureWalletConnected]);

  const handleJoinWithCode = useCallback(async () => {
    if (!address) {
      ensureWalletConnected();
      return;
    }
    if (!socket || !isConnected) {
      setError("Connecting to server...");
      return;
    }
    if (inviteCode.length !== 8) {
      setError("Invite code must be 8 characters");
      return;
    }

    try {
      setError("");

      // Ensure wallet is verified for competitive games
      if (!isVerified) {
        if (requestSignature) {
          try {
            await requestSignature();
          } catch (err) {
            setError("Wallet verification required for competitive games.");
            return;
          }
        } else {
          setError("Socket not ready. Please try again in a moment.");
          return;
        }
      }

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const response = await fetch(`${apiUrl}/api/games/by-invite/${inviteCode}`);

      if (!response.ok) throw new Error('Game not found');
      const data = await response.json();
      const gameDetails = data.data;

      if (!gameDetails.contract_game_id) throw new Error("Game not on-chain.");

      setGameToJoin(gameDetails);
      const stakeUSDC = typeof gameDetails.stakeUSDC === "number"
        ? gameDetails.stakeUSDC
        : Number(gameDetails.stakeUSDC ?? Number(gameDetails.stake) / 1_000_000);

      await joinCompetitiveGame({
        backendGameId: gameDetails.id,
        contractGameId: gameDetails.contract_game_id,
        stakeUSDC,
        inviteCode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join game.");
      setGameToJoin(null);
    }
  }, [address, socket, isConnected, isVerified, requestSignature, inviteCode, joinCompetitiveGame, ensureWalletConnected]);

  // Listen for auto-match join-on-chain requirement (emitted via CustomEvent from useGameSocket)
  useEffect(() => {
    const handleJoinOnChainRequired = (e: Event) => {
      const { game_id, contract_game_id, stake_usdc } = (e as CustomEvent).detail;
      if (!contract_game_id || !game_id) return;
      console.log("📨 Auto-match requires on-chain joinGame", { game_id, contract_game_id, stake_usdc });
      joinCompetitiveGame({
        backendGameId: game_id,
        contractGameId: contract_game_id,
        stakeUSDC: stake_usdc,
      });
    };

    window.addEventListener("join_game_on_chain_required", handleJoinOnChainRequired);
    return () => window.removeEventListener("join_game_on_chain_required", handleJoinOnChainRequired);
  }, [joinCompetitiveGame]);

  const isCreating = isCreatingOnChain || isApprovingCreate;
  const isJoining = isJoiningOnChain || isWaitingForJoinBackend;
  const showLoadingWave = matchmakingType === MatchmakingType.AUTO && createStep === 'complete';

  const createStepLabel = (() => {
    switch (createStep) {
      case 'approving':       return 'Approving USDC...';
      case 'creating':        return 'Waiting for signature...';
      case 'extracting_id':   return 'Confirming transaction...';
      case 'notifying':       return 'Generating invite code...';
      default:                return 'Processing...';
    }
  })();

  return (
    <div className="space-y-6 p-2">
      {showLoadingWave && <LoadingWave />}
      {error && (
        <div className={cn(
          "p-5 rounded-2xl shadow-lg border-none animate-in fade-in slide-in-from-top-4",
          cancelledRefundTx ? "bg-neo-black/80" : "bg-danger"
        )}>
          <div className="flex items-start gap-4">
            <AlertCircle className="h-6 w-6 text-white flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-white uppercase tracking-[0.2em]">
                {cancelledRefundTx ? "Match Timed Out" : "Setup Failed"}
              </p>
              <p className="text-sm text-white/90 mt-1">
                {cancelledRefundTx
                  ? error
                  : `${error} — Your funds have not been moved.`}
              </p>
              {cancelledRefundTx?.txHash && (
                <a
                  href={`https://basescan.org/tx/${cancelledRefundTx.txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-2 text-[10px] font-mono font-black uppercase tracking-widest text-white/60 underline hover:text-white transition-colors"
                >
                  VIEW REFUND TX
                </a>
              )}
            </div>
            <button
              onClick={() => { setError(""); setCancelledRefundTx(null); }}
              className="text-white/70 hover:text-white transition-colors flex-shrink-0"
              aria-label="Dismiss"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Game Rules Section */}
      <div id="tour-game-rules" className="space-y-3">
        <label className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40">
          Game Rules
        </label>
        <Select value={ruleType} onValueChange={(value) => setRuleType(value as RuleType)}>
          <SelectTrigger className="h-14 w-full border border-neo-black-solid/10 bg-neo-white/50 backdrop-blur-sm font-sans rounded-2xl focus:ring-2 focus:ring-brand-brown/20 transition-all">
            <SelectValue placeholder="Select rule set" />
          </SelectTrigger>
          <SelectContent className="border border-neo-black-solid/10 bg-neo-white/90 backdrop-blur-xl rounded-2xl shadow-xl">
            {RULE_OPTIONS.map((rule) => (
              <SelectItem key={rule.value} value={rule.value} className="font-sans focus:bg-brand-brown focus:text-white rounded-xl cursor-pointer py-3 px-4">
                <span className="mr-2">{rule.flag}</span>
                {rule.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Stake */}
      <div id="tour-stake" className="space-y-4">
        <label className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40">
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
                className={cn(
                  "h-12 px-6 min-w-[70px] border-none shadow-soft text-sm",
                  isSelected ? "bg-brand-brown text-white shadow-lg scale-105" : "bg-neo-white/60 text-neo-black-solid"
                )}
              >
                ${amount}
              </BrutalistButton>
            );
          })}
        </div>
        <div className="relative">
           <BrutalistInput 
                type="number"
                value={isCustomStake ? stake : ""}
                onChange={(e) => {
                  setStake(e.target.value);
                  setIsCustomStake(true);
                }}
                placeholder="CUSTOM AMOUNT"
                className="pl-10"
           />
           <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white" />
        </div>
      </div>

      {/* Matchmaking Tabs */}
      <div id="tour-matchmaking" className="space-y-4">
        <label className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40">
          Matchmaking
        </label>
        <div className="flex gap-2">
          <BrutalistButton
            active={matchmakingType === MatchmakingType.AUTO}
            onClick={() => setMatchmakingType(MatchmakingType.AUTO)}
            className="flex-1 gap-2"
          >
            <Users className="h-4 w-4" />
            <span>Auto</span>
          </BrutalistButton>
          <BrutalistButton
            active={matchmakingType === MatchmakingType.INVITE}
            onClick={() => setMatchmakingType(MatchmakingType.INVITE)}
            className="flex-1 gap-2"
          >
            <UserPlus className="h-4 w-4" />
            <span>Invite</span>
          </BrutalistButton>
        </div>
      </div>

      {/* Actions */}
      {matchmakingType === MatchmakingType.INVITE && (
        <div className="space-y-4 pt-6 border-t border-neo-black-solid/5">
          <label className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40">
            Invite Code
          </label>
          {createdGame ? (
            <InviteCodeDisplay inviteCode={createdGame.invite_code!} />
          ) : isCreating ? (
            /* Step-aware loading panel shown after signing the transaction */
            <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm space-y-3 font-mono">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin flex-shrink-0 text-neo-black" />
                <span className="text-xs font-bold uppercase tracking-wider text-neo-black">
                  {createStepLabel}
                </span>
              </div>
              {/* Step progress dots */}
              <div className="flex items-center gap-2">
                {(['approving', 'creating', 'extracting_id', 'notifying'] as const).map((s, i) => {
                  const steps = ['approving', 'creating', 'extracting_id', 'notifying'] as const;
                  const currentIdx = steps.indexOf(createStep as typeof steps[number]);
                  const isDone = currentIdx > i;
                  const isActive = currentIdx === i;
                  return (
                    <div key={s} className={`h-2 flex-1 border border-neo-black ${isDone ? 'bg-neo-black' : isActive ? 'bg-[var(--warning)]' : 'bg-neo-platinum'}`} />
                  );
                })}
              </div>
              <p className="font-sans text-xs text-neo-black/60">
                Please keep this page open. Do not close or refresh.
              </p>
            </div>
          ) : (
            <BrutalistButton
              onClick={handleCreateGame}
              disabled={!isConnected}
              className="w-full h-16 text-xl bg-neo-black-solid text-neo-white hover:brightness-110 shadow-xl border-none rounded-[1.5rem]"
            >
              GENERATE INVITE
            </BrutalistButton>
          )}
        </div>
      )}

      {matchmakingType === MatchmakingType.AUTO && (
        <BrutalistButton
          onClick={handleCreateGame}
          disabled={isCreating || !isConnected}
          className="w-full h-16 mt-6 text-xl bg-brand-brown text-white border-none shadow-xl hover:brightness-110 rounded-[1.5rem]"
        >
          {isCreating ? (
            <>
              <Loader2 className="mr-3 h-6 w-6 animate-spin" />
              {createStep === 'approving' ? 'APPROVING...' : createStep === 'creating' ? 'SIGNING...' : 'SEARCHING...'}
            </>
          ) : (
            "FIND OPPONENT"
          )}
        </BrutalistButton>
      )}

      {/* Join Section */}
      <div className="mt-10 pt-8 border-t border-neo-black-solid/5">
        <label className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40 mb-4 block">
          Join Existing Match
        </label>
        <div className="flex gap-2">
          <BrutalistInput
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 8))}
            placeholder="ENTER CODE"
            maxLength={8}
            className="text-center tracking-widest uppercase"
          />
          <BrutalistButton
            onClick={handleJoinWithCode}
            disabled={isJoining || inviteCode.length !== 8 || !isConnected}
            className="w-28 bg-neo-white/60 border-none shadow-soft text-neo-black-solid font-black rounded-2xl"
          >
            {isJoining ? <Loader2 className="h-6 w-6 animate-spin" /> : "JOIN"}
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
