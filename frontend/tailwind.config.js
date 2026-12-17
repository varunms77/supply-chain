/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef2f9',
          100: '#d7e0f2',
          200: '#b0c2e5',
          300: '#829ed5',
          400: '#5579c2',
          500: '#3559a6',
          600: '#264385',
          700: '#1d346b',
          800: '#13244b',
          900: '#0b1633',
          950: '#060d20',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
