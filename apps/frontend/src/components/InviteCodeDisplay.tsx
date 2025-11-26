"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface InviteCodeDisplayProps {
  inviteCode: string;
}

export function InviteCodeDisplay({ inviteCode }: InviteCodeDisplayProps) {
  const [codeCopied, setCodeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/join/${inviteCode}`
      : inviteCode;

  const copyToClipboard = async (
    value: string,
    setCopied: (value: boolean) => void,
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Failed to copy", error);
    }
  };

  return (
    <Card className="border border-[var(--glass-border)]">
      <CardHeader>
        <CardTitle>Match created</CardTitle>
        <CardDescription>
          Share the invite code or link with your opponent to get started.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label>Invite code</Label>
          <div className="flex items-center gap-3">
            <div
              className="flex-1 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.3em]"
              style={{ color: "var(--text-primary)" }}
            >
              {inviteCode}
            </div>
            <Button
              type="button"
              variant={codeCopied ? "success" : "glass"}
              onClick={() => copyToClipboard(inviteCode, setCodeCopied)}
            >
              {codeCopied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Invite link</Label>
          <div className="flex items-center gap-3">
            <Input readOnly value={inviteUrl} className="font-mono text-xs" />
            <Button
              type="button"
              variant={linkCopied ? "success" : "glass"}
              onClick={() => copyToClipboard(inviteUrl, setLinkCopied)}
            >
              {linkCopied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>

        <div
          className="rounded-xl border border-white/10 bg-white/10 p-4 text-sm font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          Waiting for an opponent to join. You can leave this page open while
          they connect.
        </div>
      </CardContent>
    </Card>
  );
}
