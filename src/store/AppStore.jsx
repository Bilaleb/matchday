import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  players as seedPlayers,
  seedChannels,
  seedDms,
  seedMatches,
  seedNotifications,
  pastMatches as seedHistory,
} from '../data/seed'
import { api, ApiError, ME_ID, subscribeToUpdates } from '../lib/api'
import { nowTime, uid } from '../lib/utils'

const STORAGE_KEY = 'matchday.state.v1'
const OUTBOX_KEY = 'matchday.outbox.v1'

const AppContext = createContext(null)

function seedState() {
  return {
    version: 1,
    players: seedPlayers,
    matches: seedMatches,
    channels: seedChannels,
    dms: seedDms,
    history: seedHistory,
    notifications: seedNotifications,
    paidMatchIds: [],
    installDismissed: false,
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedState()
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== 1) return seedState()
    return { ...seedState(), ...parsed }
  } catch {
    return seedState()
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
      const { matchId, role } = action
      return {
        ...state,
        matches: state.matches.map((match) => {
          if (match.id !== matchId) return match
          if (match.squad.some((entry) => entry.playerId === ME_ID)) return match
          if (match.squad.length >= match.maxPlayers) return match
          const me = state.players.find((p) => p.id === ME_ID)
          const slotRole = role || me?.position || 'MID'
          return {
            ...match,
            squad: [...match.squad, { playerId: ME_ID, role: slotRole, paid: false }],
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
    case 'CREATE_MATCH': {
      return { ...state, matches: [action.match, ...state.matches] }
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
                  authorId: ME_ID,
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
                  authorId: ME_ID,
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
                  authorId: ME_ID,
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
      return { ...seedState(), installDismissed: state.installDismissed }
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
  const toastTimer = useRef(null)
  const queueRef = useRef(loadOutbox())
  const flushingRef = useRef(false)
  const retryTimer = useRef(null)
  const toastRef = useRef(null)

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

  const refresh = useCallback(async () => {
    if (queueRef.current.length || !navigator.onLine) return
    try {
      const data = await api.bootstrap()
      if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
      setSyncStatus('online')
    } catch {
      setSyncStatus('offline')
    }
  }, [])

  const flush = useCallback(async () => {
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
  }, [persistQueue, refresh])

  const send = useCallback(
    (path, body, optimistic) => {
      if (optimistic) dispatch(optimistic)
      queueRef.current.push({ id: uid('op'), path, body: body || {} })
      persistQueue()
      flush()
    },
    [flush, persistQueue],
  )

  useEffect(() => {
    refresh()
    const unsubscribe = subscribeToUpdates(() => {
      if (!queueRef.current.length) refresh()
    })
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
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refresh, flush])

  const value = useMemo(() => {
    const playerById = (id) => state.players.find((p) => p.id === id)
    const me = playerById(ME_ID) || state.players[0]
    const squadsFor = (match) =>
      match.squad
        .map((entry) => ({ ...entry, player: playerById(entry.playerId) }))
        .filter((entry) => entry.player)

    return {
      ...state,
      me,
      playerById,
      squadsFor,
      toast,
      syncStatus,
      pendingOps,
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
      createMatch: (match) => send('/matches', match, { type: 'CREATE_MATCH', match }),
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
      voteMvp: (historyId, playerId) =>
        send(`/history/${encodeURIComponent(historyId)}/vote`, { candidateId: playerId }, {
          type: 'VOTE_MVP',
          matchId: historyId,
          playerId,
        }),
      dismissInstall: () => dispatch({ type: 'DISMISS_INSTALL' }),
      resetDemo: async () => {
        dispatch({ type: 'RESET' })
        try {
          const data = await api.reset()
          if (data?.state) dispatch({ type: 'HYDRATE', payload: data.state })
          setSyncStatus('online')
        } catch {
          setSyncStatus('offline')
        }
      },
    }
  }, [state, toast, syncStatus, pendingOps, send])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
