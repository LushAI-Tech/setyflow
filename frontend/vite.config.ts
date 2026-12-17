import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // The NestJS backend. `/api/*` is proxied there so the browser sees one
  // origin and the HttpOnly session cookie needs no CORS setup.
  const apiProxy = {
    '/api': {
      target: env.API_PROXY_TARGET ?? 'http://localhost:3020',
      // Send the target's own Host header: the remote server picks the app by hostname.
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
  }

  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: apiProxy },
    preview: { proxy: apiProxy },
  }
})
