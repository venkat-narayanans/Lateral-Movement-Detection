import type { Config } from "tailwindcss";

const withAlpha = (cssVar: string) => `rgb(var(${cssVar}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: withAlpha("--bg-rgb"),
        foreground: withAlpha("--fg-rgb"),
        card: {
          DEFAULT: withAlpha("--card-rgb"),
          foreground: withAlpha("--fg-rgb"),
        },
        popover: {
          DEFAULT: withAlpha("--popover-rgb"),
          foreground: withAlpha("--fg-rgb"),
        },
        primary: {
          DEFAULT: withAlpha("--primary-rgb"),
          foreground: withAlpha("--primary-fg-rgb"),
        },
        secondary: {
          DEFAULT: withAlpha("--secondary-rgb"),
          foreground: withAlpha("--fg-rgb"),
        },
        muted: {
          DEFAULT: withAlpha("--muted-rgb"),
          foreground: withAlpha("--muted-fg-rgb"),
        },
        accent: {
          DEFAULT: withAlpha("--muted-rgb"),
          foreground: withAlpha("--fg-rgb"),
        },
        destructive: {
          DEFAULT: withAlpha("--destructive-rgb"),
          foreground: withAlpha("--destructive-fg-rgb"),
        },
        success: withAlpha("--success-rgb"),
        warning: withAlpha("--warning-rgb"),
        info: withAlpha("--info-rgb"),
        "success-text": withAlpha("--success-text-rgb"),
        "warning-text": withAlpha("--warning-text-rgb"),
        "info-text": withAlpha("--info-text-rgb"),
        "destructive-text": withAlpha("--destructive-text-rgb"),
        "title-foreground": withAlpha("--title-fg-rgb"),
        "subtitle-foreground": withAlpha("--subtitle-fg-rgb"),
        "surface-background": withAlpha("--surface-bg-rgb"),
        border: withAlpha("--border-rgb"),
        "border-strong": withAlpha("--border-strong-rgb"),
        input: withAlpha("--border-rgb"),
        ring: withAlpha("--primary-rgb"),
        "chart-1": withAlpha("--chart-1-rgb"),
        "chart-2": withAlpha("--chart-2-rgb"),
        "chart-3": withAlpha("--chart-3-rgb"),
        "chart-4": withAlpha("--chart-4-rgb"),
        "chart-5": withAlpha("--chart-5-rgb"),
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "Geist",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "Geist Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
      },
      keyframes: {
        flash: {
          "0%": { backgroundColor: "rgb(var(--primary-rgb) / 0.12)" },
          "100%": { backgroundColor: "transparent" },
        },
        flashDanger: {
          "0%": { backgroundColor: "rgb(var(--destructive-rgb) / 0.14)" },
          "100%": { backgroundColor: "transparent" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
      },
      animation: {
        flash: "flash 1.1s ease-out",
        flashDanger: "flashDanger 1.4s ease-out",
        fadeIn: "fadeIn 0.18s ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
