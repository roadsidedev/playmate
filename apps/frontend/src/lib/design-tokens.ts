export type ThemeName = "light" | "dark";

export type ThemeTokens = {
  label: string;
  tokens: Record<string, string>;
};

const lightTokens: ThemeTokens = {
  label: "Light",
  tokens: {
    "--background": "0 0% 100%",
    "--foreground": "0 0% 14.5%",
    "--card": "0 0% 100%",
    "--card-foreground": "0 0% 14.5%",
    "--popover": "0 0% 100%",
    "--popover-foreground": "0 0% 14.5%",
    "--primary": "0 0% 1%",
    "--primary-foreground": "0 0% 98.5%",
    "--secondary": "0 0% 92.5%",
    "--secondary-foreground": "0 0% 14.5%",
    "--muted": "0 0% 92.5%",
    "--muted-foreground": "0 0% 44.5%",
    "--accent": "0 0% 92.5%",
    "--accent-foreground": "0 0% 14.5%",
    "--destructive": "349 84% 50%",
    "--destructive-foreground": "0 0% 98.5%",
    "--border": "0 0% 0% / 0.1",
    "--input": "0 0% 0% / 0.1",
    "--ring": "0 0% 14.5%",
    "--radius": "0.75rem",
    "--bg-primary": "#ffffff",
    "--bg-overlay": "rgba(255, 255, 255, 0.92)",
    "--surface-base": "#ffffff",
    "--surface-muted": "#ececf0",
    "--surface-elevated": "#ffffff",
    "--surface-contrast": "oklch(0.145 0 0)",
    "--glass-bg": "rgba(255, 255, 255, 0.75)",
    "--glass-border": "rgba(0, 0, 0, 0.1)",
    "--glass-shadow": "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
    "--card-bg": "#ffffff",
    "--card-hover": "#ececf0",
    "--card-border": "rgba(0, 0, 0, 0.1)",
    "--card-shadow": "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
    "--shadow-soft": "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
    "--shadow-popover": "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
    "--shadow-glow": "0 0 0 2px rgba(0, 0, 0, 0.05)",
    "--text-primary": "oklch(0.145 0 0)",
    "--text-secondary": "#717182",
    "--text-muted": "#717182",
    "--text-accent": "#030213",
    "--divider": "rgba(0, 0, 0, 0.1)",
    "--nav-bg": "rgba(255, 255, 255, 0.95)",
    "--nav-border": "rgba(0, 0, 0, 0.1)",
    "--avatar-border": "rgba(0, 0, 0, 0.15)",
    "--success": "#22c55e",
    "--warning": "#f59e0b",
    "--error": "#d4183d",
    "--info": "#3b82f6",
    "--board-light-start": "#e2e8f0",
    "--board-light-end": "#cbd5e1",
    "--board-dark-start": "#334155",
    "--board-dark-end": "#1e293b",
    "--board-selected": "#facc15",
    "--board-valid": "rgba(250, 204, 21, 0.4)",
    "--piece-red-start": "#f87171",
    "--piece-red-end": "#dc2626",
    "--piece-red-border": "rgba(185, 28, 28, 0.5)",
    "--piece-red-shadow": "rgba(239, 68, 68, 0.5)",
    "--piece-blue-start": "#60a5fa",
    "--piece-blue-end": "#2563eb",
    "--piece-blue-border": "rgba(29, 78, 216, 0.5)",
    "--piece-blue-shadow": "rgba(59, 130, 246, 0.5)",
    "--bg-overlay-opacity": "0.25",
    "--bg-blur": "10px",
  },
};

