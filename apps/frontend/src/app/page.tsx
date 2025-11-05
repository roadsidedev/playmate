"use client";

import { useState, useEffect } from "react";
import { Lobby } from "@/components/Lobby";
import { GameRoom } from "@/components/GameRoom";
import { Dashboard } from "@/components/Dashboard";
import { ActiveGames } from "@/components/ActiveGames";
import { useAccount } from "wagmi";
import { ConnectWallet } from "@/components/ConnectWallet";
import { useTheme } from "@/lib/ThemeContext";
import { useSocket } from "@/lib/useSocket";

type View = "play" | "active" | "stats" | "game";

export default function Home() {
  const { address, isConnected } = useAccount();
  const { theme, toggleTheme } = useTheme();
  const [currentView, setCurrentView] = useState<View>("play");
  const [currentGameId, setCurrentGameId] = useState<string | null>(null);

  // Initialize socket connection when wallet is connected
  const { socket, isConnected: socketConnected } = useSocket(
    address ? { wallet_address: address } : undefined
  );

  // Log socket connection status
  useEffect(() => {
    if (socketConnected) {
      console.log("✅ WebSocket connected and ready");
    } else if (address) {
      console.log("⏳ WebSocket connecting...");
    }
  }, [socketConnected, address]);

  if (!isConnected) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4"
        style={{ background: 'var(--bg-primary)' }}>
        <div className="glass rounded-3xl p-10 max-w-md w-full">
          <div className="text-center mb-8">
            <h1 className="text-4xl font-display font-bold mb-2"
              style={{ color: 'var(--text-primary)' }}>
              Onchain Checkers
            </h1>
            <p className="text-lg"
              style={{ color: 'var(--text-secondary)' }}>
              Stake. Play. Win.
            </p>
          </div>
          <ConnectWallet />
        </div>
      </div>
    );
  }

  const handleGameCreated = (gameId: string) => {
    setCurrentGameId(gameId);
    setCurrentView("game");
  };

  const handleGameJoined = (gameId: string) => {
    setCurrentGameId(gameId);
    setCurrentView("game");
  };

  const handleBackToLobby = () => {
    setCurrentGameId(null);
    setCurrentView("play");
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-primary)' }}>
      {/* Header */}
      <header className="glass border-b" style={{ borderColor: 'var(--glass-border)' }}>
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex justify-between items-center">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl font-display font-bold leading-tight"
                  style={{ color: 'var(--text-primary)' }}>
                  Onchain Checkers
                </h1>
                <p className="text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}>
                  Stake. Play. Win.
                </p>
              </div>
            </div>

            {/* Navigation & Controls */}
            <div className="flex items-center gap-3">
              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 bg-white/5 rounded-lg p-1">
                <button
                  onClick={() => setCurrentView("play")}
                  className={`px-5 py-2.5 rounded-lg font-medium transition-all ${
                    currentView === "play"
                      ? "bg-white/20 text-white shadow-lg"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  Play
                </button>
                <button
                  onClick={() => setCurrentView("active")}
                  className={`px-5 py-2.5 rounded-lg font-medium transition-all ${
                    currentView === "active"
                      ? "bg-white/20 text-white shadow-lg"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  Active Games
                </button>
                <button
                  onClick={() => setCurrentView("stats")}
                  className={`px-5 py-2.5 rounded-lg font-medium transition-all ${
                    currentView === "stats"
                      ? "bg-white/20 text-white shadow-lg"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  Stats
                </button>
              </div>

              {/* Theme Toggle */}
              <button
                onClick={toggleTheme}
                className="p-3 rounded-lg bg-white/10 hover:bg-white/20 transition-all"
                title={`Switch to ${theme === 'maple' ? 'Purple' : 'Maple'} theme`}
              >
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                </svg>
              </button>

              {/* Wallet Display with Connection Status */}
              <div className="glass px-4 py-2.5 rounded-lg">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-green-400' : 'bg-yellow-400 animate-pulse'}`}
                    title={socketConnected ? "Connected" : "Connecting..."}
                  ></div>
                  <span className="text-sm font-mono font-medium"
                    style={{ color: 'var(--text-primary)' }}>
                    {address?.slice(0, 6)}...{address?.slice(-4)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {currentView === "play" && (
          <Lobby
            onGameCreated={handleGameCreated}
            onGameJoined={handleGameJoined}
          />
        )}
        {currentView === "active" && (
          <ActiveGames onGameJoined={handleGameJoined} />
        )}
        {currentView === "stats" && <Dashboard />}
        {currentView === "game" && currentGameId && (
          <GameRoom gameId={currentGameId} onBack={handleBackToLobby} />
        )}
      </main>

      {/* Mobile Bottom Navigation - Hidden on Desktop */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-lg z-50">
        <div className="grid grid-cols-3 gap-0">
          {/* Play */}
          <button
            onClick={() => setCurrentView("play")}
            className={`flex flex-col items-center justify-center py-3 px-4 transition-colors ${
              currentView === "play"
                ? "bg-primary-50 text-primary-600"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6 mb-1"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span className="text-xs font-medium">Play</span>
          </button>

          {/* Active Games */}
          <button
            onClick={() => setCurrentView("active")}
            className={`flex flex-col items-center justify-center py-3 px-4 transition-colors ${
              currentView === "active"
                ? "bg-primary-50 text-primary-600"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6 mb-1"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <span className="text-xs font-medium">Active</span>
          </button>

          {/* Stats */}
          <button
            onClick={() => setCurrentView("stats")}
            className={`flex flex-col items-center justify-center py-3 px-4 transition-colors ${
              currentView === "stats"
                ? "bg-primary-50 text-primary-600"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6 mb-1"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
              />
            </svg>
            <span className="text-xs font-medium">Stats</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
