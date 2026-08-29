import { existsSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { createApp } from './app'
import { loadEnv } from './config/env'
import { checkDatabase, openDatabase } from './db/client'
import { migrate } from './db/migrate'

const env = loadEnv()
const db = openDatabase(env.DATABASE_PATH)
migrate(db)
checkDatabase(db)

const api = createApp({ env, db })
const webDistPath = env.WEB_DIST_PATH ? resolve(env.WEB_DIST_PATH) : null

const contentType = (path: string) => {
  if (path.endsWith('.js')) return 'text/javascript; charset=utf-8'
  if (path.endsWith('.css')) return 'text/css; charset=utf-8'
  if (path.endsWith('.svg')) return 'image/svg+xml'
  if (path.endsWith('.json')) return 'application/json; charset=utf-8'
  if (path.endsWith('.png')) return 'image/png'
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg'
  if (path.endsWith('.ico')) return 'image/x-icon'
  return 'text/html; charset=utf-8'
}

const serveWeb = (pathname: string) => {
  if (!webDistPath) return new Response('Not found', { status: 404 })
  const candidate = resolve(webDistPath, pathname.replace(/^\/+/, ''))
  const outsideWebRoot = relative(webDistPath, candidate).startsWith('..')
  const isFile = !outsideWebRoot && existsSync(candidate) && statSync(candidate).isFile()
  const filePath = isFile ? candidate : join(webDistPath, 'index.html')
  return existsSync(filePath)
    ? new Response(Bun.file(filePath), { headers: { 'content-type': contentType(filePath) } })
    : new Response('Not found', { status: 404 })
}

const server = Bun.serve({
  port: env.PORT,
  fetch: async (request) => {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/api/')) return api.handle(request)
    return serveWeb(pathname)
  },
})

console.log(`Budgdt. API listening on http://localhost:${server.port}`)

const shutdown = () => {
  server.stop(true)
  db.close()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
