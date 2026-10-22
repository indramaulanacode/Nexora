/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        nexora: {
          bg: '#0a0b0d',
          card: '#16181c',
          primary: '#00ffcc',
          secondary: '#7000ff',
          accent: '#ff0055',
          text: '#eaecef',
          muted: '#848e9c'
        }
      }
    },
  },
  plugins: [],
}
