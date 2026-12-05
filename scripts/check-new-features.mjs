/**
 * Smoke checks for the new backlog follow-up endpoints.
 * Run with `node scripts/check-new-features.mjs`.
 */

import { startTestServer, useChecks } from './check-harness.mjs'

const { call, close, signup } = await startTestServer()
const { check, summary } = useChecks()

const kickoff = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
const matchInput = {
  venue: 'Complexe Mohamed V',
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

try {
  const host = await signup({ username: 'nf_host', password: 'password123', name: 'Host Player', position: 'MID', email: 'nf_host@example.com' })
  const guest = await signup({ username: 'nf_guest', password: 'password123', name: 'Guest Player', position: 'DEF', email: 'nf_guest@example.com' })
  check('signups succeed', host.status === 201 && guest.status === 201, `${host.status}/${guest.status}`)
  const hostId = host.json?.me?.id
  const guestId = guest.json?.me?.id

  // Venues
  const vCreated = await call('POST', '/api/venues', { cookie: host.cookie, body: { name: 'Test Pitch', neighborhood: 'Maarif', city: 'Casablanca', amenities: ['Lights', 'Showers'], availability: 'Weekends', lat: 33.5, lng: -7.6 } })
  check('create venue (201)', vCreated.status === 201, `${vCreated.status} ${JSON.stringify(vCreated.json?.error)}`)
  const venues = await call('GET', '/api/venues?city=Casablanca', { cookie: host.cookie })
  check('list venues', venues.status === 200 && Array.isArray(venues.json?.venues) && venues.json.venues.length >= 1, `${venues.status}`)
  const venueId = vCreated.json?.venues?.[0]?.id || venues.json?.venues?.[0]?.id
  check('venue has amenities', venues.json?.venues?.some((v) => (v.amenities || []).includes('Lights')), JSON.stringify(venues.json?.venues))

  // Create match linked to venue
  const created = await call('POST', '/api/matches', { cookie: host.cookie, body: { ...matchInput, venueId } })
  check('create match (201)', created.status === 201, `${created.status} ${JSON.stringify(created.json?.error)}`)
  const match = created.json?.state?.matches?.find((m) => m.venue === matchInput.venue)
  const matchId = match?.id
  check('match linked to venue', match?.venueId === venueId, `${match?.venueId} vs ${venueId}`)

  // Guest joins
  await call('POST', `/api/matches/${matchId}/join`, { cookie: guest.cookie, body: { role: 'DEF' } })

  // Attendance: host check-in, guest confirm, dispute
  const checkin = await call('POST', `/api/matches/${matchId}/check-in`, { cookie: host.cookie, body: { playerId: guestId } })
  check('host check-in (200)', checkin.status === 200, `${checkin.status} ${JSON.stringify(checkin.json?.error)}`)
  const confirm = await call('POST', `/api/matches/${matchId}/confirm-attendance`, { cookie: guest.cookie, body: {} })
  check('guest confirm attendance (200)', confirm.status === 200, `${confirm.status} ${JSON.stringify(confirm.json?.error)}`)
  const att = await call('GET', `/api/matches/${matchId}/attendance`, { cookie: host.cookie })
  check('attendance list', att.status === 200 && Array.isArray(att.json?.attendance), `${att.status}`)

  // Dispute path (use a fresh match to avoid confirmed conflict)
  const created2 = await call('POST', '/api/matches', { cookie: host.cookie, body: { ...matchInput, venue: 'Pitch Two' } })
  const matchId2 = created2.json?.state?.matches?.find((m) => m.venue === 'Pitch Two')?.id
  await call('POST', `/api/matches/${matchId2}/join`, { cookie: guest.cookie, body: { role: 'DEF' } })
  const dispute = await call('POST', `/api/matches/${matchId2}/dispute-attendance`, { cookie: guest.cookie, body: { reason: 'I was there' } })
  check('dispute attendance (200)', dispute.status === 200, `${dispute.status} ${JSON.stringify(dispute.json?.error)}`)

  // Verified no-show should be blocked if confirmed; test on matchId (guest confirmed) -> should fail
  const noShowBlocked = await call('POST', `/api/matches/${matchId}/no-show-verified`, { cookie: host.cookie, body: { playerId: guestId } })
  check('verified no-show blocked when confirmed (400)', noShowBlocked.status === 400, `${noShowBlocked.status} ${JSON.stringify(noShowBlocked.json?.error)}`)

  // Teams
  const teamCreated = await call('POST', '/api/teams', { cookie: host.cookie, body: { name: 'My Squad', memberIds: [guestId] } })
  check('create team (201)', teamCreated.status === 201, `${teamCreated.status} ${JSON.stringify(teamCreated.json?.error)}`)
  const teams = await call('GET', '/api/teams', { cookie: host.cookie })
  check('list teams', teams.status === 200 && Array.isArray(teams.json?.teams) && teams.json.teams.length >= 1, `${teams.status}`)
  const teamId = teamCreated.json?.teams?.[0]?.id || teams.json?.teams?.[0]?.id
  const inviteTeam = await call('POST', `/api/teams/${teamId}/invite-match`, { cookie: host.cookie, body: { matchId } })
  check('invite team to match (200)', inviteTeam.status === 200, `${inviteTeam.status} ${JSON.stringify(inviteTeam.json?.error)}`)

  // Blocks
  const block = await call('POST', `/api/players/${guestId}/block`, { cookie: host.cookie, body: {} })
  check('block player (200)', block.status === 200, `${block.status} ${JSON.stringify(block.json?.error)}`)
  const blocks = await call('GET', '/api/blocks', { cookie: host.cookie })
  check('list blocks', blocks.status === 200 && Array.isArray(blocks.json?.blocked) && blocks.json.blocked.includes(guestId), `${blocks.status}`)
  const unblock = await call('POST', `/api/players/${guestId}/unblock`, { cookie: host.cookie, body: {} })
  check('unblock player (200)', unblock.status === 200, `${unblock.status} ${JSON.stringify(unblock.json?.error)}`)

  // Delete lobby message (host)
  const posted = await call('POST', `/api/matches/${matchId}/messages`, { cookie: host.cookie, body: { text: 'delete me' } })
  const msgId = posted.json?.state?.matches?.find((m) => m.id === matchId)?.messages?.at(-1)?.id
  const del = await call('POST', `/api/matches/${matchId}/messages/${msgId}/delete`, { cookie: host.cookie, body: {} })
  check('delete lobby message (200)', del.status === 200, `${del.status} ${JSON.stringify(del.json?.error)}`)

  // Feedback with categories
  const fb = await call('POST', `/api/matches/${matchId}/feedback`, { cookie: host.cookie, body: { toPlayerId: guestId, rating: 5, comment: 'great', categories: { attendance: 5, skill: 4, position: 5 } } })
  check('submit feedback (200)', fb.status === 200, `${fb.status} ${JSON.stringify(fb.json?.error)}`)

  // Venue get
  const vGet = await call('GET', `/api/venues/${venueId}`, { cookie: host.cookie })
  check('get venue (200)', vGet.status === 200 && vGet.json?.venue?.id === venueId, `${vGet.status}`)
} finally {
  await close()
}

process.exitCode = summary('new-features') ? 1 : 0
