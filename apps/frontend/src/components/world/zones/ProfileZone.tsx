"use client";

import { PerformanceStats } from "@/components/account/PerformanceStats";
import { PlayHistory } from "@/components/account/PlayHistory";
import { WalletManagement } from "@/components/account/WalletManagement";
import { PendingActionsButton } from "@/components/account/PendingActionsButton";
import { Settings } from "@/components/account/Settings";
import { User } from "lucide-react";
import { ZONE_LABELS } from "@/types/zone";



export function ProfileZone({ zoneId }: { zoneId: string }) {
    return (
        <div className="w-full h-full overflow-auto bg-neo-platinum/20">
            <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
                <div className="flex items-center gap-2 mb-2">
                    <User className="w-6 h-6 text-[var(--brown-primary)]" />
                    <h2 className="text-xl font-bold uppercase tracking-wider text-neo-black">
                        {ZONE_LABELS.profile} Dashboard
                    </h2>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left Column: Gaming Hub */}
                    <div className="lg:col-span-8 flex flex-col gap-6">
                        <section>
                            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-neo-black/60 mb-3">Performance Overview</h3>
                            <PerformanceStats />
                        </section>
                        
                        <section>
                            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-neo-black/60 mb-3">Recent Activity</h3>
                            <PlayHistory />
                        </section>
                    </div>

                    {/* Right Column: Account Management */}
                    <div className="lg:col-span-4 flex flex-col gap-6">
                        <section>
                            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-neo-black/60 mb-3">Wallet & Funds</h3>
                            <WalletManagement />
                        </section>

                        <section>
                            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-neo-black/60 mb-3">Pending Actions</h3>
                            <PendingActionsButton />
                        </section>

                        <section>
                            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-neo-black/60 mb-3">Preferences</h3>
                            <Settings />
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
}
