"use client";

import React from "react";
import { useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useThemeStore } from "@/stores/themeStore";
import { useUserProfile, AvatarDisplay } from "@/lib/useUserProfile";
import { Moon, Sun, LogOut, UserPlus } from "lucide-react";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";

export function HeaderBar() {
  const { address, isConnected } = useAccount();
  const { isAuthenticated, ensureWalletConnected, logout } = usePrivyAuth();
  const { theme, toggleTheme } = useThemeStore();
  const { displayName, avatarUrl } = useUserProfile();

  const truncatedAddress = address
    ? `${address.slice(0, 6)}...${address.slice(-4)}`
    : null;

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={toggleTheme}
        className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-neo-white hover:bg-neo-platinum transition-colors"
        aria-label="Toggle theme"
        title="Toggle Theme"
      >
        {theme === "dark" ? (
          <Moon className="h-4 w-4" />
        ) : (
          <Sun className="h-4 w-4" />
        )}
      </button>

      {isConnected && isAuthenticated ? (
        <div className="flex items-center gap-2">
          {displayName ? (
            <div className="hidden sm:flex items-center gap-2 h-10 px-3 border-2 border-neo-black bg-neo-white">
              <AvatarDisplay
                src={avatarUrl}
                name={displayName}
                size={24}
                className="rounded-none"
              />
              <span className="font-mono text-xs font-bold uppercase truncate max-w-[120px]">
                {displayName}
              </span>
            </div>
          ) : truncatedAddress ? (
            <div className="hidden sm:flex items-center gap-2 h-10 px-3 border-2 border-neo-black bg-neo-white">
              <span className="font-mono text-xs font-bold uppercase">
                {truncatedAddress}
              </span>
            </div>
          ) : null}

          <button
            onClick={logout}
            className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-neo-white hover:bg-neo-platinum transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <BrutalistButton
          onClick={ensureWalletConnected}
          className="h-10 px-4 text-xs gap-2 bg-neo-black text-neo-white border-neo-black hover:bg-gray-800"
        >
          <UserPlus className="h-4 w-4" />
          <span>Join / Sign In</span>
        </BrutalistButton>
      )}
    </div>
  );
}
