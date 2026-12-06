/**
 * Smoke checks for the follow-up batch: automation, subs, balance, results,
 * availability, preferences, venue bookings, referrals and moderation.
 *
 * Run with `node scripts/check-followups.mjs`.
 */
import { startTestServer, useChecks } from './check-harness.mjs'

process.env.ADMIN_EMAILS = 'fu_host@example.com'

const { origin, call, close, signup, store } = await startTestServer()
const features = await import('../server/features.js')
const { check, summary } = useChecks()

const kickoff = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
const matchInput = {
  venue: 'Follow-up Pitch',
  neighborhood: 'Maarif',
  city: 'Casablanca',
  kickoff,
  duration: 90,
  format: '7v7',
  maxPlayers: 14,
  price: 50,
  skill: 'Balanced',
  surface: 'Artificial turf',
  coords: { x: 42, y: 61 },
}

let failures = 1
try {
  const host = await signup({ username: 'fu_host', password: 'password123', name: 'Host Player', position: 'MID', email: 'fu_host@example.com' })
  const a = await signup({ username: 'fu_a', password: 'password123', name: 'Amina Player', position: 'DEF', email: 'fu_a@example.com' })
  const b = await signup({ username: 'fu_b', password: 'password123', name: 'Bilal Player', position: 'FWD', email: 'fu_b@example.com' })
  const c = await signup({ username: 'fu_c', password: 'password123', name: 'Carla Player', position: 'GK', email: 'fu_c@example.com' })
  check('signups succeed', [host, a, b, c].every((r) => r.status === 201), [host, a, b, c].map((r) => r.status).join('/'))
  const hostId = host.json?.me?.id
  const aId = a.json?.me?.id

  // Profile photo: upload a tiny PNG, fetch it back as an image, then clear it.
  const avatarData =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const photo = await call('PATCH', '/api/profile', { cookie: a.cookie, body: { avatar: avatarData } })
  const avatarUrl = photo.json?.state?.me?.avatarUrl
  check('profile photo saves (200)', photo.status === 200 && Boolean(avatarUrl), `${photo.status} ${avatarUrl}`)
  const image = avatarUrl ? await fetch(origin + avatarUrl, { headers: { cookie: a.cookie } }) : null
  check(
    'profile photo is served as an image',
    image?.status === 200 && image.headers.get('content-type') === 'image/png',
    `${image?.status} ${image?.headers.get('content-type')}`,
  )
  const bootstrapPoll = await call('GET', '/api/bootstrap', { cookie: a.cookie })
  check(
    'bootstrap never returns avatar blobs',
    !JSON.stringify(bootstrapPoll.json).includes('data:image/'),
    'bootstrap payload still contains a data image',
  )
  const cleared = await call('PATCH', '/api/profile', { cookie: a.cookie, body: { avatar: null } })
  check(
    'profile photo can be removed',
    cleared.status === 200 && !cleared.json?.state?.me?.avatarUrl,
    `${cleared.status} ${cleared.json?.state?.me?.avatarUrl}`,
  )

  const extras = await call('GET', '/api/extras', { cookie: host.cookie })
  const referralCode = extras.json?.extras?.referral?.code
  check('extras returns a referral code', Boolean(referralCode), JSON.stringify(extras.json?.extras?.referral))
  check('extras marks the configured admin', extras.json?.extras?.isAdmin === true, String(extras.json?.extras?.isAdmin))

  // Referral signup: the invitee joins with the host's code.
  const d = await signup({
    username: 'fu_d',
    password: 'password123',
    name: 'Driss Player',
    position: 'MID',
    email: 'fu_d@example.com',
    ref: referralCode,
  })
  check('signup with referral code (201)', d.status === 201, `${d.status} ${JSON.stringify(d.json?.error)}`)
  const dId = d.json?.me?.id
  const hostExtras = await call('GET', '/api/extras', { cookie: host.cookie })
  check(
    'referral credit awarded',
    hostExtras.json?.extras?.referral?.credits >= 1 && hostExtras.json?.extras?.referral?.invited?.length >= 1,
    JSON.stringify(hostExtras.json?.extras?.referral),
  )

  // Core match with four confirmed players.
  const created = await call('POST', '/api/matches', { cookie: host.cookie, body: matchInput })
  const matchId = created.json?.state?.matches?.find((m) => m.venue === matchInput.venue)?.id
  check('create match (201)', created.status === 201 && Boolean(matchId), `${created.status} ${JSON.stringify(created.json?.error)}`)
  for (const player of [a, b, c]) {
    await call('POST', `/api/matches/${matchId}/join`, { cookie: player.cookie, body: { role: 'MID' } })
  }
  const joined = await call('GET', '/api/bootstrap', { cookie: host.cookie })
  const squadSize = joined.json?.state?.matches?.find((m) => m.id === matchId)?.squad.length
  check('four players in the squad', squadSize === 4, String(squadSize))

  // Skill-based balance.
  const balanced = await call('POST', `/api/matches/${matchId}/balance`, { cookie: host.cookie, body: {} })
  check('balance teams (200)', balanced.status === 200, `${balanced.status} ${JSON.stringify(balanced.json?.error)}`)
  const sides = balanced.json?.balance
  check(
    'balance splits everyone and keeps ratings close',
    sides &&
      sides.dark.playerIds.length + sides.white.playerIds.length === 4 &&
      Math.abs(sides.dark.rating - sides.white.rating) <= 2,
    JSON.stringify(sides),
  )
  const balanceExtras = await call('GET', '/api/extras', { cookie: a.cookie })
  check('balance is visible to the squad', Boolean(balanceExtras.json?.extras?.balances?.[matchId]), JSON.stringify(balanceExtras.json?.extras?.balances))

  // Last-minute sub: a non-squad player claims it.
  const subRequest = await call('POST', `/api/matches/${matchId}/sub-request`, { cookie: host.cookie, body: { position: 'FWD', note: '7pm kick-off' } })
  check('host can request a sub (201)', subRequest.status === 201, `${subRequest.status} ${JSON.stringify(subRequest.json?.error)}`)
  const subId = subRequest.json?.id
  const dExtras = await call('GET', '/api/extras', { cookie: d.cookie })
  check('open sub is offered to other players', (dExtras.json?.extras?.subRequests || []).some((s) => s.id === subId && s.status === 'open'), JSON.stringify(dExtras.json?.extras?.subRequests))
  const claimed = await call('POST', `/api/subs/${subId}/claim`, { cookie: d.cookie, body: {} })
  check('player can claim the sub (200)', claimed.status === 200, `${claimed.status} ${JSON.stringify(claimed.json?.error)}`)
  check('claim adds the player to the squad', claimed.json?.state?.matches?.find((m) => m.id === matchId)?.squad.some((s) => s.playerId === dId), 'not in squad')

  // Verified result and stats.
  const resultPayload = {
    homeScore: 3,
    awayScore: 2,
    stats: [
      { playerId: hostId, team: 'home', goals: 2, assists: 0 },
      { playerId: aId, team: 'white', goals: 1, assists: 1 },
      { playerId: b.json?.me?.id, team: 'home', goals: 1, assists: 0, cleanSheet: false },
    ],
  }
  const submitted = await call('POST', `/api/matches/${matchId}/result`, { cookie: host.cookie, body: resultPayload })
  check('submit result (200)', submitted.status === 200, `${submitted.status} ${JSON.stringify(submitted.json?.error)}`)
  const confirmOwn = await call('POST', `/api/matches/${matchId}/result/confirm`, { cookie: host.cookie, body: {} })
  check('submitter cannot confirm alone (403)', confirmOwn.status === 403, `${confirmOwn.status}`)
  const confirmed = await call('POST', `/api/matches/${matchId}/result/confirm`, { cookie: a.cookie, body: {} })
  check('second player confirms the result (200)', confirmed.status === 200, `${confirmed.status} ${JSON.stringify(confirmed.json?.error)}`)
  const hostAfterResult = await call('GET', '/api/bootstrap', { cookie: host.cookie })
  check(
    'confirmed result writes history for every player',
    confirmed.json?.state?.history?.some((entry) => entry.id === `hist-${matchId}-${aId}`) &&
      hostAfterResult.json?.state?.history?.some((entry) => entry.id === `hist-${matchId}-${hostId}`),
    `${JSON.stringify(confirmed.json?.state?.history?.map((h) => h.id))} / ${JSON.stringify(hostAfterResult.json?.state?.history?.map((h) => h.id))}`,
  )
  const leader = await call('GET', '/api/extras', { cookie: host.cookie })
  const hostRow = (leader.json?.extras?.leaderboard || []).find((row) => row.id === hostId)
  check('leaderboard counts confirmed goals', hostRow?.goals === 2, JSON.stringify(hostRow))

  // Venue booking marketplace.
  const venue = await call('POST', '/api/venues', {
    cookie: host.cookie,
    body: {
      name: 'Booking Arena',
      neighborhood: 'Maarif',
      city: 'Casablanca',
      pricePerHour: 300,
      phone: '+212600000000',
      openHour: 7,
      closeHour: 23,
    },
  })
  const createdVenue = venue.json?.venues?.find((v) => v.name === 'Booking Arena')
  const venueId = createdVenue?.id
  check('venue created for booking', venue.status === 201 && Boolean(venueId), `${venue.status} ${JSON.stringify(venue.json?.error)}`)
  check(
    'venue form saves price, phone and opening hours',
    createdVenue?.pricePerHour === 300 &&
      createdVenue?.phone === '+212600000000' &&
      createdVenue?.openHour === 7 &&
      createdVenue?.closeHour === 23,
    JSON.stringify(createdVenue),
  )
  const venueDetail = await call('GET', `/api/venues/${venueId}`, { cookie: host.cookie })
  check(
    'venue detail returns the saved price, phone and hours',
    venueDetail.json?.venue?.pricePerHour === 300 &&
      venueDetail.json?.venue?.phone === '+212600000000' &&
      venueDetail.json?.venue?.openHour === 7,
    JSON.stringify(venueDetail.json?.venue),
  )
  const venuePatch = await call('PATCH', `/api/venues/${venueId}`, {
    cookie: host.cookie,
    body: { pricePerHour: 350, phone: '+212611111111', openHour: 9, closeHour: 22 },
  })
  check(
    'venue owner can update price, phone and hours',
    venuePatch.status === 200 &&
      venuePatch.json?.venue?.pricePerHour === 350 &&
      venuePatch.json?.venue?.phone === '+212611111111' &&
      venuePatch.json?.venue?.openHour === 9 &&
      venuePatch.json?.venue?.closeHour === 22,
    `${venuePatch.status} ${JSON.stringify(venuePatch.json?.venue)}`,
  )
  const venuePatchDenied = await call('PATCH', `/api/venues/${venueId}`, {
    cookie: a.cookie,
    body: { pricePerHour: 1 },
  })
  check('another player cannot edit the venue (403)', venuePatchDenied.status === 403, `${venuePatchDenied.status}`)
  const badHours = await call('PATCH', `/api/venues/${venueId}`, {
    cookie: host.cookie,
    body: { openHour: 20, closeHour: 8 },
  })
  check('closing before opening is refused (400)', badHours.status === 400, `${badHours.status}`)
  const bookingDate = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10)
  const booking = await call('POST', `/api/venues/${venueId}/bookings`, {
    cookie: d.cookie,
    body: { date: bookingDate, start: '19:00', end: '20:30' },
  })
  check('player can request a pitch slot (201)', booking.status === 201, `${booking.status} ${JSON.stringify(booking.json?.error)}`)
  const bookingId = booking.json?.id
  const clash = await call('POST', `/api/venues/${venueId}/bookings`, {
    cookie: a.cookie,
    body: { date: bookingDate, start: '19:30', end: '21:00' },
  })
  check('overlapping slot is refused (409)', clash.status === 409, `${clash.status}`)
  const confirmedBooking = await call('POST', `/api/venue-bookings/${bookingId}/decide`, {
    cookie: host.cookie,
    body: { status: 'confirmed' },
  })
  check('venue owner confirms the booking (200)', confirmedBooking.status === 200, `${confirmedBooking.status} ${JSON.stringify(confirmedBooking.json?.error)}`)
  const venueExtras = await call('GET', '/api/extras', { cookie: d.cookie })
  check(
    'booking shows as confirmed for the player',
    (venueExtras.json?.extras?.venueBookings || []).some((b) => b.id === bookingId && b.status === 'confirmed'),
    JSON.stringify(venueExtras.json?.extras?.venueBookings),
  )

  // Availability poll and match from the poll.
  const team = await call('POST', '/api/teams', { cookie: host.cookie, body: { name: 'Poll Squad', memberIds: [aId] } })
  const teamId = team.json?.teams?.[0]?.id
  const poll = await call('POST', `/api/teams/${teamId}/availability`, { cookie: host.cookie, body: {} })
  check('availability poll opened (201)', poll.status === 201, `${poll.status} ${JSON.stringify(poll.json?.error)}`)
  const pollId = poll.json?.id
  await call('POST', `/api/availability/${pollId}/vote`, { cookie: host.cookie, body: { answer: 'in' } })
  const voted = await call('POST', `/api/availability/${pollId}/vote`, { cookie: a.cookie, body: { answer: 'in' } })
  check('team member can vote (200)', voted.status === 200, `${voted.status} ${JSON.stringify(voted.json?.error)}`)
  const scheduled = await call('POST', `/api/availability/${pollId}/match`, {
    cookie: host.cookie,
    body: { venue: 'Poll Pitch', neighborhood: 'Maarif', kickoff: new Date(Date.now() + 5 * 86400_000).toISOString() },
  })
  check('owner creates the weekly match (201)', scheduled.status === 201 && Boolean(scheduled.json?.matchId), `${scheduled.status} ${JSON.stringify(scheduled.json?.error)}`)
  const pollState = await call('GET', '/api/extras', { cookie: a.cookie })
  check(
    'poll state shows both answers',
    (pollState.json?.extras?.availability || []).some((p) => p.id === pollId && p.counts.in === 2),
    JSON.stringify(pollState.json?.extras?.availability),
  )

  // Notification preferences.
  const prefs = await call('POST', '/api/notification-prefs', {
    cookie: host.cookie,
    body: { reminders: false, digest: true, quietStart: 22, quietEnd: 7 },
  })
  check(
    'notification preferences saved',
    prefs.status === 200 &&
      prefs.json?.extras?.notificationPrefs?.reminders === false &&
      prefs.json?.extras?.notificationPrefs?.digest === true &&
      prefs.json?.extras?.notificationPrefs?.quietStart === 22,
    `${prefs.status} ${JSON.stringify(prefs.json?.extras?.notificationPrefs)}`,
  )

  // Automation: three-hour reminder and post-match prompt, only once each.
  const soon = await call('POST', '/api/matches', {
    cookie: host.cookie,
    body: { ...matchInput, venue: 'Soon Pitch', kickoff: new Date(Date.now() + 2 * 3600_000).toISOString() },
  })
  const soonId = soon.json?.state?.matches?.find((m) => m.venue === 'Soon Pitch')?.id
  await call('POST', `/api/matches/${soonId}/join`, { cookie: a.cookie, body: { role: 'MID' } })
  const past = await call('POST', '/api/matches', {
    cookie: host.cookie,
    body: { ...matchInput, venue: 'Played Pitch', kickoff: new Date(Date.now() - 2 * 3600_000).toISOString() },
  })
  const pastId = past.json?.state?.matches?.find((m) => m.venue === 'Played Pitch')?.id
  await call('POST', `/api/matches/${pastId}/join`, { cookie: a.cookie, body: { role: 'MID' } })

  await features.runAutomation()
  await features.runAutomation()
  const afterAutomation = await call('GET', '/api/bootstrap', { cookie: host.cookie })
  const notifications = afterAutomation.json?.state?.notifications || []
  const reminders = notifications.filter((n) => n.title === 'Matchday reminder' && n.body.includes('Soon Pitch'))
  const prompts = notifications.filter((n) => n.title === 'How was the match?' && n.body.includes('Played Pitch'))
  check('automation sends one reminder per match', reminders.length === 1, `${reminders.length} reminders`)
  check('automation sends one post-match prompt', prompts.length === 1, `${prompts.length} prompts`)

  // The serverless path: a cross-instance lease plus a secret-protected cron.
  await store.run('DELETE FROM scheduler_state')
  const leaseFirst = await features.maybeRunAutomation()
  const leaseSecond = await features.maybeRunAutomation()
  check('scheduler lease runs at most once a minute', leaseFirst === true && leaseSecond === false, `${leaseFirst}/${leaseSecond}`)

  process.env.CRON_SECRET = 'check-cron-secret'
  const cronNoAuth = await fetch(`${origin}/api/cron/automation`)
  check('cron endpoint rejects a missing secret (401)', cronNoAuth.status === 401, String(cronNoAuth.status))
  const cronAuth = await fetch(`${origin}/api/cron/automation`, {
    headers: { authorization: 'Bearer check-cron-secret' },
  })
  check('cron endpoint runs automation with the secret (200)', cronAuth.status === 200, String(cronAuth.status))
  delete process.env.CRON_SECRET

  // Moderation: report → restrict → appeal → restore.
  const report = await call('POST', `/api/players/${aId}/report`, { cookie: host.cookie, body: { reason: 'Testing moderation flow' } })
  check('report submitted (200)', report.status === 200, `${report.status}`)
  const queue = await call('GET', '/api/extras', { cookie: host.cookie })
  const reportId = queue.json?.extras?.moderation?.reports?.find((r) => r.targetId === aId)?.id
  check('admin sees the report queue', Boolean(reportId), JSON.stringify(queue.json?.extras?.moderation))
  const resolved = await call('POST', `/api/moderation/reports/${reportId}/resolve`, {
    cookie: host.cookie,
    body: { action: 'restrict', days: 1, reason: 'One day cool-off' },
  })
  check('admin can restrict a player (200)', resolved.status === 200, `${resolved.status} ${JSON.stringify(resolved.json?.error)}`)
  const blockedPost = await call('POST', '/api/matches', { cookie: a.cookie, body: { ...matchInput, venue: 'Blocked Pitch' } })
  check('restricted player cannot post (403)', blockedPost.status === 403, `${blockedPost.status}`)
  const appeal = await call('POST', '/api/appeals', { cookie: a.cookie, body: { text: 'I think this was a mistake, please review.' } })
  check('restricted player can appeal (201)', appeal.status === 201, `${appeal.status} ${JSON.stringify(appeal.json?.error)}`)
  const appealQueue = await call('GET', '/api/extras', { cookie: host.cookie })
  const appealId = appealQueue.json?.extras?.moderation?.appeals?.find((item) => item.playerId === aId)?.id
  const granted = await call('POST', `/api/moderation/appeals/${appealId}/resolve`, { cookie: host.cookie, body: { granted: true } })
  check('admin can grant the appeal (200)', granted.status === 200, `${granted.status} ${JSON.stringify(granted.json?.error)}`)
  const restored = await call('POST', '/api/matches', { cookie: a.cookie, body: { ...matchInput, venue: 'Restored Pitch' } })
  check('restored player can post again (201)', restored.status === 201, `${restored.status} ${JSON.stringify(restored.json?.error)}`)

  // Admin surface stays closed to everyone else.
  const nonAdminQueue = await call('GET', '/api/extras', { cookie: b.cookie })
  check('non-admin has no moderation data', nonAdminQueue.json?.extras?.moderation === null, JSON.stringify(nonAdminQueue.json?.extras?.moderation))
  const nonAdminResolve = await call('POST', '/api/moderation/reports/anything/resolve', {
    cookie: b.cookie,
    body: { action: 'dismiss' },
  })
  check('non-admin cannot resolve reports (403)', nonAdminResolve.status === 403, `${nonAdminResolve.status}`)

  failures = summary('follow-up feature')
} finally {
  await close()
}
process.exit(failures ? 1 : 0)
