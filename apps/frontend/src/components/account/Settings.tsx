"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/ThemeContext";
import {
    Settings as SettingsIcon,
    Bell,
    BellOff,
    Volume2,
    VolumeX,
    Moon,
    Sun,
    LogOut,
    ChevronRight,
    User,
    Mail
} from "lucide-react";

export function Settings() {
    const { theme, toggleTheme } = useTheme();
    const { logout, authenticated, user } = usePrivy();
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [notificationsEnabled, setNotificationsEnabled] = useState(true);
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogout = async () => {
        try {
            setIsLoggingOut(true);
            await logout();
            window.location.reload();
        } catch (error) {
            console.error("Logout failed:", error);
        } finally {
            setIsLoggingOut(false);
        }
    };

    const getLoginMethod = () => {
        if (!user) return null;
        if (user.google) return { icon: <Mail className="w-4 h-4" />, label: "Google" };
        if (user.twitter) return { icon: <User className="w-4 h-4" />, label: "Twitter" };
        if (user.discord) return { icon: <User className="w-4 h-4" />, label: "Discord" };
        if (user.email) return { icon: <Mail className="w-4 h-4" />, label: "Email" };
        if (user.farcaster) return { icon: <User className="w-4 h-4" />, label: "Farcaster" };
        return { icon: <User className="w-4 h-4" />, label: "Wallet" };
    };

    const loginMethod = getLoginMethod();

    return (
        <Card className="p-6">
            <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-[color:var(--surface-muted)] flex items-center justify-center">
                    <SettingsIcon className="w-5 h-5 text-[color:var(--text-muted)]" />
                </div>
                <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">Settings</h3>
            </div>

            <div className="space-y-1">
                {/* Account Info */}
                {authenticated && loginMethod && (
                    <div className="p-4 rounded-xl bg-[color:var(--surface-muted)]/50 mb-4">
                        <p className="text-xs text-[color:var(--text-muted)] mb-2">Logged in with</p>
                        <div className="flex items-center gap-2">
                            {loginMethod.icon}
                            <span className="text-sm font-medium text-[color:var(--text-primary)]">
                                {loginMethod.label}
                            </span>
                            {user?.email?.address && (
                                <span className="text-xs text-[color:var(--text-muted)]">
                                    ({user.email.address})
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* Sound Toggle */}
                <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setSoundEnabled(!soundEnabled)}
                    className="h-auto w-full justify-between rounded-xl p-4 hover:bg-[color:var(--surface-muted)]/50"
                >
                    <div className="flex items-center gap-3">
                        {soundEnabled ? (
                            <Volume2 className="w-5 h-5 text-[color:var(--text-muted)]" />
                        ) : (
                            <VolumeX className="w-5 h-5 text-[color:var(--text-muted)]" />
                        )}
                        <div className="text-left">
                            <p className="text-sm font-medium text-[color:var(--text-primary)]">Sound Effects</p>
                            <p className="text-xs text-[color:var(--text-muted)]">Game sounds and music</p>
                        </div>
                    </div>
                    <div
                        className={cn(
                            "w-11 h-6 rounded-full transition-colors relative",
                            soundEnabled ? "bg-[color:var(--text-accent)]" : "bg-[color:var(--surface-muted)]"
                        )}
                    >
                        <div
                            className={cn(
                                "absolute w-5 h-5 bg-white rounded-full top-0.5 transition-transform shadow",
                                soundEnabled ? "translate-x-5" : "translate-x-0.5"
                            )}
                        />
                    </div>
                </Button>

                {/* Notifications Toggle */}
                <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setNotificationsEnabled(!notificationsEnabled)}
                    className="h-auto w-full justify-between rounded-xl p-4 hover:bg-[color:var(--surface-muted)]/50"
                >
                    <div className="flex items-center gap-3">
                        {notificationsEnabled ? (
                            <Bell className="w-5 h-5 text-[color:var(--text-muted)]" />
                        ) : (
                            <BellOff className="w-5 h-5 text-[color:var(--text-muted)]" />
                        )}
                        <div className="text-left">
                            <p className="text-sm font-medium text-[color:var(--text-primary)]">Notifications</p>
                            <p className="text-xs text-[color:var(--text-muted)]">Game invites and updates</p>
                        </div>
                    </div>
                    <div
                        className={cn(
                            "w-11 h-6 rounded-full transition-colors relative",
                            notificationsEnabled ? "bg-[color:var(--text-accent)]" : "bg-[color:var(--surface-muted)]"
                        )}
                    >
                        <div
                            className={cn(
                                "absolute w-5 h-5 bg-white rounded-full top-0.5 transition-transform shadow",
                                notificationsEnabled ? "translate-x-5" : "translate-x-0.5"
                            )}
                        />
                    </div>
                </Button>

                {/* Theme Toggle */}
                <Button
                    type="button"
                    variant="ghost"
                    onClick={toggleTheme}
                    className="h-auto w-full justify-between rounded-xl p-4 hover:bg-[color:var(--surface-muted)]/50"
                >
                    <div className="flex items-center gap-3">
                        {theme === "dark" ? (
                            <Moon className="w-5 h-5 text-[color:var(--text-muted)]" />
                        ) : (
                            <Sun className="w-5 h-5 text-[color:var(--text-muted)]" />
                        )}
                        <div className="text-left">
                            <p className="text-sm font-medium text-[color:var(--text-primary)]">Appearance</p>
                            <p className="text-xs text-[color:var(--text-muted)]">
                                {theme === "dark" ? "Dark mode" : "Light mode"}
                            </p>
                        </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[color:var(--text-muted)]" />
                </Button>

                {/* Divider */}
                <div className="my-4 border-t border-[color:var(--divider)]" />

                {/* Logout */}
                {authenticated && (
                    <Button
                        variant="ghost"
                        className="w-full justify-start gap-3 p-4 h-auto text-red-500 hover:text-red-600 hover:bg-red-500/10"
                        onClick={handleLogout}
                        disabled={isLoggingOut}
                    >
                        <LogOut className="w-5 h-5" />
                        <span className="font-medium">
                            {isLoggingOut ? "Logging out..." : "Log out"}
                        </span>
                    </Button>
                )}
            </div>
        </Card>
    );
}
