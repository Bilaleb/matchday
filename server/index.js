import http from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as store from './db.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const distDir = join(root, 'dist')
const PORT = Number(process.env.API_PORT || process.env.PORT || 8787)
const HOST = process.env.HOST || '0.0.0.0'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

/* ---------- live updates (SSE) ---------- */
const streams = new Set()

function broadcast() {
  const payload = `data: ${JSON.stringify({ type: 'update', at: Date.now() })}\n\n`
  for (const res of streams) {
    try {
      res.write(payload)
    } catch {
      streams.delete(res)
    }
  }
}

function openStream(req, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  res.write('retry: 3000\n\n')
  res.write(`data: ${JSON.stringify({ type: 'hello' })}\n\n`)
  streams.add(res)
  req.on('close', () => streams.delete(res))
}

setInterval(() => {
  for (const res of streams) {
    try {
      res.write(': ping\n\n')
    } catch {
      streams.delete(res)
    }
  }
}, 25000).unref()

/* ---------- helpers ---------- */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

/* ---------- abuse protection ---------- */
const WRITE_RULES = [
  [/^\/api\/matches\/[\w-]+\/messages$/, 'lobby-message', 12, 10_000],
  [/^\/api\/channels\/[\w-]+\/messages$/, 'channel-message', 12, 10_000],
  [/^\/api\/dms\/[\w-]+\/messages$/, 'dm-message', 12, 10_000],
  [/^\/api\/matches$/, 'create-match', 5, 60_000],
  [/^\/api\/reset$/, 'reset', 3, 60_000],
  [/^\/api\//, 'write', 60, 10_000],
]
const writeHits = new Map()

function rateLimit(playerId, pathname) {
  const [, key, limit, windowMs] = WRITE_RULES.find(([pattern]) => pattern.test(pathname))
  const bucket = `${playerId}:${key}`
  const now = Date.now()
  const recent = (writeHits.get(bucket) || []).filter((at) => now - at < windowMs)
  if (recent.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000))
    const error = new store.HttpError(429, `Slow down — try again in ${retryAfter}s`)
    error.retryAfter = retryAfter
    throw error
  }
  recent.push(now)
  writeHits.set(bucket, recent)
}

setInterval(() => {
  const now = Date.now()
  for (const [bucket, times] of writeHits) {
    if (!times.some((at) => now - at < 60_000)) writeHits.delete(bucket)
  }
}, 60_000).unref()

