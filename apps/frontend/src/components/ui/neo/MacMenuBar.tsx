import React from "react";
import { motion, AnimatePresence } from "framer-motion";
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
    <div className="fixed top-0 left-0 right-0 z-50 flex h-14 w-full items-center justify-between bg-neo-platinum/80 backdrop-blur-xl px-4 md:px-6 font-sans text-sm shadow-[0_4px_20px_rgba(0,0,0,0.04)]">
      {/* Left: Logo */}
      <div className="flex items-center gap-6">
        <Link href="/" className="flex items-center gap-2 group">
          <motion.div
            whileHover={{ rotate: [0, -8, 8, 0], scale: 1.08 }}
            transition={{ duration: 0.4 }}
            className="h-8 w-8 relative"
          >
            <Image src="/logo.png" alt="Logo" fill className="object-contain" />
          </motion.div>
          <span className="inline-block text-xl font-black tracking-tight text-neo-black group-hover:opacity-70 transition-opacity duration-200">
            PLAYMATE
          </span>
        </Link>
      </div>

      {/* Right: System Tray */}
      <div className="flex items-center gap-1 md:gap-2">
        <motion.button
          whileHover={{ scale: 1.12 }}
          whileTap={{ scale: 0.88 }}
          onClick={toggleMusic}
          className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-neo-black/[0.07] transition-colors"
          aria-label={isPlaying ? "Mute music" : "Unmute music"}
          title={isPlaying ? "Mute" : "Unmute"}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isPlaying ? "on" : "off"}
              initial={{ opacity: 0, rotate: -20, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 20, scale: 0.7 }}
              transition={{ duration: 0.18 }}
            >
              {isPlaying ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-neo-black/40" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        <motion.button
          whileHover={{ scale: 1.12 }}
          whileTap={{ scale: 0.88, rotate: 30 }}
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-neo-black/[0.07] transition-colors"
          aria-label="Toggle theme"
          title="Toggle Theme"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
              transition={{ duration: 0.22 }}
            >
              {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        {isConnected && isAuthenticated ? (
          <div className="flex items-center gap-2 pl-2 md:pl-3 border-l border-neo-black/10 ml-1">
            <motion.button
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.88 }}
              onClick={logout}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-neo-black/5 hover:bg-neo-black/10 transition-colors"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </motion.button>
          </div>
        ) : (
          <motion.button
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={ensureWalletConnected}
            className="ml-1 px-4 py-1.5 rounded-full text-sm font-semibold bg-neo-black text-neo-white hover:bg-neo-black/[0.07]5 transition-colors"
          >
            Sign In
          </motion.button>
        )}
      </div>
    </div>
  );
};
