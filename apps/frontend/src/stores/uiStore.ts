"use client";

import { create } from "zustand";

interface UIStore {
  /** Global loading overlay */
  isLoading: boolean;
  loadingMessage: string | null;

  /** In-game chat panel */
  isChatOpen: boolean;
  unreadChatCount: number;

  /** Whether any forfeit/draw/rematch dialogs are open */
  activeForfeitDialog: boolean;
  activeDrawDialog: boolean;
  activeRematchDialog: boolean;
  
  /** Wallpaper settings */
  wallpaperEnabled: boolean;

  setLoading: (isLoading: boolean, message?: string) => void;
  setChatOpen: (open: boolean) => void;
  incrementUnreadChat: () => void;
  resetUnreadChat: () => void;
  setActiveForfeitDialog: (open: boolean) => void;
  setActiveDrawDialog: (open: boolean) => void;
  setActiveRematchDialog: (open: boolean) => void;
  setWallpaperEnabled: (enabled: boolean) => void;
  toggleWallpaper: () => void;
}

export const useUIStore = create<UIStore>((set, get) => ({
  isLoading: false,
  loadingMessage: null,
  isChatOpen: false,
  unreadChatCount: 0,
  activeForfeitDialog: false,
  activeDrawDialog: false,
  activeRematchDialog: false,
  wallpaperEnabled: true,

  setLoading: (isLoading, message) =>
    set({ isLoading, loadingMessage: message ?? null }),

  setChatOpen: (isChatOpen) => {
    set({ isChatOpen });
    if (isChatOpen) {
      set({ unreadChatCount: 0 });
    }
  },

  incrementUnreadChat: () => {
    if (!get().isChatOpen) {
      set((state) => ({ unreadChatCount: state.unreadChatCount + 1 }));
    }
  },

  resetUnreadChat: () => set({ unreadChatCount: 0 }),

  setActiveForfeitDialog: (activeForfeitDialog) => set({ activeForfeitDialog }),
  setActiveDrawDialog: (activeDrawDialog) => set({ activeDrawDialog }),
  setActiveRematchDialog: (activeRematchDialog) => set({ activeRematchDialog }),
  setWallpaperEnabled: (wallpaperEnabled) => set({ wallpaperEnabled }),
  toggleWallpaper: () => set((state) => ({ wallpaperEnabled: !state.wallpaperEnabled })),
}));
