"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/ThemeContext";
import { useUIStore } from "@/stores/uiStore";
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
    Mail,
    Image as ImageIcon
} from "lucide-react";

export function Settings() {
    const { theme, toggleTheme } = useTheme();
    const { wallpaperEnabled, toggleWallpaper } = useUIStore();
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
        <div className="border border-neo-black/20 bg-neo-white rounded-lg shadow-sm font-sans">
            <div className="p-6">
                <div className="space-y-4">
                    {/* Account Info */}
                    {authenticated && loginMethod && (
                        <div className="p-4 bg-neo-platinum/30 rounded flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded bg-neo-white flex items-center justify-center border border-neo-black/10">
                                    {loginMethod.icon}
                                </div>
                                <div>
                                    <p className="font-mono text-[10px] text-neo-black/50 uppercase font-bold">Connected via</p>
                                    <p className="font-mono text-xs font-bold uppercase text-neo-black">
                                        {loginMethod.label}
                                        {user?.email?.address && <span className="lowercase text-neo-black/60 font-normal ml-1">({user.email.address})</span>}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="divide-y divide-neo-black/10">
                        {/* Sound Toggle */}
                        <button
                            onClick={() => setSoundEnabled(!soundEnabled)}
                            className="w-full flex items-center justify-between py-4 group"
                        >
                            <div className="flex items-center gap-3">
                                <div className={cn(
                                    "w-8 h-8 rounded flex items-center justify-center transition-colors",
                                    soundEnabled ? "bg-[var(--success)]/10 text-[var(--success)]" : "bg-neo-platinum text-neo-black/50"
                                )}>
                                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-sm font-bold text-neo-black">Sound Effects</p>
                                    <p className="text-xs text-neo-black/50">Game sounds and music</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-10 h-5 rounded-full transition-colors relative border border-neo-black/20",
                                soundEnabled ? "bg-[var(--success)]/20" : "bg-neo-platinum"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white border border-neo-black/20 top-0.5 transition-transform",
                                    soundEnabled ? "translate-x-5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Notifications Toggle */}
                        <button
                            onClick={() => setNotificationsEnabled(!notificationsEnabled)}
                            className="w-full flex items-center justify-between py-4 group"
                        >
                            <div className="flex items-center gap-3">
                                <div className={cn(
                                    "w-8 h-8 rounded flex items-center justify-center transition-colors",
                                    notificationsEnabled ? "bg-[var(--info)]/10 text-[var(--info)]" : "bg-neo-platinum text-neo-black/50"
                                )}>
                                    {notificationsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-sm font-bold text-neo-black">Notifications</p>
                                    <p className="text-xs text-neo-black/50">Invites and updates</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-10 h-5 rounded-full transition-colors relative border border-neo-black/20",
                                notificationsEnabled ? "bg-[var(--info)]/20" : "bg-neo-platinum"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white border border-neo-black/20 top-0.5 transition-transform",
                                    notificationsEnabled ? "translate-x-5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Wallpaper Toggle */}
                        <button
                            onClick={toggleWallpaper}
                            className="w-full flex items-center justify-between py-4 group"
                        >
                            <div className="flex items-center gap-3">
                                <div className={cn(
                                    "w-8 h-8 rounded flex items-center justify-center transition-colors",
                                    wallpaperEnabled ? "bg-[#8B4513]/10 text-[#8B4513]" : "bg-neo-platinum text-neo-black/50"
                                )}>
                                    <ImageIcon className="w-4 h-4" />
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-sm font-bold text-neo-black">Lobby Wallpaper</p>
                                    <p className="text-xs text-neo-black/50">Daily rotating Naruto themes</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-10 h-5 rounded-full transition-colors relative border border-neo-black/20",
                                wallpaperEnabled ? "bg-[#8B4513]/20" : "bg-neo-platinum"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white border border-neo-black/20 top-0.5 transition-transform",
                                    wallpaperEnabled ? "translate-x-5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Theme Toggle */}
                        <button
                            onClick={toggleTheme}
                            className="w-full flex items-center justify-between py-4 group"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded bg-neo-platinum/50 flex items-center justify-center text-neo-black/70">
                                     {theme === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-sm font-bold text-neo-black">Appearance</p>
                                    <p className="text-xs text-neo-black/50">
                                        {theme === "dark" ? "Dark mode" : "Light mode"}
                                    </p>
                                </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-neo-black/40 group-hover:text-neo-black/70 transition-colors" />
                        </button>
                    </div>

                    {/* Logout */}
                    {authenticated && (
                        <div className="pt-4 mt-2 border-t border-neo-black/10">
                            <button
                                className="w-full justify-center flex items-center gap-2 p-3 rounded bg-[var(--error)]/5 hover:bg-[var(--error)]/10 text-[var(--error)] transition-colors border border-[var(--error)]/20"
                                onClick={handleLogout}
                                disabled={isLoggingOut}
                            >
                                <LogOut className="w-4 h-4" />
                                <span className="font-mono text-sm font-bold uppercase tracking-wider">
                                    {isLoggingOut ? "Logging out..." : "Log out"}
                                </span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
