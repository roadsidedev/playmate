"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PerformanceStats } from "./account/PerformanceStats";
import { PlayHistory } from "./account/PlayHistory";
import { WalletManagement } from "./account/WalletManagement";
import { Settings } from "./account/Settings";
import {
    BarChart3,
    History,
    Wallet,
    Settings as SettingsIcon,
    ChevronDown
} from "lucide-react";

type AccountSection = "performance" | "history" | "wallet" | "settings";

interface SectionConfig {
    id: AccountSection;
    label: string;
    icon: typeof BarChart3;
    description: string;
}

const SECTIONS: SectionConfig[] = [
    { id: "performance", label: "Performance Stats", icon: BarChart3, description: "Win/loss ratio, achievements, and streaks" },
    { id: "history", label: "History", icon: History, description: "Past games and wallet transactions" },
    { id: "wallet", label: "Wallet", icon: Wallet, description: "Balance, deposits, and withdrawals" },
    { id: "settings", label: "Settings", icon: SettingsIcon, description: "Preferences and account options" },
];

export function AccountPage() {
    const [expandedSections, setExpandedSections] = useState<Set<AccountSection>>(
        new Set(["performance", "wallet"])
    );

    const toggleSection = (section: AccountSection) => {
        setExpandedSections(prev => {
            const next = new Set(prev);
            if (next.has(section)) {
                next.delete(section);
            } else {
                next.add(section);
            }
            return next;
        });
    };

    const renderSectionContent = (section: AccountSection) => {
        switch (section) {
            case "performance":
                return <PerformanceStats />;
            case "history":
                return <PlayHistory />;
            case "wallet":
                return <WalletManagement />;
            case "settings":
                return <Settings />;
            default:
                return null;
        }
    };

    return (
        <div className="mx-auto w-full max-w-4xl space-y-4 px-3 sm:px-4 md:px-6">
            {/* Header */}
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-[color:var(--text-primary)] sm:text-3xl">
                    Account
                </h1>
                <p className="text-sm text-[color:var(--text-muted)] mt-1">
                    Manage your profile, stats, and wallet
                </p>
            </div>

            {/* Collapsible Sections */}
            {SECTIONS.map((section) => {
                const isExpanded = expandedSections.has(section.id);
                const Icon = section.icon;

                return (
                    <Card key={section.id} className="overflow-hidden">
                        {/* Section Header - Always visible */}
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => toggleSection(section.id)}
                            className="h-auto w-full justify-between p-4 sm:p-5 hover:bg-[color:var(--surface-muted)]/30"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-[color:var(--surface-muted)] flex items-center justify-center">
                                    <Icon className="w-5 h-5 text-[color:var(--text-muted)]" />
                                </div>
                                <div className="text-left">
                                    <p className="text-base font-semibold text-[color:var(--text-primary)]">
                                        {section.label}
                                    </p>
                                    <p className="text-xs text-[color:var(--text-muted)]">
                                        {section.description}
                                    </p>
                                </div>
                            </div>
                            <ChevronDown
                                className={cn(
                                    "w-5 h-5 text-[color:var(--text-muted)] transition-transform",
                                    isExpanded && "rotate-180"
                                )}
                            />
                        </Button>

                        {/* Section Content - Collapsible */}
                        <div className={cn(
                            "overflow-hidden transition-all duration-300",
                            isExpanded ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0"
                        )}>
                            <div className="p-4 sm:p-5 pt-0 border-t border-[color:var(--divider)]">
                                {renderSectionContent(section.id)}
                            </div>
                        </div>
                    </Card>
                );
            })}
        </div>
    );
}
