import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as store from './db.js'
import * as push from './push.js'
import * as auth from './auth.js'
import * as features from './features.js'

try {
  process.loadEnvFile?.()
} catch {
  /* no .env file — environment variables come from the host */
}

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

function redirect(res, location, headers = {}) {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...headers })
  res.end()
}

function readCookies(req) {
  const jar = {}
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=')
    if (at < 1) continue
    try {
      jar[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim())
    } catch {
      /* ignore malformed cookies */
    }
  }
  return jar
}

function bearerToken(req) {
  const header = String(req.headers.authorization || '')
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null
}

function sessionToken(req) {
  return bearerToken(req) || readCookies(req)[auth.SESSION_COOKIE] || null
}

function isHttps(req) {
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
}

function appendCookie(res, cookieStr) {
  const existing = res.getHeader('set-cookie')
  if (!existing) res.setHeader('set-cookie', cookieStr)
  else if (Array.isArray(existing)) res.setHeader('set-cookie', [...existing, cookieStr])
  else res.setHeader('set-cookie', [existing, cookieStr])
}

function setSessionCookie(req, res, token) {
  const parts = [
    `${auth.SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000',
  ]
  if (isHttps(req)) parts.push('Secure')
  appendCookie(res, parts.join('; '))
}

function clearSessionCookie(res) {
  appendCookie(res, `${auth.SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
}

function clientAddress(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
  return forwarded || req.socket.remoteAddress || 'unknown'
}

/* ---------- abuse protection ---------- */
const WRITE_RULES = [
  [/^\/api\/matches\/[\w-]+\/messages$/, 'lobby-message', 12, 10_000],
  [/^\/api\/channels\/[\w-]+\/messages$/, 'channel-message', 12, 10_000],
  [/^\/api\/dms\/[\w-]+\/messages$/, 'dm-message', 12, 10_000],
  [/^\/api\/matches$/, 'create-match', 5, 60_000],
  [/^\/api\/auth\/login$/, 'login', 10, 60_000],
  [/^\/api\/auth\/signup$/, 'signup', 5, 60_000],
  [/^\/api\/auth\/signup\/verify$/, 'signup-verify', 10, 60_000],
  [/^\/api\/auth\/password$/, 'password', 5, 60_000],
  [/^\/api\/auth\/password\/forgot$/, 'password-forgot', 5, 60_000],
  [/^\/api\/auth\/password\/reset$/, 'password-reset', 10, 60_000],
  [/^\/api\/auth\/email$/, 'email-change', 5, 60_000],
  [/^\/api\/auth\/email\/verify$/, 'email-change-verify', 10, 60_000],
  [/^\/api\//, 'write', 60, 10_000],
]
const writeHits = new Map()

function rateLimit(key, pathname) {
  const [, rule, limit, windowMs] = WRITE_RULES.find(([pattern]) => pattern.test(pathname))
  const bucket = `${key}:${rule}`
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

async function currentPlayer(req) {
  const playerId = await auth.sessionPlayer(sessionToken(req))
  if (!playerId) throw new store.HttpError(401, 'Sign in to continue')
  return playerId
}

/* ---------- Google OAuth ---------- */
const OAUTH_STATE_COOKIE = 'matchday_oauth_state'

function isPrivateAddress(host) {
  const name = host.replace(/^\[/, '').split(/[\]:]/)[0]
  return (
    name === '0.0.0.0' ||
    /^10\./.test(name) ||
    /^192\.168\./.test(name) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(name) ||
    /^169\.254\./.test(name)
  )
}

function googleRedirectUri(req) {
  const configured = process.env.GOOGLE_REDIRECT_URI
  if (configured) {
    // Tolerate an accidentally pasted duplicate such as
    // "https://host/cb(https://host/cb)" by extracting the first clean URL.
    const match = String(configured).match(/https?:\/\/[^\s()]+/i)
    const clean = match ? match[0].replace(/\/+$/, '') : String(configured).trim()
    if (clean && clean !== configured.trim()) {
      console.warn('[matchday] sanitized GOOGLE_REDIRECT_URI from', configured, 'to', clean)
    }
    return clean
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim()
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:8787')
  // Google refuses private-IP callbacks, and a proxied dev host often resolves
  // to one. Fail with an actionable message instead of sending Google junk.
  if (isPrivateAddress(host)) {
    throw new store.HttpError(
      503,
      'Google sign-in needs its public callback URL. Set GOOGLE_REDIRECT_URI to https://<public-origin>/api/auth/google/callback.',
    )
  }
  return `${proto}://${host}/api/auth/google/callback`
}

async function startGoogleSignIn(req, res) {
  if (!await auth.googleEnabled()) {
    throw new store.HttpError(
      503,
      'Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server.',
    )
  }
  const redirectUri = googleRedirectUri(req)
  const state = randomBytes(16).toString('hex')
  // State is kept in a short-lived HttpOnly cookie instead of server memory so
  // it survives serverless cold starts / multiple instances.
  const cookieParts = [
    `${OAUTH_STATE_COOKIE}=${state}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=600',
  ]
  if (isHttps(req)) cookieParts.push('Secure')
  res.setHeader('set-cookie', cookieParts.join('; '))
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  })
  redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
}

async function finishGoogleSignIn(req, res, url) {
  const error = url.searchParams.get('error')
  const state = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  const cookies = readCookies(req)
  const storedState = cookies[OAUTH_STATE_COOKIE]
  // Clear the state cookie regardless of outcome.
  appendCookie(res, `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`)

  if (error || !code || !state || !storedState || storedState !== state) {
    return redirect(res, '/?authError=google')
  }

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: googleRedirectUri(req),
        grant_type: 'authorization_code',
      }).toString(),
    })
    if (!tokenResponse.ok) {
      let detail = ''
      try {
        const errBody = await tokenResponse.json()
        detail = errBody?.error_description || errBody?.error || ''
      } catch {
        /* ignore */
      }
      throw new Error(`token exchange failed (${tokenResponse.status})${detail ? ': ' + detail : ''}`)
    }
    const tokens = await tokenResponse.json()

    const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    })
    if (!profileResponse.ok) throw new Error(`profile lookup failed (${profileResponse.status})`)
    const profile = await profileResponse.json()

    const session = await auth.loginWithGoogle({
      googleId: profile.sub,
      email: profile.email,
      name: profile.name,
    })
    setSessionCookie(req, res, session.token)
    return redirect(res, '/')
  } catch (failure) {
    console.error('[matchday] Google sign-in failed:', failure)
    return redirect(res, '/?authError=google_failed')
  }
}

/* ---------- live updates ---------- */
const eventClients = new Set()

function broadcastUpdate() {
  for (const client of [...eventClients]) {
    try {
      client.write('event: update\ndata: 1\n\n')
    } catch {
      eventClients.delete(client)
    }
  }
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
    /^\/api\/captcha\/site-key$/,
    async (req, res) => {
      sendJson(res, 200, { siteKey: auth.hcaptchaSiteKey() })
    },
  ],
  [
    'GET',
    /^\/api\/auth\/me$/,
    async (req, res) => {
      const playerId = await auth.sessionPlayer(sessionToken(req))
      const state = playerId ? await store.bootstrap(playerId) : null
      sendJson(res, 200, { me: state?.me || null, googleEnabled: await auth.googleEnabled() })
    },
  ],
  [
    'POST',
    /^\/api\/auth\/signup$/,
    async (req, res, match, { body }) => {
      const pending = await auth.startSignup(body)
      sendJson(res, 200, pending)
    },
  ],
  [
    'POST',
    /^\/api\/auth\/signup\/verify$/,
    async (req, res, match, { body }) => {
      const session = await auth.verifySignup(body)
      setSessionCookie(req, res, session.token)
      const state = await store.bootstrap(session.playerId)
      sendJson(res, 201, { me: state?.me || null })
    },
  ],
  [
    'POST',
    /^\/api\/auth\/password\/forgot$/,
    async (req, res, match, { body }) => {
      sendJson(res, 200, await auth.startPasswordReset(body))
    },
  ],
  [
    'POST',
    /^\/api\/auth\/password\/reset$/,
    async (req, res, match, { body }) => {
      sendJson(res, 200, await auth.resetPassword(body))
    },
  ],
  [
    'POST',
    /^\/api\/auth\/login$/,
    async (req, res, match, { body }) => {
      const session = await auth.login(body)
      setSessionCookie(req, res, session.token)
      const state = await store.bootstrap(session.playerId)
      sendJson(res, 200, { me: state?.me || null })
    },
  ],
  [
    'POST',
    /^\/api\/auth\/logout$/,
    async (req, res) => {
      await auth.destroySession(sessionToken(req))
      clearSessionCookie(res)
      sendJson(res, 200, { ok: true })
    },
  ],
  [
    'POST',
    /^\/api\/auth\/password$/,
    async (req, res, match, { body, playerId }) => {
      await auth.changePassword(playerId, body, sessionToken(req))
      sendJson(res, 200, { state: await store.bootstrap(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/auth\/email$/,
    async (req, res, match, { body, playerId }) => {
      sendJson(res, 200, await auth.startEmailChange(playerId, body))
    },
  ],
  [
    'POST',
    /^\/api\/auth\/email\/verify$/,
    async (req, res, match, { body, playerId }) => {
      const result = await auth.confirmEmailChange(playerId, body)
      sendJson(res, 200, { ...result, state: await store.bootstrap(playerId) })
    },
  ],
  ['GET', /^\/api\/auth\/google$/, async (req, res) => startGoogleSignIn(req, res)],
  [
    'GET',
    /^\/api\/auth\/google\/callback$/,
    async (req, res, match, { url }) => finishGoogleSignIn(req, res, url),
  ],
  [
    'PATCH',
    /^\/api\/profile$/,
    async (req, res, match, { body, playerId }) => {
      await auth.updateProfile(playerId, body)
      sendJson(res, 200, { state: await store.bootstrap(playerId) })
    },
  ],
  [
    'GET',
    /^\/api\/players\/([\w-]+)\/avatar$/,
    async (req, res, match) => {
      const dataUrl = await store.getPlayerAvatar(match[1])
      const parsed = dataUrl && /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl)
      if (!parsed) throw new store.HttpError(404, 'No profile photo')
      const image = Buffer.from(parsed[2], 'base64')
      res.writeHead(200, {
        'content-type': parsed[1],
        'content-length': image.length,
        'cache-control': 'private, max-age=31536000, immutable',
        etag: `"${match[1]}-${image.length}"`,
      })
      res.end(image)
    },
  ],
  [
    'POST',
    /^\/api\/auth\/delete$/,
    async (req, res, match, { playerId }) => {
      await store.deleteAccount(playerId)
      await auth.destroySession(sessionToken(req))
      sendJson(res, 200, { ok: true })
    },
  ],
  [
    'GET',
    /^\/api\/bootstrap$/,
    async (req, res, match, { playerId }) => {
      const state = await store.bootstrap(playerId)
      if (!state) throw new store.HttpError(404, 'Player not found')
      // Clients poll bootstrap, so this is the most reliable place to drive the
      // scheduled reminders/digest on hosts without a long-running process.
      await features.maybeRunAutomation()
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.createMatch(playerId, body)
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/join$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.joinMatch(playerId, match[1], body.role)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/edit$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.updateMatch(playerId, match[1], body)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/delete$/,
    async (req, res, match, { playerId }) => {
      const state = await store.deleteMatch(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/guest$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.addGuestSpot(playerId, match[1], body)
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/lock$/,
    async (req, res, match, { playerId }) => {
      const state = await store.lockSpot(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/poll$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.votePoll(playerId, match[1], body.side)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/messages$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.postLobbyMessage(playerId, match[1], body.text, body.quick)
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/read$/,
    async (req, res, match, { playerId }) => {
      const state = await store.markLobbyRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/channels\/([\w-]+)\/messages$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.postChannelMessage(playerId, match[1], body.text)
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/channels\/([\w-]+)\/read$/,
    async (req, res, match, { playerId }) => {
      const state = await store.markChannelRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/ensure$/,
    async (req, res, match, { playerId }) => {
      const state = await store.ensureDm(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/messages$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.postDmMessage(playerId, match[1], body.text)
      sendJson(res, 201, { state })
    },
  ],
  [
    'POST',
    /^\/api\/dms\/([\w-]+)\/read$/,
    async (req, res, match, { playerId }) => {
      const state = await store.markDmRead(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/history\/([\w-]+)\/vote$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.voteMvp(playerId, match[1], body.candidateId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/notifications\/read$/,
    async (req, res, match, { playerId }) => {
      const state = await store.markNotificationsRead(playerId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/waitlist$/,
    async (req, res, match, { playerId }) => {
      const state = await store.joinWaitlist(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/leave$/,
    async (req, res, match, { playerId }) => {
      const state = await store.leaveMatch(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/no-show$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.markNoShow(playerId, match[1], body?.playerId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/players\/([\w-]+)\/report$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.reportPlayer(playerId, match[1], body?.reason)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/feedback$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.submitFeedback(playerId, match[1], body?.toPlayerId, body?.rating, body?.comment, body?.categories)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/teams$/,
    async (req, res, match, { body, playerId }) => {
      const result = await store.createTeam(playerId, body?.name, body?.memberIds)
      sendJson(res, 201, { teams: result })
    },
  ],
  [
    'GET',
    /^\/api\/teams$/,
    async (req, res, match, { playerId }) => {
      const teams = await store.listTeams(playerId)
      sendJson(res, 200, { teams })
    },
  ],
  [
    'POST',
    /^\/api\/teams\/([\w-]+)\/invite-match$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.inviteTeamToMatch(playerId, match[1], body?.matchId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/venues$/,
    async (req, res, match, { url }) => {
      const city = url.searchParams.get('city')
      const venues = await store.listVenues(city)
      sendJson(res, 200, { venues })
    },
  ],
  [
    'POST',
    /^\/api\/venues$/,
    async (req, res, match, { body, playerId }) => {
      const venues = await store.createVenue(playerId, body)
      sendJson(res, 201, { venues })
    },
  ],
  [
    'GET',
    /^\/api\/venues\/([\w-]+)$/,
    async (req, res, match) => {
      const venue = await store.getVenue(match[1])
      sendJson(res, 200, { venue })
    },
  ],
  [
    'PATCH',
    /^\/api\/venues\/([\w-]+)$/,
    async (req, res, match, { body, playerId }) => {
      const venue = await store.updateVenue(playerId, match[1], body)
      sendJson(res, 200, { venue })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/check-in$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.hostCheckIn(playerId, match[1], body?.playerId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/confirm-attendance$/,
    async (req, res, match, { playerId }) => {
      const state = await store.confirmAttendance(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/dispute-attendance$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.disputeAttendance(playerId, match[1], body?.reason)
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/matches\/([\w-]+)\/attendance$/,
    async (req, res, match) => {
      const attendance = await store.getAttendance(match[1])
      sendJson(res, 200, { attendance })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/no-show-verified$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.markNoShowVerified(playerId, match[1], body?.playerId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/players\/([\w-]+)\/block$/,
    async (req, res, match, { playerId }) => {
      const state = await store.blockPlayer(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/players\/([\w-]+)\/unblock$/,
    async (req, res, match, { playerId }) => {
      const state = await store.unblockPlayer(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/blocks$/,
    async (req, res, match, { playerId }) => {
      const blocked = await store.listBlocks(playerId)
      sendJson(res, 200, { blocked })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/messages\/([\w-]+)\/delete$/,
    async (req, res, match, { playerId }) => {
      const state = await store.deleteLobbyMessage(playerId, match[1], match[2])
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/push\/public-key$/,
    async (req, res) => {
      sendJson(res, 200, { publicKey: push.publicKey() })
    },
  ],
  [
    'POST',
    /^\/api\/push\/subscribe$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.savePushSubscription(playerId, body?.subscription)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/push\/unsubscribe$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.removePushSubscription(playerId, body?.endpoint)
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/users\/search$/,
    async (req, res, match, { playerId, url }) => {
      const q = url.searchParams.get('q') || ''
      const users = await store.searchUsers(playerId, q)
      sendJson(res, 200, { users })
    },
  ],
  [
    'POST',
    /^\/api\/invites$/,
    async (req, res, match, { body, playerId }) => {
      const state = await store.sendInvite(playerId, body?.toId)
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/invites\/([\w-]+)\/accept$/,
    async (req, res, match, { playerId }) => {
      const state = await store.acceptInvite(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'POST',
    /^\/api\/invites\/([\w-]+)\/decline$/,
    async (req, res, match, { playerId }) => {
      const state = await store.declineInvite(playerId, match[1])
      sendJson(res, 200, { state })
    },
  ],
  [
    'GET',
    /^\/api\/extras$/,
    async (req, res, match, { playerId }) => {
      const extras = await features.getExtras(playerId)
      await features.maybeRunAutomation()
      sendJson(res, 200, { extras })
    },
  ],
  [
    'GET',
    /^\/api\/cron\/automation$/,
    async (req, res, match, { url }) => {
      const secret = process.env.CRON_SECRET
      if (!secret) {
        throw new store.HttpError(503, 'Set CRON_SECRET before using the automation cron endpoint')
      }
      const provided =
        String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim() ||
        url.searchParams.get('secret')
      if (provided !== secret) throw new store.HttpError(401, 'Invalid cron secret')
      await features.runAutomation()
      sendJson(res, 200, { ok: true, ranAt: new Date().toISOString() })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/sub-request$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.requestSub(playerId, match[1], body)
      sendJson(res, 201, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/subs\/([\w-]+)\/claim$/,
    async (req, res, match, { playerId }) => {
      const result = await features.claimSub(playerId, match[1])
      sendJson(res, 200, { ...result, state: await store.bootstrap(playerId), extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/subs\/([\w-]+)\/cancel$/,
    async (req, res, match, { playerId }) => {
      const result = await features.cancelSub(playerId, match[1])
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/balance$/,
    async (req, res, match, { playerId }) => {
      const balance = await features.balanceTeams(playerId, match[1])
      sendJson(res, 200, { balance, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/result$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.submitResult(playerId, match[1], body)
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/matches\/([\w-]+)\/result\/confirm$/,
    async (req, res, match, { playerId }) => {
      const result = await features.confirmResult(playerId, match[1])
      sendJson(res, 200, { ...result, state: await store.bootstrap(playerId), extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/teams\/([\w-]+)\/availability$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.createAvailabilityPoll(playerId, match[1], body?.weekStart)
      sendJson(res, 201, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/availability\/([\w-]+)\/vote$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.voteAvailability(playerId, match[1], body?.answer)
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/availability\/([\w-]+)\/match$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.createMatchFromPoll(playerId, match[1], body)
      sendJson(res, 201, { ...result, state: await store.bootstrap(playerId), extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/notification-prefs$/,
    async (req, res, match, { body, playerId }) => {
      await features.saveNotificationPrefs(playerId, body)
      sendJson(res, 200, { extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/venues\/([\w-]+)\/bookings$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.requestVenueBooking(playerId, match[1], body)
      sendJson(res, 201, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/venue-bookings\/([\w-]+)\/decide$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.decideVenueBooking(playerId, match[1], body?.status)
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/moderation\/reports\/([\w-]+)\/resolve$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.resolveReport(playerId, match[1], body)
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/appeals$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.submitAppeal(playerId, body?.text)
      sendJson(res, 201, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'POST',
    /^\/api\/moderation\/appeals\/([\w-]+)\/resolve$/,
    async (req, res, match, { body, playerId }) => {
      const result = await features.resolveAppeal(playerId, match[1], Boolean(body?.granted))
      sendJson(res, 200, { ...result, extras: await features.getExtras(playerId) })
    },
  ],
  [
    'GET',
    /^\/api\/events$/,
    async (req, res) => {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      })
      res.write('retry: 5000\n\n')
      eventClients.add(res)
      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n')
        } catch {
          clearInterval(heartbeat)
          eventClients.delete(res)
        }
      }, 25000)
      req.on('close', () => {
        clearInterval(heartbeat)
        eventClients.delete(res)
      })
    },
  ],
]

const BODY_METHODS = new Set(['POST', 'PATCH'])

// Auth routes that must work without an existing session.
const PUBLIC_AUTH =
  /^\/api\/auth\/(me|signup|signup\/verify|login|logout|google|google\/callback|password\/forgot|password\/reset)$/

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

push.initPush()
globalThis.matchdayNotifyPlayers = push.notifyPlayers

// Scheduled work: reminders, post-match prompts and the daily digest. It is
// idempotent, so a restart or a cold start never double-notifies anyone.
if (!process.env.VERCEL) {
  setInterval(() => {
    features.maybeRunAutomation().catch((error) => console.error('[matchday] automation failed:', error))
  }, 60_000).unref()
  features.maybeRunAutomation().catch(() => {})
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)

  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': req.headers.origin || '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
      })
      return res.end()
    }

    if (url.pathname.startsWith('/api/')) {
      for (const [method, pattern, handler] of routes) {
        const match = url.pathname.match(pattern)
        if (!match || req.method !== method) continue
        const isPublic =
          url.pathname === '/api/health' ||
          url.pathname === '/api/captcha/site-key' ||
          url.pathname === '/api/cron/automation' ||
          PUBLIC_AUTH.test(url.pathname)
        const playerId = isPublic ? null : await currentPlayer(req)
        if (BODY_METHODS.has(method) && playerId) await features.assertNotRestricted(playerId, url.pathname)
        if (BODY_METHODS.has(method)) rateLimit(playerId || `ip:${clientAddress(req)}`, url.pathname)
        const body = BODY_METHODS.has(method) ? await readBody(req) : {}
        const result = await handler(req, res, match, { body, playerId, url })
        if (BODY_METHODS.has(method) && url.pathname !== '/api/events') broadcastUpdate()
        return result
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
}

// On Vercel the platform invokes handleRequest for every request, so no socket
// is opened. Locally (npm start / npm run server) we still listen ourselves.
if (!process.env.VERCEL) {
  const server = http.createServer(handleRequest)

  server.listen(PORT, HOST, () => {
    console.log(`[matchday] API listening on http://${HOST}:${PORT}`)
    if (auth.googleEnabled()) {
      if (process.env.GOOGLE_CLIENT_SECRET === process.env.GOOGLE_CLIENT_ID) {
        console.warn('[matchday] WARNING: GOOGLE_CLIENT_SECRET equals GOOGLE_CLIENT_ID; Google token exchange will fail. Set the real client secret from Google Cloud Console.')
      }
      const redirect = process.env.GOOGLE_REDIRECT_URI
      if (redirect && redirect !== redirect.match(/https?:\/\/[^\s()]+/i)?.[0]) {
        console.warn('[matchday] WARNING: GOOGLE_REDIRECT_URI looked malformed and was sanitized.')
      }
    }
    console.log(`[matchday] Google sign-in ${auth.googleEnabled() ? 'enabled' : 'not configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)'}`)
    console.log(`[matchday] static build ${existsSync(distDir) ? 'served from dist/' : 'not built yet (dev uses Vite)'}`)
  })

  const shutdown = () => {
    server.close(async () => {
      await store.closeDb?.()
      process.exit(0)
    })
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

export default handleRequest
export { handleRequest }
