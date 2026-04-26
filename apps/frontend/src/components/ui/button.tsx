"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap font-mono text-sm font-bold uppercase tracking-wider transition-[transform,box-shadow,background-color,color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neo-black focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        // Primary: solid neo-black — the power move
        default:
          "border-2 border-neo-black bg-neo-black text-neo-white shadow-neo hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_var(--neo-shadow-color)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        primary:
          "border-2 border-neo-black bg-neo-black text-neo-white shadow-neo hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_var(--neo-shadow-color)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        // Secondary: outlined neo
        secondary:
          "border-2 border-neo-black bg-neo-white text-neo-black shadow-neo-sm hover:-translate-y-0.5 hover:shadow-neo active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        outline:
          "border-2 border-neo-black bg-neo-white text-neo-black shadow-neo-sm hover:-translate-y-0.5 hover:shadow-neo active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        // Brand brown
        brown:
          "border-2 border-neo-black bg-[var(--brown-primary)] text-white shadow-neo hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_var(--neo-shadow-color)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        // Success: solid green, neo style
        success:
          "border-2 border-[#15803d] bg-[var(--success)] text-white shadow-[4px_4px_0px_0px_#15803d] hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_#15803d] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        // Destructive: solid red, neo style
        destructive:
          "border-2 border-red-800 bg-[var(--error)] text-white shadow-[4px_4px_0px_0px_theme(colors.red.800)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_theme(colors.red.800)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        // Ghost: minimal with hover reveal
        ghost:
          "border-2 border-transparent bg-transparent text-neo-black hover:border-neo-black hover:bg-neo-platinum active:bg-neo-black active:text-neo-white",
        // ── Backward-compat aliases (no longer uses blur) ──────────────
        // glass → secondary
        glass:
          "border-2 border-neo-black bg-neo-white text-neo-black shadow-neo-sm hover:-translate-y-0.5 hover:shadow-neo active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        "glass-enhanced":
          "border-2 border-neo-black bg-neo-white text-neo-black shadow-neo-sm hover:-translate-y-0.5 hover:shadow-neo active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        "glass-green":
          "border-2 border-[#15803d] bg-[var(--success)] text-white shadow-[4px_4px_0px_0px_#15803d] hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_#15803d] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        "glass-red":
          "border-2 border-red-800 bg-[var(--error)] text-white shadow-[4px_4px_0px_0px_theme(colors.red.800)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_theme(colors.red.800)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        "glass-brown":
          "border-2 border-neo-black bg-[var(--brown-primary)] text-white shadow-neo hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_var(--neo-shadow-color)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        "glass-circle":
          "border-2 border-neo-black bg-neo-white text-neo-black shadow-neo-sm hover:bg-neo-platinum active:bg-neo-black active:text-neo-white",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";

    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";

export { Button, buttonVariants };
