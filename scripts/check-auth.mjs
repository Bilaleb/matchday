/**
 * Local check: signup, login, logout, password change and session handling.
 * Run with `npm run check:auth`.
 */

import { createHash } from 'node:crypto'
import { startTestServer, useChecks } from './check-harness.mjs'

const { call, close, store } = await startTestServer()
const { check, summary } = useChecks()

const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const sessionValue = (cookie) => cookie?.split('=').slice(1).join('=')

try {
  // 1. Signup normalizes the username (trim + lowercase) and signs the account in.
  const signup = await call('POST', '/api/auth/signup', {
    body: { username: '  AUTH_Player  ', password: 'password123', name: 'Amina Striker', position: 'FWD' },
  })
  const sessionCookie1 = signup.setCookies.find((value) => value.startsWith('matchday_session='))
  check('signup succeeds (201)', signup.status === 201 && Boolean(signup.cookie), `${signup.status} ${JSON.stringify(signup.json?.error)}`)
  check(
    'signup sets an HttpOnly, Lax, 30-day session cookie',
    /HttpOnly/.test(sessionCookie1 || '') &&
      /SameSite=Lax/.test(sessionCookie1 || '') &&
      /Path=\//.test(sessionCookie1 || '') &&
      /Max-Age=2592000/.test(sessionCookie1 || ''),
    sessionCookie1,
  )
  check('username is trimmed and lowercased', signup.json?.me?.username === 'auth_player', signup.json?.me?.username)
  check('profile fields are stored', signup.json?.me?.name === 'Amina Striker' && signup.json?.me?.position === 'FWD', JSON.stringify(signup.json?.me))
  check('account reports a password', signup.json?.me?.hasPassword === true, signup.json?.me?.hasPassword)

  const duplicate = await call('POST', '/api/auth/signup', {
    body: { username: 'AUTH_PLAYER', password: 'password123', name: 'Impostor' },
  })
  check('duplicate username is rejected (409)', duplicate.status === 409, `${duplicate.status} ${JSON.stringify(duplicate.json?.error)}`)

  const shortPassword = await call('POST', '/api/auth/signup', {
    body: { username: 'auth_short', password: 'short', name: 'Short' },
  })
  check('short password is rejected (400)', shortPassword.status === 400, `${shortPassword.status} ${JSON.stringify(shortPassword.json?.error)}`)

  const second = await call('POST', '/api/auth/signup', {
    body: { username: 'auth_second', password: 'password123', name: 'Bilal' },
  })
  check('a second account can sign up', second.status === 201 && Boolean(second.cookie), `${second.status} ${JSON.stringify(second.json?.error)}`)

  const meSignedIn = await call('GET', '/api/auth/me', { cookie: signup.cookie })
  check('session cookie authenticates /auth/me', meSignedIn.json?.me?.id === signup.json?.me?.id, JSON.stringify(meSignedIn.json))
  check('no session cookie returns a null me', (await call('GET', '/api/auth/me')).json?.me === null)

  const wrongPassword = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'nope-nope-nope' } })
  check('login with a wrong password is rejected (401)', wrongPassword.status === 401, `${wrongPassword.status} ${JSON.stringify(wrongPassword.json?.error)}`)

  const unknownUser = await call('POST', '/api/auth/login', { body: { username: 'nobody_here', password: 'password123' } })
  check('login for an unknown account is rejected (401)', unknownUser.status === 401, `${unknownUser.status} ${JSON.stringify(unknownUser.json?.error)}`)

  const login = await call('POST', '/api/auth/login', { body: { username: 'AUTH_PLAYER', password: 'password123' } })
  check('login succeeds with the normalized username', login.status === 200 && login.json?.me?.id === signup.json?.me?.id, `${login.status} ${JSON.stringify(login.json?.error)}`)
  check(
    'a second login gives a separate, working session',
    Boolean(login.cookie) &&
      login.cookie !== signup.cookie &&
      (await call('GET', '/api/auth/me', { cookie: login.cookie })).json?.me?.id === signup.json?.me?.id,
    login.cookie,
  )

  // 2. Password change.
  const wrongCurrent = await call('POST', '/api/auth/password', {
    cookie: login.cookie,
    body: { currentPassword: 'not-my-password', newPassword: 'newpassword456' },
  })
  check('password change with a wrong current password is rejected (403)', wrongCurrent.status === 403, `${wrongCurrent.status} ${JSON.stringify(wrongCurrent.json?.error)}`)

  const weakNew = await call('POST', '/api/auth/password', {
    cookie: login.cookie,
    body: { currentPassword: 'password123', newPassword: 'short' },
  })
  check('password change to a short password is rejected (400)', weakNew.status === 400, `${weakNew.status} ${JSON.stringify(weakNew.json?.error)}`)

  const changed = await call('POST', '/api/auth/password', {
    cookie: login.cookie,
    body: { currentPassword: 'password123', newPassword: 'newpassword456' },
  })
  check('password change succeeds', changed.status === 200 && changed.json?.state?.me?.id === signup.json?.me?.id, `${changed.status} ${JSON.stringify(changed.json?.error)}`)
  check(
    'the session that changed the password stays valid',
    (await call('GET', '/api/auth/me', { cookie: login.cookie })).json?.me?.id === signup.json?.me?.id,
  )
  check(
    'other sessions for that account are signed out',
    (await call('GET', '/api/auth/me', { cookie: signup.cookie })).json?.me === null,
  )

  const oldPassword = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'password123' } })
  check('the old password no longer logs in (401)', oldPassword.status === 401, `${oldPassword.status} ${JSON.stringify(oldPassword.json?.error)}`)

  const newPassword = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'newpassword456' } })
  check('the new password logs in', newPassword.status === 200 && Boolean(newPassword.cookie), `${newPassword.status} ${JSON.stringify(newPassword.json?.error)}`)

  // 3. Logout.
  const logout = await call('POST', '/api/auth/logout', { cookie: newPassword.cookie, body: {} })
  check('logout succeeds', logout.status === 200, logout.status)
  check(
    'logout clears the session cookie',
    logout.setCookies.some((value) => value.startsWith('matchday_session=;') && /Max-Age=0/.test(value)),
    JSON.stringify(logout.setCookies),
  )
  check(
    'a logged-out session no longer authenticates',
    (await call('GET', '/api/auth/me', { cookie: newPassword.cookie })).json?.me === null,
  )
  check('logout without a session is harmless', (await call('POST', '/api/auth/logout', { body: {} })).status === 200)

  // 4. Expired sessions are refused and cleaned up.
  const token = sessionValue(login.cookie)
  await store.run(
    'UPDATE sessions SET expires_at = ? WHERE token_hash = ?',
    new Date(Date.now() - 60_000).toISOString(),
    hashToken(token),
  )
  check(
    'an expired session is refused',
    (await call('GET', '/api/auth/me', { cookie: login.cookie })).json?.me === null,
  )
  check(
    'the expired session row is deleted',
    !(await store.get('SELECT 1 AS ok FROM sessions WHERE token_hash = ?', hashToken(token))),
  )
} finally {
  await close()
}

process.exitCode = summary('auth') ? 1 : 0
