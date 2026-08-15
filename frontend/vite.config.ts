import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the API is proxied so the browser only ever talks to one
    // origin and CORS never enters the picture. In production VITE_API_URL
    // points at the deployed backend instead.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Three.js and the postprocessing stack are large and only the globe needs
    // them. Splitting them out keeps the initial payload for a text-only page
    // like /model small, and lets the browser cache them across deploys.
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
        },
      },
    },
    chunkSizeWarningLimit: 900,
  },
})
