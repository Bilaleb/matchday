import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import { HttpError, playerExists, pruneAuthTables, run, get } from './db.js'
import { sendAuthCode, sendSecurityNotice } from './email.js'

export const SESSION_COOKIE = 'matchday_session'
const SESSION_DAYS = 30
const CODE_TTL_MS = 10 * 60_000
const CODE_ATTEMPTS = 5
// One code per address per minute, a few per address per day, and a global
// ceiling so a stranger can never turn the reset form into an email cannon.
const SEND_COOLDOWN_MS = 60_000
const ADDRESS_DAILY_LIMIT = 5
const GLOBAL_DAILY_LIMIT = Number(process.env.EMAIL_DAILY_LIMIT || 200)
// Failed guesses are tracked per account so reissuing a code does not reset them.
const FAILURE_LIMIT = 8
const FAILURE_WINDOW_MS = 15 * 60_000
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

export function hcaptchaEnabled() {
  return Boolean(process.env.HCAPTCHA_SECRET_KEY || process.env.HCAPTCHA_SECRET)
}

export function hcaptchaSiteKey() {
  return process.env.HCAPTCHA_SITE_KEY || process.env.VITE_HCAPTCHA_SITE_KEY || process.env.HCAPTCHA_SITEKEY || ''
}

async function verifyCaptcha(token) {
  const secret = process.env.HCAPTCHA_SECRET_KEY || process.env.HCAPTCHA_SECRET
  if (!secret) return
  const response = String(token || '').trim()
  if (!response) throw new HttpError(400, 'Please complete the captcha')
  let data
  try {
    const result = await fetch('https://hcaptcha.com/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response }).toString(),
    })
    data = await result.json()
  } catch {
    throw new HttpError(503, 'Captcha service is unavailable — try again')
  }
  if (!data?.success) {
    throw new HttpError(400, 'Captcha verification failed — try again')
  }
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

function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid email address')
  }
  return email
}

const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

function tooMany(message, waitMs) {
  const error = new HttpError(429, message)
  error.retryAfter = Math.max(1, Math.ceil(waitMs / 1000))
  return error
}

async function assertCanSend(purpose, address) {
  await pruneAuthTables()
  const now = Date.now()
  const recent = await get(
    'SELECT sent_at FROM email_sends WHERE purpose = ? AND address = ? ORDER BY sent_at DESC LIMIT 1',
    purpose,
    address,
  )
  if (recent) {
    const elapsed = now - new Date(recent.sent_at).getTime()
    if (elapsed < SEND_COOLDOWN_MS) {
      const wait = SEND_COOLDOWN_MS - elapsed
      throw tooMany(
        `A code was just sent to ${address} — try again in ${Math.ceil(wait / 1000)}s`,
        wait,
      )
    }
  }
  const dayAgo = new Date(now - 24 * 60 * 60_000).toISOString()
  const forAddress = await get(
    'SELECT COUNT(*) AS n FROM email_sends WHERE address = ? AND sent_at >= ?',
    address,
    dayAgo,
  )
  if (Number(forAddress?.n || 0) >= ADDRESS_DAILY_LIMIT) {
    throw tooMany('Too many codes sent to this address today — try again tomorrow', 24 * 60 * 60_000)
  }
  const total = await get('SELECT COUNT(*) AS n FROM email_sends WHERE sent_at >= ?', dayAgo)
  if (Number(total?.n || 0) >= GLOBAL_DAILY_LIMIT) {
    throw tooMany('Email sending is paused for today — try again tomorrow', 24 * 60 * 60_000)
  }
}

async function noteSend(purpose, address) {
  await run(
    'INSERT INTO email_sends (id, purpose, address, sent_at) VALUES (?, ?, ?, ?)',
    randomBytes(8).toString('hex'),
    purpose,
    address,
    nowIso(),
  )
}

async function assertNotLocked(scope, key) {
  const bucket = `${scope}:${key}`
  const row = await get('SELECT count, last_at FROM auth_failures WHERE key = ?', bucket)
  if (!row || row.count < FAILURE_LIMIT) return
  const age = Date.now() - new Date(row.last_at).getTime()
  if (age >= FAILURE_WINDOW_MS) {
    await run('DELETE FROM auth_failures WHERE key = ?', bucket)
    return
  }
  throw tooMany('Too many attempts — try again in a few minutes', FAILURE_WINDOW_MS - age)
}

