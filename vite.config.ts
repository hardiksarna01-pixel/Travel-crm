import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { getRequestListener } from '@hono/node-server'

/** Runs the same API as production inside `npm run dev`, on an embedded Postgres stored in .data/. */
function api(): Plugin {
  return {
    name: 'crm-api', apply: 'serve',
    async configureServer(server) {
      const { mkdirSync } = await import('node:fs')
      const dir = process.env.CRM_DATA || '.data/pg'; mkdirSync(dir, { recursive: true })
      const { connectLocal } = await server.ssrLoadModule('/server/db.ts')
      const db = connectLocal(dir)
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        server.ssrLoadModule('/server/app.ts').then((m) => {
          const app = (cached.mod === m ? cached.app : (cached.mod = m, cached.app = m.createApp(() => db)))
          return getRequestListener((r) => app.fetch(r))(req, res)
        }).catch(next)
      })
      const cached: { mod?: unknown; app?: any } = {}
    },
  }
}
export default defineConfig({
  plugins: [react(), tailwind(), api()],
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
})
