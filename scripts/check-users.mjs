import { startTestServer, useChecks } from './check-harness.mjs'

const { call, close, signup } = await startTestServer()
const { check, summary } = useChecks()

try {
  const a = await signup({
    username: 'user_a',
    password: 'password123',
    name: 'Amina',
    email: 'user_a@example.com',
  })
  const b = await signup({
    username: 'user_b',
    password: 'password123',
    name: 'Bilal',
    email: 'user_b@example.com',
  })
  check('both signups succeed', a.status === 201 && b.status === 201 && a.cookie && b.cookie, `${a.status}/${b.status}`)
  const A = a.json?.me?.id
  const B = b.json?.me?.id

  check('new accounts start at 50% reliability', a.json?.me?.reliability === 50, a.json?.me?.reliability)

  // Verified account: the exclusive email gets a verified flag.
  const verifiedSignup = await signup({
    username: 'vip_user',
    password: 'password123',
    name: 'VIP Player',
    email: 'bilalelaouab16@gmail.com',
  })
  check('exclusive email account is verified', verifiedSignup.json?.me?.verified === true, JSON.stringify(verifiedSignup.json?.me))

  // Search users.
  const search = await call('GET', '/api/users/search?q=user_b', { cookie: a.cookie })
  check(
    'search returns matching users',
    search.status === 200 && search.json?.users?.some((u) => u.id === B),
    `${search.status} ${JSON.stringify(search.json?.error)}`,
  )

  // Send invite.
  const sent = await call('POST', '/api/invites', { cookie: a.cookie, body: { toId: B } })
  check('A can send an invite to B', sent.status === 200, `${sent.status} ${JSON.stringify(sent.json?.error)}`)

  const bBoot = await call('GET', '/api/bootstrap', { cookie: b.cookie })
  const incoming = (bBoot.json?.state?.invites || []).find((i) => i.fromId === A && i.toId === B && i.status === 'pending')
  check('B receives the pending invite', Boolean(incoming), JSON.stringify(bBoot.json?.state?.invites))

  // Accept invite.
  const accepted = await call('POST', `/api/invites/${incoming.id}/accept`, { cookie: b.cookie, body: {} })
  check('B can accept the invite', accepted.status === 200, `${accepted.status} ${JSON.stringify(accepted.json?.error)}`)

  const aBoot2 = await call('GET', '/api/bootstrap', { cookie: a.cookie })
  const bBoot2 = await call('GET', '/api/bootstrap', { cookie: b.cookie })
  check(
    'both become friends after accept',
    (aBoot2.json?.state?.friends || []).includes(B) && (bBoot2.json?.state?.friends || []).includes(A),
    JSON.stringify({ a: aBoot2.json?.state?.friends, b: bBoot2.json?.state?.friends }),
  )

  // Decline path: a second invite is declined.
  const c = await signup({
    username: 'user_c',
    password: 'password123',
    name: 'Cyrine',
    email: 'user_c@example.com',
  })
  const C = c.json?.me?.id
  await call('POST', '/api/invites', { cookie: a.cookie, body: { toId: C } })
  const cBoot = await call('GET', '/api/bootstrap', { cookie: c.cookie })
  const invite2 = (cBoot.json?.state?.invites || []).find((i) => i.fromId === A && i.toId === C && i.status === 'pending')
  const declined = await call('POST', `/api/invites/${invite2.id}/decline`, { cookie: c.cookie, body: {} })
  check('C can decline an invite', declined.status === 200, `${declined.status} ${JSON.stringify(declined.json?.error)}`)
  const cBoot2 = await call('GET', '/api/bootstrap', { cookie: c.cookie })
  check(
    'declined invite is not a friendship',
    !(cBoot2.json?.state?.friends || []).includes(A),
    JSON.stringify(cBoot2.json?.state?.friends),
  )

  // Self-invite rejected.
  const self = await call('POST', '/api/invites', { cookie: a.cookie, body: { toId: A } })
  check('inviting yourself is rejected (400)', self.status === 400, `${self.status} ${JSON.stringify(self.json?.error)}`)
} finally {
  await close()
}

process.exitCode = summary('users/invites') ? 1 : 0