async function recordFailure(scope, key) {
  const bucket = `${scope}:${key}`
  const row = await get('SELECT count, last_at FROM auth_failures WHERE key = ?', bucket)
  const fresh = !row || Date.now() - new Date(row.last_at).getTime() >= FAILURE_WINDOW_MS
  if (fresh) {
    await run('DELETE FROM auth_failures WHERE key = ?', bucket)
    await run(
      'INSERT INTO auth_failures (key, count, first_at, last_at) VALUES (?, 1, ?, ?)',
      bucket,
      nowIso(),
      nowIso(),
    )
    return
  }
  await run('UPDATE auth_failures SET count = count + 1, last_at = ? WHERE key = ?', nowIso(), bucket)
}

async function clearFailures(scope, key) {
  await run('DELETE FROM auth_failures WHERE key = ?', `${scope}:${key}`)
}

async function findAccount(identifier) {
  const raw = String(identifier || '').trim().toLowerCase()
  if (!raw) throw new HttpError(400, 'Enter your account email')
  return (await get('SELECT * FROM players WHERE lower(email) = ? OR username = ?', raw, raw)) || null
}

async function insertPlayer({ id, name, username, passwordHash, email, googleId }) {
  await run(
    `INSERT INTO players
      (id, name, position, foot, matches_played, mvps, reliability, neighborhood, since, bio,
       username, password_hash, email, google_id, verified)
     VALUES (?, ?, 'MID', 'Right', 0, 0, 50, 'Casablanca', ?, 'New to Matchday', ?, ?, ?, ?, ?)`,
    id,
    name,
    String(new Date().getFullYear()),
    username || null,
    passwordHash || null,
    email || null,
    googleId || null,
    String(email || '').toLowerCase() === 'bilalelaouab16@gmail.com' ? 1 : 0,
  )
}

async function uniquePlayerId(base) {
  let candidate = base
  while (await playerExists(candidate)) {
    candidate = `${base}-${randomBytes(2).toString('hex')}`
  }
  return candidate
}

/**
 * First signup step: hold the details, email a 6-digit code and wait for the
 * code before creating the player.
 */
