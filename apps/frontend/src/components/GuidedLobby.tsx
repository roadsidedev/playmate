"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MatchmakingType, RuleType, AIDifficulty, GameMode } from "@playmate/shared-types";
import { useSessionStore } from "@/stores/sessionStore";
import { useExistingSocket } from "@/lib/useSocket";
import { useCreateCompetitiveGame } from "@/lib/useCreateCompetitiveGame";
import { useJoinCompetitiveGame } from "@/lib/useJoinCompetitiveGame";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useSocketStore } from "@/stores/socketStore";
import { StepGreeting } from "./lobby/StepGreeting";
import { StepGameSelect } from "./lobby/StepGameSelect";
import { StepPracticeSetup } from "./lobby/StepPracticeSetup";
import { StepPvPConfig } from "./lobby/StepPvPConfig";

type LobbyStep =
  | "greeting"
  | "mode-select"
  | "game-select"
  | "practice-setup"
  | "pvp-config";

interface LobbyConfig {
  mode: "pvp" | "practice";
  gameType: "checkers" | "chess";
  ruleType?: RuleType;
  stake?: number;
  matchmakingType?: MatchmakingType;
  difficulty?: AIDifficulty;
}

interface GuidedLobbyProps {
  onNavigate: (view: "live" | "tournaments") => void;
  onGameCreated: (gameId: string) => void;
  onGameJoined: (gameId: string) => void;
}

