"use client";

import { useState } from "react";
import { useConnect, useAccount } from "wagmi";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

export function ConnectWallet() {
  const { connectors, connectAsync } = useConnect();
  const { isConnecting } = useAccount();
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    try {
      setError(null);
      const connector = connectors[0];

      if (!connector) {
        setError("No wallet connector available");
        return;
      }

      await connectAsync({ connector });
    } catch (err: unknown) {
      const rawMessage =
        typeof err === "string"
          ? err
          : (err as any)?.shortMessage ||
            (err as any)?.message ||
            (err instanceof Error ? err.message : null);

      if (
        rawMessage?.includes("Cannot set property ethereum") ||
        rawMessage?.includes("another Ethereum wallet")
      ) {
        setError(
          "Multiple wallet extensions detected. Please disable other wallet extensions and try again.",
        );
      } else {
        setError(rawMessage || "Failed to connect wallet");
      }
    }
  };

  return (
    <div className="space-y-4 text-center">
      <Button
        onClick={handleConnect}
        disabled={isConnecting}
        size="lg"
        className="w-full"
      >
        {isConnecting ? "Connecting..." : "Connect Wallet"}
      </Button>

      {error && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[color:var(--error)]/50 bg-[color:var(--error)]/12 px-4 py-2 text-sm text-[color:var(--error)]">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
        Connect your wallet to start playing checkers for USDC stakes
      </p>
    </div>
  );
}
