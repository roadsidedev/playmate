import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        "surface-base": "var(--surface-base)",
        "surface-muted": "var(--surface-muted)",
        "surface-elevated": "var(--surface-elevated)",
        "text-primary": "var(--text-primary)",
        "text-secondary": "var(--text-secondary)",
        "text-muted": "var(--text-muted)",
        divider: "var(--divider)",
        success: "var(--success)",
        warning: "var(--warning)",
        info: "var(--info)",
        danger: "var(--error)",
        'neo-black': 'var(--neo-black)',
        'neo-white': 'var(--neo-white)',
        'neo-platinum': 'var(--neo-platinum)',
        'brand-brown': 'var(--brown-primary)',
        'brand-brown-hover': 'var(--brown-hover)',
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        glow: "var(--shadow-glow)",
        card: "var(--card-shadow)",
        popover: "var(--shadow-popover)",
        'neo': '4px 4px 0px 0px var(--neo-shadow-color)',
        'neo-sm': '2px 2px 0px 0px var(--neo-shadow-color)',
      },
      borderRadius: {
        xl: "0.75rem",
        "2xl": "1rem",
        "3xl": "1.5rem",
      },
      fontFamily: {
        sans: ["var(--font-space-grotesk)", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["var(--font-space-mono)", "monospace"],
      },
      fontSize: {
        micro:   ["0.625rem",   { lineHeight: "1.4" }],   // 10px — inline badges
        caption: ["0.75rem",    { lineHeight: "1.5" }],   // 12px — same as text-xs
        small:   ["0.875rem",   { lineHeight: "1.5" }],   // 14px — same as text-sm
        body:    ["0.9375rem",  { lineHeight: "1.6" }],   // 15px — primary body
        lead:    ["1rem",       { lineHeight: "1.6" }],   // 16px — lead paragraphs
        subhead: ["1.0625rem",  { lineHeight: "1.4" }],   // 17px — sub-sections
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      blur: {
        sm: "var(--blur-sm)",
        md: "var(--blur-md)",
        lg: "var(--blur-lg)",
        xl: "var(--blur-xl)",
      },
      opacity: {
        disabled: "var(--opacity-disabled)",
        overlay: "var(--opacity-overlay)",
        hover: "var(--opacity-hover)",
        active: "var(--opacity-active)",
      },
    },
  },
  plugins: [animate],
};

export default config;