// Demo resets wipe every lobby, so only the machine running the API may trigger one
// unless the operator opts in with MATCHDAY_ALLOW_RESET=1.
function assertResetAllowed(req) {
  if (process.env.MATCHDAY_ALLOW_RESET === '1') return
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
  const address = forwarded || req.socket.remoteAddress || ''
  if (address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1') return
  throw new store.HttpError(403, 'Resetting demo data is disabled on this deployment')
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 64 * 1024) {
        reject(new store.HttpError(413, 'Request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new store.HttpError(400, 'Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function identity(req, url) {
  const raw = req.headers['x-player-id'] || url.searchParams.get('player') || 'p-youssef'
  const playerId = String(raw)
  if (!store.playerExists(playerId)) {
    throw new store.HttpError(401, 'Unknown player — refresh and pick a valid Matchday profile')
  }
  return playerId
}

/* ---------- routes ---------- */
const routes = [
  [
    'GET',
    /^\/api\/health$/,
    (req, res) => sendJson(res, 200, { ok: true, service: 'matchday-api', time: new Date().toISOString() }),
  ],
  [
    'GET',
    /^\/api\/bootstrap$/,
    (req, res, match, { playerId }) => {
      const state = store.bootstrap(playerId)
      if (!state) throw new store.HttpError(404, 'Player not found')
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches$/,
    (req, res, match, { body, playerId }) => {
      const state = store.createMatch(playerId, body)
      broadcast()
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/join$/,
    (req, res, match, { body, playerId }) => {
      const state = store.joinMatch(playerId, match[1], body.role)
      broadcast()
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/lock$/,
    (req, res, match, { playerId }) => {
      const state = store.lockSpot(playerId, match[1])
      broadcast()
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/poll$/,
    (req, res, match, { body, playerId }) => {
      const state = store.votePoll(playerId, match[1], body.side)
      broadcast()
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/messages$/,
    (req, res, match, { body, playerId }) => {
      const state = store.postLobbyMessage(playerId, match[1], body.text, body.quick)
      broadcast()
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/read$/,
    (req, res, match, { playerId }) => {
      const state = store.markLobbyRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/channels\/([\w-]+)\/messages$/,
    (req, res, match, { body, playerId }) => {
      const state = store.postChannelMessage(playerId, match[1], body.text)
      broadcast()
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/channels\/([\w-]+)\/read$/,
    (req, res, match, { playerId }) => {
      const state = store.markChannelRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/ensure$/,
    (req, res, match, { playerId }) => {
      const state = store.ensureDm(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/messages$/,
    (req, res, match, { body, playerId }) => {
      const state = store.postDmMessage(playerId, match[1], body.text)
      broadcast()
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/read$/,
    (req, res, match, { playerId }) => {
      const state = store.markDmRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/history\/([\w-]+)\/vote$/,
    (req, res, match, { body, playerId }) => {
      const state = store.voteMvp(playerId, match[1], body.candidateId)
      broadcast()
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/notifications\/read$/,
    (req, res, match, { playerId }) => {
      const state = store.markNotificationsRead(playerId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/reset$/,
    (req, res, match, { playerId }) => {
      assertResetAllowed(req)
      store.resetDemo()
      broadcast()
      sendJson(res, 200, { state: store.bootstrap(playerId) })
    },
  ],
]

async function tryStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  if (!existsSync(distDir)) return false

  const relative = pathname === '/' ? '/index.html' : pathname
  let decoded
  try {
    decoded = decodeURIComponent(relative)
  } catch {
    return false
  }
  const resolved = normalize(join(distDir, decoded))
  if (!resolved.startsWith(distDir)) return false

  try {
    const file = await readFile(resolved)
    res.writeHead(200, {
      'content-type': TYPES[extname(resolved)] || 'application/octet-stream',
      'cache-control': decoded.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : file)
    return true
  } catch {
    try {
      const index = await readFile(join(distDir, 'index.html'))
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
      res.end(index)
      return true
    } catch {
      return false
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)

  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': req.headers.origin || '*',
        'access-control-allow-headers': 'content-type, x-player-id',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
      })
      return res.end()
    }

    if (url.pathname === '/api/events' && req.method === 'GET') {
      return openStream(req, res)
    }

    if (url.pathname.startsWith('/api/')) {
      for (const [method, pattern, handler] of routes) {
        const match = url.pathname.match(pattern)
        if (!match || req.method !== method) continue
        const playerId = identity(req, url)
        if (method === 'POST') rateLimit(playerId, url.pathname)
        const body = method === 'POST' ? await readBody(req) : {}
        return handler(req, res, match, { body, playerId, url })
      }
      return sendJson(res, 404, { error: 'API route not found' })
    }

    if (await tryStatic(req, res, url.pathname)) return
    sendJson(res, 404, { error: 'Not found' })
  } catch (error) {
    const status = error instanceof store.HttpError ? error.status : 500
    if (status >= 500) console.error('[matchday] request failed:', error)
    if (!res.headersSent) {
      if (error.retryAfter) res.setHeader('retry-after', String(error.retryAfter))
      sendJson(res, status, {
        error: error.message || 'Server error',
        ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
      })
    } else res.end()
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[matchday] API listening on http://${HOST}:${PORT}`)
  console.log(`[matchday] static build ${existsSync(distDir) ? 'served from dist/' : 'not built yet (dev uses Vite)'}`)
})

function shutdown() {
  for (const res of streams) {
    try {
      res.end()
    } catch {
      /* ignore */
    }
  }
  server.close(() => {
    store.db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
