import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { api, ApiError, subscribeToUpdates } from '../lib/api'
import { nowTime, uid } from '../lib/utils'

const STORAGE_KEY = 'matchday.state.v2'
const OUTBOX_KEY = 'matchday.outbox.v2'

const AppContext = createContext(null)

function emptyState() {
  return {
    version: 2,
    players: [],
    matches: [],
    channels: [],
    dms: [],
    history: [],
    notifications: [],
    paidMatchIds: [],
    guestSpotUsed: false,
    installDismissed: false,
    recommendations: [],
    subRequests: [],
    balances: {},
    results: {},
    availability: [],
    leaderboard: [],
    venues: [],
    venueBookings: [],
    referral: null,
    notificationPrefs: { reminders: true, invites: true, results: true, chat: true, digest: false, quietStart: null, quietEnd: null },
    moderation: null,
    isAdmin: false,
    restrictedUntil: null,
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyState()
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== 2) return emptyState()
    return { ...emptyState(), ...parsed }
  } catch {
    return emptyState()
  }
}

function loadOutbox() {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function addMessage(list, message) {
  return [...list, message]
}

function reducer(state, action) {
  switch (action.type) {
    case 'HYDRATE': {
      return { ...state, ...action.payload, installDismissed: state.installDismissed }
    }
    case 'JOIN_MATCH': {
      const { matchId, role, meId } = action
      return {
        ...state,
        matches: state.matches.map((match) => {
          if (match.id !== matchId) return match
          if (match.squad.some((entry) => entry.playerId === meId)) return match
          if (match.squad.length >= match.maxPlayers) return match
          const me = state.players.find((p) => p.id === meId)
          const slotRole = role || me?.position || 'MID'
          return {
            ...match,
            squad: [...match.squad, { playerId: meId, role: slotRole, paid: false }],
            messages: addMessage(match.messages, {
              id: uid('msg'),
              authorId: null,
              system: true,
              text: `${me?.name || 'A player'} joined the squad`,
              t: nowTime(),
            }),
          }
        }),
      }
    }
    case 'LOCK_SPOT': {
      return state.paidMatchIds.includes(action.matchId)
        ? state
        : { ...state, paidMatchIds: [...state.paidMatchIds, action.matchId] }
    }
    case 'ADD_GUEST': {
      if (state.guestSpotUsed) return state
      return {
        ...state,
        guestSpotUsed: true,
        matches: state.matches.map((match) => {
          if (match.id !== action.matchId) return match
          if (match.squad.length >= match.maxPlayers) return match
          const me = state.players.find((p) => p.id === action.meId)
          return {
            ...match,
            squad: [
              ...match.squad,
              {
                playerId: uid('guest'),
                role: action.role,
                paid: true,
                guestName: action.name,
                addedBy: action.meId,
              },
            ],
            messages: addMessage(match.messages, {
              id: uid('msg'),
              authorId: null,
              system: true,
              text: `${me?.name || 'A player'} added ${action.name} as a guest — free spot, no account needed`,
              t: nowTime(),
            }),
          }
        }),
      }
    }
    case 'CREATE_MATCH': {
      return { ...state, matches: [action.match, ...state.matches] }
    }
    case 'UPDATE_MATCH': {
      return {
        ...state,
        matches: state.matches.map((match) =>
          match.id === action.matchId ? { ...match, ...action.patch } : match,
        ),
      }
    }
    case 'SEND_LOBBY_MESSAGE': {
      return {
        ...state,
        matches: state.matches.map((match) =>
          match.id === action.matchId
            ? {
                ...match,
                messages: addMessage(match.messages, {
                  id: uid('msg'),
                  authorId: action.meId,
                  text: action.text,
                  t: nowTime(),
                  quick: action.quick || false,
                }),
              }
            : match,
        ),
      }
    }
    case 'VOTE_POLL': {
      return {
        ...state,
        matches: state.matches.map((match) => {
          if (match.id !== action.matchId) return match
          const poll = { ...match.poll }
          const side = action.side
          const other = side === 'dark' ? 'white' : 'dark'
          if (poll.mine === side) {
            poll[side] = Math.max(0, poll[side] - 1)
            poll.mine = null
          } else {
            if (poll.mine) poll[poll.mine] = Math.max(0, poll[poll.mine] - 1)
            poll[side] += 1
            poll.mine = side
          }
          if (poll[other] < 0) poll[other] = 0
          return { ...match, poll }
        }),
      }
    }
    case 'MARK_LOBBY_READ': {
      return {
        ...state,
        matches: state.matches.map((match) =>
          match.id === action.matchId ? { ...match, unread: 0 } : match,
        ),
      }
    }
    case 'SEND_CHANNEL_MESSAGE': {
      return {
        ...state,
        channels: state.channels.map((channel) =>
          channel.id === action.channelId
            ? {
                ...channel,
                messages: addMessage(channel.messages, {
                  id: uid('msg'),
                  authorId: action.meId,
                  text: action.text,
                  t: nowTime(),
                }),
              }
            : channel,
        ),
      }
    }
    case 'MARK_CHANNEL_READ': {
      return {
        ...state,
        channels: state.channels.map((channel) =>
          channel.id === action.channelId ? { ...channel, unread: 0 } : channel,
        ),
      }
    }
    case 'SEND_DM': {
      return {
        ...state,
        dms: state.dms.map((dm) =>
          dm.id === action.dmId
            ? {
                ...dm,
                messages: addMessage(dm.messages, {
                  id: uid('msg'),
                  authorId: action.meId,
                  text: action.text,
                  t: nowTime(),
                }),
              }
            : dm,
        ),
      }
    }
    case 'MARK_DM_READ': {
      return {
        ...state,
        dms: state.dms.map((dm) => (dm.id === action.dmId ? { ...dm, unread: 0 } : dm)),
      }
    }
    case 'MARK_NOTIFICATIONS_READ': {
      return {
        ...state,
        notifications: state.notifications.map((n) => ({ ...n, unread: false })),
      }
    }
    case 'ENSURE_DM': {
      if (state.dms.some((dm) => dm.playerId === action.playerId)) return state
      return {
        ...state,
        dms: [
          {
            id: `dm-${action.playerId}`,
            playerId: action.playerId,
            unread: 0,
            messages: [],
          },
          ...state.dms,
        ],
      }
    }
    case 'VOTE_MVP': {
      return {
        ...state,
        history: state.history.map((entry) =>
          entry.id === action.matchId ? { ...entry, votedFor: action.playerId } : entry,
        ),
      }
    }
    case 'DISMISS_INSTALL': {
      return { ...state, installDismissed: true }
    }
    case 'RESET': {
      return { ...emptyState(), installDismissed: state.installDismissed }
    }
    default:
      return state
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState)
  const [toast, setToast] = useState(null)
  const [syncStatus, setSyncStatus] = useState('connecting')
  const [pendingOps, setPendingOps] = useState(() => loadOutbox().length)
  const [auth, setAuth] = useState({ status: 'checking', googleEnabled: false, offline: false })
  const toastTimer = useRef(null)
  const queueRef = useRef(loadOutbox())
  const flushingRef = useRef(false)
  const retryTimer = useRef(null)
  const toastRef = useRef(null)
  const authRef = useRef('checking')
  authRef.current = auth.status

  const meId = state.me?.id || null

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      /* storage full or unavailable — the app still works for this session */
    }
  }, [state])

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current)
      clearTimeout(retryTimer.current)
    },
    [],
  )

  const showToast = (text) => {
    clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), text })
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }
  toastRef.current = showToast

  const persistQueue = useCallback(() => {
    setPendingOps(queueRef.current.length)
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(queueRef.current))
    } catch {
      /* ignore quota errors */
    }
  }, [])

  const clearLocal = useCallback(() => {
    queueRef.current = []
    persistQueue()
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
    dispatch({ type: 'RESET' })
    authRef.current = 'signedOut'
    setAuth((current) => ({ ...current, status: 'signedOut' }))
    setSyncStatus('offline')
  }, [persistQueue])

  const refresh = useCallback(async () => {
    if (authRef.current !== 'signedIn') return
    if (queueRef.current.length || !navigator.onLine) return
    try {
      const [data, extraData] = await Promise.all([
        api.bootstrap(),
        api.extras().catch(() => null),
      ])
      if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
      if (extraData?.extras) dispatch({ type: 'HYDRATE', payload: extraData.extras })
      setSyncStatus('online')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearLocal()
        return
      }
      setSyncStatus('offline')
    }
  }, [clearLocal])

  const flush = useCallback(async () => {
    if (authRef.current !== 'signedIn') return
    if (flushingRef.current) return
    if (!queueRef.current.length) {
      refresh()
      return
    }

    flushingRef.current = true
    setSyncStatus('syncing')

    while (queueRef.current.length) {
      const op = queueRef.current[0]
      try {
        const data = await api.request(op.path, { method: 'POST', body: op.body })
        queueRef.current.shift()
        persistQueue()
        if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
        setSyncStatus('online')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          clearLocal()
          flushingRef.current = false
          return
        }

        const throttled = error instanceof ApiError && error.status === 429
        const isPermanent =
          !throttled && error instanceof ApiError && error.status >= 400 && error.status < 500

        if (isPermanent) {
          queueRef.current.shift()
          persistQueue()
          toastRef.current?.(error.message)
          continue
        }

        if (throttled) {
          // Keep the write queued and replay it once the server's rate window clears.
          setSyncStatus('syncing')
          clearTimeout(retryTimer.current)
          retryTimer.current = setTimeout(
            () => {
              if (navigator.onLine) flush()
            },
            Math.max(1, error.retryAfter || 2) * 1000,
          )
          break
        }

        setSyncStatus('offline')
        break
      }
    }

    flushingRef.current = false
    setSyncStatus(queueRef.current.length ? 'offline' : 'online')
    if (!queueRef.current.length) refresh()
  }, [clearLocal, persistQueue, refresh])

  const send = useCallback(
    (path, body, optimistic) => {
      if (optimistic) dispatch({ ...optimistic, meId })
      queueRef.current.push({ id: uid('op'), path, body: body || {} })
      persistQueue()
      flush()
    },
    [flush, meId, persistQueue],
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await api.session()
        if (cancelled) return
        if (data.me) {
          authRef.current = 'signedIn'
          setAuth({ status: 'signedIn', googleEnabled: Boolean(data.googleEnabled), offline: false })
          refresh()
        } else {
          setAuth({ status: 'signedOut', googleEnabled: Boolean(data.googleEnabled), offline: false })
          dispatch({ type: 'RESET' })
        }
      } catch {
        if (cancelled) return
        setAuth({ status: 'signedOut', googleEnabled: false, offline: true })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  useEffect(() => {
    const unsubscribe = subscribeToUpdates(() => {
      if (!queueRef.current.length) refresh()
    })
    // Live push: the server broadcasts an event after every successful mutation.
    let eventSource = null
    if (auth.status === 'signedIn') {
      try {
        eventSource = new EventSource('/api/events', { withCredentials: true })
        eventSource.addEventListener('update', () => {
          if (!queueRef.current.length && navigator.onLine) refresh()
        })
      } catch {
        eventSource = null
      }
    }
    const poll = setInterval(() => {
      if (navigator.onLine && !queueRef.current.length) refresh()
    }, 15000)
    const onOnline = () => flush()
    const onOffline = () => setSyncStatus('offline')

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      unsubscribe()
      clearInterval(poll)
      eventSource?.close()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refresh, flush])

  const enterApp = useCallback(async () => {
    queueRef.current = []
    persistQueue()
    authRef.current = 'signedIn'
    setAuth((current) => ({ ...current, status: 'signedIn', offline: false }))
    setSyncStatus('connecting')
    await refresh()
  }, [persistQueue, refresh])

  const signIn = useCallback(
    async ({ username, password, captchaToken }) => {
      const data = await api.login({ username, password, captchaToken })
      await enterApp()
      return data
    },
    [enterApp],
  )

  const startSignup = useCallback((account) => api.startSignup(account), [])

  const finishSignup = useCallback(
    async (payload) => {
      const data = await api.verifySignup(payload)
      await enterApp()
      return data
    },
    [enterApp],
  )

  const requestPasswordReset = useCallback((payload) => api.forgotPassword(payload), [])

  const resetPassword = useCallback((payload) => api.resetPassword(payload), [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      /* clear the local session even if the server is unreachable */
    }
    clearLocal()
  }, [clearLocal])

  const deleteAccount = useCallback(async () => {
    try {
      await api.deleteAccount()
    } catch {
      /* clear the local session even if the server is unreachable */
    }
    clearLocal()
  }, [clearLocal])

  const updateProfile = useCallback(async (profile) => {
    const data = await api.updateProfile(profile)
    if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
    return data?.state?.me || null
  }, [])

  const changePassword = useCallback(async (passwords) => {
    const data = await api.changePassword(passwords)
    if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
  }, [])

  const startEmailChange = useCallback((payload) => api.startEmailChange(payload), [])

  const confirmEmailChange = useCallback(async (payload) => {
    const data = await api.confirmEmailChange(payload)
    if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
    return data
  }, [])

  // Feature mutations return fresh extras (and sometimes fresh state), so a
  // single helper keeps every new action in sync without a full reload.
  const applyFeature = useCallback(async (request) => {
    const data = await request()
    if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
    if (data?.extras) dispatch({ type: 'HYDRATE', payload: data.extras })
    return data
  }, [])

  const value = useMemo(() => {
    const playerById = (id) => state.players.find((p) => p.id === id)
    const me = state.me || null
    // Guest spots have no account: build a stand-in player so the lineup and
    // squad list can still render a name and position.
    const squadsFor = (match) =>
      match.squad
        .map((entry) => {
          const player = playerById(entry.playerId)
          if (player) return { ...entry, player }
          if (!entry.guestName) return null
          return {
            ...entry,
            guest: true,
            player: {
              id: entry.playerId,
              name: entry.guestName,
              position: entry.role,
              foot: 'Guest',
              reliability: 100,
              guest: true,
            },
          }
        })
        .filter(Boolean)

    return {
      ...state,
      me,
      playerById,
      squadsFor,
      toast,
      syncStatus,
      pendingOps,
      auth,
      signIn,
      startSignup,
      finishSignup,
      requestPasswordReset,
      resetPassword,
      logout,
      deleteAccount,
      updateProfile,
      changePassword,
      startEmailChange,
      confirmEmailChange,
      showToast,
      clearToast: () => setToast(null),
      joinMatch: (matchId, role) =>
        send(`/matches/${encodeURIComponent(matchId)}/join`, { role }, {
          type: 'JOIN_MATCH',
          matchId,
          role,
        }),
      lockSpot: (matchId) =>
        send(`/matches/${encodeURIComponent(matchId)}/lock`, {}, {
          type: 'LOCK_SPOT',
          matchId,
        }),
      addGuestSpot: (matchId, name, role) =>
        send(`/matches/${encodeURIComponent(matchId)}/guest`, { name, role }, {
          type: 'ADD_GUEST',
          matchId,
          name,
          role,
        }),
      createMatch: (match) => send('/matches', match, { type: 'CREATE_MATCH', match }),
      updateMatch: (matchId, patch) =>
        send(`/matches/${encodeURIComponent(matchId)}/edit`, patch, {
          type: 'UPDATE_MATCH',
          matchId,
          patch,
        }),
      deleteMatch: async (matchId) => {
        await api.deleteMatch(matchId)
        await refresh()
      },
      sendLobbyMessage: (matchId, text, quick) =>
        send(`/matches/${encodeURIComponent(matchId)}/messages`, { text, quick }, {
          type: 'SEND_LOBBY_MESSAGE',
          matchId,
          text,
          quick,
        }),
      votePoll: (matchId, side) =>
        send(`/matches/${encodeURIComponent(matchId)}/poll`, { side }, {
          type: 'VOTE_POLL',
          matchId,
          side,
        }),
      markLobbyRead: (matchId) =>
        send(`/matches/${encodeURIComponent(matchId)}/read`, {}, {
          type: 'MARK_LOBBY_READ',
          matchId,
        }),
      sendChannelMessage: (channelId, text) =>
        send(`/channels/${encodeURIComponent(channelId)}/messages`, { text }, {
          type: 'SEND_CHANNEL_MESSAGE',
          channelId,
          text,
        }),
      markChannelRead: (channelId) =>
        send(`/channels/${encodeURIComponent(channelId)}/read`, {}, {
          type: 'MARK_CHANNEL_READ',
          channelId,
        }),
      sendDm: (dmId, text) => {
        const dm = state.dms.find((thread) => thread.id === dmId)
        if (!dm) return
        send(`/dms/${encodeURIComponent(dm.playerId)}/messages`, { text }, {
          type: 'SEND_DM',
          dmId,
          text,
        })
      },
      ensureDm: (playerId) =>
        send(`/dms/${encodeURIComponent(playerId)}/ensure`, {}, {
          type: 'ENSURE_DM',
          playerId,
        }),
      markDmRead: (dmId) => {
        const dm = state.dms.find((thread) => thread.id === dmId)
        if (!dm) return
        send(`/dms/${encodeURIComponent(dm.playerId)}/read`, {}, {
          type: 'MARK_DM_READ',
          dmId,
        })
      },
      markNotificationsRead: () =>
        send('/notifications/read', {}, { type: 'MARK_NOTIFICATIONS_READ' }),
      reportPlayer: (playerId, reason) =>
        send(`/players/${encodeURIComponent(playerId)}/report`, { reason }),
      blockPlayer: async (playerId) => {
        await api.blockPlayer(playerId)
        await refresh()
      },
      unblockPlayer: async (playerId) => {
        await api.unblockPlayer(playerId)
        await refresh()
      },
      hostCheckIn: async (matchId, playerId) => {
        await api.hostCheckIn(matchId, playerId)
        await refresh()
      },
      confirmAttendance: async (matchId) => {
        await api.confirmAttendance(matchId)
        await refresh()
      },
      disputeAttendance: async (matchId, reason) => {
        await api.disputeAttendance(matchId, reason)
        await refresh()
      },
      markNoShowVerified: async (matchId, playerId) => {
        await api.markNoShowVerified(matchId, playerId)
        await refresh()
      },
      deleteLobbyMessage: async (matchId, messageId) => {
        await api.deleteLobbyMessage(matchId, messageId)
        await refresh()
      },
      createTeam: async (name, memberIds) => {
        const data = await api.createTeam(name, memberIds)
        showToast('Team created')
        return data
      },
      inviteTeamToMatch: async (teamId, matchId) => {
        await api.inviteTeamToMatch(teamId, matchId)
        await refresh()
      },
      sendInvite: (playerId) =>
        send(`/invites`, { toId: playerId }),
      acceptInvite: (inviteId) =>
        send(`/invites/${encodeURIComponent(inviteId)}/accept`, {}),
      declineInvite: (inviteId) =>
        send(`/invites/${encodeURIComponent(inviteId)}/decline`, {}),
      joinWaitlist: (matchId) => send(`/matches/${encodeURIComponent(matchId)}/waitlist`, {}),
      leaveMatch: (matchId) => send(`/matches/${encodeURIComponent(matchId)}/leave`, {}),
      markNoShow: (matchId, playerId) =>
        send(`/matches/${encodeURIComponent(matchId)}/no-show`, { playerId }),
      submitFeedback: (matchId, toPlayerId, rating, comment) =>
        send(`/matches/${encodeURIComponent(matchId)}/feedback`, { toPlayerId, rating, comment }),
      voteMvp: (historyId, playerId) =>
        send(`/history/${encodeURIComponent(historyId)}/vote`, { candidateId: playerId }, {
          type: 'VOTE_MVP',
          matchId: historyId,
          playerId,
        }),
      refresh,
      syncNow: flush,
      requestSub: (matchId, position, note) =>
        applyFeature(() => api.requestSub(matchId, position, note)),
      claimSub: (subId) => applyFeature(() => api.claimSub(subId)),
      cancelSub: (subId) => applyFeature(() => api.cancelSub(subId)),
      balanceTeams: (matchId) => applyFeature(() => api.balanceTeams(matchId)),
      submitResult: (matchId, payload) =>
        applyFeature(() => api.submitResult(matchId, payload)),
      confirmResult: (matchId) => applyFeature(() => api.confirmResult(matchId)),
      createAvailability: (teamId, weekStart) =>
        applyFeature(() => api.createAvailability(teamId, weekStart)),
      voteAvailability: (pollId, answer) =>
        applyFeature(() => api.voteAvailability(pollId, answer)),
      createMatchFromPoll: (pollId, details) =>
        applyFeature(() => api.createMatchFromPoll(pollId, details)),
      saveNotificationPrefs: (prefs) =>
        applyFeature(() => api.saveNotificationPrefs(prefs)),
      requestVenueBooking: (venueId, slot) =>
        applyFeature(() => api.requestVenueBooking(venueId, slot)),
      decideVenueBooking: (bookingId, status) =>
        applyFeature(() => api.decideVenueBooking(bookingId, status)),
      resolveReport: (reportId, decision) =>
        applyFeature(() => api.resolveReport(reportId, decision)),
      submitAppeal: (text) => applyFeature(() => api.submitAppeal(text)),
      resolveAppeal: (appealId, granted) =>
        applyFeature(() => api.resolveAppeal(appealId, granted)),
      dismissInstall: () => dispatch({ type: 'DISMISS_INSTALL' }),
    }
  }, [
    state,
    toast,
    syncStatus,
    pendingOps,
    auth,
    send,
    signIn,
    startSignup,
    finishSignup,
    requestPasswordReset,
    resetPassword,
    logout,
    deleteAccount,
    updateProfile,
    changePassword,
    startEmailChange,
    confirmEmailChange,
    applyFeature,
    refresh,
    flush,
  ])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
