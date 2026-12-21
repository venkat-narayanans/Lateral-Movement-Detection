import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        soc: {
          bg: "#080a0d",
          rail: "#0b0e12",
          panel: "#0f1318",
          raised: "#161b22",
          line: "#1e242e",
          lineStrong: "#2e3746",
          text: "#eef2f6",
          muted: "#96a2b4",
          faint: "#6c788b",
          accent: "#22d3ee",
          accentDim: "#103a44",
          danger: "#f43f5e",
          high: "#fb923c",
          warn: "#eab308",
          low: "#38bdf8",
          ok: "#10b981",
          violet: "#c084fc",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "IBM Plex Sans",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "JetBrains Mono",
          "Cascadia Mono",
          "Consolas",
          "ui-monospace",
          "monospace",
        ],
      },
      keyframes: {
        flash: {
          "0%": { backgroundColor: "rgba(34,211,238,0.14)" },
          "100%": { backgroundColor: "transparent" },
        },
        flashDanger: {
          "0%": { backgroundColor: "rgba(244,63,94,0.20)" },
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
