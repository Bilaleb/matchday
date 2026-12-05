/**
 * Local check: creating a match, joining it and posting in its lobby, plus the
 * rejections around those routes.
 * Run with `npm run check:matches`.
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
  maxPlayers: 999,
  price: 50,
  skill: 'Balanced',
  surface: 'Artificial turf',
  coords: { x: 42, y: 61 },
  urgent: ['Bring a light and a dark shirt'],
}

try {
  const host = await signup({
    username: 'match_host',
    password: 'password123',
    name: 'Host Player',
    position: 'MID',
    email: 'match_host@example.com',
  })
  const guest = await signup({
    username: 'match_guest',
    password: 'password123',
    name: 'Guest Player',
    position: 'DEF',
    email: 'match_guest@example.com',
  })
  const third = await signup({
    username: 'match_third',
    password: 'password123',
    name: 'Third Player',
    position: 'FWD',
    email: 'match_third@example.com',
  })
  check(
    'three signups succeed',
    [host, guest, third].every((account) => account.status === 201 && account.cookie),
    `${host.status}/${guest.status}/${third.status}`,
  )
  const hostId = host.json?.me?.id
  const guestId = guest.json?.me?.id

  const anonymous = await call('POST', '/api/matches', { body: matchInput })
  check('creating a match requires a session (401)', anonymous.status === 401, anonymous.status)

  const created = await call('POST', '/api/matches', { cookie: host.cookie, body: matchInput })
  const match = created.json?.state?.matches?.find((entry) => entry.venue === matchInput.venue)
  check('host can create a match (201)', created.status === 201 && Boolean(match), `${created.status} ${JSON.stringify(created.json?.error)}`)
  check('host is in the squad', match?.squad?.some((entry) => entry.playerId === hostId), JSON.stringify(match?.squad))
  check('maxPlayers is clamped to 60', match?.maxPlayers === 60, match?.maxPlayers)
  check(
    'lobby opens with a system message',
    match?.messages?.length === 1 && match.messages[0].system === true && /Host Player/.test(match.messages[0].text),
    JSON.stringify(match?.messages),
  )
  check('urgent tags round-trip', JSON.stringify(match?.urgent) === JSON.stringify(matchInput.urgent), JSON.stringify(match?.urgent))
  check('host starts on the dark side of the poll', match?.poll?.dark === 1 && match?.poll?.white === 0 && match?.poll?.mine === 'dark', JSON.stringify(match?.poll))

  const matchId = match?.id

  const missingVenue = await call('POST', '/api/matches', {
    cookie: guest.cookie,
    body: { ...matchInput, venue: '   ' },
  })
  check('create without a venue is rejected (400)', missingVenue.status === 400, `${missingVenue.status} ${JSON.stringify(missingVenue.json?.error)}`)

  const badKickoff = await call('POST', '/api/matches', {
    cookie: guest.cookie,
    body: { ...matchInput, kickoff: 'not-a-date' },
  })
  check('create with an invalid kickoff is rejected (400)', badKickoff.status === 400, `${badKickoff.status} ${JSON.stringify(badKickoff.json?.error)}`)

  const explicitId = await call('POST', '/api/matches', { cookie: host.cookie, body: { ...matchInput, id: 'check-dup-match' } })
  const duplicateId = await call('POST', '/api/matches', { cookie: host.cookie, body: { ...matchInput, id: 'check-dup-match' } })
  check('reusing a match id is rejected (409)', explicitId.status === 201 && duplicateId.status === 409, `${explicitId.status}/${duplicateId.status} ${JSON.stringify(duplicateId.json?.error)}`)

  const joined = await call('POST', `/api/matches/${matchId}/join`, { cookie: guest.cookie, body: { role: 'MID' } })
  const joinedMatch = joined.json?.state?.matches?.find((entry) => entry.id === matchId)
  check('guest can join the match', joined.status === 200 && joinedMatch?.squad?.length === 2, `${joined.status} ${JSON.stringify(joined.json?.error)}`)
  check(
    'guest joined with the requested role',
    joinedMatch?.squad?.find((entry) => entry.playerId === guestId)?.role === 'MID',
    JSON.stringify(joinedMatch?.squad),
  )
  check(
    'joining announces itself in the lobby',
    joinedMatch?.messages?.length === 2 && joinedMatch.messages[1].system === true && /Guest Player joined the squad/.test(joinedMatch.messages[1].text),
    JSON.stringify(joinedMatch?.messages),
  )

  const joinedAgain = await call('POST', `/api/matches/${matchId}/join`, { cookie: guest.cookie, body: { role: 'FWD' } })
  const rejoinedMatch = joinedAgain.json?.state?.matches?.find((entry) => entry.id === matchId)
  check(
    'joining twice is idempotent',
    joinedAgain.status === 200 && rejoinedMatch?.squad?.length === 2 && rejoinedMatch?.messages?.length === 2,
    `${rejoinedMatch?.squad?.length} players, ${rejoinedMatch?.messages?.length} messages`,
  )

  const posted = await call('POST', `/api/matches/${matchId}/messages`, {
    cookie: guest.cookie,
    body: { text: 'Who is bringing the bibs?' },
  })
  const postedMatch = posted.json?.state?.matches?.find((entry) => entry.id === matchId)
  const lastMessage = postedMatch?.messages?.at(-1)
  check(
    'member can post in the lobby (201)',
    posted.status === 201 && postedMatch?.messages?.length === 3 && lastMessage?.text === 'Who is bringing the bibs?',
    `${posted.status} ${JSON.stringify(posted.json?.error)}`,
  )
  check('lobby message is attributed to its author', lastMessage?.authorId === guestId && lastMessage?.system === false, JSON.stringify(lastMessage))

  const hostBoot = await call('GET', '/api/bootstrap', { cookie: host.cookie })
  check(
    'host sees 1 unread lobby message',
    hostBoot.json?.state?.matches?.find((entry) => entry.id === matchId)?.unread === 1,
    JSON.stringify(hostBoot.json?.state?.matches?.find((entry) => entry.id === matchId)?.unread),
  )

  const markedRead = await call('POST', `/api/matches/${matchId}/read`, { cookie: host.cookie, body: {} })
  check(
    'host can mark the lobby read',
    markedRead.json?.state?.matches?.find((entry) => entry.id === matchId)?.unread === 0,
    JSON.stringify(markedRead.json?.error),
  )

  const outsider = await call('POST', `/api/matches/${matchId}/messages`, {
    cookie: third.cookie,
    body: { text: 'Room for one more?' },
  })
  check('non-member cannot post in the lobby (403)', outsider.status === 403, `${outsider.status} ${JSON.stringify(outsider.json?.error)}`)

  const emptyMessage = await call('POST', `/api/matches/${matchId}/messages`, { cookie: guest.cookie, body: { text: '  ' } })
  check('empty lobby message is rejected (400)', emptyMessage.status === 400, `${emptyMessage.status} ${JSON.stringify(emptyMessage.json?.error)}`)

  const unknownJoin = await call('POST', '/api/matches/m-does-not-exist/join', { cookie: third.cookie, body: { role: 'DEF' } })
  check('joining an unknown match fails (404)', unknownJoin.status === 404, `${unknownJoin.status} ${JSON.stringify(unknownJoin.json?.error)}`)

  const locked = await call('POST', `/api/matches/${matchId}/lock`, { cookie: guest.cookie, body: {} })
  const lockedMatch = locked.json?.state?.matches?.find((entry) => entry.id === matchId)
  check(
    'member can lock a spot',
    locked.status === 200 &&
      lockedMatch?.squad?.find((entry) => entry.playerId === guestId)?.paid === true &&
      locked.json?.state?.paidMatchIds?.includes(matchId),
    `${locked.status} ${JSON.stringify(locked.json?.error)}`,
  )

  // The host's dark vote stays counted; the guest adds the first white vote.
  const voted = await call('POST', `/api/matches/${matchId}/poll`, { cookie: guest.cookie, body: { side: 'white' } })
  const votedMatch = voted.json?.state?.matches?.find((entry) => entry.id === matchId)
  check(
    'member can vote on the poll without clearing other votes',
    voted.status === 200 && votedMatch?.poll?.dark === 1 && votedMatch?.poll?.white === 1 && votedMatch?.poll?.mine === 'white',
    `${voted.status} ${JSON.stringify(votedMatch?.poll)}`,
  )

  const unvoted = await call('POST', `/api/matches/${matchId}/poll`, { cookie: guest.cookie, body: { side: 'white' } })
  const unvotedMatch = unvoted.json?.state?.matches?.find((entry) => entry.id === matchId)
  check(
    'voting the same side again withdraws the vote',
    unvoted.status === 200 && unvotedMatch?.poll?.dark === 1 && unvotedMatch?.poll?.white === 0 && unvotedMatch?.poll?.mine === null,
    `${unvoted.status} ${JSON.stringify(unvotedMatch?.poll)}`,
  )

  const small = await call('POST', '/api/matches', { cookie: host.cookie, body: { ...matchInput, venue: 'Pitch Two', maxPlayers: 2 } })
  const smallId = small.json?.state?.matches?.find((entry) => entry.venue === 'Pitch Two')?.id
  const fillSmall = await call('POST', `/api/matches/${smallId}/join`, { cookie: guest.cookie, body: {} })
  const overfill = await call('POST', `/api/matches/${smallId}/join`, { cookie: third.cookie, body: {} })
  check('a full match rejects another player (409)', fillSmall.status === 200 && overfill.status === 409, `${fillSmall.status}/${overfill.status} ${JSON.stringify(overfill.json?.error)}`)
} finally {
  await close()
}

process.exitCode = summary('match/lobby') ? 1 : 0
