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
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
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
  session: () => request('/auth/me'),
  startSignup: (account) => request('/auth/signup', { method: 'POST', body: account }),
  verifySignup: (payload) => request('/auth/signup/verify', { method: 'POST', body: payload }),
  login: (account) => request('/auth/login', { method: 'POST', body: account }),
  forgotPassword: (payload) => request('/auth/password/forgot', { method: 'POST', body: payload }),
  resetPassword: (payload) => request('/auth/password/reset', { method: 'POST', body: payload }),
  logout: () => request('/auth/logout', { method: 'POST', body: {} }),
  changePassword: (passwords) =>
    request('/auth/password', { method: 'POST', body: passwords }),
  startEmailChange: (payload) => request('/auth/email', { method: 'POST', body: payload }),
  confirmEmailChange: (payload) =>
    request('/auth/email/verify', { method: 'POST', body: payload }),
  updateProfile: (profile) => request('/profile', { method: 'PATCH', body: profile }),
  deleteMatch: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/delete`, { method: 'POST', body: {} }),
  deleteAccount: () => request('/auth/delete', { method: 'POST', body: {} }),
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
  reportPlayer: (playerId, reason) =>
    request(`/players/${encodeURIComponent(playerId)}/report`, { method: 'POST', body: { reason } }),
  searchUsers: (q) => request(`/users/search?q=${encodeURIComponent(q || '')}`),
  sendInvite: (toId) => request('/invites', { method: 'POST', body: { toId } }),
  acceptInvite: (inviteId) => request(`/invites/${encodeURIComponent(inviteId)}/accept`, { method: 'POST', body: {} }),
  declineInvite: (inviteId) => request(`/invites/${encodeURIComponent(inviteId)}/decline`, { method: 'POST', body: {} }),
  joinWaitlist: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/waitlist`, { method: 'POST', body: {} }),
  leaveMatch: (matchId) => request(`/matches/${encodeURIComponent(matchId)}/leave`, { method: 'POST', body: {} }),
  markNoShow: (matchId, playerId) =>
    request(`/matches/${encodeURIComponent(matchId)}/no-show`, { method: 'POST', body: { playerId } }),
  pushPublicKey: () => request('/push/public-key'),
  pushSubscribe: (subscription) =>
    request('/push/subscribe', { method: 'POST', body: { subscription } }),
  pushUnsubscribe: (endpoint) =>
    request('/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  submitFeedback: (matchId, toPlayerId, rating, comment, categories) =>
    request(`/matches/${encodeURIComponent(matchId)}/feedback`, { method: 'POST', body: { toPlayerId, rating, comment, categories } }),
  createTeam: (name, memberIds) =>
    request('/teams', { method: 'POST', body: { name, memberIds } }),
  listTeams: () => request('/teams'),
  inviteTeamToMatch: (teamId, matchId) =>
    request(`/teams/${encodeURIComponent(teamId)}/invite-match`, { method: 'POST', body: { matchId } }),
  listVenues: (city) => request(`/venues${city ? `?city=${encodeURIComponent(city)}` : ''}`),
  createVenue: (venue) => request('/venues', { method: 'POST', body: venue }),
  getVenue: (id) => request(`/venues/${encodeURIComponent(id)}`),
  hostCheckIn: (matchId, playerId) =>
    request(`/matches/${encodeURIComponent(matchId)}/check-in`, { method: 'POST', body: { playerId } }),
  confirmAttendance: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/confirm-attendance`, { method: 'POST', body: {} }),
  disputeAttendance: (matchId, reason) =>
    request(`/matches/${encodeURIComponent(matchId)}/dispute-attendance`, { method: 'POST', body: { reason } }),
  getAttendance: (matchId) => request(`/matches/${encodeURIComponent(matchId)}/attendance`),
  markNoShowVerified: (matchId, playerId) =>
    request(`/matches/${encodeURIComponent(matchId)}/no-show-verified`, { method: 'POST', body: { playerId } }),
  blockPlayer: (playerId) => request(`/players/${encodeURIComponent(playerId)}/block`, { method: 'POST', body: {} }),
  unblockPlayer: (playerId) => request(`/players/${encodeURIComponent(playerId)}/unblock`, { method: 'POST', body: {} }),
  listBlocks: () => request('/blocks'),
  deleteLobbyMessage: (matchId, messageId) =>
    request(`/matches/${encodeURIComponent(matchId)}/messages/${encodeURIComponent(messageId)}/delete`, { method: 'POST', body: {} }),
  extras: () => request('/extras'),
  requestSub: (matchId, position, note) =>
    request(`/matches/${encodeURIComponent(matchId)}/sub-request`, { method: 'POST', body: { position, note } }),
  claimSub: (subId) =>
    request(`/subs/${encodeURIComponent(subId)}/claim`, { method: 'POST', body: {} }),
  cancelSub: (subId) =>
    request(`/subs/${encodeURIComponent(subId)}/cancel`, { method: 'POST', body: {} }),
  balanceTeams: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/balance`, { method: 'POST', body: {} }),
  submitResult: (matchId, payload) =>
    request(`/matches/${encodeURIComponent(matchId)}/result`, { method: 'POST', body: payload }),
  confirmResult: (matchId) =>
    request(`/matches/${encodeURIComponent(matchId)}/result/confirm`, { method: 'POST', body: {} }),
  createAvailability: (teamId, weekStart) =>
    request(`/teams/${encodeURIComponent(teamId)}/availability`, { method: 'POST', body: { weekStart } }),
  voteAvailability: (pollId, answer) =>
    request(`/availability/${encodeURIComponent(pollId)}/vote`, { method: 'POST', body: { answer } }),
  createMatchFromPoll: (pollId, details) =>
    request(`/availability/${encodeURIComponent(pollId)}/match`, { method: 'POST', body: details }),
  saveNotificationPrefs: (prefs) =>
    request('/notification-prefs', { method: 'POST', body: prefs }),
  requestVenueBooking: (venueId, slot) =>
    request(`/venues/${encodeURIComponent(venueId)}/bookings`, { method: 'POST', body: slot }),
  decideVenueBooking: (bookingId, status) =>
    request(`/venue-bookings/${encodeURIComponent(bookingId)}/decide`, { method: 'POST', body: { status } }),
  resolveReport: (reportId, decision) =>
    request(`/moderation/reports/${encodeURIComponent(reportId)}/resolve`, { method: 'POST', body: decision }),
  submitAppeal: (text) => request('/appeals', { method: 'POST', body: { text } }),
  resolveAppeal: (appealId, granted) =>
    request(`/moderation/appeals/${encodeURIComponent(appealId)}/resolve`, { method: 'POST', body: { granted } }),
}

export const googleSignInUrl = '/api/auth/google'

export function subscribeToUpdates(onUpdate) {
  // Live push (SSE) is not available on serverless hosts, so this is a no-op.
  // Live data still arrives via the periodic poll in AppStore (every 15s) and
  // after every mutation (the server returns fresh state). Keeping the
  // signature lets callers stay unchanged.
  return () => {}
}
