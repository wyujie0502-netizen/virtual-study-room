/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F6F3EC',
        cream: '#FBF9F4',
        ink: {
          50: '#F7F6F2',
          100: '#EFECE4',
          200: '#DED9CD',
          300: '#C5BEB0',
          400: '#9E9789',
          500: '#7B7568',
          600: '#5F5A50',
          700: '#46423B',
          800: '#2F2D28',
          900: '#1D1C19',
        },
        brand: {
          50: '#F1F7F4',
          100: '#E0EFE8',
          200: '#C3DFD2',
          300: '#98C7B4',
          400: '#67A990',
          500: '#438C73',
          600: '#2F725D',
          700: '#265C4B',
          800: '#1F4A3D',
          900: '#193C33',
        },
        primary: {
          50: '#F1F7F4',
          100: '#E0EFE8',
          200: '#C3DFD2',
          300: '#98C7B4',
          400: '#67A990',
          500: '#438C73',
          600: '#2F725D',
          700: '#265C4B',
          800: '#1F4A3D',
          900: '#193C33',
        },
        focus: {
          light: '#FDF1DC',
          DEFAULT: '#D98B2B',
          dark: '#8F5414',
        },
        rest: {
          light: '#E3F3EC',
          DEFAULT: '#3F8F73',
          dark: '#1F4A3D',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'PingFang SC',
          'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(29, 28, 25, 0.04), 0 8px 24px -12px rgba(29, 28, 25, 0.16)',
        lift: '0 2px 4px rgba(29, 28, 25, 0.04), 0 18px 40px -18px rgba(29, 28, 25, 0.22)',
        ring: '0 0 0 4px rgba(67, 140, 115, 0.16)',
      },
      animation: {
        'fade-in': 'fadeIn 0.35s ease-out both',
        'scale-in': 'scaleIn 0.2s ease-out both',
        'slide-up': 'slideUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        shimmer: 'shimmer 1.6s linear infinite',
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        scaleIn: {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          from: { backgroundPosition: '200% 0' },
          to: { backgroundPosition: '-200% 0' },
        },
      },
    },
  },
  plugins: [],
};