import { createClient } from '@libsql/client'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultChannels } from '../src/data/appData.js'

const here = dirname(fileURLToPath(import.meta.url))

const tursoUrl = process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL
const tursoToken = process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN
const useTurso = Boolean(tursoUrl && tursoToken)

let localDb = null
if (!useTurso) {
  const dbPath = process.env.MATCHDAY_DB || join(here, 'data', 'matchday.db')
  mkdirSync(dirname(dbPath), { recursive: true })
  localDb = new DatabaseSync(dbPath)
  localDb.exec('PRAGMA journal_mode = WAL;')
  localDb.exec('PRAGMA foreign_keys = ON;')
}

const tursoClient = useTurso ? createClient({ url: tursoUrl, authToken: tursoToken }) : null

export async function query(sql, args = []) {
  if (useTurso) return tursoClient.execute({ sql, args })
  const stmt = localDb.prepare(sql)
  if (/^\s*(SELECT|PRAGMA|WITH)/i.test(sql)) {
    const rows = args.length ? stmt.all(...args) : stmt.all()
    return { rows, columns: [], rowsAffected: 0, lastInsertRowid: 0n }
  }
  const info = args.length ? stmt.run(...args) : stmt.run()
  return { rows: [], rowsAffected: info.changes, lastInsertRowid: info.lastInsertRowid }
}
export const run = (sql, ...args) => query(sql, args)
export const get = async (sql, ...args) => (await query(sql, args)).rows[0]
export const all = async (sql, ...args) => (await query(sql, args)).rows

