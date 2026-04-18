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
        <div className="border border-neo-black/10 bg-neo-white/10 backdrop-blur-sm rounded-2xl shadow-soft font-sans overflow-hidden">
            <div className="p-4">
                <div className="space-y-3">
                    {/* Account Info */}
                    {authenticated && loginMethod && (
                        <div className="p-3 bg-neo-platinum/20 rounded-xl flex items-center justify-between border border-neo-black/5">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded bg-neo-white/50 flex items-center justify-center border border-neo-black/5">
                                    {loginMethod.icon}
                                </div>
                                <div>
                                    <p className="font-mono text-[8px] text-neo-black/30 uppercase font-black">Connected via</p>
                                    <p className="font-mono text-[10px] font-black uppercase text-neo-black truncate max-w-[150px]">
                                        {loginMethod.label}
                                        {user?.email?.address && <span className="lowercase text-neo-black/40 font-normal ml-1 hidden sm:inline">({user.email.address})</span>}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="divide-y divide-neo-black/5">
                        {/* Sound Toggle */}
                        <button
                            onClick={() => setSoundEnabled(!soundEnabled)}
                            className="w-full flex items-center justify-between py-3 group"
                        >
                            <div className="flex items-center gap-2.5">
                                <div className={cn(
                                    "w-7 h-7 rounded-lg flex items-center justify-center transition-all",
                                    soundEnabled ? "bg-[var(--success)]/10 text-[var(--success)]" : "bg-neo-platinum/50 text-neo-black/30"
                                )}>
                                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-xs font-black text-neo-black">Sound Effects</p>
                                    <p className="text-[10px] text-neo-black/40">Game sounds and music</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-9 h-4.5 rounded-full transition-colors relative border border-neo-black/10",
                                soundEnabled ? "bg-[var(--success)]/20" : "bg-neo-platinum/40"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white shadow-sm border border-neo-black/5 top-0.5 transition-transform",
                                    soundEnabled ? "translate-x-4.5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Notifications Toggle */}
                        <button
                            onClick={() => setNotificationsEnabled(!notificationsEnabled)}
                            className="w-full flex items-center justify-between py-3 group"
                        >
                            <div className="flex items-center gap-2.5">
                                <div className={cn(
                                    "w-7 h-7 rounded-lg flex items-center justify-center transition-all",
                                    notificationsEnabled ? "bg-[var(--info)]/10 text-[var(--info)]" : "bg-neo-platinum/50 text-neo-black/30"
                                )}>
                                    {notificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-xs font-black text-neo-black">Notifications</p>
                                    <p className="text-[10px] text-neo-black/40">Invites and updates</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-9 h-4.5 rounded-full transition-colors relative border border-neo-black/10",
                                notificationsEnabled ? "bg-[var(--info)]/20" : "bg-neo-platinum/40"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white shadow-sm border border-neo-black/5 top-0.5 transition-transform",
                                    notificationsEnabled ? "translate-x-4.5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Wallpaper Toggle */}
                        <button
                            onClick={toggleWallpaper}
                            className="w-full flex items-center justify-between py-3 group"
                        >
                            <div className="flex items-center gap-2.5">
                                <div className={cn(
                                    "w-7 h-7 rounded-lg flex items-center justify-center transition-all",
                                    wallpaperEnabled ? "bg-[#8B4513]/10 text-[#8B4513]" : "bg-neo-platinum/50 text-neo-black/30"
                                )}>
                                    <ImageIcon className="w-3.5 h-3.5" />
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-xs font-black text-neo-black">Lobby Wallpaper</p>
                                    <p className="text-[10px] text-neo-black/40">Daily rotating themes</p>
                                </div>
                            </div>
                            <div className={cn(
                                "w-9 h-4.5 rounded-full transition-colors relative border border-neo-black/10",
                                wallpaperEnabled ? "bg-[#8B4513]/20" : "bg-neo-platinum/40"
                            )}>
                                <div className={cn(
                                    "absolute w-3.5 h-3.5 rounded-full bg-neo-white shadow-sm border border-neo-black/5 top-0.5 transition-transform",
                                    wallpaperEnabled ? "translate-x-4.5" : "translate-x-0.5"
                                )} />
                            </div>
                        </button>

                        {/* Theme Toggle */}
                        <button
                            onClick={toggleTheme}
                            className="w-full flex items-center justify-between py-3 group"
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-lg bg-neo-platinum/20 flex items-center justify-center text-neo-black/40 border border-neo-black/5">
                                     {theme === "dark" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                                </div>
                                <div className="text-left">
                                    <p className="font-mono text-xs font-black text-neo-black">Appearance</p>
                                    <p className="text-[10px] text-neo-black/40 uppercase">
                                        {theme === "dark" ? "Dark mode" : "Light mode"}
                                    </p>
                                </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-neo-black/20 group-hover:text-neo-black/40 transition-colors" />
                        </button>
                    </div>

                    {/* Logout */}
                    {authenticated && (
                        <div className="pt-3 mt-1 border-t border-neo-black/5">
                            <button
                                className="w-full justify-center flex items-center gap-2 py-2 rounded-xl bg-[var(--error)]/5 hover:bg-[var(--error)]/10 text-[var(--error)] transition-all border border-[var(--error)]/10"
                                onClick={handleLogout}
                                disabled={isLoggingOut}
                            >
                                <LogOut className="w-3.5 h-3.5" />
                                <span className="font-mono text-[10px] font-black uppercase tracking-widest">
                                    {isLoggingOut ? "Exiting..." : "Log out"}
                                </span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
