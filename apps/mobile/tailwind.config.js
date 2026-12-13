/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        agro: {
          forest: '#1b4332',
          emerald: '#047857',
          amber: '#d97706',
        },
      },
    },
  },
  plugins: [],
};
