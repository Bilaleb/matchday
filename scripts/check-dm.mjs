/**
 * Local check: two accounts open a DM, exchange messages and track unread.
 * Run with `npm run check:dm`.
 */

import { startTestServer, useChecks } from './check-harness.mjs'

const { call, close, signup } = await startTestServer()
const { check, summary } = useChecks()

try {
  const a = await signup({
    username: 'dmplayer_a',
    password: 'password123',
    name: 'Amina',
    email: 'dm_a@example.com',
  })
  const b = await signup({
    username: 'dmplayer_b',
    password: 'password123',
    name: 'Bilal',
    email: 'dm_b@example.com',
  })
  check('both signups succeed', a.status === 201 && b.status === 201 && a.cookie && b.cookie, `${a.status}/${b.status}`)
  const A = a.json?.me?.id
  const B = b.json?.me?.id

  const ensure = await call('POST', `/api/dms/${B}/ensure`, { cookie: a.cookie, body: {} })
  check(
    'A can open a DM with B',
    ensure.status === 200 && ensure.json?.state?.dms?.some((dm) => dm.playerId === B),
    `${ensure.status} ${JSON.stringify(ensure.json?.error)}`,
  )

  const ensureAgain = await call('POST', `/api/dms/${B}/ensure`, { cookie: a.cookie, body: {} })
  check(
    'opening the same DM twice keeps one thread',
    ensureAgain.status === 200 && ensureAgain.json?.state?.dms?.filter((dm) => dm.playerId === B).length === 1,
    JSON.stringify(ensureAgain.json?.state?.dms?.map((dm) => dm.id)),
  )

  const sent = await call('POST', `/api/dms/${B}/messages`, {
    cookie: a.cookie,
    body: { text: 'Hey Bilal, still on for Tuesday?' },
  })
  const threadForA = sent.json?.state?.dms?.find((dm) => dm.playerId === B)
  check(
    'A can send a DM',
    sent.status === 201 && threadForA?.messages?.length === 1 && threadForA.messages[0].text.startsWith('Hey Bilal'),
    `${sent.status} ${JSON.stringify(sent.json?.error)}`,
  )
  check('sender has no unread on own DM', threadForA?.unread === 0, JSON.stringify(threadForA?.unread))

  const bBoot = await call('GET', '/api/bootstrap', { cookie: b.cookie })
  const threadForB = bBoot.json?.state?.dms?.find((dm) => dm.playerId === A)
  check(
    'B sees the thread with 1 unread',
    bBoot.status === 200 && threadForB?.messages?.length === 1 && threadForB.unread === 1,
    `${bBoot.status} ${JSON.stringify(threadForB)}`,
  )

  const read = await call('POST', `/api/dms/${A}/read`, { cookie: b.cookie, body: {} })
  check(
    'B can mark the DM read',
    read.status === 200 && read.json?.state?.dms?.find((dm) => dm.playerId === A)?.unread === 0,
    `${read.status} ${JSON.stringify(read.json?.error)}`,
  )

  const reply = await call('POST', `/api/dms/${A}/messages`, {
    cookie: b.cookie,
    body: { text: 'Yes, see you there.' },
  })
  const repliedThread = reply.json?.state?.dms?.find((dm) => dm.playerId === A)
  check(
    'B can reply in the same thread',
    reply.status === 201 && repliedThread?.messages?.length === 2 && repliedThread.messages[1].text === 'Yes, see you there.',
    `${reply.status} ${JSON.stringify(reply.json?.error)}`,
  )
  check(
    'reply stayed in one thread (no duplicate)',
    reply.json?.state?.dms?.filter((dm) => dm.playerId === A).length === 1,
    JSON.stringify(reply.json?.state?.dms?.map((dm) => dm.id)),
  )

  const aBoot = await call('GET', '/api/bootstrap', { cookie: a.cookie })
  const aThread = aBoot.json?.state?.dms?.find((dm) => dm.playerId === B)
  check('A sees 1 unread and both messages', aThread?.unread === 1 && aThread?.messages?.length === 2, JSON.stringify(aThread))

  const self = await call('POST', `/api/dms/${A}/messages`, { cookie: a.cookie, body: { text: 'note to self' } })
  check('DM to yourself is rejected (400)', self.status === 400, `${self.status} ${JSON.stringify(self.json?.error)}`)

  const ghost = await call('POST', '/api/dms/p-nobody/messages', { cookie: a.cookie, body: { text: 'hello?' } })
  check(
    'DM to unknown player is rejected (404)',
    ghost.status === 404 && /Player not found/.test(ghost.json?.error || ''),
    `${ghost.status} ${JSON.stringify(ghost.json?.error)}`,
  )

  const empty = await call('POST', `/api/dms/${B}/messages`, { cookie: a.cookie, body: { text: '   ' } })
  check('empty DM is rejected (400)', empty.status === 400, `${empty.status} ${JSON.stringify(empty.json?.error)}`)
} finally {
  await close()
}

process.exitCode = summary('DM') ? 1 : 0
