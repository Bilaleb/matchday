/**
 * Vercel serverless entry point for the Matchday API.
 *
 * Instead of proxying to a separate Node host, this function runs the API
 * handler from server/index.js directly. Turso is reached over HTTP, so it
 * works in a serverless runtime. Set the Turso + Google env vars in the
 * Vercel project settings.
 */

import handler from '../server/index.js'

export const config = { api: { bodyParser: false }, maxDuration: 10 }

export default async function vercelHandler(req, res) {
  return handler(req, res)
}