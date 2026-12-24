import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        abyss: "#04080f",
        midnight: "#07111f",
        deep: "#0c1a2e",
        ink: "#13263f",
        mist: "#e7eef7",
        fog: "#8fa3ba",
        teal: {
          DEFAULT: "#2fd3c3",
          soft: "#7be8dd",
          deep: "#0f8f89",
        },
        cyan: {
          DEFAULT: "#5fe3f0",
        },
        gold: {
          DEFAULT: "#d6b25e",
          soft: "#ecd596",
          deep: "#a98332",
        },
      },
      fontFamily: {
        display: ["'Sora Variable'", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["'Instrument Sans Variable'", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      boxShadow: {
        glass: "inset 0 1px 0 rgba(255,255,255,0.07), 0 24px 60px -24px rgba(0,0,0,0.75)",
        glow: "0 0 0 1px rgba(47,211,195,0.35), 0 0 28px -4px rgba(47,211,195,0.35)",
      },
      keyframes: {
        "sheet-in": {
          from: { opacity: "0", transform: "translateY(10px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        "sheet-in": "sheet-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        "fade-in": "fade-in 240ms ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;
