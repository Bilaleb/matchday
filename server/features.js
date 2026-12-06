/**
 * Follow-up features built on top of the core store: match-day automation,
 * last-minute subs, team balancing, availability polls, verified results,
 * recommendations, moderation, notification preferences, venue bookings,
 * referrals and offline-friendly extras.
 *
 * Everything here is additive: it never changes the shape of the data the core
 * store returns, only enriches it through GET /api/extras.
 */
import {
  HttpError,
  all,
  createMatch,
  get,
  query,
  run,
} from './db.js'

const nowIso = () => new Date().toISOString()
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']

/* ------------------------------------------------------------------ schema */

const TABLES = [
  `CREATE TABLE IF NOT EXISTS match_sub_requests (
    id TEXT PRIMARY KEY,
    match_id TEXT NOT NULL,
    position TEXT,
    note TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    filled_by TEXT,
    filled_at TEXT,
    status TEXT NOT NULL DEFAULT 'open'
  )`,
  `CREATE TABLE IF NOT EXISTS match_balance (
    match_id TEXT PRIMARY KEY,
    dark TEXT,
    white TEXT,
    updated_by TEXT,
    updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS match_results (
    match_id TEXT PRIMARY KEY,
    home_score INTEGER NOT NULL,
    away_score INTEGER NOT NULL,
    submitted_by TEXT NOT NULL,
    confirmed_by TEXT,
    confirmed INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS match_stats (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    team TEXT NOT NULL,
    goals INTEGER DEFAULT 0,
    assists INTEGER DEFAULT 0,
    clean_sheet INTEGER DEFAULT 0,
    PRIMARY KEY (match_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS availability_polls (
    id TEXT PRIMARY KEY,
    team_id TEXT NOT NULL,
    week_start TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (team_id, week_start)
  )`,
  `CREATE TABLE IF NOT EXISTS availability_votes (
    poll_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    answer TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (poll_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS notification_prefs (
    player_id TEXT PRIMARY KEY,
    reminders INTEGER DEFAULT 1,
    invites INTEGER DEFAULT 1,
    results INTEGER DEFAULT 1,
    chat INTEGER DEFAULT 1,
    digest INTEGER DEFAULT 0,
    quiet_start INTEGER,
    quiet_end INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS match_events (
    match_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (match_id, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS moderation_actions (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT,
    admin_id TEXT,
    until TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS appeals (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS venue_bookings (
    id TEXT PRIMARY KEY,
    venue_id TEXT NOT NULL,
    match_id TEXT,
    booked_by TEXT NOT NULL,
    date TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'requested',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS referrals (
    code TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS digest_log (
    player_id TEXT NOT NULL,
    day TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (player_id, day)
  )`,
  // Cross-instance lease so a scheduled pass runs at most once a minute, even
  // when every request on a serverless host wants to trigger it.
  `CREATE TABLE IF NOT EXISTS scheduler_state (
    key TEXT PRIMARY KEY,
    last_run TEXT NOT NULL
  )`,
]

for (const sql of TABLES) await query(sql)

async function addColumns(table, columns) {
  const existing = new Set((await all(`PRAGMA table_info(${table})`)).map((c) => c.name))
  for (const [column, type] of columns) {
    if (!existing.has(column)) await query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  }
}

await addColumns('players', [
  ['goals', 'INTEGER'],
  ['assists', 'INTEGER'],
  ['clean_sheets', 'INTEGER'],
  ['referral_code', 'TEXT'],
  ['referred_by', 'TEXT'],
  ['referral_credits', 'INTEGER'],
  ['is_admin', 'INTEGER'],
  ['restricted_until', 'TEXT'],
])
await addColumns('matches', [['completed', 'INTEGER']])
await addColumns('signup_codes', [['ref', 'TEXT']])
await addColumns('reports', [
  ['status', 'TEXT'],
  ['reviewed_by', 'TEXT'],
  ['reviewed_at', 'TEXT'],
  ['action', 'TEXT'],
])
await addColumns('venues', [
  ['owner_id', 'TEXT'],
  ['price_per_hour', 'INTEGER'],
  ['phone', 'TEXT'],
  ['open_hour', 'INTEGER'],
  ['close_hour', 'INTEGER'],
])

await query('CREATE INDEX IF NOT EXISTS reports_status ON reports(status);')
await query('CREATE INDEX IF NOT EXISTS venue_bookings_venue ON venue_bookings(venue_id, date);')
await query('CREATE INDEX IF NOT EXISTS availability_team ON availability_polls(team_id);')

// The owner account starts with moderation access; extra admins can be listed
// in ADMIN_EMAILS without touching the database.
await run("UPDATE players SET is_admin = 1 WHERE lower(email) = 'bilalelaouab16@gmail.com'")
if (process.env.ADMIN_EMAILS) {
  for (const email of String(process.env.ADMIN_EMAILS).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)) {
    await run('UPDATE players SET is_admin = 1 WHERE lower(email) = ?', email)
  }
}

/* --------------------------------------------------------------- utilities */

const isAdmin = async (playerId) => {
  const row = await get('SELECT is_admin FROM players WHERE id = ?', playerId)
  if (row?.is_admin) return true
  const email = String(process.env.ADMIN_EMAILS || '').toLowerCase()
  if (!email) return false
  const player = await get('SELECT email FROM players WHERE id = ?', playerId)
  return Boolean(player?.email && email.split(',').map((e) => e.trim()).includes(player.email.toLowerCase()))
}

export async function assertNotRestricted(playerId, pathname = '') {
  if (!playerId || pathname.includes('/appeal')) return
  const row = await get('SELECT restricted_until FROM players WHERE id = ?', playerId)
  if (!row?.restricted_until) return
  if (new Date(row.restricted_until).getTime() > Date.now()) {
    const until = new Date(row.restricted_until).toUTCString()
    throw new HttpError(403, `Your account is restricted until ${until}. You can send an appeal from your profile.`)
  }
}

const requireMember = async (matchId, playerId) => {
  const member = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', matchId, playerId)
  if (!member) throw new HttpError(403, 'Join this match first')
}

