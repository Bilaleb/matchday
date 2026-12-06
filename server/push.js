import * as webpushModule from 'web-push'
const webpush = webpushModule.default || webpushModule
import * as store from './db.js'

let enabled = false

export function initPush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || 'mailto:bilalelaouab16@gmail.com'
  if (!publicKey || !privateKey) return false
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey)
    enabled = true
    return true
  } catch {
    enabled = false
    return false
  }
}

export function publicKey() {
  return process.env.VAPID_PUBLIC_KEY || null
}

// Per-player preferences and quiet hours, evaluated in UTC.
async function wantsPush(playerId, category) {
  const row = await store.get('SELECT * FROM notification_prefs WHERE player_id = ?', playerId)
  if (!row) return true
  if (category && row[category] !== undefined && !row[category]) return false
  const start = row.quiet_start
  const end = row.quiet_end
  if (start === null || start === undefined || end === null || end === undefined) return true
  const hour = new Date().getUTCHours()
  const inQuiet = start < end ? hour >= start && hour < end : hour >= start || hour < end
  return !inQuiet
}

export async function notifyPlayers(playerIds, payload) {
  if (!enabled || !playerIds?.length) return
  const allowed = []
  for (const playerId of Array.from(new Set(playerIds))) {
    if (await wantsPush(playerId, payload?.category)) allowed.push(playerId)
  }
  if (!allowed.length) return
  const subscriptions = await store.getPushSubscriptions(allowed)
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload || {}),
        )
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          // Best-effort cleanup happens on next bootstrap; endpoint is stale.
        }
      }
    }),
  )
}

export function isEnabled() {
  return enabled
}