export async function startSignup({ username, password, name, position, email, ref, captchaToken, hcaptchaToken, hCaptchaToken, token, captcha } = {}) {
  await verifyCaptcha(captchaToken || hcaptchaToken || hCaptchaToken || token || captcha)
  const handle = cleanUsername(username)
  const secret = cleanPassword(password)
  const mail = cleanEmail(email)
  if (await get('SELECT 1 AS ok FROM players WHERE username = ?', handle)) {
    throw new HttpError(409, 'That username is already taken')
  }
  if (await get('SELECT 1 AS ok FROM players WHERE lower(email) = ?', mail)) {
    throw new HttpError(409, 'An account already uses that email')
  }
  const display = String(name || '').trim() || handle
  if (display.length > 40) throw new HttpError(400, 'Display name must be 40 characters or fewer')

  await assertCanSend('verification', mail)

  // A new request replaces the previous pending code for this username/email.
  await run('DELETE FROM signup_codes WHERE username = ? OR email = ?', handle, mail)
  const id = randomBytes(16).toString('hex')
  const code = newCode()
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString()
  await run(
    `INSERT INTO signup_codes
      (id, username, email, name, position, password_hash, code_hash, attempts, created_at, expires_at, ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    id,
    handle,
    mail,
    display,
    POSITIONS.includes(position) ? position : null,
    hashPassword(secret),
    hashPassword(code),
    nowIso(),
    expiresAt,
    String(ref || '').trim().toLowerCase().slice(0, 40) || null,
  )

  const { delivered } = await sendAuthCode(mail, code, 'verification')
  await noteSend('verification', mail)
  return { signupId: id, email: mail, expiresAt, emailDelivered: delivered }
}

/** Second signup step: confirm the emailed code, then create and sign in. */
export async function verifySignup({ signupId, code } = {}) {
  const row = await get('SELECT * FROM signup_codes WHERE id = ?', String(signupId || ''))
  if (!row) throw new HttpError(400, 'That signup expired — create the account again')

  if (new Date(row.expires_at).getTime() < Date.now()) {
    await run('DELETE FROM signup_codes WHERE id = ?', row.id)
    throw new HttpError(400, 'That code expired — create the account again')
  }
  if (row.attempts >= CODE_ATTEMPTS) {
    await run('DELETE FROM signup_codes WHERE id = ?', row.id)
    throw new HttpError(429, 'Too many wrong codes — create the account again')
  }
  await assertNotLocked('signup', row.email)
  if (!verifyPassword(String(code || '').trim(), row.code_hash)) {
    await run('UPDATE signup_codes SET attempts = attempts + 1 WHERE id = ?', row.id)
    await recordFailure('signup', row.email)
    throw new HttpError(400, 'That code is not correct')
  }
  await clearFailures('signup', row.email)

  if (await get('SELECT 1 AS ok FROM players WHERE username = ?', row.username)) {
    throw new HttpError(409, 'That username is already taken')
  }
  if (await get('SELECT 1 AS ok FROM players WHERE lower(email) = ?', row.email)) {
    throw new HttpError(409, 'An account already uses that email')
  }

  const id = await uniquePlayerId(`p-${row.username}`)
  await insertPlayer({
    id,
    name: row.name || row.username,
    username: row.username,
    passwordHash: row.password_hash,
    email: row.email,
  })
  if (POSITIONS.includes(row.position)) {
    await run('UPDATE players SET position = ? WHERE id = ?', row.position, id)
  }
  if (row.ref) {
    const { applyReferral } = await import('./features.js')
    await applyReferral(row.ref, id)
  }
  await run('DELETE FROM signup_codes WHERE id = ?', row.id)
  return createSession(id)
}

/** Email a password-reset code. Never reveals whether the account exists. */
export async function startPasswordReset({ email } = {}) {
  const row = await findAccount(email)
  if (!row?.email) return { sent: false, emailDelivered: false }

  await assertCanSend('reset', row.email)
  const code = newCode()
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString()
  await run('DELETE FROM password_resets WHERE player_id = ?', row.id)
  await run(
    'INSERT INTO password_resets (player_id, code_hash, attempts, created_at, expires_at) VALUES (?, ?, 0, ?, ?)',
    row.id,
    hashPassword(code),
    nowIso(),
    expiresAt,
  )

  const { delivered } = await sendAuthCode(row.email, code, 'reset')
  await noteSend('reset', row.email)
  return { sent: true, emailDelivered: delivered }
}

/** Confirm the emailed reset code and replace the password. */
export async function resetPassword({ email, code, newPassword } = {}) {
  const row = await findAccount(email)
  const pending = row ? await get('SELECT * FROM password_resets WHERE player_id = ?', row.id) : null
  const wrongCode = new HttpError(400, 'That code is not correct')
  if (!row || !pending) throw wrongCode

  await assertNotLocked('reset', row.id)

  if (new Date(pending.expires_at).getTime() < Date.now()) {
    await run('DELETE FROM password_resets WHERE player_id = ?', row.id)
    throw new HttpError(400, 'That code expired — request a new one')
  }
  if (pending.attempts >= CODE_ATTEMPTS) {
    await run('DELETE FROM password_resets WHERE player_id = ?', row.id)
    throw new HttpError(429, 'Too many wrong codes — request a new one')
  }
  if (!verifyPassword(String(code || '').trim(), pending.code_hash)) {
    await run('UPDATE password_resets SET attempts = attempts + 1 WHERE player_id = ?', row.id)
    await recordFailure('reset', row.id)
    throw wrongCode
  }
  await clearFailures('reset', row.id)

  await run('UPDATE players SET password_hash = ? WHERE id = ?', hashPassword(cleanPassword(newPassword)), row.id)
  await run('DELETE FROM password_resets WHERE player_id = ?', row.id)
  // A reset signs out every device, so a stolen session cannot outlive it.
  await run('DELETE FROM sessions WHERE player_id = ?', row.id)
  await sendSecurityNotice(row.email, {
    subject: 'Your Matchday password was reset',
    text: `Your Matchday password was reset on ${new Date().toUTCString()}. If this wasn't you, reset it again from the sign-in screen and reply to this email.`,
  })
  return { ok: true }
}

export async function login({ username, password, captchaToken, hcaptchaToken, hCaptchaToken, token, captcha } = {}) {
  await verifyCaptcha(captchaToken || hcaptchaToken || hCaptchaToken || token || captcha)
  const handle = String(username || '').trim().toLowerCase()
  await assertNotLocked('login', handle)
  const row =
    await get('SELECT * FROM players WHERE username = ? OR email = ?', handle, handle) || null
  if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
    await recordFailure('login', handle)
    throw new HttpError(401, 'Wrong username or password')
  }
  await clearFailures('login', handle)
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

  await sendSecurityNotice(row.email, {
    subject: 'Your Matchday password was changed',
    text: `Your Matchday password was changed on ${new Date().toUTCString()}. If this wasn't you, reset it from the sign-in screen and reply to this email.`,
  })
}

/**
 * Start an email change: prove the password (when there is one) and email a code
 * to the new address. Nothing changes until that code comes back.
 */
