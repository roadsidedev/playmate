"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { PhysicsWallpaper } from "@/components/PhysicsWallpaper";

interface WallpaperWrapperProps {
  children: React.ReactNode;
  className?: string;
  /** Enable the physics-based animated wallpaper layer. Defaults to false for backwards compatibility. */
  enablePhysicsWallpaper?: boolean;
}

export function WallpaperWrapper({ children, className, enablePhysicsWallpaper }: WallpaperWrapperProps) {
  return (
    <div className={cn("relative w-full h-full min-h-[inherit] flex flex-col overflow-hidden", className)}>
      {/* Physics-based animated wallpaper — rendered behind the static layers */}
      {enablePhysicsWallpaper && <PhysicsWallpaper />}

      {/* Animated warm gradient — very slow, non-distracting */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background: "linear-gradient(135deg, #8B4513, #D97706, #C2410C, #92400E, #8B4513)",
          backgroundSize: "400% 400%",
          animation: "mate-bg-shift 18s ease infinite",
          opacity: 0.06,
        }}
      />
      {/* Subtle noise texture overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")",
          opacity: 0.025,
        }}
      />
      <div className="relative z-10 flex flex-col flex-1 h-full min-h-[inherit]">
        {children}
      </div>
    </div>
  );
}
