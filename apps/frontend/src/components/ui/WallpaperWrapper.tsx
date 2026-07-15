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
      {/* Layer 1: Physics-based animated wallpaper — the deepest visual layer */}
      {enablePhysicsWallpaper && <PhysicsWallpaper />}

      {/* Layer 2: Animated warm gradient — very slow, non-distracting ambient motion */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background: "linear-gradient(135deg, #8B4513, #D97706, #C2410C, #92400E, #8B4513)",
          backgroundSize: "400% 400%",
          animation: "mate-bg-shift 18s ease infinite",
          opacity: 0.06,
        }}
      />

      {/* Layer 3: Theme-aware translucent overlay — tints the animation for light/dark coherence */}
      <div
        className="absolute inset-0 pointer-events-none z-[1] dark:bg-black/30 bg-white/25"
      />

      {/* Layer 4: Backdrop blur — softens animation into atmosphere */}
      <div
        className="absolute inset-0 pointer-events-none z-[2]"
        style={{ backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}
      />

      {/* Layer 5: Subtle noise texture — adds film grain tactile feel */}
      <div
        className="absolute inset-0 pointer-events-none z-[3]"
        style={{
          backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")",
          opacity: 0.025,
        }}
      />

      {/* Layer 6: Foreground content */}
      <div className="relative z-10 flex flex-col flex-1 h-full min-h-[inherit]">
        {children}
      </div>
    </div>
  );
}
