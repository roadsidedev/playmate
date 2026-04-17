"use client";

import { useEffect, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import type { Game } from "@playmate/shared-types";
import { useAccount } from "wagmi";
import dynamic from "next/dynamic";

// Zone System - deprecated
// import { ZoneProvider } from "@/context/ZoneContext";
// import { GameWorld } from "@/components/world";

// Neo-Brutalist Components
import { MacMenuBar } from "@/components/ui/neo/MacMenuBar";
import { MacWindow } from "@/components/ui/neo/MacWindow";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";

// Feature flag for new game world - DEPRECATED
// const USE_GAME_WORLD = process.env.NEXT_PUBLIC_USE_GAME_WORLD === "true";

// Lazy load heavy components
const Lobby = dynamic(() => import("@/components/Lobby").then(mod => ({ default: mod.Lobby })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const GameRoom = dynamic(() => import("@/components/GameRoom").then(mod => ({ default: mod.GameRoom })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const LiveGamePage = dynamic(() => import("@/components/LiveGamePage").then(mod => ({ default: mod.LiveGamePage })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const AccountPage = dynamic(() => import("@/components/AccountPage").then(mod => ({ default: mod.AccountPage })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const ChessLobby = dynamic(() => import("@/components/ChessLobby").then(mod => ({ default: mod.ChessLobby })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const TournamentLobby = dynamic(() => import("@/components/TournamentLobby").then(mod => ({ default: mod.TournamentLobby })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

const TournamentDetails = dynamic(() => import("@/components/TournamentDetails").then(mod => ({ default: mod.TournamentDetails })), {
  loading: () => <div className="p-8 font-mono text-center">LOADING MODULE...</div>,
  ssr: false
});

import { PracticeSetupCard } from "@/components/PracticeSetupCard";
import { ProductTour } from "@/components/ProductTour";
import { GuidedLobby } from "@/components/GuidedLobby";
import { useExistingSocket } from "@/lib/useSocket";
import { disconnectSocket } from "@/lib/socket";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Gamepad2,
  Radio,
  Sparkles,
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

  // Tournament state
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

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
      <div className="min-h-screen flex items-center justify-center bg-neo-platinum px-4 font-mono">
        <div className="flex flex-col items-center gap-4">
           <div className="h-16 w-16 border-4 border-neo-black bg-neo-white animate-pulse"></div>
           <p className="font-bold uppercase tracking-wider">Loading System...</p>
        </div>
      </div>
    );
  }

  const visibleNavItems = getVisibleNavItems(isConnected);
  const isGameScreen = currentView === "game";

  return (
    <div className="min-h-screen w-full bg-neo-platinum font-sans text-neo-black selection:bg-neo-black selection:text-neo-white">
      <MacMenuBar />

      <main className="mx-auto w-full max-w-7xl px-2 pt-14 pb-24 md:px-6 md:pt-20 md:pb-16">
        
        {/* Navigation Tabs (Desktop Only) */}
        {!currentGameId && (
            <div className="mb-8 hidden md:flex flex-wrap gap-3 overflow-x-auto pb-2 no-scrollbar">
            {visibleNavItems.map(({ value, label, icon: Icon }) => (
                <BrutalistButton
                key={value}
                active={currentView === value}
                onClick={() => handleSafeNavigation(value as View)}
                className={cn(
                  "min-w-[120px] gap-2 px-4 py-2 text-sm",
                  currentView === value && "bg-amber-400 border-amber-900 text-neo-black"
                )}
                >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
                </BrutalistButton>
            ))}
            </div>
        )}

        {currentView === "lobby" && (
          <GuidedLobby
            onNavigate={(view): void => setCurrentView(view)}
            onGameCreated={handleGameCreated}
            onGameJoined={handleGameJoined}
          />
        )}

        {currentView === "tournaments" && (
          <MacWindow title="Tournaments">
            {!selectedTournamentId ? (
              <TournamentLobby
                onTournamentSelected={(tournamentId) => setSelectedTournamentId(tournamentId)}
              />
            ) : (
              <TournamentDetails
                tournamentId={selectedTournamentId}
                onBack={() => setSelectedTournamentId(null)}
                onMatchSelected={(matchId) => setSelectedMatchId(matchId)}
              />
            )}
          </MacWindow>
        )}

        {currentView === "live" && (
          <MacWindow title="Live">
            <LiveGamePage
                onGameJoined={handleGameJoined}
                onTournamentSelected={(tournamentId) => {
                setSelectedTournamentId(tournamentId);
                setCurrentView("tournaments");
                }}
            />
          </MacWindow>
        )}

        {currentView === "account" && (
            <MacWindow title="Profile">
                <AccountPage />
            </MacWindow>
        )}

        {currentView === "game" && currentGameId && (
            <div className="h-[calc(100vh-80px)]">
                <GameRoom
                    key={currentGameId}
                    gameId={currentGameId}
                    onBack={handleBackToLobby}
                    onGameCreated={handleGameCreated}
                    onCompetitiveGameStateChange={setHasActiveCompetitiveGame}
                />
            </div>
        )}
      </main>

      {/* Product Tour */}
      <ProductTour currentView={currentView} />

      {/* Mobile Bottom Navigation */}
      {!isGameScreen && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t-2 border-neo-black bg-neo-white pb-safe">
          <div className="flex items-center justify-around px-2 py-2">
            {visibleNavItems.map(({ value, label, icon: Icon }) => {
              const active = currentView === value;
              return (
                <button
                  key={value}
                  onClick={() => handleSafeNavigation(value)}
                  className={cn(
                    "flex flex-col items-center gap-1 p-2 transition-all",
                    active ? "text-[var(--brown-primary)]" : "text-neo-black hover:bg-neo-platinum"
                  )}
                >
                  <Icon className={cn("h-6 w-6", active && "fill-current")} />
                  <span className={cn("text-[10px] font-bold uppercase", active ? "text-[var(--brown-primary)]" : "text-neo-black/50")}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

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
