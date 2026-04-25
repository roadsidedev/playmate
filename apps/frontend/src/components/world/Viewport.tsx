"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

interface ViewportProps {
  children: React.ReactNode;
  className?: string;
}

export function Viewport({ children, className }: ViewportProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      className={cn(
        "viewport w-full h-screen overflow-hidden relative bg-neo-platinum",
        className
      )}
    >
      <motion.div
        className="world absolute inset-0 z-0 w-full h-full pointer-events-none"
        style={{
          transformStyle: "preserve-3d",
          rotateX: prefersReducedMotion ? 0 : 80,
          perspective: 1200,
          perspectiveOrigin: "center center",
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
