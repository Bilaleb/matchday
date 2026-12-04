const PLAYER_KEY = 'matchday.playerId'
const DEFAULT_PLAYER = 'p-youssef'

export function resolvePlayerId() {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('player')
    if (fromQuery) {
      localStorage.setItem(PLAYER_KEY, fromQuery)
      return fromQuery
    }
    return localStorage.getItem(PLAYER_KEY) || DEFAULT_PLAYER
  } catch {
    return DEFAULT_PLAYER
  }
}

// Identity is resolved once per page load. Use ?player=p-karim to open the app as another player.
export const ME_ID = resolvePlayerId()

export class ApiError extends Error {
  constructor(status, message, retryAfter) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfter = retryAfter
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'x-player-id': ME_ID,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    throw new ApiError(0, 'You are offline — changes will sync when you reconnect')
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    let retryAfter
    try {
      const payload = await response.json()
      if (payload?.error) message = payload.error
      if (payload?.retryAfter) retryAfter = Number(payload.retryAfter)
    } catch {
      /* keep the default message */
    }
    throw new ApiError(response.status, message, retryAfter)
  }

  return response.json()
}

export const api = {
  request,
  bootstrap: () => request('/bootstrap'),
  createMatch: (match) => request('/matches', { method: 'POST', body: match }),
  joinMatch: (matchId, role) =>
    request(`/matches/${encodeURIComponent(matchId)}/join`, { method: 'POST', body: { role } }),
  lockSpot: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/lock`, { method: 'POST', body: {} }),
  votePoll: (matchId, side) =>
    request(`/matches/${encodeURIComponent(matchId)}/poll`, { method: 'POST', body: { side } }),
  sendLobbyMessage: (matchId, text, quick) =>
    request(`/matches/${encodeURIComponent(matchId)}/messages`, {
      method: 'POST',
      body: { text, quick: Boolean(quick) },
    }),
  markLobbyRead: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/read`, { method: 'POST', body: {} }),
  sendChannelMessage: (channelId, text) =>
    request(`/channels/${encodeURIComponent(channelId)}/messages`, {
      method: 'POST',
      body: { text },
    }),
  markChannelRead: (channelId) =>
    request(`/channels/${encodeURIComponent(channelId)}/read`, { method: 'POST', body: {} }),
  ensureDm: (playerId) =>
    request(`/dms/${encodeURIComponent(playerId)}/ensure`, { method: 'POST', body: {} }),
  sendDm: (playerId, text) =>
    request(`/dms/${encodeURIComponent(playerId)}/messages`, { method: 'POST', body: { text } }),
  markDmRead: (playerId) =>
    request(`/dms/${encodeURIComponent(playerId)}/read`, { method: 'POST', body: {} }),
  voteMvp: (historyId, candidateId) =>
    request(`/history/${encodeURIComponent(historyId)}/vote`, {
      method: 'POST',
      body: { candidateId },
    }),
  markNotificationsRead: () => request('/notifications/read', { method: 'POST', body: {} }),
  reset: () => request('/reset', { method: 'POST', body: {} }),
}

export function subscribeToUpdates(onUpdate) {
  if (typeof EventSource === 'undefined') return () => {}
  const source = new EventSource('/api/events')
  let timer = null
  source.onmessage = () => {
    clearTimeout(timer)
    timer = setTimeout(onUpdate, 180)
  }
  return () => {
    clearTimeout(timer)
    source.close()
  }
}
