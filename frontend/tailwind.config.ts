import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0f2347",
        bridge: { DEFAULT: "#1d5fd0", dark: "#164aa6", wash: "#e8effc" },
        teal: { DEFAULT: "#12907f", wash: "#e1f3f0" },
        amber: { DEFAULT: "#a8700a", wash: "#fbf0d9" },
        signal: { DEFAULT: "#b83232", wash: "#fbe6e6" },
        paper: "#f5f7fb",
        rule: "#dfe4ee",
        mute: "#5d6b85",
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', "system-ui", "sans-serif"],
        sans: ['"Public Sans Variable"', "system-ui", "sans-serif"],
      },
      borderRadius: { DEFAULT: "6px" },
    },
  },
  plugins: [],
};
export default config;
