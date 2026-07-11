/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        surface: "#0d1117",
        panel: "#161b22",
        border: "#21262d",
        accent: "#00c8ff",
        "accent-dim": "#0099c2",
        muted: "#8b949e",
        authentic: "#22c55e",
        tampered: "#ef4444",
        warn: "#f59e0b",
      },
      fontFamily: {
        mono: ["'Courier New'", "Courier", "monospace"],
      },
    },
  },
  plugins: [],
};
