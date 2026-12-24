/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        kingdee: {
          50: '#EEF4FF',
          100: '#D9E6FF',
          200: '#B8D0FF',
          500: '#2563EB',
          600: '#165DFF',
          700: '#0E42D2',
          800: '#0C329E',
          900: '#0F172A',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans SC"', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
