import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";
import forms from "@tailwindcss/forms";

// Dark-mode palette, one navy family (From the Ground Up poster ink). Use via dark:bg-page / dark:bg-surface / dark:bg-raised / dark:border-line.
// page = site background, surface = cards, inputs, sheets, navbar, menus, player; raised = chips, hover and fields sitting on a surface; line = borders, dividers, skeletons.
const navy = { page: "#0F1E33", surface: "#172A45", raised: "#213A5C", line: "#2C4568" };

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: [
    "variant",
    [
      '@media (prefers-color-scheme: dark) { &:not(:where([data-scheme="light"], [data-scheme="light"] *)) }',
      '&:where([data-scheme="dark"], [data-scheme="dark"] *)',
    ],
  ],
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      screens: {
        "3xl": "1600px",
        lgtall: { raw: "(min-width: 1024px) and (min-height: 900px)" },
        split: { raw: "(min-width: 1024px) and (min-height: 500px)" },
        underlg: { raw: "(max-width: 1023.98px)" },
      },
      borderRadius: {
        btn: "var(--btn-r)",
      },
      fontFamily: {
        bebas: ["var(--font-bebas)", "sans-serif"],
      },
      colors: {
        lyrist: "#007AFF",
        venmo: "#008CFF",
        // From The Ground Up series palette. Navy = poster ink (dark /book background, text on gold); gold = CTA fills and every accent on /book.
        page: navy.page,
        surface: navy.surface,
        raised: navy.raised,
        line: navy.line,
        "ftgu-blue": navy.page,
        "ftgu-blue-surface": navy.surface,
        "ftgu-gold": { DEFAULT: "#d4a553", light: "#e0b860" },
        "ftgu-cream": "#f0ede6",
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic": "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
      },
      textUnderlineOffset: {
        3: "3px",
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out",
        "overlay-in": "overlay-in 0.3s ease-out",
        "slide-up-fade": "slide-up-fade 0.3s ease-out",
        "slide-down": "slide-down 0.4s ease-out",
        "adlib-float": "adlib-float 2.4s ease-out forwards",
      },
      keyframes: {
        "overlay-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-up-fade": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-down": {
          "0%": { opacity: "0", transform: "translateY(-16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "adlib-float": {
          "0%": { opacity: "0", transform: "translateY(0) scale(0.8)" },
          "15%": { opacity: "1", transform: "translateY(-10px) scale(1)" },
          "100%": { opacity: "0", transform: "translateY(-120px) scale(1)" },
        },
      },
    },
  },
  plugins: [typography],
} satisfies Config;
