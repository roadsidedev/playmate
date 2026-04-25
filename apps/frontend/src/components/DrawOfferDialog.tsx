"use client";

import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { Equal, Loader2 } from "lucide-react";

interface DrawOfferDialogProps {
  drawOfferedBy: string | null;
  currentPlayerId?: string | null;
  onOffer: () => void;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * Handles three states:
 * 1. No active draw offer  → renders nothing (caller still shows the "Offer Draw" button)
 * 2. I offered the draw    → waiting modal with cancel option
 * 3. Opponent offered draw → accept / decline modal
 */
export function DrawOfferDialog({
  drawOfferedBy,
  currentPlayerId,
  onOffer,
  onAccept,
  onDecline,
}: DrawOfferDialogProps) {
  if (!drawOfferedBy) return null;

  const iOffered = drawOfferedBy === currentPlayerId;

  if (iOffered) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
        <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] overflow-hidden">
          <div className="bg-neo-black text-neo-white px-6 py-3 flex items-center gap-3 font-mono">
            <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
            <span className="text-xs font-bold uppercase tracking-[0.2em]">Draw Offered</span>
          </div>
          <div className="px-6 py-5 space-y-4">
            <p className="text-sm text-neo-black/70">
              Waiting for your opponent to accept the draw offer...
            </p>
            <BrutalistButton className="w-full h-12 text-sm" onClick={onDecline}>
              CANCEL OFFER
            </BrutalistButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4 bg-neo-black/60">
      <div className="w-full max-w-sm border-2 border-neo-black bg-neo-white shadow-[6px_6px_0px_0px_var(--neo-black)] overflow-hidden">
        <div className="bg-neo-black text-neo-white px-6 py-3 flex items-center gap-3 font-mono">
          <Equal className="h-4 w-4 flex-shrink-0" />
          <span className="text-xs font-bold uppercase tracking-[0.2em]">Draw Offered</span>
        </div>
        <div className="px-6 py-5 space-y-1 border-b-2 border-neo-black">
          <p className="text-base font-bold text-neo-black uppercase">Opponent Offers a Draw</p>
          <p className="text-xs text-neo-black/60">
            Both players receive their stake back minus a small fee (0.25% each). Accept or decline.
          </p>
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
            ACCEPT DRAW
          </BrutalistButton>
        </div>
      </div>
    </div>
  );
}
