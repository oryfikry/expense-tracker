/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#fbfbf8',
        ink: '#171717',
        muted: '#737373',
        line: '#e8e8e4',
        panel: '#f3f3ef',
        lime: '#c8ff00',
        limeDark: '#a7d900',
        lavender: '#eee9ff',
        lilac: '#d8ccff',
      },
      boxShadow: {
        soft: '0 10px 30px rgba(20, 20, 20, 0.06)',
        float: '0 -8px 32px rgba(20, 20, 20, 0.08)',
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.5rem',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
