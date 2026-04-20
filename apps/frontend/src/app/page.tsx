"use client";

import { useEffect, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import type { Game } from "@playmate/shared-types";
import { useAccount } from "wagmi";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";

// Neo-Brutalist Components
import { MacMenuBar } from "@/components/ui/neo/MacMenuBar";
import { MacWindow } from "@/components/ui/neo/MacWindow";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { FloatingNavBar } from "@/components/ui/FloatingNavBar";

import { TournamentPage } from "@/components/TournamentPage";
import { GuidedLobby } from "@/components/GuidedLobby";

function ModuleLoader() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-20">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-2 w-2 rounded-full bg-neo-black/20"
            style={{ animation: `fade-up 0.6s ease ${i * 0.12}s infinite alternate` }}
          />
        ))}
      </div>
    </div>
  );
}

const GameRoom = dynamic(() => import("@/components/GameRoom").then(mod => ({ default: mod.GameRoom })), {
  loading: () => <ModuleLoader />,
  ssr: false
});

const LiveGamePage = dynamic(() => import("@/components/LiveGamePage").then(mod => ({ default: mod.LiveGamePage })), {
  loading: () => <ModuleLoader />,
  ssr: false
});

const AccountPage = dynamic(() => import("@/components/AccountPage").then(mod => ({ default: mod.AccountPage })), {
  loading: () => <ModuleLoader />,
  ssr: false
});

const ChessLobby = dynamic(() => import("@/components/ChessLobby").then(mod => ({ default: mod.ChessLobby })), {
  loading: () => <ModuleLoader />,
  ssr: false
});

import { disconnectSocket } from "@/lib/socket";
import { useExistingSocket } from "@/lib/useSocket";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Gamepad2,
  Radio,
  Trophy,
  User,
} from "lucide-react";


type View = "lobby" | "tournaments" | "live" | "account" | "game";
type LobbyView = Exclude<View, "game">;

