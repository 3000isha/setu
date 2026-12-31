
import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#241a52",
        bridge: {
          DEFAULT: "#c3195d",
          dark: "#9c0f48",
          wash: "#ffe4ef",
        },
        teal: {
          DEFAULT: "#08716c",
          wash: "#d5f4ee",
        },
        amber: {
          DEFAULT: "#8a5100",
          wash: "#ffedbf",
        },
        signal: {
          DEFAULT: "#b32b25",
          wash: "#ffe2dc",
        },
        marigold: "#ffb21a",
        sky: "#cde8ff",
        lilac: "#e7defd",
        paper: "#f7f3ff",
        rule: "#ddd4f4",
        mute: "#625a86",
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', "system-ui", "sans-serif"],
        sans: ['"Public Sans Variable"', "system-ui", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "12px",
      },
      boxShadow: {
        pop: "4px 4px 0 #241a52",
        lift: "7px 7px 0 #241a52",
      },
    },
  },
  plugins: [],
};

export default config;
