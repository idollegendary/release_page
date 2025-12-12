module.exports = {
  content: ["./index.html", "./src/**/*.{js,ts}", "./**/*.html"],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        accent: '#0ea5e9'
      }
    }
  },
  plugins: [require('@tailwindcss/typography')]
}
