/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./public/**/*.html",
    "./public/assets/js/**/*.js",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#09090b",
          900: "#0a0a0a",
          850: "#0d0d10",
          800: "#0f0f10",
          700: "#16161a",
          600: "#1f1f24",
          500: "#2a2a31",
        },
        bone: {
          50: "#f7f7f5",
          100: "#e9e9e5",
          200: "#c9c9c2",
          300: "#9b9b95",
        },
        accent: {
          DEFAULT: "#c8b377",
          soft: "#d8c89a",
          deep: "#a08e5c",
        },
      },
      fontFamily: {
        sans: ['Pretendard', 'system-ui', 'sans-serif'],
        display: ['Pretendard', 'system-ui', 'sans-serif'],
      },
      letterSpacing: {
        tightest: "-0.04em",
      },
      keyframes: {
        "fade-up": {
          "0%":   { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%":   { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.7s cubic-bezier(0.16, 1, 0.3, 1) both",
        shimmer:   "shimmer 2.4s linear infinite",
      },
    },
  },
  plugins: [],
};
