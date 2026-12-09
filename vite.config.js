import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // The PHP files in public/api only run on the cPanel host, so in local
    // development send /api requests to the live site (codes, emails, Meet).
    proxy: {
      '/api': {
        target: 'https://peerup.mk',
        changeOrigin: true,
        secure: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
})
