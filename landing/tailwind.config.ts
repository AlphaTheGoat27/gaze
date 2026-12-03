import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#080810",
        surface: "#0f0f1a",
        border: "#1e1e30",
        "text-primary": "#f0f0ff",
        "text-secondary": "#8080a0",
        accent: "#4f6ef7",
        danger: "#f74f4f",
        success: "#4ff79a",
        warning: "#f7c94f",
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "SF Pro Text", "Segoe UI Variable", "Segoe UI", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "SF Mono", "ui-monospace", "Cascadia Mono", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
