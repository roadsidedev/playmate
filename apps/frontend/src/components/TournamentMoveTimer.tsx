"use client";

import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Clock, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useExistingSocket } from "@/lib/useSocket";

interface TournamentMoveTimerProps {
    matchId: string;
    currentTurn: "red" | "black";
    onTimeout?: () => void;
}

export function TournamentMoveTimer({ matchId, currentTurn, onTimeout }: TournamentMoveTimerProps) {
    const [timeRemaining, setTimeRemaining] = useState<number>(300000); // 5 minutes default
    const { socket, isConnected } = useExistingSocket();

    // Refs for local countdown animation
    const baseTimeRef = useRef<number>(300000);
    const turnStartedAtRef = useRef<number>(Date.now());
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const startLocalCountdown = (base: number) => {
        baseTimeRef.current = base;
        turnStartedAtRef.current = Date.now();
        if (intervalRef.current) clearInterval(intervalRef.current);
        intervalRef.current = setInterval(() => {
            const elapsed = Date.now() - turnStartedAtRef.current;
            const remaining = Math.max(0, baseTimeRef.current - elapsed);
            setTimeRemaining(remaining);
            if (remaining <= 0 && onTimeout) {
                onTimeout();
                if (intervalRef.current) clearInterval(intervalRef.current);
            }
        }, 100);
    };

    // Join match room and listen for server timer sync — one HTTP call equivalent per session
    useEffect(() => {
        if (!socket || !isConnected) return;

        socket.emit("join_tournament_match", { matchId });

        const handleTimerUpdate = (data: { matchId: string; timeRemainingMs: number }) => {
            if (data.matchId !== matchId) return;
            startLocalCountdown(data.timeRemainingMs);
        };

        socket.on("tournament_match_timer_update", handleTimerUpdate);

        // Request current timer state on mount
        socket.emit("request_match_timer", { matchId });

        return () => {
            socket.off("tournament_match_timer_update", handleTimerUpdate);
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket, isConnected, matchId]);

    const isWarning = timeRemaining <= 60000 && timeRemaining > 30000;
    const isCritical = timeRemaining <= 30000;

    const formatTime = (ms: number) => {
        const totalSeconds = Math.max(0, Math.floor(ms / 1000));
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, "0")}`;
    };

    const getTimerColor = () => {
        if (isCritical) return "text-red-500";
        if (isWarning) return "text-yellow-500";
        return "text-[color:var(--text-primary)]";
    };

    const getTimerBg = () => {
        if (isCritical) return "bg-red-500/10 border-red-500/30";
        if (isWarning) return "bg-yellow-500/10 border-yellow-500/30";
        return "bg-blue-500/10 border-blue-500/30";
    };

    return (
        <Card className={cn("glass border", getTimerBg())}>
            <CardContent className="py-3 px-4">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Clock className={cn("h-4 w-4", getTimerColor())} />
                        <span className="text-xs text-[color:var(--text-muted)]">
                            {currentTurn === "red" ? "White" : "Black"} to move
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        {isCritical && (
                            <AlertCircle className="h-4 w-4 text-red-500 animate-pulse" />
                        )}
                        <span className={cn("text-lg font-mono font-bold", getTimerColor())}>
                            {formatTime(timeRemaining)}
                        </span>
                    </div>
                </div>
                {isCritical && (
                    <div className="mt-2 text-xs text-red-400 font-medium">
                        ⚠️ Time running out!
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