const getMatchRow = async (matchId) => {
  const match = await get('SELECT * FROM matches WHERE id = ?', matchId)
  if (!match) throw new HttpError(404, 'Match not found')
  return match
}

const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

/* ------------------------------------------------------- in-app + push notifications */

/**
 * Write the in-app notification and wake devices. Push preferences and quiet
 * hours are applied inside server/push.js so every caller gets them.
 */
export async function notify(playerIds, payload, category = 'chat') {
  const ids = Array.from(new Set((playerIds || []).filter(Boolean)))
  for (const playerId of ids) {
    await run(
      'INSERT INTO notifications (id, player_id, title, body, icon, unread) VALUES (?, ?, ?, ?, ?, 1)',
      uid('notif'),
      playerId,
      payload.title || 'Matchday',
      payload.body || '',
      payload.icon || null,
    )
  }
  try {
    globalThis.matchdayNotifyPlayers?.(ids, { ...payload, category })
  } catch {
    /* push is best-effort */
  }
}

/* ------------------------------------------------------------ match automation */

async function alreadyRan(matchId, kind) {
  return Boolean(await get('SELECT 1 AS ok FROM match_events WHERE match_id = ? AND kind = ?', matchId, kind))
}

async function markRan(matchId, kind) {
  await run(
    'INSERT OR IGNORE INTO match_events (match_id, kind, created_at) VALUES (?, ?, ?)',
    matchId,
    kind,
    nowIso(),
  )
}

const hourLabel = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/**
 * One cheap pass over upcoming and recently played matches. Every step is
 * idempotent, so running it every minute (or after a cold start) is safe.
 */
export async function runAutomation() {
  const now = Date.now()
  // Only matches near kickoff need a reminder or a rating prompt; keeping the
  // window small also keeps a serverless invocation well inside its limit.
  const matches = await all(
    'SELECT * FROM matches WHERE kickoff BETWEEN ? AND ? ORDER BY kickoff ASC LIMIT 100',
    new Date(now - 6 * 3600_000).toISOString(),
    new Date(now + 26 * 3600_000).toISOString(),
  )
  for (const match of matches) {
    const kickoff = new Date(match.kickoff).getTime()
    if (Number.isNaN(kickoff)) continue
    const until = kickoff - now
    const since = now - kickoff
    const squad = await all('SELECT player_id FROM squad WHERE match_id = ?', match.id)
    const playerIds = squad.map((s) => s.player_id).filter(Boolean)
    if (!playerIds.length) continue

    // Morning-of and 3-hour reminders.
    for (const [kind, windowMin, windowMax, body] of [
      ['reminder-24h', 20 * 60, 26 * 60, `Kick-off at ${hourLabel(match.kickoff)} at ${match.venue}`],
      ['reminder-3h', 0, 3.5 * 60, `3 hours to kick-off at ${match.venue}`],
    ]) {
      const minutes = until / 60_000
      if (minutes < windowMin || minutes > windowMax) continue
      if (await alreadyRan(match.id, kind)) continue
      await markRan(match.id, kind)
      await notify(playerIds, { title: 'Matchday reminder', body, url: `/match/${match.id}` }, 'reminders')
    }

    // Post-match rating prompt while the lobby still exists.
    if (since > 55 * 60_000 && since < 5 * 3600_000 && !(await alreadyRan(match.id, 'rate-prompt'))) {
      await markRan(match.id, 'rate-prompt')
      await notify(
        playerIds,
        {
          title: 'How was the match?',
          body: `Rate your teammates from ${match.venue} and vote for the MVP.`,
          url: `/match/${match.id}`,
        },
        'results',
      )
    }

    // Tell the host once the last spot goes.
    if (squad.length >= match.max_players && !(await alreadyRan(match.id, 'full'))) {
      await markRan(match.id, 'full')
      await notify(
        [match.host_id],
        { title: 'Your match is full', body: `${match.max_players} players confirmed for ${match.venue}.`, url: `/match/${match.id}` },
        'invites',
      )
    }
  }

  await sendDailyDigests()
}

/** A once-a-day email for players who opt in. */
async function sendDailyDigests() {
  const hour = new Date().getUTCHours()
  // Any run from 08:00 UTC onwards can deliver that day's digest, so a quiet
  // morning or a late cron still sends it exactly once.
  if (hour < 8) return
  const { emailConfigured, sendSecurityNotice } = await import('./email.js')
  if (!emailConfigured()) return
  const day = nowIso().slice(0, 10)
  const players = await all(
    `SELECT p.id, p.name, p.email, p.neighborhood FROM players p
     JOIN notification_prefs n ON n.player_id = p.id
     WHERE n.digest = 1 AND p.email IS NOT NULL`,
  )
  for (const player of players) {
    if (await get('SELECT 1 AS ok FROM digest_log WHERE player_id = ? AND day = ?', player.id, day)) continue
    const matches = await all(
      `SELECT m.venue, m.kickoff, m.neighborhood, (SELECT COUNT(*) FROM squad s WHERE s.match_id = m.id) AS n
       FROM matches m
       WHERE m.kickoff > ? AND m.kickoff < ? AND (m.neighborhood = ? OR ? IS NULL)
       ORDER BY m.kickoff ASC LIMIT 5`,
      nowIso(),
      new Date(Date.now() + 3 * 86400_000).toISOString(),
      player.neighborhood,
      player.neighborhood,
    )
    const lines = matches.length
      ? matches
          .map((m) => `• ${new Date(m.kickoff).toUTCString()} — ${m.venue} (${m.n}/${m.max_players || '?'} players)`)
          .join('\n')
      : 'No matches scheduled near you yet — why not host one?'
    const { delivered } = await sendSecurityNotice(player.email, {
      subject: 'Your Matchday week',
      text: `Hi ${player.name},\n\nMatches coming up near you:\n\n${lines}\n\nOpen Matchday to claim a spot.`,
    })
    if (delivered) {
      await run('INSERT OR IGNORE INTO digest_log (player_id, day, sent_at) VALUES (?, ?, ?)', player.id, day, nowIso())
    }
  }
}

