import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // The PDF viewer and its 1.3 MB worker load on demand from the Library;
        // don't make every visitor download them when the service worker installs.
        globIgnores: ['**/pdf.worker*', '**/PdfViewer*'],
      },
      manifest: {
        name: 'PrepArena',
        short_name: 'PrepArena',
        description: 'Competitive coding practice and battles',
        theme_color: '#0f0f0f',
        background_color: '#0f0f0f',
        display: 'standalone',
        start_url: 'https://prep-arena.animishchopade.in/dashboard',
        scope: 'https://prep-arena.animishchopade.in/',
        icons: [
          {
            src: '/assets/PrepArena_favicon.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/assets/PrepArena_favicon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
})
