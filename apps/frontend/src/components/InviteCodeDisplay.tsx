"use client";

import { useState } from "react";

interface InviteCodeDisplayProps {
  inviteCode: string;
  gameId: string;
}

export function InviteCodeDisplay({ inviteCode, gameId }: InviteCodeDisplayProps) {
  const [codeCopied, setCodeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const inviteUrl = `${window.location.origin}/join/${inviteCode}`;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch (error) {
      console.error("Failed to copy code:", error);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch (error) {
      console.error("Failed to copy link:", error);
    }
  };

  return (
    <div className="glass rounded-2xl p-6 border-2" style={{ borderColor: 'var(--glass-border)' }}>
      <div className="text-center mb-4">
        <h3 className="text-xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
          Game Created!
        </h3>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Share this code or link with your friend to join
        </p>
      </div>

      {/* Invite Code Display */}
      <div className="card p-4 mb-4">
        <label className="block text-xs font-semibold mb-2 uppercase tracking-wide"
          style={{ color: 'var(--text-secondary)' }}>
          Invite Code
        </label>
        <div className="flex items-center justify-between gap-4">
          <div className="text-3xl font-mono font-bold tracking-wider"
            style={{ color: 'var(--text-primary)' }}>
            {inviteCode}
          </div>
          <button
            onClick={copyCode}
            className="px-4 py-2 rounded-lg font-semibold transition-all transform hover:scale-105"
            style={{
              background: codeCopied ? 'var(--success)' : 'var(--btn-primary-bg)',
              color: 'white',
            }}
          >
            {codeCopied ? "✓ Copied!" : "Copy Code"}
          </button>
        </div>
      </div>

      {/* Invite Link Display */}
      <div className="card p-4 mb-4">
        <label className="block text-xs font-semibold mb-2 uppercase tracking-wide"
          style={{ color: 'var(--text-secondary)' }}>
          Invite Link
        </label>
        <div className="flex items-center gap-2">
          <div className="flex-1 text-sm font-mono px-3 py-2 rounded-lg truncate"
            style={{
              background: 'var(--card-bg)',
              color: 'var(--text-primary)',
              border: '1px solid var(--card-border)',
            }}>
            {inviteUrl}
          </div>
          <button
            onClick={copyLink}
            className="px-4 py-2 rounded-lg font-semibold whitespace-nowrap transition-all transform hover:scale-105"
            style={{
              background: linkCopied ? 'var(--success)' : 'var(--btn-primary-bg)',
              color: 'white',
            }}
          >
            {linkCopied ? "✓ Copied!" : "Copy Link"}
          </button>
        </div>
      </div>

      {/* Waiting Status */}
      <div className="rounded-lg p-3 text-center"
        style={{
          background: 'var(--warning)',
          border: '1px solid rgba(255, 193, 7, 0.3)',
        }}>
        <p className="text-sm font-medium text-white">
          Waiting for opponent to join...
        </p>
      </div>
    </div>
  );
}
