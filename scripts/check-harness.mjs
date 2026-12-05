/**
 * Shared harness for the local API checks (`npm run check:dm`, etc.).
 *
 * It starts the real request handler from server/index.js on an ephemeral port
 * with a throwaway SQLite database in the OS temp dir. Turso credentials are
 * removed first so a check can never write to the deployed database, and the
 * database module is imported before the API module so it is pinned to the temp
 * file even if a local .env adds credentials during that later import.
 */

import http from 'node:http'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TURSO_KEYS = [
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'LIBSQL_URL',
  'LIBSQL_AUTH_TOKEN',
]

export async function startTestServer() {
  const dbPath = join(
    tmpdir(),
    `matchday-check-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.db`,
  )
  const removeDb = () => {
    for (const suffix of ['', '-wal', '-shm']) rmSync(dbPath + suffix, { force: true })
  }
  removeDb()

  process.env.VERCEL = '1'
  process.env.MATCHDAY_DB = dbPath
  for (const key of TURSO_KEYS) delete process.env[key]

  // Codes are only logged when SMTP is not configured. Capture those lines so
  // the checks can complete a signup or a password reset without a mailbox.
  const sentCodes = []
  const originalWarn = console.warn
  console.warn = (...args) => {
    const text = args.map(String).join(' ')
    const match = text.match(/code for \S+ is (\d{6})/)
    if (match) sentCodes.push(match[1])
    originalWarn(...args)
  }

  const store = await import('../server/db.js')
  const { handleRequest } = await import('../server/index.js')

  const server = http.createServer(handleRequest)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const origin = `http://127.0.0.1:${server.address().port}`

  async function call(method, path, { cookie, body } = {}) {
    const response = await fetch(origin + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookies = response.headers.getSetCookie()
    const sessionCookie = setCookies
      .find((value) => value.startsWith('matchday_session='))
      ?.split(';')[0]
    let json = null
    try {
      json = await response.json()
    } catch {
      /* 204 / empty body */
    }
    return { status: response.status, json, cookie: sessionCookie, setCookies }
  }

  async function close() {
    console.warn = originalWarn
    await new Promise((resolve) => server.close(resolve))
    await store.closeDb?.()
    removeDb()
  }

  const lastCode = () => sentCodes[sentCodes.length - 1]

  // Starts a signup and confirms the code from the captured log, returning the
  // same shape as a direct POST (201 + session cookie).
  async function signup(body) {
    const started = await call('POST', '/api/auth/signup', { body })
    if (started.status !== 200) return started
    return call('POST', '/api/auth/signup/verify', {
      body: { signupId: started.json?.signupId, code: lastCode() },
    })
  }

  return { origin, dbPath, call, close, store, sentCodes, lastCode, signup }
}

export function useChecks() {
  const results = []

  function check(name, ok, detail) {
    results.push({ name, ok: Boolean(ok) })
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + detail}`)
  }

  function summary(label) {
    const failures = results.filter((result) => !result.ok)
    console.log(`\n${results.length - failures.length}/${results.length} ${label} checks passed`)
    return failures.length
  }

  return { check, summary }
}
