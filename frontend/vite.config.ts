import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The backend serves everything under /api (see backend/app/main.py), so the
    // browser only ever talks to one origin, as it will behind Firebase Hosting.
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
