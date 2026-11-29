import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#07080c', 900: '#0b0d13', 850: '#10131b', 800: '#161a24', 700: '#1f2431', 600: '#2b3243', 500: '#3b4459' },
        fog: { 100: '#eef1f7', 300: '#b9c0d0', 400: '#8d96ab', 500: '#667088' },
        signal: { DEFAULT: '#7c6cff', soft: '#a99fff', deep: '#4b3fd6' },
        free: '#3ee6b0',
        booked: '#ff5d73',
        held: '#ffb84d',
        mine: '#7c6cff',
        squad: '#38bdf8',
      },
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(124,108,255,.35), 0 8px 40px -8px rgba(124,108,255,.45)',
        card: '0 1px 0 rgba(255,255,255,.04) inset, 0 12px 32px -12px rgba(0,0,0,.6)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pulseRing: { '0%': { transform: 'scale(.8)', opacity: '.8' }, '100%': { transform: 'scale(2.2)', opacity: '0' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s infinite',
        pulseRing: 'pulseRing 1.8s cubic-bezier(.2,.6,.3,1) infinite',
        floaty: 'floaty 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
export default config;
