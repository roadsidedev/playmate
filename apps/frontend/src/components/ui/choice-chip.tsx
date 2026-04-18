"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const choiceChipVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap border-2 font-mono text-sm font-bold tracking-wider transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neo-black focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      tone: {
        neutral: "",
        emerald: "",
        amber: "",
      },
      state: {
        selected: "text-neo-white",
        unselected: "text-neo-black",
      },
      size: {
        sm: "h-9 px-3 text-xs",
        md: "h-10 px-4 text-sm",
      },
    },
    compoundVariants: [
      // Unselected: outlined neo
      {
        tone: "neutral",
        state: "unselected",
        class: "border-neo-black bg-neo-white hover:bg-neo-platinum",
      },
      {
        tone: "emerald",
        state: "unselected",
        class: "border-neo-black bg-neo-white hover:bg-neo-platinum",
      },
      {
        tone: "amber",
        state: "unselected",
        class: "border-neo-black bg-neo-white hover:bg-neo-platinum",
      },
      // Selected: solid fill, neo shadow
      {
        tone: "neutral",
        state: "selected",
        class: "border-neo-black bg-neo-black shadow-neo-sm",
      },
      {
        tone: "emerald",
        state: "selected",
        class: "border-[#15803d] bg-[var(--success)] shadow-[2px_2px_0px_0px_#15803d]",
      },
      {
        tone: "amber",
        state: "selected",
        class: "border-neo-black bg-[var(--brown-primary)] shadow-neo-sm",
      },
    ],
    defaultVariants: {
      tone: "neutral",
      state: "unselected",
      size: "sm",
    },
  }
);

export interface ChoiceChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  Omit<VariantProps<typeof choiceChipVariants>, "state"> {
  selected?: boolean;
}

export const ChoiceChip = React.forwardRef<HTMLButtonElement, ChoiceChipProps>(
  ({ className, tone, selected, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      className={cn(
        choiceChipVariants({
          tone,
          size,
          state: selected ? "selected" : "unselected",
        }),
        className
      )}
      {...props}
    />
  )
);

ChoiceChip.displayName = "ChoiceChip";
