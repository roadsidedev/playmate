"use client";

import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { AlertCircle } from "lucide-react";

interface ForfeitDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function ForfeitDialog({ onCancel, onConfirm }: ForfeitDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
      <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] overflow-hidden">

        {/* Header */}
        <div className="bg-[var(--error)] px-6 py-3 flex items-center gap-3 font-mono">
          <AlertCircle className="h-4 w-4 text-white flex-shrink-0" />
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-white">Warning</span>
        </div>

        {/* Body */}
        <div className="px-6 py-5 border-b-2 border-neo-black space-y-2">
          <p className="text-base font-bold text-neo-black uppercase">Forfeit Match?</p>
          <p className="text-sm text-neo-black/70 leading-snug">
            Exiting now counts as a forfeit. Your opponent is declared the winner and receives the prize.
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-0">
          <BrutalistButton
            className="flex-1 border-0 border-r-2 border-neo-black rounded-none h-14 text-sm bg-neo-white"
            onClick={onCancel}
          >
            KEEP PLAYING
          </BrutalistButton>
          <BrutalistButton
            className="flex-1 border-0 rounded-none h-14 text-sm bg-[var(--error)] text-white border-[var(--error)] hover:opacity-90"
            onClick={onConfirm}
          >
            FORFEIT
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
