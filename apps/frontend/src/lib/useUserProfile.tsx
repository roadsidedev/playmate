"use client";

import { useMemo, useState } from "react";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface UserProfile {
  displayName: string | null;
  avatarUrl: string | null;
  loginMethod: string | null;
  initials: string;
}

function getInitials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function useUserProfile(): UserProfile {
  const { user } = usePrivyAuth();

  return useMemo(() => {
    if (!user) {
      return {
        displayName: null,
        avatarUrl: null,
        loginMethod: null,
        initials: "?",
      };
    }

    return {
      displayName: user.name || null,
      avatarUrl: user.avatar || null,
      loginMethod: user.loginMethod || null,
      initials: getInitials(user.name || null),
    };
  }, [user]);
}

interface AvatarDisplayProps {
  src: string | null;
  name: string | null;
  size?: number;
  className?: string;
}

export function AvatarDisplay({ src, name, size = 40, className }: AvatarDisplayProps) {
  const initials = getInitials(name);
  const [imgError, setImgError] = useState(false);

  if (src && !imgError) {
    return (
      <Image
        src={src}
        alt={name ?? "User avatar"}
        width={size}
        height={size}
        className={cn("border-2 border-neo-black object-cover", className)}
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center border-2 border-neo-black bg-neo-platinum font-mono font-bold text-neo-black",
        className
      )}
      style={{ width: size, height: size }}
    >
      {initials}
    </div>
  );
}
