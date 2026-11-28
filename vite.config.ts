import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Serves the files in /api during `npm run dev`, the same way Vercel runs them
 * in production (one default-exported (req, res) handler per file).
 */
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0] ?? ''
        if (!path.startsWith('/api/')) return next()
        if (!/^\/api\/[a-z/-]+$/.test(path)) return next()
        try {
          const mod = await server.ssrLoadModule(`${path}.ts`)
          await mod.default(req, res)
        } catch (e) {
          next(e)
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Make DATABASE_URL etc. from .env.local available to the API in development.
  const env = loadEnv(mode, process.cwd(), '')
  for (const k of ['DATABASE_URL', 'DATABASE_SSL']) if (env[k] && !process.env[k]) process.env[k] = env[k]

  return {
    plugins: [react(), tailwindcss(), localApi()],
  }
})
