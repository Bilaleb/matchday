import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { HttpError, playerExists, run, get } from './db.js'

export const SESSION_COOKIE = 'matchday_session'
const SESSION_DAYS = 30
const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']
const FEET = ['Right', 'Left', 'Both']

const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex')
const nowIso = () => new Date().toISOString()

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(String(password), salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split(':')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const candidate = scryptSync(String(password), salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function googleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

export async function createSession(playerId) {
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString()
  await run('INSERT INTO sessions (token_hash, player_id, created_at, expires_at) VALUES (?, ?, ?, ?)', hashToken(token),
    playerId,
    nowIso(),
    expiresAt,)
  return { token, playerId, expiresAt }
}

export async function sessionPlayer(token) {
  if (!token) return null
  const row = await get('SELECT player_id, expires_at FROM sessions WHERE token_hash = ?', hashToken(token),)
  if (!row) return null
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token))
    return null
  }
  return playerExists(row.player_id) ? row.player_id : null
}

export async function destroySession(token) {
  if (token) await run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token))
}

function cleanUsername(value) {
  const handle = String(value || '').trim().toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
    throw new HttpError(
      400,
      'Username must be 3–20 characters using letters, numbers or underscore',
    )
  }
  return handle
}

function cleanPassword(value) {
  const password = String(value || '')
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  if (password.length > 200) throw new HttpError(400, 'Password must be 200 characters or fewer')
  return password
}

async function insertPlayer({ id, name, username, passwordHash, email, googleId }) {
  await run(
    `INSERT INTO players
      (id, name, position, foot, matches_played, mvps, reliability, neighborhood, since, bio,
       username, password_hash, email, google_id)
     VALUES (?, ?, 'MID', 'Right', 0, 0, 100, 'Casablanca', ?, 'New to Matchday', ?, ?, ?, ?)`,
    id,
    name,
    String(new Date().getFullYear()),
    username || null,
    passwordHash || null,
    email || null,
    googleId || null,
  )
}

async function uniquePlayerId(base) {
  let candidate = base
  while (await playerExists(candidate)) {
    candidate = `${base}-${randomBytes(2).toString('hex')}`
  }
  return candidate
}

export async function signup({ username, password, name, position } = {}) {
  const handle = cleanUsername(username)
  const secret = cleanPassword(password)
  if (await get('SELECT 1 AS ok FROM players WHERE username = ?', handle)) {
    throw new HttpError(409, 'That username is already taken')
  }
  const display = String(name || '').trim() || handle
  if (!display) throw new HttpError(400, 'Add a display name')
  if (display.length > 40) throw new HttpError(400, 'Display name must be 40 characters or fewer')

  const id = await uniquePlayerId(`p-${handle}`)
  await insertPlayer({ id, name: display, username: handle, passwordHash: hashPassword(secret) })
  if (POSITIONS.includes(position)) {
    await run('UPDATE players SET position = ? WHERE id = ?', position, id)
  }
  return createSession(id)
}

export async function login({ username, password } = {}) {
  const handle = String(username || '').trim().toLowerCase()
  const row =
    await get('SELECT * FROM players WHERE username = ? OR email = ?', handle, handle) || null
  if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
    throw new HttpError(401, 'Wrong username or password')
  }
  return createSession(row.id)
}

export async function loginWithGoogle({ googleId, email, name } = {}) {
  if (!googleId) throw new HttpError(400, 'Google did not return an account id')
  const mail = email ? String(email).trim().toLowerCase() : null
  let row =
    await get('SELECT * FROM players WHERE google_id = ?', String(googleId)) ||
    (mail ? await get('SELECT * FROM players WHERE email = ?', mail) : null)

  if (row) {
    await run('UPDATE players SET google_id = ?, email = COALESCE(email, ?) WHERE id = ?', String(googleId),
      mail,
      row.id,)
    return createSession(row.id)
  }

  const handle = (mail ? mail.split('@')[0] : 'player').toLowerCase().replace(/[^a-z0-9_]/g, '')
  const base = `p-${handle.slice(0, 16) || 'player'}`
  const id = await uniquePlayerId(base)
  const display = String(name || handle || 'Matchday player').trim().slice(0, 40)
  await insertPlayer({ id, name: display || 'Matchday player', email: mail, googleId: String(googleId) })
  return createSession(id)
}

export async function changePassword(playerId, { currentPassword, newPassword } = {}, keepToken) {
  const row = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!row) throw new HttpError(404, 'Player not found')

  // Accounts created through Google have no password yet, so they may set one
  // without proving an old password. Everyone else must confirm the current one.
  if (row.password_hash && !verifyPassword(currentPassword, row.password_hash)) {
    throw new HttpError(403, 'Current password is incorrect')
  }

  await run('UPDATE players SET password_hash = ? WHERE id = ?', hashPassword(cleanPassword(newPassword)),
    playerId)

  // Sign out every other device, keeping the session that made the change.
  const keep = keepToken ? hashToken(keepToken) : null
  if (keep) {
    await run('DELETE FROM sessions WHERE player_id = ? AND token_hash != ?', playerId, keep)
  } else {
    await run('DELETE FROM sessions WHERE player_id = ?', playerId)
  }
}

export async function updateProfile(playerId, input = {}) {
  const row = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!row) throw new HttpError(404, 'Player not found')

  // Google accounts start without a username; the first-run screen asks for one.
  let username = row.username
  if (input.username !== undefined && input.username !== null) {
    const handle = cleanUsername(input.username)
    if (handle !== row.username) {
      const taken = await get('SELECT 1 AS ok FROM players WHERE username = ? AND id != ?', handle,
        playerId)
      if (taken) throw new HttpError(409, 'That username is already taken')
      username = handle
    }
  }

  const name = String(input.name ?? row.name ?? '').trim()
  if (!name) throw new HttpError(400, 'Display name is required')
  if (name.length > 40) throw new HttpError(400, 'Display name must be 40 characters or fewer')

  const neighborhood = String(input.neighborhood ?? row.neighborhood ?? '').trim()
  if (neighborhood.length > 60) {
    throw new HttpError(400, 'Neighborhood must be 60 characters or fewer')
  }

  const bio = String(input.bio ?? row.bio ?? '').trim()
  if (bio.length > 140) throw new HttpError(400, 'Bio must be 140 characters or fewer')

  const position = POSITIONS.includes(input.position) ? input.position : row.position
  const foot = FEET.includes(input.foot) ? input.foot : row.foot

  await run(
    'UPDATE players SET name = ?, position = ?, foot = ?, neighborhood = ?, bio = ?, username = ? WHERE id = ?',
    name, position, foot, neighborhood, bio, username, playerId,
  )
}
