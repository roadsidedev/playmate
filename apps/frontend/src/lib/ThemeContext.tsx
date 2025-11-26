"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { applyThemeTokens, type ThemeName } from "./design-tokens";

export type Theme = ThemeName;

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  availableThemes: ThemeName[];
}

const STORAGE_KEY = "checkers-theme";

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const normalizeTheme = (value: string | null): Theme | null => {
  if (value === "light" || value === "dark") {
    return value;
  }
  return null;
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const stored = normalizeTheme(localStorage.getItem(STORAGE_KEY));
    const prefersDark =
      window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
    const initialTheme: Theme = stored ?? (prefersDark ? "dark" : "light");

    setThemeState(initialTheme);
    applyThemeTokens(initialTheme);
    localStorage.setItem(STORAGE_KEY, initialTheme);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    applyThemeTokens(theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;

    const listener = (event: MediaQueryListEvent) => {
      const stored = normalizeTheme(localStorage.getItem(STORAGE_KEY));
      if (!stored) {
        setThemeState(event.matches ? "dark" : "light");
      }
    };

    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  const toggleTheme = () => {
    setThemeState((prev) => (prev === "light" ? "dark" : "light"));
  };

  const setTheme = (nextTheme: Theme) => {
    setThemeState(nextTheme);
  };

  const value = useMemo<ThemeContextType>(
    () => ({
      theme,
      toggleTheme,
      setTheme,
      availableThemes: ["light", "dark"],
    }),
    [theme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
