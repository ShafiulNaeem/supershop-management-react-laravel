import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

// Settings come from .env (see .env.example). In development /api and /storage are forwarded
// to the Laravel server, so the browser stays on one origin and no CORS setup is needed.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // index.html uses %VITE_APP_NAME%; give it a value even without a .env file.
  process.env.VITE_APP_NAME ||= env.VITE_APP_NAME || 'Super Shop'
  const backend = process.env.VITE_DEV_BACKEND || env.VITE_DEV_BACKEND || 'http://127.0.0.1:8000'

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      proxy: {
        '/api': backend,
        '/storage': backend,
      },
    },
  }
})
