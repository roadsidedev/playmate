"use client";

import { useState } from "react";
import { Lobby } from "@/components/Lobby";
import { GameRoom } from "@/components/GameRoom";
import { Dashboard } from "@/components/Dashboard";
import { useAccount } from "wagmi";
import { ConnectWallet } from "@/components/ConnectWallet";

type View = "lobby" | "game" | "dashboard";

export default function Home() {
  const { address, isConnected } = useAccount();
  const [currentView, setCurrentView] = useState<View>("lobby");
  const [currentGameId, setCurrentGameId] = useState<string | null>(null);

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
          <h1 className="text-4xl font-bold text-center mb-2 text-gray-800">
            SkillPot Checkers
          </h1>
          <p className="text-center text-gray-600 mb-8">
            Skill-based real-money checkers on Base
          </p>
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
    setCurrentView("lobby");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 pb-20 lg:pb-0">
      {/* Header */}
      <header className="bg-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800">
              SkillPot Checkers
            </h1>
            <div className="flex items-center space-x-2 sm:space-x-4">
              {/* Desktop Navigation - Hidden on Mobile */}
              <button
                onClick={() => setCurrentView("lobby")}
                className={`hidden lg:block px-4 py-2 rounded-lg ${
                  currentView === "lobby"
                    ? "bg-primary-500 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                Lobby
              </button>
              <button
                onClick={() => setCurrentView("dashboard")}
                className={`hidden lg:block px-4 py-2 rounded-lg ${
                  currentView === "dashboard"
                    ? "bg-primary-500 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                Dashboard
              </button>
              {/* Wallet Address - Always Visible */}
              <div className="bg-gray-100 px-2 sm:px-4 py-2 rounded-lg">
                <span className="text-xs sm:text-sm text-gray-600">
                  {address?.slice(0, 6)}...{address?.slice(-4)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {currentView === "lobby" && (
          <Lobby
            onGameCreated={handleGameCreated}
            onGameJoined={handleGameJoined}
          />
        )}
        {currentView === "game" && currentGameId && (
          <GameRoom gameId={currentGameId} onBack={handleBackToLobby} />
        )}
        {currentView === "dashboard" && <Dashboard />}
      </main>

      {/* Mobile Bottom Navigation - Hidden on Desktop */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-lg z-50">
        <div className="grid grid-cols-2 gap-0">
          {/* Play / Lobby */}
          <button
            onClick={() => setCurrentView("lobby")}
            className={`flex flex-col items-center justify-center py-3 px-4 transition-colors ${
              currentView === "lobby"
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

          {/* Dashboard / Stats */}
          <button
            onClick={() => setCurrentView("dashboard")}
            className={`flex flex-col items-center justify-center py-3 px-4 transition-colors ${
              currentView === "dashboard"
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