export async function startEmailChange(playerId, { email, password } = {}) {
  const row = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!row) throw new HttpError(404, 'Player not found')
  if (row.password_hash && !verifyPassword(password, row.password_hash)) {
    throw new HttpError(403, 'Current password is incorrect')
  }

  const mail = cleanEmail(email)
  if (mail === String(row.email || '').toLowerCase()) {
    throw new HttpError(400, 'That is already your email address')
  }
  const taken = await get('SELECT 1 AS ok FROM players WHERE lower(email) = ? AND id != ?', mail, playerId)
  if (taken) throw new HttpError(409, 'An account already uses that email')

  await assertCanSend('email', mail)
  const code = newCode()
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString()
  await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
  await run(
    'INSERT INTO email_changes (player_id, email, code_hash, attempts, created_at, expires_at) VALUES (?, ?, ?, 0, ?, ?)',
    playerId,
    mail,
    hashPassword(code),
    nowIso(),
    expiresAt,
  )

  const { delivered } = await sendAuthCode(mail, code, 'email')
  await noteSend('email', mail)
  return { email: mail, expiresAt, emailDelivered: delivered }
}

/** Confirm the code sent to the new address and swap it in. */
export async function confirmEmailChange(playerId, { code } = {}) {
  const row = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!row) throw new HttpError(404, 'Player not found')
  const pending = await get('SELECT * FROM email_changes WHERE player_id = ?', playerId)
  if (!pending) throw new HttpError(400, 'Request a new code first')

  await assertNotLocked('email', playerId)

  if (new Date(pending.expires_at).getTime() < Date.now()) {
    await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
    throw new HttpError(400, 'That code expired — request a new one')
  }
  if (pending.attempts >= CODE_ATTEMPTS) {
    await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
    throw new HttpError(429, 'Too many wrong codes — request a new one')
  }
  if (!verifyPassword(String(code || '').trim(), pending.code_hash)) {
    await run('UPDATE email_changes SET attempts = attempts + 1 WHERE player_id = ?', playerId)
    await recordFailure('email', playerId)
    throw new HttpError(400, 'That code is not correct')
  }

  // Someone may have claimed the address while the code was in flight.
  const taken = await get('SELECT 1 AS ok FROM players WHERE lower(email) = ? AND id != ?', pending.email, playerId)
  if (taken) {
    await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
    throw new HttpError(409, 'An account already uses that email')
  }

  await run('UPDATE players SET email = ? WHERE id = ?', pending.email, playerId)
  await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
  await clearFailures('email', playerId)

  const previous = String(row.email || '').toLowerCase()
  if (previous && previous !== pending.email) {
    await sendSecurityNotice(previous, {
      subject: 'Your Matchday email was changed',
      text: `The email on your Matchday account was changed to ${pending.email} on ${new Date().toUTCString()}. If this wasn't you, reply to this email immediately.`,
    })
  }

  return { ok: true, email: pending.email }
}

export async function updateProfile(playerId, input = {}) {
  // Never load the photo blob for a profile save; the version column tells the
  // client when to refetch the cached image.
  const row = await get(
    'SELECT id, username, name, neighborhood, bio, position, foot, preferred_positions, skill_rating FROM players WHERE id = ?',
    playerId,
  )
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

  // Skill/position profile: preferred positions list and self-reported skill.
  let preferredPositions = row.preferred_positions
  if (Array.isArray(input.preferredPositions)) {
    const clean = input.preferredPositions.filter((p) => POSITIONS.includes(p))
    preferredPositions = clean.join(',')
  }
  const skillRating =
    input.skillRating !== undefined && input.skillRating !== null
      ? Math.max(1, Math.min(5, Number(input.skillRating) || row.skill_rating))
      : row.skill_rating

  // Profile photos arrive as a small, client-cropped data URL. Keeping them in
  // the row means no extra bucket, and the API serves them as cached images.
  // `undefined` leaves the photo untouched; null clears it.
  let avatar
  if (input.avatar !== undefined) {
    if (input.avatar === null || input.avatar === '') {
      avatar = null
    } else {
      const value = String(input.avatar)
      if (value.length > 60_000) throw new HttpError(400, 'That photo is too large')
      if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
        throw new HttpError(400, 'Use a JPG, PNG or WebP photo')
      }
      avatar = value
    }
  }

  const fields =
    'name = ?, position = ?, foot = ?, neighborhood = ?, bio = ?, username = ?, preferred_positions = ?, skill_rating = ?'
  const values = [name, position, foot, neighborhood, bio, username, preferredPositions, skillRating]

  if (avatar === undefined) {
    await run(`UPDATE players SET ${fields} WHERE id = ?`, ...values, playerId)
  } else if (avatar === null) {
    await run(
      `UPDATE players SET ${fields}, avatar = NULL, avatar_version = 0 WHERE id = ?`,
      ...values,
      playerId,
    )
  } else {
    await run(
      `UPDATE players SET ${fields}, avatar = ?, avatar_version = COALESCE(avatar_version, 0) + 1 WHERE id = ?`,
      ...values,
      avatar,
      playerId,
    )
  }
}
