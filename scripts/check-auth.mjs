/**
 * Local check: signup with email verification, login, logout, password change,
 * forgot-password reset and session handling.
 * Run with `npm run check:auth`.
 */

import { createHash } from 'node:crypto'
import { startTestServer, useChecks } from './check-harness.mjs'

const { call, close, store, lastCode } = await startTestServer()
const { check, summary } = useChecks()

const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const sessionValue = (cookie) => cookie?.split('=').slice(1).join('=')

async function signupWithCode(body) {
  const started = await call('POST', '/api/auth/signup', { body })
  if (started.status !== 200) return started
  return call('POST', '/api/auth/signup/verify', {
    body: { signupId: started.json?.signupId, code: lastCode() },
  })
}

try {
  // 1. Signup normalizes the username (trim + lowercase), emails a code and only
  // creates the account once the code comes back.
  const start = await call('POST', '/api/auth/signup', {
    body: {
      username: '  AUTH_Player  ',
      password: 'password123',
      name: 'Amina Striker',
      position: 'FWD',
      email: 'AUTH@Example.com',
    },
  })
  check('signup start issues a verification code', start.status === 200 && Boolean(start.json?.signupId), `${start.status} ${JSON.stringify(start.json?.error)}`)
  check('no session is created before the code is verified', !start.cookie)
  const signupCode = lastCode()
  check('the verification code is 6 digits', /^\d{6}$/.test(signupCode || ''), signupCode)

  const wrongCode = await call('POST', '/api/auth/signup/verify', {
    body: { signupId: start.json?.signupId, code: signupCode === '000000' ? '111111' : '000000' },
  })
  check('a wrong verification code is rejected (400)', wrongCode.status === 400, `${wrongCode.status} ${JSON.stringify(wrongCode.json?.error)}`)

  const signup = await call('POST', '/api/auth/signup/verify', {
    body: { signupId: start.json?.signupId, code: signupCode },
  })
  const sessionCookie1 = signup.setCookies.find((value) => value.startsWith('matchday_session='))
  check('the emailed code creates and signs in the account (201)', signup.status === 201 && Boolean(signup.cookie), `${signup.status} ${JSON.stringify(signup.json?.error)}`)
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
  check('the verified email is stored lowercased', signup.json?.me?.email === 'auth@example.com', signup.json?.me?.email)
  check('account reports a password', signup.json?.me?.hasPassword === true, signup.json?.me?.hasPassword)

  const duplicate = await call('POST', '/api/auth/signup', {
    body: { username: 'AUTH_PLAYER', password: 'password123', name: 'Impostor', email: 'other@example.com' },
  })
  check('duplicate username is rejected (409)', duplicate.status === 409, `${duplicate.status} ${JSON.stringify(duplicate.json?.error)}`)

  const shortPassword = await call('POST', '/api/auth/signup', {
    body: { username: 'auth_short', password: 'short', name: 'Short', email: 'short@example.com' },
  })
  check('short password is rejected (400)', shortPassword.status === 400, `${shortPassword.status} ${JSON.stringify(shortPassword.json?.error)}`)

  const second = await signupWithCode({
    username: 'auth_second',
    password: 'password123',
    name: 'Bilal',
    email: 'second@example.com',
  })
  check('a second account can sign up and verify', second.status === 201 && Boolean(second.cookie), `${second.status} ${JSON.stringify(second.json?.error)}`)

  const duplicateEmail = await call('POST', '/api/auth/signup', {
    body: { username: 'auth_email', password: 'password123', name: 'Same Mail', email: 'AUTH@example.com' },
  })
  check('an email already in use is rejected (409)', duplicateEmail.status === 409, `${duplicateEmail.status} ${JSON.stringify(duplicateEmail.json?.error)}`)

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

  // 3. Forgot password by email.
  const unknownForgot = await call('POST', '/api/auth/password/forgot', { body: { email: 'nobody@example.com' } })
  check('forgot-password for an unknown email returns 200 without a code', unknownForgot.status === 200 && unknownForgot.json?.sent === false, `${unknownForgot.status} ${JSON.stringify(unknownForgot.json)}`)

  const forgot = await call('POST', '/api/auth/password/forgot', { body: { email: 'AUTH@example.com' } })
  check('forgot-password emails a reset code', forgot.status === 200 && forgot.json?.sent === true, `${forgot.status} ${JSON.stringify(forgot.json?.error)}`)
  const resetCode = lastCode()
  check('the reset code is 6 digits', /^\d{6}$/.test(resetCode || ''), resetCode)

  const wrongReset = await call('POST', '/api/auth/password/reset', {
    body: { email: 'auth@example.com', code: resetCode === '000000' ? '111111' : '000000', newPassword: 'resetpass789' },
  })
  check('a wrong reset code is rejected (400)', wrongReset.status === 400, `${wrongReset.status} ${JSON.stringify(wrongReset.json?.error)}`)

  const reset = await call('POST', '/api/auth/password/reset', {
    body: { email: 'auth@example.com', code: resetCode, newPassword: 'resetpass789' },
  })
  check('the emailed reset code replaces the password', reset.status === 200 && reset.json?.ok === true, `${reset.status} ${JSON.stringify(reset.json?.error)}`)
  check(
    'a password reset signs out every existing session',
    (await call('GET', '/api/auth/me', { cookie: newPassword.cookie })).json?.me === null,
  )

  const resetLogin = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'resetpass789' } })
  check('the reset password logs in', resetLogin.status === 200 && Boolean(resetLogin.cookie), `${resetLogin.status} ${JSON.stringify(resetLogin.json?.error)}`)

  const previousPassword = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'newpassword456' } })
  check('the password from before the reset no longer logs in (401)', previousPassword.status === 401, `${previousPassword.status} ${JSON.stringify(previousPassword.json?.error)}`)

  const reusedCode = await call('POST', '/api/auth/password/reset', {
    body: { email: 'auth@example.com', code: resetCode, newPassword: 'anotherpass000' },
  })
  check('a used reset code cannot be replayed (400)', reusedCode.status === 400, `${reusedCode.status} ${JSON.stringify(reusedCode.json?.error)}`)

  // 4. Email change: the password is proved and the new address gets a code.
  const emailWrongPassword = await call('POST', '/api/auth/email', {
    cookie: resetLogin.cookie,
    body: { email: 'newmail@example.com', password: 'not-my-password' },
  })
  check('changing email with a wrong password is rejected (403)', emailWrongPassword.status === 403, `${emailWrongPassword.status} ${JSON.stringify(emailWrongPassword.json?.error)}`)

  const emailStart = await call('POST', '/api/auth/email', {
    cookie: resetLogin.cookie,
    body: { email: 'NEWmail@example.com', password: 'resetpass789' },
  })
  check(
    'email change sends a code to the new address',
    emailStart.status === 200 && emailStart.json?.email === 'newmail@example.com',
    `${emailStart.status} ${JSON.stringify(emailStart.json?.error)}`,
  )
  const emailCode = lastCode()
  const emailWrongCode = await call('POST', '/api/auth/email/verify', {
    cookie: resetLogin.cookie,
    body: { code: emailCode === '000000' ? '111111' : '000000' },
  })
  check('a wrong email-change code is rejected (400)', emailWrongCode.status === 400, `${emailWrongCode.status} ${JSON.stringify(emailWrongCode.json?.error)}`)

  const emailDone = await call('POST', '/api/auth/email/verify', {
    cookie: resetLogin.cookie,
    body: { code: emailCode },
  })
  check(
    'the emailed code updates the account email',
    emailDone.status === 200 && emailDone.json?.state?.me?.email === 'newmail@example.com',
    `${emailDone.status} ${JSON.stringify(emailDone.json?.error)}`,
  )

  const duplicateEmailChange = await call('POST', '/api/auth/email', {
    cookie: resetLogin.cookie,
    body: { email: 'second@example.com', password: 'resetpass789' },
  })
  check('moving to an email another account uses is rejected (409)', duplicateEmailChange.status === 409, `${duplicateEmailChange.status} ${JSON.stringify(duplicateEmailChange.json?.error)}`)

  // 5. Sending cool-down and account lockout.
  const firstForgot = await call('POST', '/api/auth/password/forgot', { body: { email: 'newmail@example.com' } })
  const secondForgot = await call('POST', '/api/auth/password/forgot', { body: { email: 'newmail@example.com' } })
  check(
    'a second code request within a minute is rate-limited (429)',
    firstForgot.status === 200 && secondForgot.status === 429,
    `${firstForgot.status}/${secondForgot.status}`,
  )
  check('the rate limit reports how long to wait', Number(secondForgot.json?.retryAfter) > 0, JSON.stringify(secondForgot.json))

  await store.run('DELETE FROM auth_failures WHERE key = ?', 'login:auth_player')
  await store.run(
    'INSERT INTO auth_failures (key, count, first_at, last_at) VALUES (?, 8, ?, ?)',
    'login:auth_player',
    new Date().toISOString(),
    new Date().toISOString(),
  )
  const lockedOut = await call('POST', '/api/auth/login', { body: { username: 'auth_player', password: 'resetpass789' } })
  check('a locked-out account refuses even the right password (429)', lockedOut.status === 429, `${lockedOut.status} ${JSON.stringify(lockedOut.json?.error)}`)
  await store.run('DELETE FROM auth_failures WHERE key = ?', 'login:auth_player')

  // 6. Logout.
  const logout = await call('POST', '/api/auth/logout', { cookie: resetLogin.cookie, body: {} })
  check('logout succeeds', logout.status === 200, logout.status)
  check(
    'logout clears the session cookie',
    logout.setCookies.some((value) => value.startsWith('matchday_session=;') && /Max-Age=0/.test(value)),
    JSON.stringify(logout.setCookies),
  )
  check(
    'a logged-out session no longer authenticates',
    (await call('GET', '/api/auth/me', { cookie: resetLogin.cookie })).json?.me === null,
  )
  check('logout without a session is harmless', (await call('POST', '/api/auth/logout', { body: {} })).status === 200)

  // 7. Expired sessions are refused and cleaned up.
  const token = sessionValue(resetLogin.cookie)
  await store.run(
    'UPDATE sessions SET expires_at = ? WHERE token_hash = ?',
    new Date(Date.now() - 60_000).toISOString(),
    hashToken(token),
  )
  check(
    'an expired session is refused',
    (await call('GET', '/api/auth/me', { cookie: resetLogin.cookie })).json?.me === null,
  )
  check(
    'the expired session row is deleted',
    !(await store.get('SELECT 1 AS ok FROM sessions WHERE token_hash = ?', hashToken(token))),
  )
} finally {
  await close()
}

process.exitCode = summary('auth') ? 1 : 0
