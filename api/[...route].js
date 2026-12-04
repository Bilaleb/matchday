/**
 * Vercel edge for the matchday API.
 *
 * The API itself is Node + SQLite, so it must run on a host with a
 * persistent disk (Render, Railway, Fly, a VPS…). This function forwards
 * every /api/* request there, keeping the browser on the Vercel origin so
 * cookies and the Google OAuth callback work on the public domain.
 *
 * Set API_ORIGIN in the Vercel project settings, e.g.
 *   https://matchday-api.onrender.com
 */

const API_ORIGIN = (process.env.API_ORIGIN || '').replace(/\/$/, '')

// Hop-by-hop headers and headers we rewrite ourselves.
const DROP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'proxy-connection',
  'content-length',
])

const DROP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding',
  'content-length',
])

export const config = { api: { bodyParser: false } }

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

export default async function handler(req, res) {
  if (!API_ORIGIN) {
    sendJson(res, 503, {
      error: 'The API host is not configured. Set API_ORIGIN in the Vercel project settings.',
    })
    return
  }

  const chunks = []
  for await (const chunk of req) chunks.push(chunk)

  const headers = {}
  for (const [name, value] of Object.entries(req.headers)) {
    if (DROP_REQUEST_HEADERS.has(name) || value === undefined) continue
    headers[name] = Array.isArray(value) ? value.join(', ') : value
  }
  // The backend builds its public Google callback and secure cookies from these.
  headers['x-forwarded-host'] = req.headers.host || ''
  headers['x-forwarded-proto'] = 'https'

  let upstream
  try {
    upstream = await fetch(API_ORIGIN + req.url, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
      redirect: 'manual',
    })
  } catch (failure) {
    console.error('[vercel-proxy] upstream request failed:', failure)
    sendJson(res, 502, { error: 'The API host is unreachable. Try again in a moment.' })
    return
  }

  res.statusCode = upstream.status
  for (const [name, value] of upstream.headers) {
    if (!DROP_RESPONSE_HEADERS.has(name) && name !== 'set-cookie') res.setHeader(name, value)
  }

  const setCookies =
    typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : [upstream.headers.get('set-cookie')].filter(Boolean)
  if (setCookies.length) res.setHeader('set-cookie', setCookies)

  res.end(Buffer.from(await upstream.arrayBuffer()))
}
