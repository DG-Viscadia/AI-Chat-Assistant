// ✅ Tailwind v3 config
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}", // scan src folder for Tailwind classes
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};