// Schema (one statement per call; libsql does not accept multi-statement strings).
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    position TEXT,
    foot TEXT,
    matches_played INTEGER DEFAULT 0,
    mvps INTEGER DEFAULT 0,
    reliability INTEGER DEFAULT 50,
    verified INTEGER DEFAULT 0,
    neighborhood TEXT,
    since TEXT,
    bio TEXT,
    last_seen_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    venue TEXT NOT NULL,
    neighborhood TEXT,
    kickoff TEXT NOT NULL,
    duration INTEGER,
    format TEXT,
    max_players INTEGER,
    price INTEGER,
    field_price INTEGER,
    skill TEXT,
    visibility TEXT,
    host_id TEXT,
    surface TEXT,
    coords_x REAL,
    coords_y REAL,
    lat REAL,
    lng REAL,
    urgent TEXT,
    poll_dark INTEGER DEFAULT 0,
    poll_white INTEGER DEFAULT 0,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS squad (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    role TEXT,
    paid INTEGER DEFAULT 0,
    joined_at TEXT,
    guest_name TEXT,
    added_by TEXT,
    PRIMARY KEY (match_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS poll_votes (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    side TEXT NOT NULL,
    PRIMARY KEY (match_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS lobby_messages (
    id TEXT PRIMARY KEY,
    match_id TEXT NOT NULL,
    author_id TEXT,
    system INTEGER DEFAULT 0,
    quick INTEGER DEFAULT 0,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    slug TEXT,
    name TEXT,
    description TEXT,
    members INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS channel_messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    author_id TEXT,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS dm_threads (
    id TEXT PRIMARY KEY,
    a_id TEXT NOT NULL,
    b_id TEXT NOT NULL,
    created_at TEXT,
    UNIQUE (a_id, b_id)
  )`,
  `CREATE TABLE IF NOT EXISTS dm_messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    author_id TEXT,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS unread (
    player_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    count INTEGER DEFAULT 0,
    PRIMARY KEY (player_id, kind, ref_id)
  )`,
  `CREATE TABLE IF NOT EXISTS history (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    venue TEXT,
    kickoff TEXT,
    format TEXT,
    score_for INTEGER,
    score_against INTEGER,
    result TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS history_candidates (
    history_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    PRIMARY KEY (history_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS history_votes (
    history_id TEXT NOT NULL,
    voter_id TEXT NOT NULL,
    candidate_id TEXT NOT NULL,
    PRIMARY KEY (history_id, voter_id)
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    title TEXT,
    body TEXT,
    icon TEXT,
    unread INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    created_at TEXT,
    expires_at TEXT
  )`,
  // A signup waiting for its emailed verification code. The account is only
  // created once the code is confirmed, so unverified emails never become players.
  `CREATE TABLE IF NOT EXISTS signup_codes (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT,
    position TEXT,
    password_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    created_at TEXT,
    expires_at TEXT
  )`,
  // One active password-reset code per player.
  `CREATE TABLE IF NOT EXISTS password_resets (
    player_id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    created_at TEXT,
    expires_at TEXT
  )`,
  // A pending email change: the new address is emailed a code before it is used.
  `CREATE TABLE IF NOT EXISTS email_changes (
    player_id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    created_at TEXT,
    expires_at TEXT
  )`,
  // Failed code/password attempts, so lockouts survive reissued codes.
  `CREATE TABLE IF NOT EXISTS auth_failures (
    key TEXT PRIMARY KEY,
    count INTEGER DEFAULT 0,
    first_at TEXT,
    last_at TEXT
  )`,
  // Post-match feedback between players.
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    match_id TEXT NOT NULL,
    from_player_id TEXT NOT NULL,
    to_player_id TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT,
    created_at TEXT NOT NULL
  )`,
  // Web push subscriptions for a player's devices.
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  // Players waiting for a spot in a full match.
  `CREATE TABLE IF NOT EXISTS waitlist (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (match_id, player_id)
  )`,
  // Every auth email sent, for cool-downs and the daily sending cap.
  `CREATE TABLE IF NOT EXISTS email_sends (
    id TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    address TEXT NOT NULL,
    sent_at TEXT NOT NULL
  )`,
  // Player reports for moderation.
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS invites (
    id TEXT PRIMARY KEY,
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE (from_id, to_id)
  )`,
]

for (const sql of SCHEMA) await query(sql)

// Expired codes and stale sending/failure bookkeeping never need to linger.
export async function pruneAuthTables() {
  const now = new Date().toISOString()
  const staleFailure = new Date(Date.now() - 60 * 60_000).toISOString()
  const staleSend = new Date(Date.now() - 48 * 60 * 60_000).toISOString()
  await run('DELETE FROM signup_codes WHERE expires_at < ?', now)
  await run('DELETE FROM password_resets WHERE expires_at < ?', now)
  await run('DELETE FROM email_changes WHERE expires_at < ?', now)
  await run('DELETE FROM auth_failures WHERE last_at < ?', staleFailure)
  await run('DELETE FROM email_sends WHERE sent_at < ?', staleSend)
}

// Databases created before accounts existed need the new credential columns.
const playerColumns = new Set((await all('PRAGMA table_info(players)')).map((c) => c.name))
for (const [column, type] of [
  ['username', 'TEXT'],
  ['password_hash', 'TEXT'],
  ['email', 'TEXT'],
  ['google_id', 'TEXT'],
  ['verified', 'INTEGER'],
]) {
  if (!playerColumns.has(column)) await query(`ALTER TABLE players ADD COLUMN ${column} ${type}`)
}
// Presence tracking for online/offline status.
if (!playerColumns.has('last_seen_at')) await query('ALTER TABLE players ADD COLUMN last_seen_at TEXT')
// Matches created before the map picker only have stylised map coordinates.
const matchColumns = new Set((await all('PRAGMA table_info(matches)')).map((c) => c.name))
for (const [column, type] of [
  ['lat', 'REAL'],
  ['lng', 'REAL'],
  // Hosts book the pitch as a whole and split it per player.
  ['field_price', 'INTEGER'],
]) {
  if (!matchColumns.has(column)) await query(`ALTER TABLE matches ADD COLUMN ${column} ${type}`)
}
// Free guest spots (a friend without an account) and who added them.
const squadColumns = new Set((await all('PRAGMA table_info(squad)')).map((c) => c.name))
for (const [column, type] of [
  ['guest_name', 'TEXT'],
  ['added_by', 'TEXT'],
]) {
  if (!squadColumns.has(column)) await query(`ALTER TABLE squad ADD COLUMN ${column} ${type}`)
}

await query('CREATE UNIQUE INDEX IF NOT EXISTS players_username ON players(username) WHERE username IS NOT NULL;')
await query('CREATE INDEX IF NOT EXISTS players_email ON players(email) WHERE email IS NOT NULL;')
await query('CREATE INDEX IF NOT EXISTS sessions_player ON sessions(player_id);')

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const MAX_MESSAGE_LENGTH = 2000

function cleanMessage(text) {
  const clean = String(text ?? '').replace(/\r\n/g, '\n').trim()
  if (!clean) throw new HttpError(400, 'Message is empty')
  if (clean.length > MAX_MESSAGE_LENGTH) {
    throw new HttpError(400, `Messages are limited to ${MAX_MESSAGE_LENGTH} characters`)
  }
  return clean
}

const nowIso = () => new Date().toISOString()
const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

const group = (rows, key) => {
  const map = new Map()
  for (const row of rows) {
    const list = map.get(row[key]) || []
    list.push(row)
    map.set(row[key], list)
  }
  return map
}

async function ensureUnread(playerId, kind, refId, delta = 1) {
  await run(
    `INSERT INTO unread (player_id, kind, ref_id, count) VALUES (?, ?, ?, ?)
     ON CONFLICT(player_id, kind, ref_id) DO UPDATE SET count = count + ?`,
    playerId, kind, refId, delta, delta,
  )
}

async function clearUnread(playerId, kind, refId) {
  await run('DELETE FROM unread WHERE player_id = ? AND kind = ? AND ref_id = ?', playerId, kind, refId)
}

async function unreadFor(playerId) {
  const rows = await all('SELECT kind, ref_id, count FROM unread WHERE player_id = ?', playerId)
  const map = { lobby: {}, channel: {}, dm: {} }
  for (const row of rows) map[row.kind][row.ref_id] = row.count
  return map
}

function isOnline(lastSeenAt) {
  if (!lastSeenAt) return false
  const last = new Date(lastSeenAt).getTime()
  if (Number.isNaN(last)) return false
  return Date.now() - last < 2 * 60 * 1000
}

function mapPlayer(row) {
  return {
    id: row.id,
    username: row.username || null,
    name: row.name,
    position: row.position,
    foot: row.foot,
    matches: row.matches_played,
    mvps: row.mvps,
    reliability: row.reliability,
    neighborhood: row.neighborhood,
    since: row.since,
    bio: row.bio,
    email: row.email || null,
    verified: Boolean(row.verified),
    online: isOnline(row.last_seen_at),
    lastSeenAt: row.last_seen_at || null,
    hasPassword: Boolean(row.password_hash),
    // Accounts created through Google pick a username, position and
    // neighbourhood on the first screen after signing in.
    profileComplete: Boolean(row.username),
  }
}

export async function playerExists(playerId) {
  return Boolean(await get('SELECT 1 AS ok FROM players WHERE id = ?', playerId))
}

export async function touchLastSeen(playerId) {
  if (!playerId) return
  await run('UPDATE players SET last_seen_at = ? WHERE id = ?', new Date().toISOString(), playerId)
}

export async function savePushSubscription(playerId, subscription) {
  const endpoint = String(subscription?.endpoint || '').trim()
  const p256dh = String(subscription?.keys?.p256dh || '').trim()
  const auth = String(subscription?.keys?.auth || '').trim()
  if (!endpoint || !p256dh || !auth) throw new HttpError(400, 'Invalid push subscription')
  const existing = await get('SELECT id FROM push_subscriptions WHERE player_id = ? AND endpoint = ?', playerId, endpoint)
  if (existing) {
    await run('UPDATE push_subscriptions SET p256dh = ?, auth = ? WHERE id = ?', p256dh, auth, existing.id)
    return bootstrap(playerId)
  }
  await run(
    'INSERT INTO push_subscriptions (id, player_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('push'),
    playerId,
    endpoint,
    p256dh,
    auth,
    nowIso(),
  )
  return bootstrap(playerId)
}

export async function removePushSubscription(playerId, endpoint) {
  await run('DELETE FROM push_subscriptions WHERE player_id = ? AND endpoint = ?', playerId, endpoint)
  return bootstrap(playerId)
}

export async function getPushSubscriptions(playerIds) {
  if (!playerIds?.length) return []
  const placeholders = playerIds.map(() => '?').join(',')
  return all(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE player_id IN (${placeholders})`, ...playerIds)
}

export async function reportPlayer(reporterId, targetId, reason = '') {
  if (reporterId === targetId) throw new HttpError(400, 'You cannot report yourself')
  if (!(await playerExists(targetId))) throw new HttpError(404, 'Player not found')
  const cleanReason = String(reason || '').trim().slice(0, 500)
  await run(
    'INSERT INTO reports (id, reporter_id, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('report'),
    reporterId,
    'player',
    targetId,
    cleanReason || null,
    nowIso(),
  )
  return bootstrap(reporterId)
}

export async function pruneExpiredMatches() {
  // Matches are removed automatically one hour after their scheduled kickoff.
  const cutoff = new Date(Date.now() - 60 * 60_000).toISOString()
  const expired = await all('SELECT id FROM matches WHERE kickoff < ?', cutoff)
  for (const match of expired) {
    await run('DELETE FROM squad WHERE match_id = ?', match.id)
    await run('DELETE FROM poll_votes WHERE match_id = ?', match.id)
    await run('DELETE FROM lobby_messages WHERE match_id = ?', match.id)
    await run('DELETE FROM unread WHERE kind = ? AND ref_id = ?', 'lobby', match.id)
    await run('DELETE FROM matches WHERE id = ?', match.id)
  }
}

export async function searchUsers(playerId, query = '') {
  await touchLastSeen(playerId)
  const q = String(query || '').trim().toLowerCase()
  const rows = q
    ? await all(
        'SELECT * FROM players WHERE id != ? AND (lower(name) LIKE ? OR lower(username) LIKE ?) ORDER BY name ASC LIMIT 30',
        playerId,
        `%${q}%`,
        `%${q}%`,
      )
    : await all('SELECT * FROM players WHERE id != ? ORDER BY name ASC LIMIT 30', playerId)
  return rows.map(mapPlayer)
}

export async function sendInvite(fromId, toId) {
  if (fromId === toId) throw new HttpError(400, 'You cannot invite yourself')
  if (!(await playerExists(toId))) throw new HttpError(404, 'Player not found')
  const existing = await get(
    'SELECT * FROM invites WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
    fromId,
    toId,
    toId,
    fromId,
  )
  if (existing?.status === 'accepted') return bootstrap(fromId)
  if (existing?.status === 'pending') {
    // A pending invite in the opposite direction becomes a friendship.
    if (existing.from_id === toId && existing.to_id === fromId) {
      await run('UPDATE invites SET status = ? WHERE id = ?', 'accepted', existing.id)
      return bootstrap(fromId)
    }
    return bootstrap(fromId)
  }
  await run(
    'INSERT INTO invites (id, from_id, to_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
    uid('invite'),
    fromId,
    toId,
    'pending',
    nowIso(),
  )
  return bootstrap(fromId)
}

export async function acceptInvite(playerId, inviteId) {
  const invite = await get('SELECT * FROM invites WHERE id = ?', inviteId)
  if (!invite) throw new HttpError(404, 'Invite not found')
  if (invite.to_id !== playerId) throw new HttpError(403, 'This invite is not for you')
  if (invite.status !== 'pending') return bootstrap(playerId)
  await run('UPDATE invites SET status = ? WHERE id = ?', 'accepted', inviteId)
  return bootstrap(playerId)
}

export async function declineInvite(playerId, inviteId) {
  const invite = await get('SELECT * FROM invites WHERE id = ?', inviteId)
  if (!invite) throw new HttpError(404, 'Invite not found')
  if (invite.to_id !== playerId) throw new HttpError(403, 'This invite is not for you')
  await run('UPDATE invites SET status = ? WHERE id = ?', 'declined', inviteId)
  return bootstrap(playerId)
}

export async function bootstrap(playerId) {
  await pruneExpiredMatches()
  await touchLastSeen(playerId)
  const meRow = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!meRow) return null

  const players = (await all('SELECT * FROM players')).map(mapPlayer)
  const unread = await unreadFor(playerId)

  const squadByMatch = group(await all('SELECT * FROM squad'), 'match_id')
  const lobbyMessages = group(
    await all('SELECT * FROM lobby_messages ORDER BY rowid ASC'),
    'match_id',
  )
  const votes = new Map(
    (await all('SELECT match_id, side FROM poll_votes WHERE player_id = ?', playerId))
      .map((row) => [row.match_id, row.side]),
  )

  const matches = (await all('SELECT * FROM matches ORDER BY kickoff ASC')).map((row) => ({
    id: row.id,
    city: row.city,
    venue: row.venue,
    neighborhood: row.neighborhood,
    kickoff: row.kickoff,
    duration: row.duration,
    format: row.format,
    maxPlayers: row.max_players,
    price: row.price,
    fieldPrice: row.field_price ?? null,
    skill: row.skill,
    visibility: row.visibility,
    hostId: row.host_id,
    surface: row.surface,
    coords: { x: row.coords_x, y: row.coords_y },
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    urgent: parseJson(row.urgent, []),
    squad: (squadByMatch.get(row.id) || []).map((entry) => ({
      playerId: entry.player_id,
      role: entry.role,
      paid: Boolean(entry.paid),
      guestName: entry.guest_name || null,
      addedBy: entry.added_by || null,
    })),
    unread: unread.lobby[row.id] || 0,
    poll: {
      dark: row.poll_dark,
      white: row.poll_white,
      mine: votes.get(row.id) || null,
    },
    messages: (lobbyMessages.get(row.id) || []).map((message) => ({
      id: message.id,
      authorId: message.author_id,
      system: Boolean(message.system),
      quick: Boolean(message.quick),
      text: message.text,
      t: message.t,
    })),
  }))

  const channelMessages = group(
    await all('SELECT * FROM channel_messages ORDER BY rowid ASC'),
    'channel_id',
  )
  const channels = (await all('SELECT * FROM channels ORDER BY rowid ASC')).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    members: row.members,
    unread: unread.channel[row.id] || 0,
    messages: (channelMessages.get(row.id) || []).map((message) => ({
      id: message.id,
      authorId: message.author_id,
      text: message.text,
      t: message.t,
    })),
  }))

  const dmMessages = group(await all('SELECT * FROM dm_messages ORDER BY rowid ASC'), 'thread_id')
  const dms = (await all('SELECT * FROM dm_threads WHERE a_id = ? OR b_id = ? ORDER BY rowid ASC', playerId, playerId))
    .map((thread) => ({
      id: thread.id,
      playerId: thread.a_id === playerId ? thread.b_id : thread.a_id,
      unread: unread.dm[thread.id] || 0,
      messages: (dmMessages.get(thread.id) || []).map((message) => ({
        id: message.id,
        authorId: message.author_id,
        text: message.text,
        t: message.t,
      })),
    }))

  const historyCandidates = group(
    await all('SELECT * FROM history_candidates'),
    'history_id',
  )
  const historyVotes = new Map(
    (await all('SELECT history_id, candidate_id FROM history_votes WHERE voter_id = ?', playerId))
      .map((row) => [row.history_id, row.candidate_id]),
  )
  const history = (await all('SELECT * FROM history WHERE owner_id = ? ORDER BY kickoff DESC', playerId))
    .map((row) => ({
      id: row.id,
      venue: row.venue,
      date: row.kickoff,
      format: row.format,
      scoreFor: row.score_for,
      scoreAgainst: row.score_against,
      result: row.result,
      candidates: (historyCandidates.get(row.id) || []).map((entry) => entry.player_id),
      votedFor: historyVotes.get(row.id) || null,
    }))

  const notifications = (await all(
    'SELECT * FROM notifications WHERE player_id = ? ORDER BY rowid ASC',
    playerId,
  )).map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      icon: row.icon,
      unread: Boolean(row.unread),
    }))

  const inviteRows = await all(
    'SELECT * FROM invites WHERE from_id = ? OR to_id = ? ORDER BY created_at ASC',
    playerId,
    playerId,
  )
  const invites = inviteRows.map((row) => ({
    id: row.id,
    fromId: row.from_id,
    toId: row.to_id,
    status: row.status,
    createdAt: row.created_at,
  }))
  const friends = inviteRows
    .filter((row) => row.status === 'accepted')
    .map((row) => (row.from_id === playerId ? row.to_id : row.from_id))

  const paidMatchIds = matches
    .filter((match) => match.squad.some((entry) => entry.playerId === playerId && entry.paid))
    .map((match) => match.id)

  // Every account gets one free guest spot for a friend who is not on Matchday.
  const guestSpotUsed = Boolean(
    await get('SELECT 1 AS ok FROM squad WHERE added_by = ? AND guest_name IS NOT NULL', playerId),
  )

  return {
    me: mapPlayer(meRow),
    players,
    matches,
    channels,
    dms,
    history,
    notifications,
    paidMatchIds,
    guestSpotUsed,
    invites,
    friends,
    serverTime: nowIso(),
  }
}

