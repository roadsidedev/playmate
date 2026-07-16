"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface WallpaperWrapperProps {
  children: React.ReactNode;
  className?: string;
  showChatWallpaper?: boolean;
}

export function WallpaperWrapper({ children, className, showChatWallpaper = false }: WallpaperWrapperProps) {
  return (
    <div className={cn("relative w-full h-full min-h-[inherit] flex flex-col overflow-hidden", className)}>
      {/* Chat wallpaper background - WhatsApp style */}
      {showChatWallpaper && (
        <div 
          className="absolute inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage: 'url(/chat-wallpaper.png)',
            backgroundAttachment: 'fixed',
          }}
        />
      )}
      
      {/* Fallback solid background — flows with light/dark theme */}
      {!showChatWallpaper && (
        <div className="absolute inset-0 pointer-events-none z-0 bg-[color:var(--surface-base)]" />
      )}

      {/* Foreground content */}
      <div className="relative z-10 flex flex-col flex-1 h-full min-h-[inherit]">
        {children}
      </div>
    </div>
  );
}