const darkTokens: ThemeTokens = {
  label: "Dark",
  tokens: {
    "--background": "0 0% 14.5%",
    "--foreground": "0 0% 98.5%",
    "--card": "0 0% 14.5%",
    "--card-foreground": "0 0% 98.5%",
    "--popover": "0 0% 14.5%",
    "--popover-foreground": "0 0% 98.5%",
    "--primary": "0 0% 98.5%",
    "--primary-foreground": "0 0% 14.5%",
    "--secondary": "0 0% 26.9%",
    "--secondary-foreground": "0 0% 98.5%",
    "--muted": "0 0% 26.9%",
    "--muted-foreground": "0 0% 70.8%",
    "--accent": "0 0% 26.9%",
    "--accent-foreground": "0 0% 98.5%",
    "--destructive": "0 62.8% 50.6%",
    "--destructive-foreground": "0 0% 98.5%",
    "--border": "0 0% 26.9%",
    "--input": "0 0% 26.9%",
    "--ring": "0 0% 98.5%",
    "--radius": "0.75rem",
    "--bg-primary": "oklch(0.145 0 0)",
    "--bg-overlay": "rgba(37, 37, 37, 0.92)",
    "--surface-base": "oklch(0.145 0 0)",
    "--surface-muted": "oklch(0.269 0 0)",
    "--surface-elevated": "oklch(0.269 0 0)",
    "--surface-contrast": "oklch(0.985 0 0)",
    "--glass-bg": "rgba(68, 68, 68, 0.75)",
    "--glass-border": "oklch(0.269 0 0)",
    "--glass-shadow": "0 10px 15px -3px rgb(0 0 0 / 0.3)",
    "--card-bg": "oklch(0.145 0 0)",
    "--card-hover": "oklch(0.269 0 0)",
    "--card-border": "oklch(0.269 0 0)",
    "--card-shadow": "0 10px 15px -3px rgb(0 0 0 / 0.3)",
    "--shadow-soft": "0 10px 15px -3px rgb(0 0 0 / 0.3)",
    "--shadow-popover": "0 20px 25px -5px rgb(0 0 0 / 0.3)",
    "--shadow-glow": "0 0 0 2px rgba(255, 255, 255, 0.1)",
    "--text-primary": "oklch(0.985 0 0)",
    "--text-secondary": "oklch(0.708 0 0)",
    "--text-muted": "oklch(0.708 0 0)",
    "--text-accent": "oklch(0.985 0 0)",
    "--divider": "oklch(0.269 0 0)",
    "--nav-bg": "rgba(37, 37, 37, 0.95)",
    "--nav-border": "oklch(0.269 0 0)",
    "--avatar-border": "rgba(255, 255, 255, 0.2)",
    "--success": "#22c55e",
    "--warning": "#f59e0b",
    "--error": "oklch(0.637 0.237 25.331)",
    "--info": "#3b82f6",
    "--board-light-start": "#475569",
    "--board-light-end": "#334155",
    "--board-dark-start": "#1e293b",
    "--board-dark-end": "#0f172a",
    "--board-selected": "#facc15",
    "--board-valid": "rgba(250, 204, 21, 0.4)",
    "--piece-red-start": "#f87171",
    "--piece-red-end": "#dc2626",
    "--piece-red-border": "rgba(185, 28, 28, 0.5)",
    "--piece-red-shadow": "rgba(239, 68, 68, 0.5)",
    "--piece-blue-start": "#60a5fa",
    "--piece-blue-end": "#2563eb",
    "--piece-blue-border": "rgba(29, 78, 216, 0.5)",
    "--piece-blue-shadow": "rgba(59, 130, 246, 0.5)",
    "--bg-overlay-opacity": "0.30",
    "--bg-blur": "10px",
  },
};

export const designTokens: Record<ThemeName, ThemeTokens> = {
  light: lightTokens,
  dark: darkTokens,
};

export const themeNames: ThemeName[] = ["light", "dark"];

export const applyThemeTokens = (theme: ThemeName, target: HTMLElement = document.documentElement) => {
  const definition = designTokens[theme];
  if (!definition) return;

  const { tokens } = definition;
  Object.entries(tokens).forEach(([key, value]) => {
    target.style.setProperty(key, value);
  });

  target.style.colorScheme = theme === "dark" ? "dark" : "light";
  target.dataset.theme = theme;
};

export const getThemeLabel = (theme: ThemeName) => designTokens[theme]?.label ?? theme;
