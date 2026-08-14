import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      // Все запросы на /sh-api/* проксируются на Sentinel Hub
      // Это решает проблему CORS и скрывает credentials в dev-режиме
      '/sh-api': {
        target: 'https://services.sentinel-hub.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/sh-api/, ''),
      },
      // Бэкенд AgroCom: same-origin для dev, чтобы __Host- refresh-cookie работал.
      // В проде SPA отдаёт Caddy на том же домене, что и /api — прокси не нужен.
      '/api': {
        target: 'https://46-225-218-182.sslip.io',
        changeOrigin: true,
        secure: true,
      },
    },
  },
})
