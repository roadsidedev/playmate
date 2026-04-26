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
          "relative inline-flex items-center justify-center border border-neo-black-solid/10 bg-neo-white px-6 py-3 font-sans text-sm font-bold uppercase tracking-[0.15em] text-neo-black-solid transition-[transform,box-shadow,background-color] duration-200 rounded-xl",
          "shadow-soft hover:-translate-y-0.5 hover:shadow-glow hover:bg-neo-platinum/50",
          "active:scale-[0.98] active:shadow-inner",
          active && "bg-neo-black-solid text-neo-white shadow-none",
          "disabled:opacity-40 disabled:pointer-events-none",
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