/**
 * Runs the scheduled pass when it is due, at most once a minute across every
 * instance. Serverless hosts call this from bootstrap/extras requests and from
 * the cron endpoint; a long-running host calls it from an interval.
 *
 * The pass is bounded so a slow pass can never hold a request open until the
 * platform timeout; whatever it did not reach is simply picked up next time.
 */
export async function maybeRunAutomation({ maxMs = 2500 } = {}) {
  const row = await get('SELECT last_run FROM scheduler_state WHERE key = ?', 'automation')
  const last = row?.last_run ? new Date(row.last_run).getTime() : 0
  if (Date.now() - last < 55_000) return false
  // Claim the slot before working so two instances cannot both start.
  await run(
    `INSERT INTO scheduler_state (key, last_run) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET last_run = excluded.last_run`,
    'automation',
    nowIso(),
  )
  await Promise.race([
    runAutomation().catch((error) => console.error('[matchday] automation failed:', error)),
    new Promise((resolve) => {
      const timer = setTimeout(resolve, maxMs)
      timer.unref?.()
    }),
  ])
  return true
}

/* ------------------------------------------------------------- last-minute subs */

export async function requestSub(playerId, matchId, input = {}) {
  const match = await getMatchRow(matchId)
  if (match.host_id !== playerId) throw new HttpError(403, 'Only the host can ask for a sub')
  const position = POSITIONS.includes(input.position) ? input.position : null
  await run(
    "UPDATE match_sub_requests SET status = 'cancelled' WHERE match_id = ? AND status = 'open'",
    matchId,
  )
  const id = uid('sub')
  await run(
    'INSERT INTO match_sub_requests (id, match_id, position, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    matchId,
    position,
    String(input.note || '').trim().slice(0, 140) || null,
    playerId,
    nowIso(),
  )
  await run(
    "UPDATE matches SET urgent = ? WHERE id = ?",
    JSON.stringify([position ? `${position} needed` : 'Player needed']),
    matchId,
  )
  const squad = await all('SELECT player_id FROM squad WHERE match_id = ?', matchId)
  const inSquad = new Set(squad.map((s) => s.player_id))
  const candidates = await all(
    `SELECT p.id FROM players p
     WHERE p.id != ? AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = p.id AND b.blocked_id = ?)`,
    playerId,
    playerId,
  )
  const targets = candidates
    .filter((c) => !inSquad.has(c.id))
    .slice(0, 60)
    .map((c) => c.id)
  await notify(
    targets,
    {
      title: `${match.venue} needs a player`,
      body: position ? `${position} spot open at ${hourLabel(match.kickoff)} — first to claim plays.` : 'A spot just opened up — claim it.',
      url: `/match/${matchId}`,
    },
    'invites',
  )
  return { id }
}

export async function claimSub(playerId, subId) {
  const sub = await get('SELECT * FROM match_sub_requests WHERE id = ?', subId)
  if (!sub) throw new HttpError(404, 'Sub request not found')
  if (sub.status !== 'open') throw new HttpError(409, 'That spot was already filled')
  const match = await getMatchRow(sub.match_id)
  const already = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id = ?', sub.match_id, playerId)
  if (!already) {
    const { n } = await get('SELECT COUNT(*) AS n FROM squad WHERE match_id = ?', sub.match_id)
    if (n >= match.max_players) throw new HttpError(409, 'This match is already full')
    const me = await get('SELECT position FROM players WHERE id = ?', playerId)
    await run(
      'INSERT INTO squad (match_id, player_id, role, paid, joined_at, added_by) VALUES (?, ?, ?, 0, ?, ?)',
      sub.match_id,
      playerId,
      sub.position || me?.position || 'MID',
      nowIso(),
      playerId,
    )
  }
  await run(
    "UPDATE match_sub_requests SET status = 'filled', filled_by = ?, filled_at = ? WHERE id = ?",
    playerId,
    nowIso(),
    subId,
  )
  await run("UPDATE matches SET urgent = '[]' WHERE id = ?", sub.match_id)
  const me = await get('SELECT name FROM players WHERE id = ?', playerId)
  const squad = await all('SELECT player_id FROM squad WHERE match_id = ?', sub.match_id)
  await notify(
    squad.map((s) => s.player_id),
    { title: 'Sub found', body: `${me?.name || 'A player'} filled the open spot at ${match.venue}.`, url: `/match/${sub.match_id}` },
    'chat',
  )
  return { matchId: sub.match_id }
}

export async function cancelSub(playerId, subId) {
  const sub = await get('SELECT * FROM match_sub_requests WHERE id = ?', subId)
  if (!sub) throw new HttpError(404, 'Sub request not found')
  const match = await getMatchRow(sub.match_id)
  if (match.host_id !== playerId) throw new HttpError(403, 'Only the host can cancel this request')
  await run("UPDATE match_sub_requests SET status = 'cancelled' WHERE id = ?", subId)
  await run("UPDATE matches SET urgent = '[]' WHERE id = ?", sub.match_id)
  return { ok: true }
}

/* --------------------------------------------------------------- team balancing */

