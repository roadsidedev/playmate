"use client";

import React, { useMemo } from "react";
import { useUIStore } from "@/stores/uiStore";
import { useThemeStore } from "@/stores/themeStore";
import { cn } from "@/lib/utils";

interface WallpaperWrapperProps {
  children: React.ReactNode;
  className?: string;
}

export function WallpaperWrapper({ children, className }: WallpaperWrapperProps) {
  const { wallpaperEnabled } = useUIStore();
  const { theme } = useThemeStore();

  const wallpaperUrl = useMemo(() => {
    const day = new Date().getDay(); // 0 is Sunday, 1 is Monday, etc.
    return `/wallpapers/naruto-${day}.png`;
  }, []);

  return (
    <div className={cn("relative w-full h-full min-h-[inherit] flex flex-col overflow-hidden", className)}>
      {wallpaperEnabled && (
        <div 
          className="absolute inset-0 pointer-events-none z-0 transition-opacity duration-700"
          style={{
            backgroundImage: `url(${wallpaperUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            opacity: theme === 'dark' ? 0.08 : 0.05,
            filter: theme === 'dark' ? 'contrast(1.2) brightness(0.8)' : 'contrast(1.1) brightness(1.1)',
          }}
        />
      )}
      <div className="relative z-10 flex flex-col flex-1 h-full min-h-[inherit]">
        {children}
      </div>
    </div>
  );
}
