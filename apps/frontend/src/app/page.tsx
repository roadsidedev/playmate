"use client";

import { useEffect, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import type { Game } from "@onchain-checkers/shared-types";
import { useAccount, useDisconnect } from "wagmi";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";

// Lazy load heavy components
const Lobby = dynamic(() => import("@/components/Lobby").then(mod => ({ default: mod.Lobby })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const GameRoom = dynamic(() => import("@/components/GameRoom").then(mod => ({ default: mod.GameRoom })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const LiveGamePage = dynamic(() => import("@/components/LiveGamePage").then(mod => ({ default: mod.LiveGamePage })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const AccountPage = dynamic(() => import("@/components/AccountPage").then(mod => ({ default: mod.AccountPage })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const FreePlayLobby = dynamic(() => import("@/components/FreePlayLobby").then(mod => ({ default: mod.FreePlayLobby })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const ChessLobby = dynamic(() => import("@/components/ChessLobby").then(mod => ({ default: mod.ChessLobby })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const ChessFreePlayLobby = dynamic(() => import("@/components/ChessFreePlayLobby").then(mod => ({ default: mod.ChessFreePlayLobby })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const TournamentLobby = dynamic(() => import("@/components/TournamentLobby").then(mod => ({ default: mod.TournamentLobby })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

const TournamentDetails = dynamic(() => import("@/components/TournamentDetails").then(mod => ({ default: mod.TournamentDetails })), {
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div></div>,
  ssr: false
});

import { ConnectWallet } from "@/components/ConnectWallet";
import { MusicToggleButton } from "@/components/BackgroundMusic";
import { useTheme } from "@/lib/ThemeContext";
import { useExistingSocket } from "@/lib/useSocket";
import { disconnectSocket } from "@/lib/socket";
import { useFarcasterContext } from "@/lib/farcaster";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Check,
  Copy,
  Gamepad2,
  LogOut,
  MoonStar,
  Radio,
  Sparkles,
  SunMedium,
  Trophy,
  User,
  Wallet,
} from "lucide-react";

type View = "play" | "tournaments" | "practice" | "live" | "account" | "game";
type LobbyView = Exclude<View, "game">;

type NavItem = {
  value: LobbyView;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

const NAV_ITEMS: NavItem[] = [
  { value: "play", label: "Play", icon: Gamepad2 },
  { value: "tournaments", label: "Tournaments", icon: Trophy },
  { value: "practice", label: "Practice", icon: Sparkles },
  { value: "live", label: "Live Game", icon: Radio },
  { value: "account", label: "Account", icon: User },
];

export default function Home() {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { theme, toggleTheme } = useTheme();
  const { socket } = useExistingSocket();
  const { isFarcaster, user, isReady: isFarcasterReady } = useFarcasterContext();
  const [currentView, setCurrentView] = useState<View>("play");
  const [currentGameId, setCurrentGameId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied">("idle");
  const [showManualConnect, setShowManualConnect] = useState(false);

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

  // Timeout for auto-connect in Farcaster environment
  useEffect(() => {
    if (isFarcasterReady && isFarcaster && user && !isConnected) {
      const timer = setTimeout(() => {
        if (!isConnected) {
          console.warn("Auto-connect timeout - showing manual connect button");
          setShowManualConnect(true);
        }
      }, 5000); // 5 second timeout (reduced from 15s for better UX)

      return () => clearTimeout(timer);
    }
  }, [isFarcasterReady, isFarcaster, user, isConnected]);

  // Browser navigation protection - warn user before closing/refreshing during active competitive game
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
    // If there's an active competitive game, show warning
    if (hasActiveCompetitiveGame) {
      setShowNavigationWarning(true);
      setPendingNavigation("play");
      return;
    }

    setCurrentGameId(null);
    setCurrentView("play");
    setHasActiveCompetitiveGame(false);
  };

  const handleSafeNavigation = (targetView: View) => {
    // If there's an active competitive game and user is trying to navigate away from game view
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

    // Emit forfeit event
    socket.emit("forfeit_game", { game_id: currentGameId });

    // Complete the navigation
    setHasActiveCompetitiveGame(false);
    setShowNavigationWarning(false);

    if (pendingNavigation) {
      setCurrentView(pendingNavigation);
      setPendingNavigation(null);
    }

    // Reset game state
    setCurrentGameId(null);
  };

  const handleCancelNavigation = () => {
    setShowNavigationWarning(false);
    setPendingNavigation(null);
  };

  const handleLogout = () => {
    setCurrentGameId(null);
    setCurrentView("play");
    disconnect();
    disconnectSocket();
  };

  const handleCopyAddress = async () => {
    if (!address) return;

    try {
      await navigator.clipboard.writeText(address);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 1500);
    } catch (error) {
      console.error("Failed to copy address", error);
    }
  };

  const truncatedAddress = address
    ? `${address.slice(0, 4)}…${address.slice(-4)}`
    : "Wallet";

  const nextThemeLabel = theme === "light" ? "Dark" : "Light";

  // Generate avatar fallback from address
  const avatarFallback = address ? address.slice(2, 4).toUpperCase() : "??";
  const isGameScreen = currentView === "game";

  // Use Farcaster profile picture if available
  const farcasterProfilePicture = isFarcaster && user?.pfpUrl ? user.pfpUrl : null;
  const displayName = isFarcaster && user ? user.displayName || user.username : truncatedAddress;

  // Show minimal loading state while Farcaster context is initializing
  if (!isFarcasterReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[color:var(--bg-primary)] px-4">
        <div className="flex flex-col items-center gap-4">
          <Image
            src="/logo.png"
            alt="Onchain Checkers Logo"
            width={64}
            height={64}
            className="w-16 h-16 animate-pulse"
          />
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div>
        </div>
      </div>
    );
  }

  if (!isConnected) {
    // Show streamlined loading state for Farcaster users while auto-connecting
    if (isFarcaster && user && !showManualConnect) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[color:var(--bg-primary)] px-4">
          <div className="flex flex-col items-center gap-4 text-center max-w-md">
            <Image
              src="/logo.png"
              alt="Onchain Checkers Logo"
              width={64}
              height={64}
              className="w-16 h-16 animate-pulse"
            />
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--text-primary)]"></div>
            <p className="text-sm text-[color:var(--text-secondary)]">
              Connecting your wallet...
            </p>
          </div>
        </div>
      );
    }

    // Show wallet connect button for non-Farcaster users or if auto-connect timed out
    return (
      <div className="min-h-screen flex items-center justify-center bg-[color:var(--bg-primary)] px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-2 text-center">
            <div className="flex items-center justify-center gap-3 mb-2">
              <Image
                src="/logo.png"
                alt="Onchain Checkers Logo"
                width={48}
                height={48}
                className="w-12 h-12"
              />
              <CardTitle className="text-3xl">Onchain Checkers</CardTitle>
            </div>
            <CardDescription>
              {isFarcaster && showManualConnect
                ? "Please connect your wallet to continue"
                : "Stake. Play. Win."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConnectWallet />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[color:var(--bg-primary)]">
      <header
        className={cn(
          "sticky top-0 z-30 border-b backdrop-blur-xl transition-all duration-300",
          "bg-[color:var(--nav-bg)] border-[color:var(--nav-border)]",
          "shadow-[var(--nav-shadow)]",
          isGameScreen && "border-transparent shadow-none"
        )}
      >
        <div className="w-full max-w-7xl mx-auto flex flex-col gap-3 px-4 py-3 md:px-6 md:py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-4 md:w-auto">
            <Link
              href="/"
              onClick={(event) => {
                event.preventDefault();
                handleBackToLobby();
              }}
              className="flex items-center gap-2 rounded-lg text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--surface-base)]"
              title="Return to Play"
            >
              <Image
                src="/logo.png"
                alt="Onchain Checkers Logo"
                width={40}
                height={40}
                className="w-8 h-8 md:w-10 md:h-10 flex-shrink-0"
              />
              <div className="flex flex-col justify-center leading-tight">
                <h1 className="text-base font-bold text-[color:var(--text-primary)] transition-colors hover:text-[color:var(--text-accent)] md:text-xl leading-none">
                  Onchain Checkers
                </h1>
                <p className="text-[10px] md:text-sm text-[color:var(--text-muted)] leading-none mt-1">
                  Stake. Play. Win.
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-1.5 md:hidden">
              <MusicToggleButton />
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                title={`Switch to ${nextThemeLabel} theme`}
                className="h-8 w-8"
              >
                {theme === "light" ? <MoonStar className="h-4 w-4" /> : <SunMedium className="h-4 w-4" />}
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full p-0">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={farcasterProfilePicture || undefined} alt={truncatedAddress} />
                      <AvatarFallback className="text-[10px] font-bold">
                        {avatarFallback}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>Connected Wallet</DropdownMenuLabel>
                  <div className="px-3 pb-2 text-xs text-[color:var(--text-muted)]">
                    <p className="font-mono text-sm text-[color:var(--text-primary)] break-all">
                      {address}
                    </p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={(event) => {
                      event.preventDefault();
                      handleCopyAddress();
                    }}
                    className="gap-2"
                  >
                    {copyState === "copied" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copyState === "copied" ? "Copied!" : "Copy address"}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={(event) => {
                      event.preventDefault();
                      handleLogout();
                    }}
                    className="gap-2 text-[color:var(--error)] font-semibold"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Log out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="hidden md:flex md:flex-1 md:items-center md:justify-end md:gap-2">
            <Tabs
              value={currentView === "game" ? "active" : currentView}
              onValueChange={(value) => handleSafeNavigation(value as View)}
              className="hidden md:flex"
            >
              <TabsList>
                {NAV_ITEMS.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger key={value} value={value} className="gap-2">
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <MusicToggleButton className="h-9 w-9" />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              title={`Switch to ${nextThemeLabel} theme`}
              className="h-9 w-9"
            >
              {theme === "light" ? <MoonStar className="h-4 w-4" /> : <SunMedium className="h-4 w-4" />}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full p-0">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={farcasterProfilePicture || undefined} alt={truncatedAddress} />
                    <AvatarFallback className="text-xs font-bold">
                      {avatarFallback}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Connected Wallet</DropdownMenuLabel>
                <div className="px-3 pb-2 text-xs text-[color:var(--text-muted)]">
                  <p className="font-mono text-sm text-[color:var(--text-primary)] break-all">
                    {address}
                  </p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    handleCopyAddress();
                  }}
                  className="gap-2"
                >
                  {copyState === "copied" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copyState === "copied" ? "Copied!" : "Copy address"}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    handleLogout();
                  }}
                  className="gap-2 text-[color:var(--error)] font-semibold"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Log out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 pb-24 md:px-6 md:py-8 md:pb-16">
        {currentView === "play" && (
          <div className="space-y-6">
            {/* Game Type Tabs */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/20 bg-gradient-to-br from-muted/60 to-muted/40 backdrop-blur-xl p-1.5 shadow-[0_2px_8px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.1)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.05)] w-full">
              <button
                onClick={() => setPlayGameTab("checkers")}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-all duration-300 ease-out",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  playGameTab === "checkers"
                    ? "bg-gradient-to-br from-background to-background text-[color:var(--text-primary)] shadow-[0_4px_12px_rgba(0,0,0,0.08),inset_0_1px_2px_rgba(255,255,255,0.15)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_2px_rgba(255,255,255,0.1)] scale-105 border border-border/10"
                    : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)] hover:bg-background/30"
                )}
              >
                ⚫ Play Checkers
              </button>
              <button
                onClick={() => setPlayGameTab("chess")}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-all duration-300 ease-out",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  playGameTab === "chess"
                    ? "bg-gradient-to-br from-background to-background text-[color:var(--text-primary)] shadow-[0_4px_12px_rgba(0,0,0,0.08),inset_0_1px_2px_rgba(255,255,255,0.15)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_2px_rgba(255,255,255,0.1)] scale-105 border border-border/10"
                    : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)] hover:bg-background/30"
                )}
              >
                ♟️ Play Chess
              </button>
            </div>

            {/* Lobby Content */}
            {playGameTab === "checkers" ? (
              <Lobby onGameCreated={handleGameCreated} onGameJoined={handleGameJoined} />
            ) : (
              <ChessLobby onGameCreated={handleGameCreated} onGameJoined={handleGameJoined} />
            )}
          </div>
        )}
        {currentView === "tournaments" && (
          <div className="space-y-6">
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
          </div>
        )}
        {currentView === "practice" && (
          <div className="space-y-6">
            {/* Game Type Tabs for Practice */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/20 bg-gradient-to-br from-muted/60 to-muted/40 backdrop-blur-xl p-1.5 shadow-[0_2px_8px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.1)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.05)] w-full">
              <button
                onClick={() => setPracticeGameTab("checkers")}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-all duration-300 ease-out",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  practiceGameTab === "checkers"
                    ? "bg-gradient-to-br from-background to-background text-[color:var(--text-primary)] shadow-[0_4px_12px_rgba(0,0,0,0.08),inset_0_1px_2px_rgba(255,255,255,0.15)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_2px_rgba(255,255,255,0.1)] scale-105 border border-border/10"
                    : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)] hover:bg-background/30"
                )}
              >
                ⚫ Checkers Practice
              </button>
              <button
                onClick={() => setPracticeGameTab("chess")}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-all duration-300 ease-out",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  practiceGameTab === "chess"
                    ? "bg-gradient-to-br from-background to-background text-[color:var(--text-primary)] shadow-[0_4px_12px_rgba(0,0,0,0.08),inset_0_1px_2px_rgba(255,255,255,0.15)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_2px_rgba(255,255,255,0.1)] scale-105 border border-border/10"
                    : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)] hover:bg-background/30"
                )}
              >
                ♟️ Chess Practice
              </button>
            </div>

            {/* Practice Content */}
            {practiceGameTab === "checkers" ? (
              <FreePlayLobby onGameCreated={handleGameCreated} />
            ) : (
              <ChessFreePlayLobby onGameCreated={handleGameCreated} />
            )}
          </div>
        )}
        {currentView === "live" && (
          <LiveGamePage
            onGameJoined={handleGameJoined}
            onTournamentSelected={(tournamentId) => {
              setSelectedTournamentId(tournamentId);
              setCurrentView("tournaments");
            }}
          />
        )}
        {currentView === "account" && <AccountPage />}
        {currentView === "game" && currentGameId && (
          <GameRoom
            key={currentGameId}
            gameId={currentGameId}
            onBack={handleBackToLobby}
            onGameCreated={handleGameCreated}
            onCompetitiveGameStateChange={setHasActiveCompetitiveGame}
          />
        )}
      </main>

      {/* Forfeiture Warning Dialog */}
      {showNavigationWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[color:var(--card-border)] bg-[color:var(--card)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15">
                <AlertCircle className="h-6 w-6 text-red-500" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[color:var(--text-primary)]">
                  Forfeit Competitive Match?
                </h3>
                <p className="text-sm text-[color:var(--text-muted)]">
                  This action cannot be undone
                </p>
              </div>
            </div>

            <p className="mb-6 text-sm text-[color:var(--text-secondary)]">
              You are in an active competitive match. Leaving now will forfeit the game, your opponent will be declared the winner, and you will lose your stake.
            </p>

            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleCancelNavigation}
              >
                Stay in Match
              </Button>
              <Button
                variant="destructive"
                className="flex-1 bg-red-500 hover:bg-red-600 text-white"
                onClick={handleConfirmNavigationForfeit}
              >
                Forfeit & Leave
              </Button>
            </div>
          </div>
        </div>
      )}

      <nav
        className={cn(
          "md:hidden fixed bottom-0 left-0 right-0 z-40 border-t transition-all duration-300 backdrop-blur-xl",
          "bg-[color:var(--nav-bg)] border-[color:var(--nav-border)]",
          "shadow-[var(--nav-shadow)]",
          isGameScreen && "border-transparent shadow-none"
        )}
      >
        <div className="flex items-center justify-around px-3 py-3">
          {NAV_ITEMS.map(({ value, label, icon: Icon }) => {
            const active = currentView === value || (isGameScreen && value === "live");
            return (
              <Button
                key={value}
                variant="ghost"
                size="sm"
                className={cn(
                  "flex h-auto flex-col items-center gap-1 rounded-2xl px-3 py-2 text-xs font-semibold transition-all",
                  "text-[color:var(--text-muted)]",
                  active && "bg-[color:var(--tab-active-bg)] text-[color:var(--text-primary)] shadow-soft"
                )}
                onClick={() => handleSafeNavigation(value)}
              >
                <Icon
                  className={cn(
                    "h-5 w-5 transition-colors",
                    active ? "text-[color:var(--text-primary)]" : "text-[color:var(--text-muted)]"
                  )}
                />
                <span
                  className={cn(
                    "text-xs",
                    active ? "text-[color:var(--text-primary)]" : "text-[color:var(--text-muted)]"
                  )}
                >
                  {label}
                </span>
              </Button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
