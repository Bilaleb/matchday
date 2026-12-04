import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Extra hostnames allowed to load the dev/preview server (comma separated).
// The cloud preview hostname changes per session, so it is supplied at runtime.
const allowedHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS || '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

const apiProxy = {
  '/api': {
    target: process.env.MATCHDAY_API || 'http://127.0.0.1:8787',
    changeOrigin: false,
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: false,
    allowedHosts,
    proxy: apiProxy,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts,
    proxy: apiProxy,
  },
})
