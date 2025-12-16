"use client";

import { useState } from "react";
import { useConnect, useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { AlertCircle, Mail, Chrome, Twitter, MessageCircle, User, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ConnectWallet() {
  const { connectors, connectAsync } = useConnect();
  const { isConnecting } = useAccount();
  const { isReady, isAuthenticated, ensureWalletConnected, logout } = usePrivyAuth();
  const [error, setError] = useState<string | null>(null);
  const [showWalletConnect, setShowWalletConnect] = useState(false);

  // Legacy wallet connect for backward compatibility
  const handleLegacyConnect = async () => {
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
          : (err as any)?.shortMessage || (err as any)?.message ||
          (err instanceof Error ? err.message : null);

      if (
        rawMessage?.includes("Cannot set property ethereum") ||
        rawMessage?.includes("another Ethereum wallet")
      ) {
        setError(
          "Multiple wallet extensions detected. Please disable other wallet extensions and try again."
        );
      } else {
        setError(rawMessage || "Failed to connect wallet");
      }
    }
  };

  // Use Privy login modal - handles both unauthenticated and authenticated (no wallet) cases
  const handlePrivyLogin = () => {
    setError(null);
    if (isReady) {
      // ensureWalletConnected will:
      // - Call login() if not authenticated
      // - Call connectWallet() if authenticated but no wallet
      // - Do nothing if authenticated with wallet
      ensureWalletConnected();
    }
  };

  // If user prefers direct wallet connect
  if (showWalletConnect) {
    return (
      <div className="space-y-4 text-center">
        <Button onClick={handleLegacyConnect} disabled={isConnecting} size="lg" className="w-full">
          {isConnecting ? "Connecting..." : "Connect Wallet"}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowWalletConnect(false)}
          className="h-auto p-0 text-sm text-[color:var(--text-accent)] hover:bg-transparent hover:underline"
        >
          ← Back to all login options
        </Button>

        {error && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[color:var(--error)]/50 bg-[color:var(--error)]/12 px-4 py-2 text-sm text-[color:var(--error)]">
            <AlertCircle className="h-4 w-4" />
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 text-center">
      {/* Primary Privy Login Button */}
      <Button
        onClick={handlePrivyLogin}
        disabled={!isReady}
        size="lg"
        className="w-full gap-2"
      >
        {!isReady ? (
          "Loading..."
        ) : (
          <>
            <User className="h-5 w-5" />
            Sign in or Create Account
          </>
        )}
      </Button>

      {/* Social Login Options Preview */}
      <div className="space-y-3">
        <p className="text-xs uppercase tracking-wide text-[color:var(--text-muted)]">
          Login with
        </p>
        <div className="flex justify-center gap-3">
          <SocialButton icon={<Chrome className="h-5 w-5" />} label="Google" onClick={handlePrivyLogin} disabled={!isReady} />
          <SocialButton icon={<Twitter className="h-5 w-5" />} label="Twitter" onClick={handlePrivyLogin} disabled={!isReady} />
          <SocialButton icon={<MessageCircle className="h-5 w-5" />} label="Discord" onClick={handlePrivyLogin} disabled={!isReady} />
          <SocialButton icon={<Mail className="h-5 w-5" />} label="Email" onClick={handlePrivyLogin} disabled={!isReady} />
        </div>
      </div>

      {/* Divider */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[color:var(--divider)]" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[color:var(--card)] px-2 text-[color:var(--text-muted)]">
            or
          </span>
        </div>
      </div>

      {/* Direct Wallet Connect */}
      <Button
        type="button"
        variant="outline"
        onClick={() => setShowWalletConnect(true)}
        className="h-auto w-full gap-2 rounded-xl border border-[color:var(--card-border)] bg-[color:var(--surface-muted)] px-4 py-3 text-sm font-medium text-[color:var(--text-secondary)] transition-colors hover:bg-[color:var(--surface-elevated)] hover:text-[color:var(--text-primary)]"
      >
        <Wallet className="h-4 w-4" />
        Connect Wallet Directly
      </Button>

      {error && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[color:var(--error)]/50 bg-[color:var(--error)]/12 px-4 py-2 text-sm text-[color:var(--error)]">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
        Sign up to start playing checkers and chess for USDC stakes
      </p>
    </div>
  );
}

// Social login button component
function SocialButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={onClick}
      disabled={disabled}
      title={`Login with ${label}`}
      className={cn(
        "h-12 w-12 rounded-xl transition-all",
        "border-[color:var(--card-border)] bg-[color:var(--surface-muted)]",
        "text-[color:var(--text-secondary)] hover:bg-[color:var(--surface-elevated)] hover:text-[color:var(--text-primary)]",
        "hover:scale-105 hover:shadow-soft",
        "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
      )}
    >
      {icon}
      <span className="sr-only">Login with {label}</span>
    </Button>
  );
}
