import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  players as seedPlayers,
  seedChannels,
  seedDms,
  pastMatches as seedHistory,
  seedMatches,
  seedNotifications,
} from '../src/data/seed.js'

const here = dirname(fileURLToPath(import.meta.url))
const dbPath = process.env.MATCHDAY_DB || join(here, 'data', 'matchday.db')
mkdirSync(dirname(dbPath), { recursive: true })

export const db = new DatabaseSync(dbPath)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    position TEXT,
    foot TEXT,
    matches_played INTEGER DEFAULT 0,
    mvps INTEGER DEFAULT 0,
    reliability INTEGER DEFAULT 0,
    neighborhood TEXT,
    since TEXT,
    bio TEXT
  );

  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    venue TEXT NOT NULL,
    neighborhood TEXT,
    kickoff TEXT NOT NULL,
    duration INTEGER,
    format TEXT,
    max_players INTEGER,
    price INTEGER,
    skill TEXT,
    visibility TEXT,
    host_id TEXT,
    surface TEXT,
    coords_x REAL,
    coords_y REAL,
    urgent TEXT,
    poll_dark INTEGER DEFAULT 0,
    poll_white INTEGER DEFAULT 0,
    created_at TEXT
  );

  CREATE TABLE IF NOT EXISTS squad (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    role TEXT,
    paid INTEGER DEFAULT 0,
    joined_at TEXT,
    PRIMARY KEY (match_id, player_id)
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    side TEXT NOT NULL,
    PRIMARY KEY (match_id, player_id)
  );

  CREATE TABLE IF NOT EXISTS lobby_messages (
    id TEXT PRIMARY KEY,
    match_id TEXT NOT NULL,
    author_id TEXT,
    system INTEGER DEFAULT 0,
    quick INTEGER DEFAULT 0,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  );

  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    slug TEXT,
    name TEXT,
    description TEXT,
    members INTEGER
  );

  CREATE TABLE IF NOT EXISTS channel_messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    author_id TEXT,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  );

  CREATE TABLE IF NOT EXISTS dm_threads (
    id TEXT PRIMARY KEY,
    a_id TEXT NOT NULL,
    b_id TEXT NOT NULL,
    created_at TEXT,
    UNIQUE (a_id, b_id)
  );

  CREATE TABLE IF NOT EXISTS dm_messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    author_id TEXT,
    text TEXT NOT NULL,
    t TEXT,
    created_at TEXT
  );

  CREATE TABLE IF NOT EXISTS unread (
    player_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    count INTEGER DEFAULT 0,
    PRIMARY KEY (player_id, kind, ref_id)
  );

  CREATE TABLE IF NOT EXISTS history (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    venue TEXT,
    kickoff TEXT,
    format TEXT,
    score_for INTEGER,
    score_against INTEGER,
    result TEXT
  );

  CREATE TABLE IF NOT EXISTS history_candidates (
    history_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    PRIMARY KEY (history_id, player_id)
  );

  CREATE TABLE IF NOT EXISTS history_votes (
    history_id TEXT NOT NULL,
    voter_id TEXT NOT NULL,
    candidate_id TEXT NOT NULL,
    PRIMARY KEY (history_id, voter_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    title TEXT,
    body TEXT,
    icon TEXT,
    unread INTEGER DEFAULT 1
  );
`)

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

const stmt = (sql) => db.prepare(sql)
const group = (rows, key) => {
  const map = new Map()
  for (const row of rows) {
    const list = map.get(row[key]) || []
    list.push(row)
    map.set(row[key], list)
  }
  return map
}

function ensureUnread(playerId, kind, refId, delta = 1) {
  stmt(
    `INSERT INTO unread (player_id, kind, ref_id, count) VALUES (?, ?, ?, ?)
     ON CONFLICT(player_id, kind, ref_id) DO UPDATE SET count = count + ?`,
  ).run(playerId, kind, refId, delta, delta)
}

function clearUnread(playerId, kind, refId) {
  stmt('DELETE FROM unread WHERE player_id = ? AND kind = ? AND ref_id = ?').run(playerId, kind, refId)
}

function unreadFor(playerId) {
  const rows = stmt('SELECT kind, ref_id, count FROM unread WHERE player_id = ?').all(playerId)
  const map = { lobby: {}, channel: {}, dm: {} }
  for (const row of rows) map[row.kind][row.ref_id] = row.count
  return map
}

function mapPlayer(row) {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    foot: row.foot,
    matches: row.matches_played,
    mvps: row.mvps,
    reliability: row.reliability,
    neighborhood: row.neighborhood,
    since: row.since,
    bio: row.bio,
  }
}

export function playerExists(playerId) {
  return Boolean(stmt('SELECT 1 AS ok FROM players WHERE id = ?').get(playerId))
}

export function resetDemo() {
  for (const table of [
    'players',
    'matches',
    'squad',
    'poll_votes',
    'lobby_messages',
    'channels',
    'channel_messages',
    'dm_threads',
    'dm_messages',
    'unread',
    'history',
    'history_candidates',
    'history_votes',
    'notifications',
  ]) {
    db.exec(`DELETE FROM ${table}`)
  }
  seed()
}

export function bootstrap(playerId) {
  const meRow = stmt('SELECT * FROM players WHERE id = ?').get(playerId)
  if (!meRow) return null

  const players = stmt('SELECT * FROM players').all().map(mapPlayer)
  const unread = unreadFor(playerId)

  const squadByMatch = group(stmt('SELECT * FROM squad').all(), 'match_id')
  const lobbyMessages = group(
    stmt('SELECT * FROM lobby_messages ORDER BY rowid ASC').all(),
    'match_id',
  )
  const votes = new Map(
    stmt('SELECT match_id, side FROM poll_votes WHERE player_id = ?')
      .all(playerId)
      .map((row) => [row.match_id, row.side]),
  )

  const matches = stmt('SELECT * FROM matches ORDER BY kickoff ASC').all().map((row) => ({
    id: row.id,
    city: row.city,
    venue: row.venue,
    neighborhood: row.neighborhood,
    kickoff: row.kickoff,
    duration: row.duration,
    format: row.format,
    maxPlayers: row.max_players,
    price: row.price,
    skill: row.skill,
    visibility: row.visibility,
    hostId: row.host_id,
    surface: row.surface,
    coords: { x: row.coords_x, y: row.coords_y },
    urgent: parseJson(row.urgent, []),
    squad: (squadByMatch.get(row.id) || []).map((entry) => ({
      playerId: entry.player_id,
      role: entry.role,
      paid: Boolean(entry.paid),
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
    stmt('SELECT * FROM channel_messages ORDER BY rowid ASC').all(),
    'channel_id',
  )
  const channels = stmt('SELECT * FROM channels ORDER BY rowid ASC').all().map((row) => ({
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

  const dmMessages = group(stmt('SELECT * FROM dm_messages ORDER BY rowid ASC').all(), 'thread_id')
  const dms = stmt('SELECT * FROM dm_threads WHERE a_id = ? OR b_id = ? ORDER BY rowid ASC')
    .all(playerId, playerId)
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
    stmt('SELECT * FROM history_candidates').all(),
    'history_id',
  )
  const historyVotes = new Map(
    stmt('SELECT history_id, candidate_id FROM history_votes WHERE voter_id = ?')
      .all(playerId)
      .map((row) => [row.history_id, row.candidate_id]),
  )
  const history = stmt('SELECT * FROM history WHERE owner_id = ? ORDER BY kickoff DESC')
    .all(playerId)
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

  const notifications = stmt(
    'SELECT * FROM notifications WHERE player_id = ? ORDER BY rowid ASC',
  )
    .all(playerId)
    .map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      icon: row.icon,
      unread: Boolean(row.unread),
    }))

  const paidMatchIds = matches
    .filter((match) => match.squad.some((entry) => entry.playerId === playerId && entry.paid))
    .map((match) => match.id)

  return {
    me: mapPlayer(meRow),
    players,
    matches,
    channels,
    dms,
    history,
    notifications,
    paidMatchIds,
    serverTime: nowIso(),
  }
}

function addLobbyMessage(matchId, authorId, text, { system = false, quick = false } = {}) {
  stmt(
    `INSERT INTO lobby_messages (id, match_id, author_id, system, quick, text, t, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(uid('msg'), matchId, authorId, system ? 1 : 0, quick ? 1 : 0, text, clock(), nowIso())

  if (!system && authorId) {
    const squad = stmt('SELECT player_id FROM squad WHERE match_id = ?').all(matchId)
    for (const entry of squad) {
      if (entry.player_id !== authorId) ensureUnread(entry.player_id, 'lobby', matchId)
    }
  }
}

function getMatch(matchId) {
  const match = stmt('SELECT * FROM matches WHERE id = ?').get(matchId)
  if (!match) throw new HttpError(404, 'Match not found')
  return match
}

function requireMember(matchId, playerId) {
  const member = stmt('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?').get(
    matchId,
    playerId,
  )
  if (!member) throw new HttpError(403, 'Join this match to use the lobby chat')
}

export function createMatch(playerId, input) {
  const me = stmt('SELECT * FROM players WHERE id = ?').get(playerId)
  const venue = String(input.venue || '').trim()
  const neighborhood = String(input.neighborhood || '').trim()
  const kickoff = new Date(input.kickoff)
  if (!venue || !neighborhood) throw new HttpError(400, 'Venue and neighborhood are required')
  if (venue.length > 120 || neighborhood.length > 120) {
    throw new HttpError(400, 'Venue and neighborhood must be 120 characters or fewer')
  }
  if (Number.isNaN(kickoff.getTime())) throw new HttpError(400, 'Kickoff time is invalid')

  const maxPlayers = Math.min(60, Math.max(2, Number(input.maxPlayers) || 10))
  const price = Math.min(1000, Math.max(0, Number(input.price) || 0))
  const duration = [60, 90].includes(Number(input.duration)) ? Number(input.duration) : 90
  const formats = ['5v5', '7v7', '11v11']
  const skills = ['Casual', 'Balanced', 'Competitive']
  const id =
    typeof input.id === 'string' && /^[\w-]{3,64}$/.test(input.id) ? input.id : uid('m')
  if (stmt('SELECT 1 AS ok FROM matches WHERE id = ?').get(id)) {
    throw new HttpError(409, 'That match id already exists')
  }

  stmt(
    `INSERT INTO matches
      (id, city, venue, neighborhood, kickoff, duration, format, max_players, price, skill,
       visibility, host_id, surface, coords_x, coords_y, urgent, poll_dark, poll_white, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    String(input.city || 'Casablanca'),
    venue,
    neighborhood,
    kickoff.toISOString(),
    duration,
    formats.includes(input.format) ? input.format : '7v7',
    maxPlayers,
    price,
    skills.includes(input.skill) ? input.skill : 'Balanced',
    input.visibility === 'private' ? 'private' : 'public',
    playerId,
    input.surface || 'Artificial turf',
    Number(input.coords?.x) || 50,
    Number(input.coords?.y) || 50,
    JSON.stringify(Array.isArray(input.urgent) ? input.urgent : []),
    1,
    0,
    nowIso(),
  )

  stmt('INSERT INTO squad (match_id, player_id, role, paid, joined_at) VALUES (?, ?, ?, 0, ?)').run(
    id,
    playerId,
    me.position,
    nowIso(),
  )
  stmt('INSERT OR REPLACE INTO poll_votes (match_id, player_id, side) VALUES (?, ?, ?)').run(
    id,
    playerId,
    'dark',
  )
  addLobbyMessage(id, null, `Lobby created by ${me.name}`, { system: true })
  return bootstrap(playerId)
}

export function joinMatch(playerId, matchId, role) {
  const match = getMatch(matchId)
  const existing = stmt('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?').get(
    matchId,
    playerId,
  )
  if (existing) return bootstrap(playerId)

  const { n } = stmt('SELECT COUNT(*) AS n FROM squad WHERE match_id = ?').get(matchId)
  if (n >= match.max_players) throw new HttpError(409, 'This match is already full')

  const me = stmt('SELECT * FROM players WHERE id = ?').get(playerId)
  const chosenRole = ['GK', 'DEF', 'MID', 'FWD'].includes(role) ? role : me.position
  stmt('INSERT INTO squad (match_id, player_id, role, paid, joined_at) VALUES (?, ?, ?, 0, ?)').run(
    matchId,
    playerId,
    chosenRole,
    nowIso(),
  )
  addLobbyMessage(matchId, null, `${me.name} joined the squad`, { system: true })
  clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export function lockSpot(playerId, matchId) {
  getMatch(matchId)
  requireMember(matchId, playerId)
  stmt('UPDATE squad SET paid = 1 WHERE match_id = ? AND player_id = ?').run(matchId, playerId)
  return bootstrap(playerId)
}

export function votePoll(playerId, matchId, side) {
  const match = getMatch(matchId)
  if (!['dark', 'white'].includes(side)) throw new HttpError(400, 'Unknown poll option')

  const existing = stmt('SELECT side FROM poll_votes WHERE match_id = ? AND player_id = ?').get(
    matchId,
    playerId,
  )
  let dark = match.poll_dark
  let white = match.poll_white

  if (existing?.side === side) {
    if (side === 'dark') dark = Math.max(0, dark - 1)
    else white = Math.max(0, white - 1)
    stmt('DELETE FROM poll_votes WHERE match_id = ? AND player_id = ?').run(matchId, playerId)
  } else {
    if (existing?.side === 'dark') dark = Math.max(0, dark - 1)
    if (existing?.side === 'white') white = Math.max(0, white - 1)
    if (side === 'dark') dark += 1
    else white += 1
    stmt(
      'INSERT INTO poll_votes (match_id, player_id, side) VALUES (?, ?, ?) ON CONFLICT(match_id, player_id) DO UPDATE SET side = excluded.side',
    ).run(matchId, playerId, side)
  }

  stmt('UPDATE matches SET poll_dark = ?, poll_white = ? WHERE id = ?').run(dark, white, matchId)
  return bootstrap(playerId)
}

export function postLobbyMessage(playerId, matchId, text, quick = false) {
  getMatch(matchId)
  requireMember(matchId, playerId)
  const clean = cleanMessage(text)
  addLobbyMessage(matchId, playerId, clean, { quick })
  clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export function markLobbyRead(playerId, matchId) {
  clearUnread(playerId, 'lobby', matchId)
  return bootstrap(playerId)
}

export function postChannelMessage(playerId, channelId, text) {
  const channel = stmt('SELECT * FROM channels WHERE id = ?').get(channelId)
  if (!channel) throw new HttpError(404, 'Channel not found')
  const clean = cleanMessage(text)

  stmt(
    'INSERT INTO channel_messages (id, channel_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(uid('msg'), channelId, playerId, clean, clock(), nowIso())

  for (const player of stmt('SELECT id FROM players').all()) {
    if (player.id !== playerId) ensureUnread(player.id, 'channel', channelId)
  }
  clearUnread(playerId, 'channel', channelId)
  return bootstrap(playerId)
}

export function markChannelRead(playerId, channelId) {
  clearUnread(playerId, 'channel', channelId)
  return bootstrap(playerId)
}

function findThread(playerId, peerId) {
  const [a, b] = [playerId, peerId].sort()
  return stmt('SELECT * FROM dm_threads WHERE a_id = ? AND b_id = ?').get(a, b)
}

export function ensureDm(playerId, peerId) {
  if (playerId === peerId) throw new HttpError(400, 'You cannot message yourself')
  if (!playerExists(peerId)) throw new HttpError(404, 'Player not found')
  if (!findThread(playerId, peerId)) {
    const [a, b] = [playerId, peerId].sort()
    stmt('INSERT INTO dm_threads (id, a_id, b_id, created_at) VALUES (?, ?, ?, ?)').run(
      `dm-${peerId}`,
      a,
      b,
      nowIso(),
    )
  }
  return bootstrap(playerId)
}

export function postDmMessage(playerId, peerId, text) {
  if (playerId === peerId) throw new HttpError(400, 'You cannot message yourself')
  const clean = cleanMessage(text)
  ensureDm(playerId, peerId)
  const thread = findThread(playerId, peerId)

  stmt(
    'INSERT INTO dm_messages (id, thread_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(uid('msg'), thread.id, playerId, clean, clock(), nowIso())

  ensureUnread(peerId, 'dm', thread.id)
  clearUnread(playerId, 'dm', thread.id)
  return bootstrap(playerId)
}

export function markDmRead(playerId, peerId) {
  const thread = findThread(playerId, peerId)
  if (thread) clearUnread(playerId, 'dm', thread.id)
  return bootstrap(playerId)
}

export function voteMvp(playerId, historyId, candidateId) {
  const entry = stmt('SELECT * FROM history WHERE id = ? AND owner_id = ?').get(historyId, playerId)
  if (!entry) throw new HttpError(404, 'Match history entry not found')
  const candidate = stmt(
    'SELECT 1 AS ok FROM history_candidates WHERE history_id = ? AND player_id = ?',
  ).get(historyId, candidateId)
  if (!candidate) throw new HttpError(400, 'That player is not a candidate')
  stmt(
    'INSERT INTO history_votes (history_id, voter_id, candidate_id) VALUES (?, ?, ?) ON CONFLICT(history_id, voter_id) DO UPDATE SET candidate_id = excluded.candidate_id',
  ).run(historyId, playerId, candidateId)
  return bootstrap(playerId)
}

export function markNotificationsRead(playerId) {
  stmt('UPDATE notifications SET unread = 0 WHERE player_id = ?').run(playerId)
  return bootstrap(playerId)
}

export function countMatches(playerId) {
  return stmt('SELECT COUNT(*) AS n FROM matches WHERE host_id = ?').get(playerId).n
}

function seed() {
  const insertPlayer = stmt(
    `INSERT INTO players (id, name, position, foot, matches_played, mvps, reliability, neighborhood, since, bio)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const player of seedPlayers) {
    insertPlayer.run(
      player.id,
      player.name,
      player.position,
      player.foot,
      player.matches,
      player.mvps,
      player.reliability,
      player.neighborhood,
      player.since,
      player.bio,
    )
  }

  const insertMatch = stmt(
    `INSERT INTO matches
      (id, city, venue, neighborhood, kickoff, duration, format, max_players, price, skill,
       visibility, host_id, surface, coords_x, coords_y, urgent, poll_dark, poll_white, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertSquad = stmt(
    'INSERT INTO squad (match_id, player_id, role, paid, joined_at) VALUES (?, ?, ?, 0, ?)',
  )
  const insertLobbyMessage = stmt(
    `INSERT INTO lobby_messages (id, match_id, author_id, system, quick, text, t, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )

  for (const match of seedMatches) {
    insertMatch.run(
      match.id,
      match.city,
      match.venue,
      match.neighborhood,
      match.kickoff,
      match.duration,
      match.format,
      match.maxPlayers,
      match.price,
      match.skill,
      match.visibility,
      match.hostId,
      match.surface,
      match.coords.x,
      match.coords.y,
      JSON.stringify(match.urgent || []),
      match.poll.dark,
      match.poll.white,
      nowIso(),
    )
    for (const entry of match.squad) {
      insertSquad.run(match.id, entry.playerId, entry.role, nowIso())
    }
    for (const message of match.messages) {
      insertLobbyMessage.run(
        message.id,
        match.id,
        message.authorId,
        message.system ? 1 : 0,
        message.quick ? 1 : 0,
        message.text,
        message.t,
        nowIso(),
      )
    }
    if (match.unread > 0) ensureUnread('p-youssef', 'lobby', match.id, match.unread)
  }

  const insertChannel = stmt(
    'INSERT INTO channels (id, slug, name, description, members) VALUES (?, ?, ?, ?, ?)',
  )
  const insertChannelMessage = stmt(
    'INSERT INTO channel_messages (id, channel_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
  for (const channel of seedChannels) {
    insertChannel.run(channel.id, channel.slug, channel.name, channel.description, channel.members)
    for (const message of channel.messages) {
      insertChannelMessage.run(
        message.id,
        channel.id,
        message.authorId,
        message.text,
        message.t,
        nowIso(),
      )
    }
    if (channel.unread > 0) ensureUnread('p-youssef', 'channel', channel.id, channel.unread)
  }

  const insertThread = stmt(
    'INSERT INTO dm_threads (id, a_id, b_id, created_at) VALUES (?, ?, ?, ?)',
  )
  const insertDmMessage = stmt(
    'INSERT INTO dm_messages (id, thread_id, author_id, text, t, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
  for (const dm of seedDms) {
    const [a, b] = [dm.playerId, 'p-youssef'].sort()
    insertThread.run(dm.id, a, b, nowIso())
    for (const message of dm.messages) {
      insertDmMessage.run(message.id, dm.id, message.authorId, message.text, message.t, nowIso())
    }
    if (dm.unread > 0) ensureUnread('p-youssef', 'dm', dm.id, dm.unread)
  }

  const insertHistory = stmt(
    `INSERT INTO history (id, owner_id, venue, kickoff, format, score_for, score_against, result)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertCandidate = stmt(
    'INSERT INTO history_candidates (history_id, player_id) VALUES (?, ?)',
  )
  for (const entry of seedHistory) {
    insertHistory.run(
      entry.id,
      'p-youssef',
      entry.venue,
      entry.date,
      entry.format,
      entry.scoreFor,
      entry.scoreAgainst,
      entry.result,
    )
    for (const candidate of entry.candidates) insertCandidate.run(entry.id, candidate)
  }

  const insertNotification = stmt(
    'INSERT INTO notifications (id, player_id, title, body, icon, unread) VALUES (?, ?, ?, ?, ?, ?)',
  )
  for (const notification of seedNotifications) {
    insertNotification.run(
      notification.id,
      'p-youssef',
      notification.title,
      notification.body,
      notification.icon,
      notification.unread ? 1 : 0,
    )
  }
}

const existingPlayers = stmt('SELECT COUNT(*) AS n FROM players').get().n
if (existingPlayers === 0) {
  seed()
  console.log('[matchday] seeded demo data into', dbPath)
} else {
  console.log('[matchday] using existing database at', dbPath)
}
