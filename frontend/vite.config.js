import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // /api/portal is the login and users backend (api/index.py) when running locally
  server: { port: 5173, proxy: { '/api/portal': 'http://127.0.0.1:8001' } },
  build: { chunkSizeWarningLimit: 4000 }
})