async function addLobbyMessage(matchId, authorId, text, { system = false, quick = false } = {}) {
  await run(
    `INSERT INTO lobby_messages (id, match_id, author_id, system, quick, text, t, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    uid('msg'), matchId, authorId, system ? 1 : 0, quick ? 1 : 0, text, clock(), nowIso(),
  )

  if (!system && authorId) {
    const squad = await all('SELECT player_id FROM squad WHERE match_id = ?', matchId)
    for (const entry of squad) {
      if (entry.player_id !== authorId) await ensureUnread(entry.player_id, 'lobby', matchId)
    }
    // Only user-authored messages should wake devices; system notices stay in-app.
    try {
      const targets = squad.map((entry) => entry.player_id).filter((id) => id && id !== authorId)
      globalThis.matchdayNotifyPlayers?.(targets, {
        title: 'Matchday lobby',
        body: text,
        url: `/match/${matchId}`,
      })
    } catch {
      // Push is best-effort.
    }
  }
}

// Pins chosen on the map are projected onto the stylised city map so they still
// land in roughly the right place for people browsing the Explore map.
const MAP_BOUNDS = { north: 33.7, south: 33.46, west: -7.78, east: -7.44 }
function projectToMap(lat, lng) {
  const clamp = (value) => Math.min(96, Math.max(4, value))
  const x = ((lng - MAP_BOUNDS.west) / (MAP_BOUNDS.east - MAP_BOUNDS.west)) * 100
  const y = ((MAP_BOUNDS.north - lat) / (MAP_BOUNDS.north - MAP_BOUNDS.south)) * 100
  return {
    x: clamp(Number.isFinite(x) ? x : 50),
    y: clamp(Number.isFinite(y) ? y : 50),
  }
}

async function getMatch(matchId) {
  const match = await get('SELECT * FROM matches WHERE id = ?', matchId)
  if (!match) throw new HttpError(404, 'Match not found')
  return match
}

async function requireMember(matchId, playerId) {
  const member = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', matchId,
    playerId,)
  if (!member) throw new HttpError(403, 'Join this match to use the lobby chat')
}

export async function createMatch(playerId, input) {
  const me = await get('SELECT * FROM players WHERE id = ?', playerId)
  const venue = String(input.venue || '').trim()
  const neighborhood = String(input.neighborhood || '').trim()
  const kickoff = new Date(input.kickoff)
  if (!venue || !neighborhood) throw new HttpError(400, 'Venue and neighborhood are required')
  if (venue.length > 120 || neighborhood.length > 120) {
    throw new HttpError(400, 'Venue and neighborhood must be 120 characters or fewer')
  }
  if (Number.isNaN(kickoff.getTime())) throw new HttpError(400, 'Kickoff time is invalid')

  const lat = Number(input.lat)
  const lng = Number(input.lng)
  const hasPoint =
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  const coords = hasPoint
    ? projectToMap(lat, lng)
    : { x: Number(input.coords?.x) || 50, y: Number(input.coords?.y) || 50 }

  const maxPlayers = Math.min(60, Math.max(2, Number(input.maxPlayers) || 10))
  const price = Math.min(1000, Math.max(0, Number(input.price) || 0))
  const requestedFieldPrice = Number(input.fieldPrice)
  const fieldPrice =
    Number.isFinite(requestedFieldPrice) && requestedFieldPrice > 0
      ? Math.min(100000, Math.round(requestedFieldPrice))
      : null
  const duration = [60, 90].includes(Number(input.duration)) ? Number(input.duration) : 90
  // Any balanced format from 5v5 to 11v11 is valid.
  const validFormat = (value) => /^(5|6|7|8|9|10|11)v\1$/.test(String(value || ''))
  const skills = ['Casual', 'Balanced', 'Competitive']
  const id =
    typeof input.id === 'string' && /^[\w-]{3,64}$/.test(input.id) ? input.id : uid('m')
  if (await get('SELECT 1 AS ok FROM matches WHERE id = ?', id)) {
    throw new HttpError(409, 'That match id already exists')
  }

  await run(
    `INSERT INTO matches
      (id, city, venue, neighborhood, kickoff, duration, format, max_players, price, field_price,
       skill, visibility, host_id, surface, coords_x, coords_y, lat, lng, urgent, poll_dark,
       poll_white, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    String(input.city || 'Casablanca'),
    venue,
    neighborhood,
    kickoff.toISOString(),
    duration,
    validFormat(input.format) ? input.format : '7v7',
    maxPlayers,
    price,
    fieldPrice,
    skills.includes(input.skill) ? input.skill : 'Balanced',
    input.visibility === 'private' ? 'private' : 'public',
    playerId,
    input.surface || 'Artificial turf',
    coords.x,
    coords.y,
    hasPoint ? lat : null,
    hasPoint ? lng : null,
    JSON.stringify(Array.isArray(input.urgent) ? input.urgent : []),
    1,
    0,
    nowIso(),)

  await run(
    'INSERT INTO squad (match_id, player_id, role, paid, joined_at, added_by) VALUES (?, ?, ?, 0, ?, ?)',
    id, playerId, me.position, nowIso(), playerId,
  )
  await run('INSERT OR REPLACE INTO poll_votes (match_id, player_id, side) VALUES (?, ?, ?)', id,
    playerId,
    'dark',)
  await addLobbyMessage(id, null, `Lobby created by ${me.name}`, { system: true })
  return bootstrap(playerId)
}

// The host can fix the details of a published match from the lobby without
// cancelling it or losing the players who already joined.
export async function updateMatch(playerId, matchId, input = {}) {
  const match = await getMatch(matchId)
  if (match.host_id !== playerId) throw new HttpError(403, 'Only the host can edit this match')

  const updates = []
  const values = []

  if (input.venue !== undefined) {
    const venue = String(input.venue || '').trim()
    if (!venue || venue.length > 120) throw new HttpError(400, 'Venue must be 1-120 characters')
    updates.push('venue = ?')
    values.push(venue)
  }
  if (input.neighborhood !== undefined) {
    const neighborhood = String(input.neighborhood || '').trim()
    if (!neighborhood || neighborhood.length > 120) {
      throw new HttpError(400, 'Neighborhood must be 1-120 characters')
    }
    updates.push('neighborhood = ?')
    values.push(neighborhood)
  }
  if (input.kickoff !== undefined) {
    const kickoff = new Date(input.kickoff)
    if (Number.isNaN(kickoff.getTime())) throw new HttpError(400, 'Kickoff time is invalid')
    updates.push('kickoff = ?')
    values.push(kickoff.toISOString())
  }
  if (input.duration !== undefined) {
    updates.push('duration = ?')
    values.push([60, 90].includes(Number(input.duration)) ? Number(input.duration) : 90)
  }
  if (input.fieldPrice !== undefined) {
    const fieldPrice = Number(input.fieldPrice)
    updates.push('field_price = ?')
    values.push(
      Number.isFinite(fieldPrice) && fieldPrice > 0 ? Math.min(100000, Math.round(fieldPrice)) : null,
    )
  }
  if (input.price !== undefined) {
    updates.push('price = ?')
    values.push(Math.min(1000, Math.max(0, Number(input.price) || 0)))
  }
  if (input.skill !== undefined && ['Casual', 'Balanced', 'Competitive'].includes(input.skill)) {
    updates.push('skill = ?')
    values.push(input.skill)
  }

  if (!updates.length) return bootstrap(playerId)
  await run(`UPDATE matches SET ${updates.join(', ')} WHERE id = ?`, ...values, matchId)
  await addLobbyMessage(matchId, null, 'The host updated the match details', { system: true })
  return bootstrap(playerId)
}

async function deleteMatchRows(matchId) {
  await run('DELETE FROM squad WHERE match_id = ?', matchId)
  await run('DELETE FROM poll_votes WHERE match_id = ?', matchId)
  await run('DELETE FROM lobby_messages WHERE match_id = ?', matchId)
  await run('DELETE FROM unread WHERE kind = ? AND ref_id = ?', 'lobby', matchId)
  await run('DELETE FROM waitlist WHERE match_id = ?', matchId)
  await run('DELETE FROM feedback WHERE match_id = ?', matchId)
  await run('DELETE FROM matches WHERE id = ?', matchId)
}

export async function deleteMatch(playerId, matchId) {
  const match = await getMatch(matchId)
  if (match.host_id !== playerId) throw new HttpError(403, 'Only the host can delete this match')
  await deleteMatchRows(matchId)
  return bootstrap(playerId)
}

export async function deleteAccount(playerId) {
  const hosted = await all('SELECT id FROM matches WHERE host_id = ?', playerId)
  for (const match of hosted) await deleteMatchRows(match.id)

  // Remove this player from other matches' squads and waitlists.
  await run('DELETE FROM squad WHERE player_id = ?', playerId)
  await run('DELETE FROM poll_votes WHERE player_id = ?', playerId)
  await run('DELETE FROM waitlist WHERE player_id = ?', playerId)
  await run('DELETE FROM feedback WHERE from_player_id = ? OR to_player_id = ?', playerId, playerId)

  // Direct messages and channels.
  const threads = await all('SELECT id FROM dm_threads WHERE a_id = ? OR b_id = ?', playerId, playerId)
  for (const thread of threads) {
    await run('DELETE FROM dm_messages WHERE thread_id = ?', thread.id)
  }
  await run('DELETE FROM dm_threads WHERE a_id = ? OR b_id = ?', playerId, playerId)
  await run('DELETE FROM channel_messages WHERE author_id = ?', playerId)
  await run('DELETE FROM lobby_messages WHERE author_id = ?', playerId)

  // History and MVP voting.
  const histories = await all('SELECT id FROM history WHERE owner_id = ?', playerId)
  for (const history of histories) {
    await run('DELETE FROM history_candidates WHERE history_id = ?', history.id)
    await run('DELETE FROM history_votes WHERE history_id = ?', history.id)
  }
  await run('DELETE FROM history WHERE owner_id = ?', playerId)
  await run('DELETE FROM history_votes WHERE voter_id = ? OR candidate_id = ?', playerId, playerId)
  await run('DELETE FROM history_candidates WHERE player_id = ?', playerId)

  // Invites and reports.
  await run('DELETE FROM invites WHERE from_id = ? OR to_id = ?', playerId, playerId)
  await run('DELETE FROM reports WHERE reporter_id = ? OR target_id = ?', playerId, playerId)

  // Unread and notifications.
  await run('DELETE FROM unread WHERE player_id = ?', playerId)
  await run('DELETE FROM notifications WHERE player_id = ?', playerId)
  await run('DELETE FROM push_subscriptions WHERE player_id = ?', playerId)

  // Auth-related rows.
  await run('DELETE FROM email_changes WHERE player_id = ?', playerId)
  await run('DELETE FROM password_resets WHERE player_id = ?', playerId)
  await run('DELETE FROM sessions WHERE player_id = ?', playerId)

  await run('DELETE FROM players WHERE id = ?', playerId)
  return { ok: true }
}

export async function joinWaitlist(playerId, matchId) {
  await getMatch(matchId)
  const member = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', matchId, playerId)
  if (member) return bootstrap(playerId)
  await run(
    'INSERT OR IGNORE INTO waitlist (match_id, player_id, created_at) VALUES (?, ?, ?)',
    matchId,
    playerId,
    nowIso(),
  )
  return bootstrap(playerId)
}

export async function leaveMatch(playerId, matchId) {
  await getMatch(matchId)
  const member = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', matchId, playerId)
  if (!member) return bootstrap(playerId)
  await run('DELETE FROM squad WHERE match_id = ? AND player_id = ?', matchId, playerId)

  const next = await get('SELECT player_id FROM waitlist WHERE match_id = ? ORDER BY created_at ASC LIMIT 1', matchId)
  if (next?.player_id) {
    await run('DELETE FROM waitlist WHERE match_id = ? AND player_id = ?', matchId, next.player_id)
    const player = await get('SELECT name, position FROM players WHERE id = ?', next.player_id)
    await run(
      'INSERT INTO squad (match_id, player_id, role, paid, joined_at, added_by) VALUES (?, ?, ?, 0, ?, ?)',
      matchId,
      next.player_id,
      player?.position || 'MID',
      nowIso(),
      next.player_id,
    )
    await addLobbyMessage(matchId, null, `${player?.name || 'A player'} was promoted from the waitlist`, {
      system: true,
    })
    globalThis.matchdayNotifyPlayers?.([next.player_id], {
      title: 'Matchday',
      body: 'You were promoted from the waitlist',
      url: `/match/${matchId}`,
    })
  }
  const me = await get('SELECT name FROM players WHERE id = ?', playerId)
  await addLobbyMessage(matchId, null, `${me?.name || 'A player'} left the squad`, { system: true })
  return bootstrap(playerId)
}

export async function markNoShow(hostId, matchId, targetId) {
  const match = await getMatch(matchId)
  if (match.host_id !== hostId) throw new HttpError(403, 'Only the host can mark no-shows')
  await run('UPDATE players SET reliability = CASE WHEN reliability >= 5 THEN reliability - 5 ELSE 0 END WHERE id = ?', targetId)
  await addLobbyMessage(matchId, null, 'A no-show was recorded', { system: true })
  return bootstrap(hostId)
}

export async function submitFeedback(fromId, matchId, toPlayerId, rating, comment = '') {
  await getMatch(matchId)
  const existing = await get(
    'SELECT id FROM feedback WHERE match_id = ? AND from_player_id = ? AND to_player_id = ?',
    matchId,
    fromId,
    toPlayerId,
  )
  if (existing) return bootstrap(fromId)
  const cleanRating = Math.max(1, Math.min(5, Number(rating) || 3))
  await run(
    'INSERT INTO feedback (id, match_id, from_player_id, to_player_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    uid('feedback'),
    matchId,
    fromId,
    toPlayerId,
    cleanRating,
    String(comment || '').trim().slice(0, 280) || null,
    nowIso(),
  )
  // Nudge reliability up or down based on the rating.
  if (cleanRating >= 4) {
    await run('UPDATE players SET reliability = CASE WHEN reliability <= 97 THEN reliability + 2 ELSE 99 END WHERE id = ?', toPlayerId)
  } else if (cleanRating <= 2) {
    await run('UPDATE players SET reliability = CASE WHEN reliability >= 3 THEN reliability - 2 ELSE 0 END WHERE id = ?', toPlayerId)
  }
  return bootstrap(fromId)
}

export async function joinMatch(playerId, matchId, role) {
  const match = await getMatch(matchId)
  const existing = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', matchId,
    playerId,)
  if (existing) return bootstrap(playerId)

  const { n } = await get('SELECT COUNT(*) AS n FROM squad WHERE match_id = ?', matchId)
  if (n >= match.max_players) throw new HttpError(409, 'This match is already full')

  const me = await get('SELECT * FROM players WHERE id = ?', playerId)
  const chosenRole = ['GK', 'DEF', 'MID', 'FWD'].includes(role) ? role : me.position
  if (chosenRole === 'GK') {
    const keeper = await get("SELECT 1 AS ok FROM squad WHERE match_id = ? AND role = 'GK'", matchId)
    if (keeper) throw new HttpError(409, 'The goalkeeper spot is already taken')
  }
  await run(
    'INSERT INTO squad (match_id, player_id, role, paid, joined_at, added_by) VALUES (?, ?, ?, 0, ?, ?)',
    matchId, playerId, chosenRole, nowIso(), playerId,
  )
  await addLobbyMessage(matchId, null, `${me.name} joined the squad`, { system: true })
  await clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export async function lockSpot(playerId, matchId) {
  await getMatch(matchId)
  await requireMember(matchId, playerId)
  await run('UPDATE squad SET paid = 1 WHERE match_id = ? AND player_id = ?', matchId, playerId)
  return bootstrap(playerId)
}

// A member can save a place in the lineup for a friend who does not have an
// account yet. The first one is free, but only one per player.
export async function addGuestSpot(playerId, matchId, input = {}) {
  const match = await getMatch(matchId)
  await requireMember(matchId, playerId)

  const name = String(input.name || '').trim()
  if (name.length < 2 || name.length > 40) {
    throw new HttpError(400, 'Give your guest a name between 2 and 40 characters')
  }

  const alreadyUsed = await get(
    'SELECT 1 AS ok FROM squad WHERE added_by = ? AND guest_name IS NOT NULL', playerId,
  )
  if (alreadyUsed) throw new HttpError(409, 'You already used your free guest spot')

  const { n } = await get('SELECT COUNT(*) AS n FROM squad WHERE match_id = ?', matchId)
  if (n >= match.max_players) throw new HttpError(409, 'This match is already full')

  const me = await get('SELECT * FROM players WHERE id = ?', playerId)
  const role = ['GK', 'DEF', 'MID', 'FWD'].includes(input.role) ? input.role : 'MID'
  // There is exactly one goalkeeper place in a lineup.
  if (role === 'GK') {
    const keeper = await get("SELECT 1 AS ok FROM squad WHERE match_id = ? AND role = 'GK'", matchId)
    if (keeper) throw new HttpError(409, 'The goalkeeper spot is already taken')
  }
  await run(
    `INSERT INTO squad (match_id, player_id, role, paid, joined_at, guest_name, added_by)
     VALUES (?, ?, ?, 1, ?, ?, ?)`,
    matchId, uid('guest'), role, nowIso(), name, playerId,
  )
  await addLobbyMessage(matchId, null, `${me.name} added ${name} as a guest — free spot, no account needed`, {
    system: true,
  })
  return bootstrap(playerId)
}

export async function votePoll(playerId, matchId, side) {
  const match = await getMatch(matchId)
  if (!['dark', 'white'].includes(side)) throw new HttpError(400, 'Unknown poll option')

  const existing = await get('SELECT side FROM poll_votes WHERE match_id = ? AND player_id = ?', matchId,
    playerId,)
  let dark = match.poll_dark
  let white = match.poll_white

  if (existing?.side === side) {
    if (side === 'dark') dark = Math.max(0, dark - 1)
    else white = Math.max(0, white - 1)
    await run('DELETE FROM poll_votes WHERE match_id = ? AND player_id = ?', matchId, playerId)
  } else {
    if (existing?.side === 'dark') dark = Math.max(0, dark - 1)
    if (existing?.side === 'white') white = Math.max(0, white - 1)
    if (side === 'dark') dark += 1
    else white += 1
    await run(
      'INSERT INTO poll_votes (match_id, player_id, side) VALUES (?, ?, ?) ON CONFLICT(match_id, player_id) DO UPDATE SET side = excluded.side',
      matchId, playerId, side,
    )
  }

  await run('UPDATE matches SET poll_dark = ?, poll_white = ? WHERE id = ?', dark, white, matchId)
  return bootstrap(playerId)
}

export async function postLobbyMessage(playerId, matchId, text, quick = false) {
  await getMatch(matchId)
  await requireMember(matchId, playerId)
  const clean = cleanMessage(text)
  await addLobbyMessage(matchId, playerId, clean, { quick })
  await clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export async function markLobbyRead(playerId, matchId) {
  await clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export async function postChannelMessage(playerId, channelId, text) {
  const channel = await get('SELECT * FROM channels WHERE id = ?', channelId)
  if (!channel) throw new HttpError(404, 'Channel not found')
  const clean = cleanMessage(text)

  await run(
    'INSERT INTO channel_messages (id, channel_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('msg'), channelId, playerId, clean, clock(), nowIso(),
  )

  for (const player of await all('SELECT id FROM players')) {
    if (player.id !== playerId) await ensureUnread(player.id, 'channel', channelId)
  }
  await clearUnread(playerId, 'channel', channelId)
  return bootstrap(playerId)
}

export async function markChannelRead(playerId, channelId) {
  await clearUnread(playerId, 'channel', channelId)
  return bootstrap(playerId)
}

async function findThread(playerId, peerId) {
  const [a, b] = [playerId, peerId].sort()
  return await get('SELECT * FROM dm_threads WHERE a_id = ? AND b_id = ?', a, b)
}

export async function ensureDm(playerId, peerId) {
  if (playerId === peerId) throw new HttpError(400, 'You cannot message yourself')
  if (!(await playerExists(peerId))) throw new HttpError(404, 'Player not found')
  if (!(await findThread(playerId, peerId))) {
    const [a, b] = [playerId, peerId].sort()
    await run('INSERT INTO dm_threads (id, a_id, b_id, created_at) VALUES (?, ?, ?, ?)', `dm-${peerId}`,
      a,
      b,
      nowIso(),)
  }
  return bootstrap(playerId)
}

export async function postDmMessage(playerId, peerId, text) {
  if (playerId === peerId) throw new HttpError(400, 'You cannot message yourself')
  const clean = cleanMessage(text)
  await ensureDm(playerId, peerId)
  const thread = await findThread(playerId, peerId)
  if (!thread) throw new HttpError(404, 'Conversation not found')

  await run(
    'INSERT INTO dm_messages (id, thread_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('msg'), thread.id, playerId, clean, clock(), nowIso(),
  )

  await ensureUnread(peerId, 'dm', thread.id)
  await clearUnread(playerId, 'dm', thread.id)
  return bootstrap(playerId)
}

export async function markDmRead(playerId, peerId) {
  const thread = await findThread(playerId, peerId)
  if (thread) await clearUnread(playerId, 'dm', thread.id)
  return bootstrap(playerId)
}

export async function voteMvp(playerId, historyId, candidateId) {
  const entry = await get('SELECT * FROM history WHERE id = ? AND owner_id = ?', historyId, playerId)
  if (!entry) throw new HttpError(404, 'Match history entry not found')
  const candidate = await get(
    'SELECT 1 AS ok FROM history_candidates WHERE history_id = ? AND player_id = ?',
    historyId, candidateId,
  )
  if (!candidate) throw new HttpError(400, 'That player is not a candidate')
  await run(
    'INSERT INTO history_votes (history_id, voter_id, candidate_id) VALUES (?, ?, ?) ON CONFLICT(history_id, voter_id) DO UPDATE SET candidate_id = excluded.candidate_id',
    historyId, playerId, candidateId,
  )
  return bootstrap(playerId)
}

export async function markNotificationsRead(playerId) {
  await run('UPDATE notifications SET unread = 0 WHERE player_id = ?', playerId)
  return bootstrap(playerId)
}

// Channels are app-level, not demo content: every deployment starts with the
// three locker-room rooms and no matches, players or messages.
export async function ensureChannels() {
  for (const channel of defaultChannels) {
    await run(
      'INSERT OR IGNORE INTO channels (id, slug, name, description, members) VALUES (?, ?, ?, ?, ?)',
      channel.id,
      channel.slug,
      channel.name,
      channel.description,
      channel.members,
    )
  }
}

await run("UPDATE players SET verified = 1 WHERE lower(email) = 'bilalelaouab16@gmail.com'")

await ensureChannels()
console.log('[matchday] database ready', useTurso ? tursoUrl : (process.env.MATCHDAY_DB || 'local'))

export async function closeDb() {
  if (useTurso && tursoClient) {
    try {
      tursoClient.close()
    } catch {
      /* ignore */
    }
  } else if (localDb) {
    try {
      localDb.close()
    } catch {
      /* ignore */
    }
  }
}
