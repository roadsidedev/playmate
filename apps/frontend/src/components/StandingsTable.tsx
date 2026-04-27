"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Trophy, Medal } from "lucide-react";
import { cn } from "@/lib/utils";

interface Standing {
    userId: string;
    walletAddress: string;
    score: number;
    buchholzScore: number;
    rank: number;
}

interface StandingsTableProps {
    tournamentId: string;
}

export const StandingsTable = memo(function StandingsTable({ tournamentId }: StandingsTableProps) {
    const [standings, setStandings] = useState<Standing[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadStandings = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
            const response = await fetch(`${apiUrl}/api/tournaments/${tournamentId}/standings`);

            if (!response.ok) {
                throw new Error("Failed to load standings");
            }

            const data = await response.json();
            setStandings(data.data || []);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load standings");
        } finally {
            setLoading(false);
        }
    }, [tournamentId]);

    useEffect(() => {
        loadStandings();
    }, [loadStandings]);

    const getRankBadge = (rank: number) => {
        if (rank === 1) {
            return <Trophy className="h-4 w-4 text-[var(--brown-primary)]" />;
        } else if (rank === 2) {
            return <Medal className="h-4 w-4 text-neo-black/40" />;
        } else if (rank === 3) {
            return <Medal className="h-4 w-4 text-[var(--brown-primary)]/70" />;
        }
        return <span className="text-xs text-[color:var(--text-muted)]">#{rank}</span>;
    };

    const formatAddress = (address: string) => {
        return `${address.slice(0, 6)}...${address.slice(-4)}`;
    };

    if (loading) {
        return (
            <Card className="glass">
                <CardContent className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-[color:var(--text-muted)]" />
                </CardContent>
            </Card>
        );
    }

    if (error) {
        return (
            <Card className="border border-[color:var(--error)]/60 bg-[color:var(--error)]/5">
                <CardContent className="flex items-center gap-3 py-3 text-sm font-medium text-[color:var(--error)]">
                    <span className="flex h-2 w-2 rounded-full bg-[color:var(--error)] animate-pulse" />
                    {error}
                </CardContent>
            </Card>
        );
    }

    if (standings.length === 0) {
        return (
            <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                    <Trophy className="h-12 w-12 text-[color:var(--text-muted)] mb-3" />
                    <p className="text-sm text-[color:var(--text-muted)]">
                        No standings available yet
                    </p>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="glass">
            <CardHeader className="pb-3 pt-4">
                <CardTitle className="text-sm">Standings</CardTitle>
            </CardHeader>
            <CardContent className="pt-0 pb-3">
                <div className="space-y-2">
                    {standings.map((standing) => (
                        <div
                            key={standing.userId}
                            className={cn(
                                "flex items-center justify-between p-2.5 rounded-lg border transition-colors",
                                standing.rank <= 3
                                    ? "border-[var(--brown-primary)]/30 bg-[var(--brown-primary)]/10"
                                    : "border-[color:var(--border)] hover:border-[color:var(--border-hover)]"
                            )}
                        >
                            <div className="flex items-center gap-3 flex-1">
                                <div className="flex items-center justify-center w-8">
                                    {getRankBadge(standing.rank)}
                                </div>
                                <div className="flex-1">
                                    <div className="font-mono text-sm font-medium">
                                        {formatAddress(standing.walletAddress)}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-4 text-xs">
                                <div className="text-right">
                                    <div className="font-semibold">{standing.score} pts</div>
                                    <div className="text-[color:var(--text-muted)]">
                                        TB: {standing.buchholzScore.toFixed(1)}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
});
