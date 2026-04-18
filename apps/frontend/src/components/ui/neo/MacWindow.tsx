import React from "react";
import { cn } from "@/lib/utils";
import { X, Minus } from "lucide-react";

interface MacWindowProps {
  title: string;
  children: React.ReactNode;
  className?: string;
  onClose?: () => void;
  onMinimize?: () => void;
}

export const MacWindow: React.FC<MacWindowProps> = ({
  title,
  children,
  className,
  onClose,
  onMinimize,
}) => {
  return (
    <div
      className={cn(
        "relative flex flex-col overflow-hidden rounded-[2rem] bg-transparent backdrop-blur-sm border-none shadow-[0_10px_30px_rgba(0,0,0,0.03)] transition-all duration-500",
        className
      )}
    >
      {/* Title Bar */}
      <div className="flex h-12 md:h-14 items-center justify-between border-b border-neo-black-solid/5 bg-neo-white/10 px-4 md:px-6 py-1">
        <h3 className="font-sans text-xs md:text-sm font-bold uppercase tracking-[0.2em] text-neo-black-solid/60 truncate">
          {title}
        </h3>
        <div className="flex items-center gap-2">
          {onMinimize && (
            <button
              onClick={onMinimize}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-neo-black-solid/5 text-neo-black-solid hover:bg-neo-black-solid hover:text-neo-white transition-all duration-200"
            >
              <Minus className="h-4 w-4" />
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-neo-black-solid/5 text-neo-black-solid hover:bg-[var(--error)] hover:text-neo-white transition-all duration-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 p-6 md:p-8">{children}</div>
    </div>
  );
};
