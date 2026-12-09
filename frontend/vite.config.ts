import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'ANCHORKB_API_PROXY_TARGET')
  const target = new URL(env.ANCHORKB_API_PROXY_TARGET || 'http://127.0.0.1:8000')
  if (
    target.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
    target.username || target.password || target.pathname !== '/' || target.search || target.hash
  ) {
    throw new Error('ANCHORKB_API_PROXY_TARGET must be a loopback HTTP origin')
  }
  const proxy = { '/api/': { target: target.origin } }
  return {
    plugins: [react(), tailwindcss()],
    server: { host: 'localhost', port: 5173, strictPort: true, proxy },
    preview: { host: 'localhost', port: 4173, strictPort: true, proxy },
    test: { maxWorkers: 1, exclude: [...configDefaults.exclude, 'e2e/**'] },
  }
})
