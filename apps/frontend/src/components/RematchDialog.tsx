"use client";

import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { Loader2 } from "lucide-react";

interface RematchDialogProps {
  rematchRequestedBy: string | null;
  address?: string | `0x\${string}`;
  onDecline: () => void;
  onAccept: () => void;
  onCancel: () => void;
}

export function RematchDialog({
  rematchRequestedBy,
  address,
  onDecline,
  onAccept,
  onCancel,
}: RematchDialogProps) {
  if (!rematchRequestedBy) return null;

  const isIRequested = rematchRequestedBy === address;

  if (isIRequested) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
        <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] overflow-hidden">
          <div className="bg-neo-black text-neo-white px-6 py-3 flex items-center gap-3 font-mono">
            <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
            <span className="text-xs font-bold uppercase tracking-[0.2em]">Rematch Requested</span>
          </div>
          <div className="px-6 py-5 space-y-4">
            <p className="text-sm text-neo-black/70">
              Waiting for your opponent to accept...
            </p>
            <BrutalistButton className="w-full h-12 text-sm" onClick={onCancel}>
              CANCEL REQUEST
            </BrutalistButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
      <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] overflow-hidden">
        <div className="bg-[var(--brown-primary)] text-white px-6 py-3 font-mono">
          <span className="text-xs font-bold uppercase tracking-[0.2em]">Run It Back?</span>
        </div>
        <div className="px-6 py-5 space-y-1 border-b-2 border-neo-black">
          <p className="text-base font-bold text-neo-black uppercase">Rematch Requested</p>
          <p className="text-xs text-neo-black/60">Your opponent wants another game. Same rules, same stake.</p>
        </div>
        <div className="flex gap-0">
          <BrutalistButton
            className="flex-1 border-0 border-r-2 border-neo-black rounded-none h-14 text-sm bg-neo-white"
            onClick={onDecline}
          >
            DECLINE
          </BrutalistButton>
          <BrutalistButton
            className="flex-1 border-0 rounded-none h-14 text-sm bg-neo-black text-neo-white hover:bg-neo-black/80"
            onClick={onAccept}
          >
            ACCEPT
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
