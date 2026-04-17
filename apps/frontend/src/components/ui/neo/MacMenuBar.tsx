import React from "react";
import { cn } from "@/lib/utils";
import { useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { useUserProfile, AvatarDisplay } from "@/lib/useUserProfile";
import { Volume2, VolumeX, Moon, Sun, LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMusicControls } from "@/components/BackgroundMusic";
import { useThemeStore } from "@/stores/themeStore";

export const MacMenuBar: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { isAuthenticated, ensureWalletConnected, logout } = usePrivyAuth();
  const { isPlaying, toggleMusic } = useMusicControls();
  const { theme, toggleTheme } = useThemeStore();
  const { displayName, avatarUrl } = useUserProfile();

  const truncatedAddress = address
    ? `${address.slice(0, 6)}...${address.slice(-4)}`
    : null;

  return (
    <div className="fixed top-0 left-0 right-0 z-50 flex h-10 w-full items-center justify-between border-b-2 border-neo-black bg-neo-white px-2 md:px-4 font-mono text-sm shadow-neo-sm">
      {/* Left: Logo */}
      <div className="flex items-center gap-6">
        <Link href="/" className="flex items-center gap-2 hover:opacity-70 transition-opacity active:scale-95 duration-200">
          <div className="h-8 w-8 relative">
             <Image src="/logo.png" alt="Logo" fill className="object-contain" />
          </div>
          <span className="inline-block text-xl font-black tracking-tighter text-neo-black" style={{ textShadow: "2px 2px 0px #8B4513" }}>PLAYMATE</span>
        </Link>
      </div>

      {/* Right: System Tray */}
      <div className="flex items-center gap-2 md:gap-4">
        <button
          onClick={toggleMusic}
          className="flex items-center gap-2 border-l-2 border-neo-black pl-2 md:pl-4 hover:opacity-70 transition-opacity"
          aria-label={isPlaying ? "Mute music" : "Unmute music"}
          title={isPlaying ? "Mute" : "Unmute"}
        >
            {isPlaying ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-gray-400" />}
        </button>

        <button
          onClick={toggleTheme}
          className="flex items-center gap-2 border-l-2 border-neo-black pl-2 md:pl-4 hover:opacity-70 transition-opacity"
          aria-label="Toggle theme"
          title="Toggle Theme"
        >
          {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>

        {isConnected && isAuthenticated ? (
          <div className="flex items-center gap-2 border-l-2 border-neo-black pl-2 md:pl-4">
            {displayName ? (
              <>
                <AvatarDisplay
                  src={avatarUrl}
                  name={displayName}
                  size={24}
                  className="rounded-none"
                />
                <span className="hidden lg:inline uppercase font-bold text-sm">
                  {displayName}
                </span>
              </>
            ) : truncatedAddress ? (
              <span className="hidden md:inline uppercase font-bold text-sm">
                {truncatedAddress}
              </span>
            ) : null}
            <button
              onClick={logout}
              className="ml-2 flex h-8 w-8 items-center justify-center border-2 border-neo-black bg-neo-white hover:bg-neo-platinum transition-colors"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={ensureWalletConnected}
            className="flex items-center gap-2 border-l-2 border-neo-black pl-2 md:pl-4 hover:bg-neo-platinum px-2 transition-colors uppercase font-bold"
          >
            Join / Sign In
          </button>
        )}
      </div>
    </div>
  );
};