type NavItem = {
  value: LobbyView;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

const NAV_ITEMS: NavItem[] = [
  { value: "lobby", label: "Lobby", icon: Gamepad2 },
  { value: "live", label: "Live", icon: Radio },
  { value: "tournaments", label: "Tournaments", icon: Trophy },
  { value: "account", label: "Account", icon: User },
];

// Filter nav items based on connection status - hide Account when not connected
const getVisibleNavItems = (isConnected: boolean) => {
  if (!isConnected) {
    return NAV_ITEMS.filter(item => item.value !== "account");
  }
  return NAV_ITEMS;
};

export default function Home() {
  const { isConnected } = useAccount();
  const { socket } = useExistingSocket();
  const { isReady: isPrivyReady, logout: privyLogout } = usePrivyAuth();
  const [currentView, setCurrentView] = useState<View>("lobby");
  const [currentGameId, setCurrentGameId] = useState<string | null>(null);

  // Track if there's an active competitive game to prevent accidental navigation
  const [hasActiveCompetitiveGame, setHasActiveCompetitiveGame] = useState(false);
  const [showNavigationWarning, setShowNavigationWarning] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<View | null>(null);

  // Game type tabs for Play and Practice sections
  const [playGameTab, setPlayGameTab] = useState<"checkers" | "chess">("checkers");
  const [practiceGameTab, setPracticeGameTab] = useState<"checkers" | "chess">("checkers");

  useEffect(() => {
    if (!socket) return;

    const handleGameMatched = (game: Game) => {
      setCurrentGameId(game.id);
      setCurrentView("game");
    };

    socket.on("game_matched", handleGameMatched);

    return () => {
      socket.off("game_matched", handleGameMatched);
    };
  }, [socket]);

  // Browser navigation protection
  useEffect(() => {
    if (!hasActiveCompetitiveGame) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "You have an active competitive match. Leaving will forfeit the game!";
      return "You have an active competitive match. Leaving will forfeit the game!";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasActiveCompetitiveGame]);

  const handleGameCreated = (gameId: string) => {
    setCurrentGameId(gameId);
    setCurrentView("game");
  };

  const handleGameJoined = (gameId: string) => {
    setCurrentGameId(gameId);
    setCurrentView("game");
  };

  const handleBackToLobby = () => {
    if (hasActiveCompetitiveGame) {
      setShowNavigationWarning(true);
      setPendingNavigation("lobby");
      return;
    }

    setCurrentGameId(null);
    setCurrentView("lobby");
    setHasActiveCompetitiveGame(false);
  };

  const handleSafeNavigation = (targetView: View) => {
    if (hasActiveCompetitiveGame && currentView === "game" && targetView !== "game") {
      setShowNavigationWarning(true);
      setPendingNavigation(targetView);
      return;
    }

    setCurrentView(targetView);
  };

  const handleConfirmNavigationForfeit = () => {
    if (!socket || !currentGameId) {
      setShowNavigationWarning(false);
      return;
    }

    socket.emit("forfeit_game", { game_id: currentGameId });
    setHasActiveCompetitiveGame(false);
    setShowNavigationWarning(false);

    if (pendingNavigation) {
      setCurrentView(pendingNavigation);
      setPendingNavigation(null);
    }
    setCurrentGameId(null);
  };

  const handleCancelNavigation = () => {
    setShowNavigationWarning(false);
    setPendingNavigation(null);
  };

  // Show minimal loading state while Privy is initializing
  if (!isPrivyReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neo-platinum px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-center gap-6"
        >
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
            className="h-10 w-10 rounded-full border-[3px] border-neo-black/10 border-t-neo-black"
          />
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-neo-black/40"
          >
            Playmate
          </motion.p>
        </motion.div>
      </div>
    );
  }

  const visibleNavItems = getVisibleNavItems(isConnected);
  const isGameScreen = currentView === "game";

  return (
    <div className="min-h-screen w-full bg-neo-platinum font-sans text-neo-black selection:bg-neo-black selection:text-neo-white">
      <MacMenuBar />

      <main className="mx-auto w-full max-w-7xl px-2 pt-12 pb-28 md:px-6">
        <AnimatePresence mode="wait">
          {currentView === "lobby" && (
            <motion.div
              key="lobby"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <GuidedLobby
                onNavigate={(view): void => setCurrentView(view)}
                onGameCreated={handleGameCreated}
                onGameJoined={handleGameJoined}
              />
            </motion.div>
          )}

          {currentView === "tournaments" && (
            <motion.div
              key="tournaments"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <TournamentPage onTournamentCreated={() => {}} />
            </motion.div>
          )}

          {currentView === "live" && (
            <motion.div
              key="live"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <MacWindow title="Live Matches">
                <LiveGamePage
                  onGameJoined={handleGameJoined}
                  onTournamentSelected={() => setCurrentView("tournaments")}
                />
              </MacWindow>
            </motion.div>
          )}

          {currentView === "account" && (
            <motion.div
              key="account"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <MacWindow title="Profile">
                <AccountPage />
              </MacWindow>
            </motion.div>
          )}

          {currentView === "game" && currentGameId && (
            <motion.div
              key={`game-${currentGameId}`}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="h-[calc(100vh-80px)]"
            >
              <GameRoom
                key={currentGameId}
                gameId={currentGameId}
                onBack={handleBackToLobby}
                onGameCreated={handleGameCreated}
                onCompetitiveGameStateChange={setHasActiveCompetitiveGame}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Product Tour */}
      {/* <ProductTour currentView={currentView} /> */}

      {/* Floating Navigation (mobile bottom, desktop top) */}
      <FloatingNavBar
        items={visibleNavItems}
        activeItem={currentView as LobbyView}
        onNavigate={(v) => handleSafeNavigation(v)}
        isVisible={!isGameScreen}
      />

      {/* Forfeiture Warning Dialog */}
      {showNavigationWarning && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center bg-neo-black/60 p-4">
          <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] font-mono overflow-hidden">
            <div className="bg-[var(--error)] px-6 py-3 flex items-center gap-3 border-b-2 border-neo-black">
              <AlertCircle className="h-4 w-4 text-white flex-shrink-0" />
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-white">Warning</span>
            </div>
            <div className="px-6 py-5 border-b-2 border-neo-black space-y-2">
              <p className="text-base font-bold text-neo-black uppercase">Leave Active Match?</p>
              <p className="font-sans text-sm text-neo-black/70 leading-snug">
                You are in an active competitive match. Leaving now counts as an immediate forfeit and your stake will be lost.
              </p>
            </div>
            <div className="flex gap-0">
              <BrutalistButton
                className="flex-1 border-0 border-r-2 border-neo-black rounded-none h-14 text-sm bg-neo-white"
                onClick={handleCancelNavigation}
              >
                KEEP PLAYING
              </BrutalistButton>
              <BrutalistButton
                className="flex-1 border-0 rounded-none h-14 text-sm bg-[var(--error)] text-white border-[var(--error)] hover:opacity-90"
                onClick={handleConfirmNavigationForfeit}
              >
                FORFEIT
              </BrutalistButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
