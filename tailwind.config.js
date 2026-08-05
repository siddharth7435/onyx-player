/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        onyx: '#050507',
        midnight: '#0b0f1d',
        panel: '#0a0a10',
        neon: '#00e5ff',
        phunk: '#ff2ed7',
        ember: '#ffb454',
      },
      boxShadow: {
        'glow-neon': '0 0 24px rgba(0,229,255,.35)',
        'glow-phunk': '0 0 24px rgba(255,46,215,.35)',
        'glow-ember': '0 0 24px rgba(255,180,84,.30)',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        eqbar: {
          '0%, 100%': { transform: 'scaleY(0.25)' },
          '35%': { transform: 'scaleY(1)' },
          '70%': { transform: 'scaleY(0.55)' },
        },
        'spin-slow': {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        marquee: 'marquee 14s linear infinite',
        eqbar: 'eqbar 1.1s ease-in-out infinite',
        'spin-slow': 'spin-slow 14s linear infinite',
        'pulse-slow': 'pulse-soft 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