export function GuidedLobby({ onNavigate, onGameCreated, onGameJoined }: GuidedLobbyProps) {
  const [currentStep, setCurrentStep] = useState<LobbyStep>("greeting");
  const [config, setConfig] = useState<LobbyConfig>({
    mode: "pvp",
    gameType: "checkers",
  });
  const [createdGame, setCreatedGame] = useState<{ id: string; invite_code?: string } | null>(null);

  const { recordVisit, updatePreferences } = useSessionStore();
  const { socket, isConnected } = useExistingSocket();
  const { isVerified, requestSignature } = useSocketStore();
  const { isAuthenticated, ensureWalletConnected } = usePrivyAuth();

  const {
    createCompetitiveGame,
    step: createStep,
    isCreatingOnChain,
    isApproving: isApprovingCreate,
  } = useCreateCompetitiveGame();

  const {
    joinCompetitiveGame,
    step: joinStep,
    isProcessing: isJoiningOnChain,
  } = useJoinCompetitiveGame();

  useEffect(() => {
    recordVisit();
  }, [recordVisit]);

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleGameCreated = (game: any) => {
      if (game.matchmaking_type === "invite" && game.invite_code) {
        setCreatedGame({ id: game.id, invite_code: game.invite_code });
      } else {
        onGameCreated(game.id);
      }
    };

    socket.on("game_created", handleGameCreated);
    return () => { socket.off("game_created", handleGameCreated); };
  }, [socket, isConnected, onGameCreated]);

  const handleSelectMode = (mode: "pvp" | "practice") => {
    setConfig((prev) => ({ ...prev, mode }));
    setCurrentStep(mode === "practice" ? "practice-setup" : "game-select");
  };

  const handleSelectGame = (gameType: "checkers" | "chess") => {
    setConfig((prev) => ({ ...prev, gameType }));
    setCurrentStep("pvp-config");
  };

  const handlePracticeSetupBack = () => {
    setCurrentStep("game-select");
  };

  const handleGameSelectBack = () => {
    setCurrentStep("greeting");
  };

  const handlePvPConfigBack = () => {
    if (config.mode === "practice") {
      setCurrentStep("practice-setup");
    } else {
      setCurrentStep("game-select");
    }
  };

  const handleDifficultySelect = useCallback(
    (difficulty: AIDifficulty) => {
      if (!socket || !isConnected) {
        return;
      }

      const ruleType = config.gameType === "chess" ? RuleType.CHESS_STANDARD : RuleType.AMERICAN;

      socket.emit("create_game", {
        rule_type: ruleType,
        stake: "0",
        matchmaking_type: MatchmakingType.AUTO,
        game_mode: GameMode.FREE_PLAY,
        ai_difficulty: difficulty,
      });
    },
    [socket, isConnected, config.gameType, onGameCreated]
  );

  const handleGameTypeChange = (type: "checkers" | "chess") => {
    setConfig((prev) => ({ ...prev, gameType: type }));
  };

  const handleFindOpponent = useCallback(
    async (opponentConfig: {
      ruleType: RuleType;
      stake: number;
      matchmakingType: MatchmakingType;
    }) => {
      if (!isAuthenticated) {
        ensureWalletConnected();
        return;
      }

      if (!socket || !isConnected) {
        return;
      }

      if (!isVerified && requestSignature) {
        try {
          await requestSignature();
        } catch {
          return;
        }
      }

      await createCompetitiveGame({
        stakeUSDC: opponentConfig.stake,
        isPrivate: false,
        ruleType: opponentConfig.ruleType,
        matchmakingType: opponentConfig.matchmakingType,
      });
    },
    [isAuthenticated, ensureWalletConnected, socket, isConnected, isVerified, requestSignature, createCompetitiveGame]
  );

  const handleGenerateInvite = useCallback(async () => {
    if (!isAuthenticated) {
      ensureWalletConnected();
      return;
    }

    if (!socket || !isConnected) {
      return;
    }

    if (!isVerified && requestSignature) {
      try {
        await requestSignature();
      } catch {
        return;
      }
    }

    await createCompetitiveGame({
      stakeUSDC: config.stake ?? 10,
      isPrivate: true,
      ruleType: config.gameType === "chess" ? RuleType.CHESS_STANDARD : RuleType.INTERNATIONAL,
      matchmakingType: MatchmakingType.INVITE,
    });
  }, [isAuthenticated, ensureWalletConnected, socket, isConnected, isVerified, requestSignature, createCompetitiveGame, config]);

  const handleJoinWithCode = useCallback(
    async (code: string) => {
      if (!isAuthenticated) {
        ensureWalletConnected();
        return;
      }

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
      const response = await fetch(`${apiUrl}/api/games/by-invite/${code}`);

      if (!response.ok) {
        return;
      }

      const data = await response.json();
      const gameDetails = data.data;

      if (!gameDetails?.contract_game_id) {
        return;
      }

      const stakeUSDC =
        typeof gameDetails.stakeUSDC === "number"
          ? gameDetails.stakeUSDC
          : Number(gameDetails.stakeUSDC ?? Number(gameDetails.stake) / 1_000_000);

      await joinCompetitiveGame({
        backendGameId: gameDetails.id,
        contractGameId: gameDetails.contract_game_id,
        stakeUSDC,
        inviteCode: code,
      });
    },
    [isAuthenticated, ensureWalletConnected, joinCompetitiveGame]
  );

  const handleGoToLive = () => {
    onNavigate("live");
  };

  const handleGoToTournament = () => {
    onNavigate("tournaments");
  };

  const isCreating = isCreatingOnChain || isApprovingCreate;
  const isJoining = isJoiningOnChain;

  const stepComponents = {
    greeting: (
      <StepGreeting
        onSelectMode={handleSelectMode}
        onSelectGameType={handleSelectGame}
        onGoToLive={handleGoToLive}
        onGoToTournament={handleGoToTournament}
      />
    ),
    "mode-select": (
      <StepGameSelect onBack={handleGameSelectBack} onSelectGame={handleSelectGame} />
    ),
    "game-select": (
      <StepGameSelect onBack={handleGameSelectBack} onSelectGame={handleSelectGame} />
    ),
    "practice-setup": (
      <StepPracticeSetup
        onBack={handlePracticeSetupBack}
        onSelectDifficulty={handleDifficultySelect}
        onGameTypeChange={handleGameTypeChange}
        currentGameType={config.gameType}
      />
    ),
    "pvp-config": (
      <StepPvPConfig
        gameType={config.gameType}
        onBack={handlePvPConfigBack}
        onFindOpponent={handleFindOpponent}
        onGenerateInvite={handleGenerateInvite}
        onJoinWithCode={handleJoinWithCode}
        isCreating={isCreating}
        createdGame={createdGame}
      />
    ),
  };

  return (
    <div className="w-full max-w-xl mx-auto">
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          {stepComponents[currentStep]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
