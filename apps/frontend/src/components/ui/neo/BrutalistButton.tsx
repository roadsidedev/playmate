import React from "react";
import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes, forwardRef } from "react";

export interface BrutalistButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export const BrutalistButton = forwardRef<HTMLButtonElement, BrutalistButtonProps>(
  ({ className, active, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "relative inline-flex items-center justify-center border-2 border-neo-black bg-neo-white px-4 py-2 font-mono text-sm font-bold tracking-wider text-neo-black transition-all",
          "shadow-neo hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_var(--neo-shadow-color)]",
          "active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
          active && "bg-neo-black text-neo-white shadow-none translate-x-[2px] translate-y-[2px]",
          "disabled:opacity-50 disabled:pointer-events-none",
          className
        )}
        {...props}
      >
        {children}
      </button>
    );
  }
);

BrutalistButton.displayName = "BrutalistButton";
