import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    // The solver shares Vite's import helper with the page, but its worker cannot load the page entry.
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'vite-preload', test: /vite\/preload-helper\.js$/ }],
        },
      },
    },
  },
})