export async function balanceTeams(playerId, matchId) {
  const match = await getMatchRow(matchId)
  if (match.host_id !== playerId) throw new HttpError(403, 'Only the host can balance the teams')
  const rows = await all(
    `SELECT s.player_id, s.role, p.name, p.position, COALESCE(p.skill_rating, 3) AS skill
     FROM squad s LEFT JOIN players p ON p.id = s.player_id
     WHERE s.match_id = ?`,
    matchId,
  )
  const pool = rows
    .filter((r) => r.player_id && !String(r.player_id).startsWith('guest-'))
    .map((r) => ({ id: r.player_id, name: r.name || 'Player', role: r.role, skill: Number(r.skill) || 3 }))
  if (pool.length < 4) throw new HttpError(400, 'Add at least four players before balancing')

  const keepers = pool.filter((p) => p.role === 'GK')
  const outfield = pool.filter((p) => p.role !== 'GK').sort((a, b) => b.skill - a.skill)
  const dark = { players: [], rating: 0 }
  const white = { players: [], rating: 0 }
  ;[keepers[0], keepers[1]].forEach((keeper, index) => {
    if (!keeper) return
    const side = index === 0 ? dark : white
    side.players.push(keeper)
    side.rating += keeper.skill
  })
  const spareKeepers = keepers.slice(2)
  for (const player of [...outfield, ...spareKeepers]) {
    const side = dark.rating <= white.rating ? dark : white
    side.players.push(player)
    side.rating += player.skill
  }
  const payload = {
    dark: { playerIds: dark.players.map((p) => p.id), rating: Number(dark.rating.toFixed(1)) },
    white: { playerIds: white.players.map((p) => p.id), rating: Number(white.rating.toFixed(1)) },
  }
  await run(
    `INSERT INTO match_balance (match_id, dark, white, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(match_id) DO UPDATE SET dark = excluded.dark, white = excluded.white,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    matchId,
    JSON.stringify(payload.dark),
    JSON.stringify(payload.white),
    playerId,
    nowIso(),
  )
  return payload
}

/* --------------------------------------------------------- verified results */

function resultFor(team, homeScore, awayScore) {
  if (homeScore === awayScore) return 'D'
  const homeWon = homeScore > awayScore
  return (team === 'home') === homeWon ? 'W' : 'L'
}

export async function submitResult(playerId, matchId, input = {}) {
  const match = await getMatchRow(matchId)
  await requireMember(matchId, playerId)
  const homeScore = Math.max(0, Math.min(99, Number(input.homeScore)))
  const awayScore = Math.max(0, Math.min(99, Number(input.awayScore)))
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) {
    throw new HttpError(400, 'Enter both scores')
  }
  const existing = await get('SELECT * FROM match_results WHERE match_id = ?', matchId)
  if (existing?.confirmed) throw new HttpError(409, 'The result is already confirmed')

  await run(
    `INSERT INTO match_results (match_id, home_score, away_score, submitted_by, confirmed, created_at)
     VALUES (?, ?, ?, ?, 0, ?)
     ON CONFLICT(match_id) DO UPDATE SET home_score = excluded.home_score,
       away_score = excluded.away_score, submitted_by = excluded.submitted_by,
       confirmed = 0, confirmed_by = NULL, created_at = excluded.created_at`,
    matchId,
    homeScore,
    awayScore,
    playerId,
    nowIso(),
  )

  if (Array.isArray(input.stats)) {
    const squad = new Set((await all('SELECT player_id FROM squad WHERE match_id = ?', matchId)).map((s) => s.player_id))
    await run('DELETE FROM match_stats WHERE match_id = ?', matchId)
    for (const entry of input.stats) {
      if (!squad.has(entry?.playerId)) continue
      await run(
        `INSERT INTO match_stats (match_id, player_id, team, goals, assists, clean_sheet)
         VALUES (?, ?, ?, ?, ?, ?)`,
        matchId,
        entry.playerId,
        entry.team === 'white' ? 'white' : 'home',
        Math.max(0, Math.min(20, Number(entry.goals) || 0)),
        Math.max(0, Math.min(20, Number(entry.assists) || 0)),
        entry.cleanSheet ? 1 : 0,
      )
    }
  }

  const others = await all(
    'SELECT player_id FROM squad WHERE match_id = ? AND player_id != ?',
    matchId,
    playerId,
  )
  await notify(
    others.map((o) => o.player_id),
    { title: 'Result needs a check', body: `The score for ${match.venue} was submitted — confirm it.`, url: `/match/${matchId}` },
    'results',
  )
  return { matchId }
}

export async function confirmResult(playerId, matchId) {
  const match = await getMatchRow(matchId)
  await requireMember(matchId, playerId)
  const result = await get('SELECT * FROM match_results WHERE match_id = ?', matchId)
  if (!result) throw new HttpError(404, 'No result submitted yet')
  if (result.confirmed) return { ok: true, already: true }
  if (result.submitted_by === playerId) {
    const other = await get('SELECT 1 AS ok FROM squad WHERE match_id = ? AND player_id != ?', matchId, playerId)
    if (other) throw new HttpError(403, 'Ask another player to confirm the result')
  }

  await run(
    'UPDATE match_results SET confirmed = 1, confirmed_by = ? WHERE match_id = ?',
    playerId,
    matchId,
  )
  await run('UPDATE matches SET completed = 1 WHERE id = ?', matchId)

  const squad = await all('SELECT player_id FROM squad WHERE match_id = ?', matchId)
  const stats = await all('SELECT * FROM match_stats WHERE match_id = ?', matchId)
  const statsBy = new Map(stats.map((s) => [s.player_id, s]))
  const candidates = squad.map((s) => s.player_id).filter(Boolean)

  for (const entry of squad) {
    const pid = entry.player_id
    if (!pid || String(pid).startsWith('guest-')) continue
    const stat = statsBy.get(pid)
    const team = stat?.team || 'home'
    const outcome = resultFor(team, Number(result.home_score), Number(result.away_score))
    await run(
      `UPDATE players SET matches_played = COALESCE(matches_played, 0) + 1,
        goals = COALESCE(goals, 0) + ?, assists = COALESCE(assists, 0) + ?,
        clean_sheets = COALESCE(clean_sheets, 0) + ? WHERE id = ?`,
      Number(stat?.goals || 0),
      Number(stat?.assists || 0),
      Number(stat?.clean_sheet || 0),
      pid,
    )
    const scoreFor = team === 'home' ? Number(result.home_score) : Number(result.away_score)
    const scoreAgainst = team === 'home' ? Number(result.away_score) : Number(result.home_score)
    await run(
      `INSERT OR IGNORE INTO history (id, owner_id, venue, kickoff, format, score_for, score_against, result)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      `hist-${matchId}-${pid}`,
      pid,
      match.venue,
      match.kickoff,
      match.format,
      scoreFor,
      scoreAgainst,
      outcome,
    )
    for (const candidate of candidates) {
      if (candidate === pid) continue
      await run(
        'INSERT OR IGNORE INTO history_candidates (history_id, player_id) VALUES (?, ?)',
        `hist-${matchId}-${pid}`,
        candidate,
      )
    }
  }

  await notify(
    candidates,
    { title: 'Result confirmed', body: `${match.venue}: ${result.home_score}–${result.away_score}. MVP voting is open.`, url: '/#profile' },
    'results',
  )
  return { ok: true }
}

