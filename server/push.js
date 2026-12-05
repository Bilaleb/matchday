import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const webpush = require('web-push')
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

export async function notifyPlayers(playerIds, payload) {
  if (!enabled || !playerIds?.length) return
  const subscriptions = await store.getPushSubscriptions(playerIds)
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