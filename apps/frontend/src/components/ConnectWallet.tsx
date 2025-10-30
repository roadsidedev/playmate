"use client";

import { useConnect, useAccount } from "wagmi";
import { useState } from "react";

export function ConnectWallet() {
  const { connectors, connect } = useConnect();
  const { isConnecting } = useAccount();
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
  try {
  setError(null);
  const connector = connectors[0]; // Use first available connector
  if (connector) {
  connect({ connector });
  } else {
    setError("No wallet connector available");
  }
  } catch (err: any) {
  // Handle specific wallet extension conflicts
  if (err.message?.includes('Cannot set property ethereum') ||
  err.message?.includes('another Ethereum wallet')) {
  setError("Multiple wallet extensions detected. Please disable other wallet extensions and try again.");
  } else {
    setError(err.message || "Failed to connect wallet");
  }
  }
  };

  return (
    <div className="space-y-4">
      <button
        onClick={handleConnect}
        disabled={isConnecting}
        className="w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isConnecting ? "Connecting..." : "Connect Wallet"}
      </button>

      {error && (
        <p className="text-red-500 text-sm text-center">{error}</p>
      )}

      <p className="text-sm text-gray-500 text-center">
        Connect your wallet to start playing checkers for USDC stakes
      </p>
    </div>
  );
}