/* --------------------------------------------------- availability polls */

function nextMonday() {
  const date = new Date()
  const day = date.getUTCDay()
  const delta = day === 1 ? 7 : (8 - day) % 7
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export async function createAvailabilityPoll(playerId, teamId, weekStart) {
  const team = await get('SELECT * FROM teams WHERE id = ? AND owner_id = ?', teamId, playerId)
  if (!team) throw new HttpError(403, 'Only the team owner can open an availability poll')
  const week = /^\d{4}-\d{2}-\d{2}$/.test(String(weekStart || '')) ? weekStart : nextMonday()
  const existing = await get('SELECT * FROM availability_polls WHERE team_id = ? AND week_start = ?', teamId, week)
  if (existing) return { id: existing.id }
  const id = uid('poll')
  await run(
    'INSERT INTO availability_polls (id, team_id, week_start, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
    id,
    teamId,
    week,
    playerId,
    nowIso(),
  )
  const members = await all('SELECT player_id FROM team_members WHERE team_id = ?', teamId)
  await notify(
    members.map((m) => m.player_id),
    { title: `${team.name}: who's in?`, body: `Open the team poll for the week of ${week}.`, url: '/#profile' },
    'invites',
  )
  return { id }
}

export async function voteAvailability(playerId, pollId, answer) {
  if (!['in', 'maybe', 'out'].includes(answer)) throw new HttpError(400, 'Answer with in, maybe or out')
  const poll = await get('SELECT * FROM availability_polls WHERE id = ?', pollId)
  if (!poll) throw new HttpError(404, 'Poll not found')
  const member = await get('SELECT 1 AS ok FROM team_members WHERE team_id = ? AND player_id = ?', poll.team_id, playerId)
  if (!member) throw new HttpError(403, 'Only team members can vote')
  await run(
    `INSERT INTO availability_votes (poll_id, player_id, answer, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(poll_id, player_id) DO UPDATE SET answer = excluded.answer, updated_at = excluded.updated_at`,
    pollId,
    playerId,
    answer,
    nowIso(),
  )
  return { ok: true }
}

export async function createMatchFromPoll(playerId, pollId, input = {}) {
  const poll = await get('SELECT * FROM availability_polls WHERE id = ?', pollId)
  if (!poll) throw new HttpError(404, 'Poll not found')
  const team = await get('SELECT * FROM teams WHERE id = ? AND owner_id = ?', poll.team_id, playerId)
  if (!team) throw new HttpError(403, 'Only the team owner can schedule this match')
  const votes = await all("SELECT player_id FROM availability_votes WHERE poll_id = ? AND answer = 'in'", pollId)
  if (votes.length < 2) throw new HttpError(400, 'At least two players need to be in first')

  const kickoff = input.kickoff
    ? new Date(input.kickoff)
    : new Date(`${poll.week_start}T19:00:00.000Z`)
  if (Number.isNaN(kickoff.getTime())) throw new HttpError(400, 'Kickoff time is invalid')

  await createMatch(playerId, {
    venue: input.venue || team.name,
    neighborhood: input.neighborhood || 'Casablanca',
    city: input.city || 'Casablanca',
    kickoff: kickoff.toISOString(),
    format: input.format || '7v7',
    maxPlayers: input.maxPlayers || Math.max(10, votes.length),
    price: input.price || 0,
    skill: input.skill || 'Balanced',
    visibility: 'private',
  })
  const match = await get('SELECT id FROM matches WHERE host_id = ? ORDER BY created_at DESC LIMIT 1', playerId)
  if (match?.id) {
    for (const vote of votes) {
      if (vote.player_id === playerId) continue
      await run(
        'INSERT OR IGNORE INTO squad (match_id, player_id, role, paid, joined_at, added_by) VALUES (?, ?, ?, 0, ?, ?)',
        match.id,
        vote.player_id,
        'MID',
        nowIso(),
        playerId,
      )
    }
  }
  return { matchId: match?.id || null }
}

/* ----------------------------------------------------- notification preferences */

const DEFAULT_PREFS = { reminders: true, invites: true, results: true, chat: true, digest: false, quietStart: null, quietEnd: null }

export async function getNotificationPrefs(playerId) {
  const row = await get('SELECT * FROM notification_prefs WHERE player_id = ?', playerId)
  if (!row) return { ...DEFAULT_PREFS }
  return {
    reminders: Boolean(row.reminders),
    invites: Boolean(row.invites),
    results: Boolean(row.results),
    chat: Boolean(row.chat),
    digest: Boolean(row.digest),
    quietStart: row.quiet_start ?? null,
    quietEnd: row.quiet_end ?? null,
  }
}

export async function saveNotificationPrefs(playerId, input = {}) {
  const current = await getNotificationPrefs(playerId)
  const bit = (value, fallback) => (typeof value === 'boolean' ? (value ? 1 : 0) : fallback ? 1 : 0)
  const hour = (value, fallback) => {
    if (value === null || value === '') return null
    const number = Number(value)
    if (!Number.isInteger(number) || number < 0 || number > 23) return fallback
    return number
  }
  await run(
    `INSERT INTO notification_prefs (player_id, reminders, invites, results, chat, digest, quiet_start, quiet_end)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(player_id) DO UPDATE SET reminders = excluded.reminders, invites = excluded.invites,
       results = excluded.results, chat = excluded.chat, digest = excluded.digest,
       quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end`,
    playerId,
    bit(input.reminders, current.reminders),
    bit(input.invites, current.invites),
    bit(input.results, current.results),
    bit(input.chat, current.chat),
    bit(input.digest, current.digest),
    hour(input.quietStart, current.quietStart),
    hour(input.quietEnd, current.quietEnd),
  )
  return getNotificationPrefs(playerId)
}

/* ---------------------------------------------------------- venue bookings */

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export async function listVenuesWithBookings(city) {
  const rows = city
    ? await all('SELECT * FROM venues WHERE city = ? ORDER BY name ASC', city)
    : await all('SELECT * FROM venues ORDER BY name ASC')
  const bookings = await all('SELECT * FROM venue_bookings ORDER BY date ASC, start ASC')
  return rows.map((venue) => ({
    id: venue.id,
    name: venue.name,
    neighborhood: venue.neighborhood,
    city: venue.city,
    lat: venue.lat,
    lng: venue.lng,
    amenities: parseJson(venue.amenities, []),
    photoUrl: venue.photo_url,
    ownerId: venue.owner_id || venue.created_by || null,
    pricePerHour: venue.price_per_hour ?? null,
    phone: venue.phone || null,
    openHour: venue.open_hour ?? 8,
    closeHour: venue.close_hour ?? 23,
    bookings: bookings
      .filter((b) => b.venue_id === venue.id && b.status !== 'cancelled' && b.date >= nowIso().slice(0, 10))
      .map((b) => ({
        id: b.id,
        date: b.date,
        start: b.start,
        end: b.end,
        status: b.status,
        bookedBy: b.booked_by,
        matchId: b.match_id,
      })),
  }))
}

export async function requestVenueBooking(playerId, venueId, input = {}) {
  const venue = await get('SELECT * FROM venues WHERE id = ?', venueId)
  if (!venue) throw new HttpError(404, 'Venue not found')
  const date = String(input.date || '')
  const start = String(input.start || '')
  const end = String(input.end || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Pick a valid date')
  if (date < nowIso().slice(0, 10)) throw new HttpError(400, 'Pick a date in the future')
  if (!TIME_RE.test(start) || !TIME_RE.test(end) || start >= end) {
    throw new HttpError(400, 'Pick a start and end time')
  }
  const clash = await get(
    `SELECT 1 AS ok FROM venue_bookings
     WHERE venue_id = ? AND date = ? AND status IN ('requested','confirmed')
       AND NOT (end <= ? OR start >= ?)`,
    venueId,
    date,
    start,
    end,
  )
  if (clash) throw new HttpError(409, 'That slot is already requested or booked')
  const id = uid('booking')
  await run(
    'INSERT INTO venue_bookings (id, venue_id, match_id, booked_by, date, start, end, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    venueId,
    input.matchId || null,
    playerId,
    date,
    start,
    end,
    'requested',
    nowIso(),
  )
  const ownerId = venue.owner_id || venue.created_by
  if (ownerId && ownerId !== playerId) {
    const me = await get('SELECT name FROM players WHERE id = ?', playerId)
    await notify(
      [ownerId],
      { title: 'New pitch request', body: `${me?.name || 'A player'} asked for ${venue.name} on ${date} ${start}–${end}.`, url: '/#venues' },
      'invites',
    )
  }
  return { id }
}

export async function decideVenueBooking(playerId, bookingId, status) {
  if (!['confirmed', 'declined', 'cancelled'].includes(status)) throw new HttpError(400, 'Unknown booking status')
  const booking = await get('SELECT * FROM venue_bookings WHERE id = ?', bookingId)
  if (!booking) throw new HttpError(404, 'Booking not found')
  const venue = await get('SELECT * FROM venues WHERE id = ?', booking.venue_id)
  const ownerId = venue?.owner_id || venue?.created_by
  const admin = await isAdmin(playerId)
  const isOwner = ownerId === playerId
  if (status === 'cancelled') {
    if (booking.booked_by !== playerId && !isOwner && !admin) throw new HttpError(403, 'You cannot cancel this request')
  } else if (!isOwner && !admin) {
    throw new HttpError(403, 'Only the venue owner can answer this request')
  }
  await run('UPDATE venue_bookings SET status = ? WHERE id = ?', status, bookingId)
  if (booking.booked_by !== playerId) {
    await notify(
      [booking.booked_by],
      {
        title: status === 'confirmed' ? 'Pitch confirmed' : 'Pitch request declined',
        body: `${venue?.name || 'Venue'} · ${booking.date} ${booking.start}–${booking.end}`,
        url: '/#venues',
      },
      'invites',
    )
  }
  return { ok: true }
}

/* ------------------------------------------------------------------ referrals */

export async function ensureReferral(playerId) {
  const player = await get('SELECT id, username, referral_code FROM players WHERE id = ?', playerId)
  if (!player) throw new HttpError(404, 'Player not found')
  if (player.referral_code) {
    const existing = await get('SELECT * FROM referrals WHERE code = ?', player.referral_code)
    if (existing) return existing.code
  }
  const base = String(player.username || playerId).replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase() || 'player'
  let code = base
  let attempt = 0
  while (await get('SELECT 1 AS ok FROM referrals WHERE code = ?', code)) {
    attempt += 1
    code = `${base}${attempt}`
  }
  await run('INSERT INTO referrals (code, player_id, created_at) VALUES (?, ?, ?)', code, playerId, nowIso())
  await run('UPDATE players SET referral_code = ? WHERE id = ?', code, playerId)
  return code
}

export async function referralSummary(playerId) {
  const code = await ensureReferral(playerId)
  const invited = await all('SELECT id, name FROM players WHERE referred_by = ?', playerId)
  const player = await get('SELECT referral_credits FROM players WHERE id = ?', playerId)
  return { code, credits: Number(player?.referral_credits || 0), invited: invited.map((p) => ({ id: p.id, name: p.name })) }
}

/** Called from signup verification when the new account arrived through a link. */
export async function applyReferral(refCode, newPlayerId) {
  const code = String(refCode || '').trim().toLowerCase()
  if (!code) return null
  const referral = await get('SELECT * FROM referrals WHERE lower(code) = ?', code)
  if (!referral || referral.player_id === newPlayerId) return null
  const already = await get('SELECT referred_by FROM players WHERE id = ?', newPlayerId)
  if (already?.referred_by) return null
  await run('UPDATE players SET referred_by = ? WHERE id = ?', referral.player_id, newPlayerId)
  await run('UPDATE players SET referral_credits = COALESCE(referral_credits, 0) + 1 WHERE id = ?', referral.player_id)
  const me = await get('SELECT name FROM players WHERE id = ?', newPlayerId)
  await notify(
    [referral.player_id],
    { title: 'Referral joined', body: `${me?.name || 'A friend'} joined Matchday with your link. You earned a credit.`, url: '/#profile' },
    'invites',
  )
  return referral.player_id
}

/* ----------------------------------------------------------- moderation */

export async function listModeration(playerId) {
  if (!(await isAdmin(playerId))) return null
  const reports = await all(
    `SELECT r.*, rp.name AS reporter_name, tp.name AS target_name FROM reports r
     LEFT JOIN players rp ON rp.id = r.reporter_id
     LEFT JOIN players tp ON tp.id = r.target_id
     ORDER BY r.created_at DESC LIMIT 60`,
  )
  const appeals = await all(
    `SELECT a.*, p.name AS player_name FROM appeals a LEFT JOIN players p ON p.id = a.player_id
     ORDER BY a.created_at DESC LIMIT 40`,
  )
  const actions = await all(
    `SELECT m.*, p.name AS player_name FROM moderation_actions m LEFT JOIN players p ON p.id = m.player_id
     ORDER BY m.created_at DESC LIMIT 40`,
  )
  return {
    reports: reports.map((r) => ({
      id: r.id,
      reporter: r.reporter_name || r.reporter_id,
      targetId: r.target_id,
      target: r.target_name || r.target_id,
      reason: r.reason,
      status: r.status || 'open',
      action: r.action || null,
      createdAt: r.created_at,
    })),
    appeals: appeals.map((a) => ({
      id: a.id,
      playerId: a.player_id,
      player: a.player_name || a.player_id,
      text: a.text,
      status: a.status,
      createdAt: a.created_at,
    })),
    actions: actions.map((m) => ({
      id: m.id,
      playerId: m.player_id,
      player: m.player_name || m.player_id,
      action: m.action,
      reason: m.reason,
      until: m.until,
      createdAt: m.created_at,
    })),
  }
}

export async function resolveReport(adminId, reportId, input = {}) {
  if (!(await isAdmin(adminId))) throw new HttpError(403, 'Admins only')
  const report = await get('SELECT * FROM reports WHERE id = ?', reportId)
  if (!report) throw new HttpError(404, 'Report not found')
  const action = ['dismiss', 'warn', 'restrict'].includes(input.action) ? input.action : 'dismiss'
  const days = Math.max(1, Math.min(365, Number(input.days) || 7))
  const until = action === 'restrict' ? new Date(Date.now() + days * 86400_000).toISOString() : null

  await run(
    'UPDATE reports SET status = ?, reviewed_by = ?, reviewed_at = ?, action = ? WHERE id = ?',
    'resolved',
    adminId,
    nowIso(),
    action,
    reportId,
  )
  await run(
    'INSERT INTO moderation_actions (id, player_id, action, reason, admin_id, until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    uid('mod'),
    report.target_id,
    action,
    String(input.reason || report.reason || '').slice(0, 500) || null,
    adminId,
    until,
    nowIso(),
  )
  if (action === 'restrict') {
    await run('UPDATE players SET restricted_until = ? WHERE id = ?', until, report.target_id)
  }
  if (action !== 'dismiss') {
    await notify(
      [report.target_id],
      {
        title: action === 'restrict' ? 'Account restricted' : 'Moderator warning',
        body:
          action === 'restrict'
            ? `Your account is restricted until ${new Date(until).toUTCString()}. You can appeal from your profile.`
            : 'A moderator reviewed a report about your account. Please keep matches respectful.',
        url: '/#profile',
      },
      'invites',
    )
  }
  return { ok: true }
}

export async function submitAppeal(playerId, text) {
  const clean = String(text || '').trim()
  if (clean.length < 10 || clean.length > 1000) {
    throw new HttpError(400, 'Explain your appeal in 10–1000 characters')
  }
  const open = await get("SELECT 1 AS ok FROM appeals WHERE player_id = ? AND status = 'open'", playerId)
  if (open) throw new HttpError(409, 'You already have an appeal waiting')
  await run('INSERT INTO appeals (id, player_id, text, status, created_at) VALUES (?, ?, ?, ?, ?)', uid('appeal'), playerId, clean, 'open', nowIso())
  return { ok: true }
}

export async function resolveAppeal(adminId, appealId, granted) {
  if (!(await isAdmin(adminId))) throw new HttpError(403, 'Admins only')
  const appeal = await get('SELECT * FROM appeals WHERE id = ?', appealId)
  if (!appeal) throw new HttpError(404, 'Appeal not found')
  await run('UPDATE appeals SET status = ? WHERE id = ?', granted ? 'granted' : 'denied', appealId)
  if (granted) {
    await run('UPDATE players SET restricted_until = NULL WHERE id = ?', appeal.player_id)
    await run(
      'INSERT INTO moderation_actions (id, player_id, action, reason, admin_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      uid('mod'),
      appeal.player_id,
      'restore',
      'Appeal granted',
      adminId,
      nowIso(),
    )
  }
  await notify(
    [appeal.player_id],
    {
      title: granted ? 'Appeal granted' : 'Appeal reviewed',
      body: granted ? 'Your account access is restored.' : 'A moderator kept the current restriction in place.',
      url: '/#profile',
    },
    'invites',
  )
  return { ok: true }
}

/* ------------------------------------------------------- recommendations */

function distanceKm(a, b) {
  if (!a?.lat || !a?.lng || !b?.lat || !b?.lng) return null
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

function recommendFor(me, matches, squadsByMatch) {
  const myPositions = new Set([me.position, ...(me.preferred_positions ? String(me.preferred_positions).split(',') : [])].filter(Boolean))
  const skill = Number(me.skill_rating) || 3
  return matches
    .filter((match) => new Date(match.kickoff).getTime() > Date.now())
    .filter((match) => !squadsByMatch.get(match.id)?.some((s) => s.player_id === me.id))
    .map((match) => {
      const squad = squadsByMatch.get(match.id) || []
      const open = Math.max(0, match.max_players - squad.length)
      if (!open) return null
      const roles = new Set(squad.map((s) => s.role))
      const needPosition = ['GK', 'DEF', 'MID', 'FWD'].find((role) => !roles.has(role) && myPositions.has(role))
      const sameNeighborhood = match.neighborhood && match.neighborhood === me.neighborhood
      let score = 0
      if (needPosition) score += 3
      if (sameNeighborhood) score += 2
      if (match.skill === 'Casual' && skill <= 3) score += 1
      if (match.skill === 'Competitive' && skill >= 4) score += 1
      if (match.skill === 'Balanced') score += 0.5
      const hours = (new Date(match.kickoff).getTime() - Date.now()) / 3600_000
      if (hours < 24) score += 1.2
      if (match.urgent !== '[]') score += 0.8
      const reasons = []
      if (needPosition) reasons.push(`${needPosition} needed`)
      if (sameNeighborhood) reasons.push('Near you')
      if (hours < 24) reasons.push('Soon')
      if (!reasons.length) reasons.push(`${open} spots left`)
      return { matchId: match.id, score: Number(score.toFixed(2)), reason: reasons[0] }
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
}

function leaderboardFrom(rows) {
  const total = rows.reduce(
    (acc, row) => {
      const player = acc.get(row.player_id) || { id: row.player_id, goals: 0, assists: 0, cleanSheets: 0, matches: 0 }
      player.goals += Number(row.goals || 0)
      player.assists += Number(row.assists || 0)
      player.cleanSheets += Number(row.clean_sheet || 0)
      player.matches += 1
      acc.set(row.player_id, player)
      return acc
    },
    new Map(),
  )
  return Array.from(total.values()).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 10)
}

/* --------------------------------------------------------------- bootstrap */

async function buildExtras(playerId) {
  const me = await get('SELECT * FROM players WHERE id = ?', playerId)
  if (!me) return {}

  const [prefs, referral, moderation, isAdminFlag] = await Promise.all([
    getNotificationPrefs(playerId),
    referralSummary(playerId),
    listModeration(playerId),
    isAdmin(playerId),
  ])

  const squadRows = await all('SELECT * FROM squad')
  const squadsByMatch = new Map()
  for (const row of squadRows) {
    const list = squadsByMatch.get(row.match_id) || []
    list.push(row)
    squadsByMatch.set(row.match_id, list)
  }
  const matches = await all('SELECT * FROM matches')

  const subRows = await all("SELECT * FROM match_sub_requests WHERE status IN ('open','filled') ORDER BY created_at DESC LIMIT 40")
  const subRequests = subRows.map((row) => ({
    id: row.id,
    matchId: row.match_id,
    position: row.position,
    note: row.note,
    status: row.status,
    createdBy: row.created_by,
    filledBy: row.filled_by,
    createdAt: row.created_at,
  }))

  const balanceRows = await all('SELECT * FROM match_balance')
  const balances = {}
  for (const row of balanceRows) {
    balances[row.match_id] = {
      dark: parseJson(row.dark, { playerIds: [], rating: 0 }),
      white: parseJson(row.white, { playerIds: [], rating: 0 }),
      updatedAt: row.updated_at,
    }
  }

  const resultRows = await all('SELECT * FROM match_results')
  const statRows = await all('SELECT * FROM match_stats')
  const results = {}
  for (const row of resultRows) {
    results[row.match_id] = {
      matchId: row.match_id,
      homeScore: row.home_score,
      awayScore: row.away_score,
      submittedBy: row.submitted_by,
      confirmedBy: row.confirmed_by,
      confirmed: Boolean(row.confirmed),
      stats: statRows
        .filter((s) => s.match_id === row.match_id)
        .map((s) => ({
          playerId: s.player_id,
          team: s.team,
          goals: s.goals,
          assists: s.assists,
          cleanSheet: Boolean(s.clean_sheet),
        })),
    }
  }

  const pollRows = await all('SELECT * FROM availability_polls ORDER BY week_start DESC LIMIT 20')
  const voteRows = await all('SELECT * FROM availability_votes')
  const teamRows = await all('SELECT * FROM teams')
  const availability = pollRows
    .filter((poll) => {
      const team = teamRows.find((t) => t.id === poll.team_id)
      return team && (team.owner_id === playerId || voteRows.some((v) => v.poll_id === poll.id && v.player_id === playerId))
    })
    .map((poll) => {
      const team = teamRows.find((t) => t.id === poll.team_id)
      const votes = {}
      for (const vote of voteRows.filter((v) => v.poll_id === poll.id)) votes[vote.player_id] = vote.answer
      return {
        id: poll.id,
        teamId: poll.team_id,
        teamName: team?.name || 'Team',
        weekStart: poll.week_start,
        createdBy: poll.created_by,
        mine: votes[playerId] || null,
        votes,
        counts: {
          in: Object.values(votes).filter((answer) => answer === 'in').length,
          maybe: Object.values(votes).filter((answer) => answer === 'maybe').length,
          out: Object.values(votes).filter((answer) => answer === 'out').length,
        },
      }
    })

  const venues = await listVenuesWithBookings()

  const leaderboardRows = await all(
    `SELECT s.* FROM match_stats s JOIN matches m ON m.id = s.match_id
     WHERE m.kickoff >= ?`,
    new Date(Date.now() - 120 * 86400_000).toISOString(),
  )
  const leaderboard = leaderboardFrom(leaderboardRows).map((entry) => {
    const player = playersById.get(entry.id)
    return { ...entry, name: player?.name || 'Player', position: player?.position || null }
  })

  const recommendations = recommendFor(me, matches, squadsByMatch)

  return {
    prefs,
    notificationPrefs: prefs,
    referral,
    moderation,
    isAdmin: isAdminFlag,
    subRequests,
    balances,
    results,
    availability,
    venues,
    venueBookings: venues
      .flatMap((venue) => venue.bookings.map((booking) => ({ ...booking, venueId: venue.id, venueName: venue.name })))
      .filter((booking) => {
        const venue = venues.find((v) => v.id === booking.venueId)
        return booking.bookedBy === playerId || venue?.ownerId === playerId
      }),
    leaderboard,
    recommendations,
  }
}

const playersById = new Map()

// Extras is polled regularly, so player names are looked up from a fresh map
// rather than with one query per leaderboard row.
export async function getExtras(playerId) {
  playersById.clear()
  for (const row of await all('SELECT id, name, position FROM players')) playersById.set(row.id, row)
  return buildExtras(playerId)
}
