import { useEffect, useState } from 'react'
import { Compass, Loader2, MessageCircle, PlusSquare, User } from 'lucide-react'
import { AppProvider, useApp } from './store/AppStore'
import { tr, LanguageProvider, useLanguage } from './lib/i18n'
import { AuthScreen } from './pages/Auth'
import { Wordmark } from './components/Logo'
import { Explore } from './pages/Explore'
import { CreateMatch } from './pages/CreateMatch'
import { Chats, ChatRoom } from './pages/Chats'
import { Lobby } from './pages/Lobby'
import { Profile } from './pages/Profile'
import { Account } from './pages/Account'
import { Onboarding } from './pages/Onboarding'
import { InstallPrompt } from './components/InstallPrompt'
import { Toast } from './components/ui'
import { PendingSyncChip } from './components/FeaturePanels'

const TABS = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'create', label: 'Create', icon: PlusSquare },
  { id: 'chats', label: 'Chats', icon: MessageCircle },
  { id: 'profile', label: 'Profile', icon: User },
]

function Shell() {
  const app = useApp()
  const { t, setLanguage } = useLanguage()
  const [tab, setTab] = useState('explore')
  const [overlay, setOverlay] = useState(null)
  const [city, setCity] = useState(() => localStorage.getItem('matchday.city') || 'Casablanca')
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const changeCity = (next) => {
    setCity(next)
    try {
      localStorage.setItem('matchday.city', next)
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    const matchDeepLink = window.location.hash.match(/#\/match\/([\w-]+)/)
    if (matchDeepLink) {
      setOverlay({ type: 'lobby', id: matchDeepLink[1] })
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    if (new URLSearchParams(window.location.search).get('create')) {
      setTab('create')
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  const unreadLobbies = app.matches
    .filter((match) => match.squad.some((entry) => entry.playerId === app.me.id))
    .reduce((sum, match) => sum + (match.unread || 0), 0)
  const unread =
    unreadLobbies +
    app.channels.reduce((sum, channel) => sum + (channel.unread || 0), 0) +
    app.dms.reduce((sum, dm) => sum + (dm.unread || 0), 0)

  const openLobby = (id, initialTab = 'chat') => setOverlay({ type: 'lobby', id, initialTab })
  const openDm = (playerId) => setOverlay({ type: 'dm', id: playerId })

  const handleJoin = (id) => {
    app.joinMatch(id)
    app.showToast('Spot added — confirm it in the lobby')
    openLobby(id)
  }

  return (
    <div className="min-h-[100dvh] w-full sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative mx-auto flex h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-[#0B0F19] sm:h-[min(900px,calc(100dvh-3rem))] sm:rounded-[2.5rem] sm:border sm:border-white/10 sm:shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)]">
        <div className="pointer-events-none absolute -top-28 left-1/2 z-0 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[80px]" />
        <div className="pointer-events-none absolute bottom-24 -right-16 z-0 h-48 w-48 rounded-full bg-emerald-700/10 blur-[70px]" />

        {!online && (
          <div
            role="status"
            aria-live="polite"
            className="relative z-20 mx-4 mt-2 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-center text-[11px] font-semibold text-amber-200"
          >{' '}{tr("You are offline — showing cached data. Changes will sync when you reconnect.")}{' '}</div>
        )}

        <PendingSyncChip />

        {overlay ? (
          overlay.type === 'lobby' ? (
            <div key={`lobby-${overlay.id}`} className="relative z-10 flex-1 overflow-y-auto px-4 pb-6 no-scrollbar">
              <Lobby
                matchId={overlay.id}
                initialTab={overlay.initialTab}
                onBack={() => setOverlay(null)}
                onOpenDm={openDm}
              />
            </div>
          ) : overlay.type === 'account' ? (
            <div key="account" className="relative z-10 flex-1 overflow-y-auto px-4 pb-6 no-scrollbar">
              <Account onBack={() => setOverlay(null)} />
            </div>
          ) : (
            <div key={`${overlay.type}-${overlay.id}`} className="relative z-10 flex-1 overflow-hidden px-4">
              <ChatRoom
                kind={overlay.type}
                id={overlay.id}
                onBack={() => setOverlay(null)}
                onOpenDm={openDm}
              />
            </div>
          )
        ) : (
          <div key={tab} className="relative z-10 flex-1 overflow-y-auto px-4 pb-28 no-scrollbar">
            {tab === 'explore' && (
              <Explore
                city={city}
                onCityChange={changeCity}
                onOpenMatch={openLobby}
                onJoin={handleJoin}
                onCreate={() => setTab('create')}
                onOpenChats={() => setTab('chats')}
                onOpenDm={openDm}
              />
            )}
            {tab === 'create' && (
              <CreateMatch
                city={city}
                onPublished={(matchId) => {
                  setTab('explore')
                  openLobby(matchId, 'chat')
                }}
              />
            )}
            {tab === 'chats' && (
              <Chats
                onOpenLobby={openLobby}
                onOpenChannel={(id) => setOverlay({ type: 'channel', id })}
                onOpenDm={openDm}
              />
            )}
            {tab === 'profile' && <Profile onOpenAccount={() => setOverlay({ type: 'account' })} />}
          </div>
        )}

        {!overlay && (
          <>
            <InstallPrompt />
          <div className="flex items-center gap-2 text-[10px] text-white/60">
            <button onClick={() => setLanguage('en')} className={active ? 'rounded border-emerald-500 px-2 py-1 transition bg-emerald-500/15' : 'rounded border-white/30 px-2 py-1 transition'} aria-label="English" style={{ borderRadius: '4px', padding: '4px 8px' }}>
              EN
            </button>
            <button onClick={() => setLanguage('fr')} className={active ? 'rounded border-emerald-500 px-2 py-1 transition bg-emerald-500/15' : 'rounded border-white/30 px-2 py-1 transition'} aria-label="Français" style={{ borderRadius: '4px', padding: '4px 8px' }}>
              FR
            </button>
          </div>
            <nav className="absolute inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-6">
              <div className="pointer-events-none absolute inset-x-0 bottom-0 top-0 bg-gradient-to-t from-[#0B0F19] via-[#0B0F19]/85 to-transparent" />
              <div className="glass-strong relative flex items-center justify-between rounded-2xl px-1.5 py-1.5">
                {TABS.map((item) => {
                  const active = tab === item.id
                  return (
                    <button
                      key={item.id}
                      onClick={() => setTab(item.id)}
                      className={`relative flex flex-1 flex-col items-center gap-1 rounded-xl py-2 transition ${
                        active ? 'text-emerald-300' : 'text-white/40'
                      }`}
                      aria-label={tr(item.label)}
                      aria-current={active ? 'page' : undefined}
                    >
                      <span
                        className={`relative grid h-7 w-10 place-items-center rounded-lg transition ${
                          active ? 'bg-emerald-500/15' : ''
                        }`}
                      >
                        <item.icon size={18} strokeWidth={active ? 2.4 : 1.9} />
                        {item.id === 'chats' && unread > 0 && (
                          <span className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-amber-500 px-1 text-[8px] font-bold text-[#1a1002] ring-2 ring-[#0B0F19]">
                            {unread}
                          </span>
                        )}
                      </span>
                      <span className="text-[9.5px] font-semibold tracking-wide">{tr(item.label)}</span>
                      {active && <span className="absolute -bottom-1 h-1 w-6 rounded-full bg-emerald-400" />}
                    </button>
                  )
                })}
              </div>
            </nav>
          </>
        )}

        <Toast toast={app.toast} />
      </div>
    </div>
  )
}

function Splash({ label }) {
  return (
    <div className="min-h-[100dvh] w-full sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col items-center justify-center gap-5 bg-[#0B0F19] px-6 sm:min-h-[min(900px,calc(100dvh-3rem))] sm:rounded-[2.5rem] sm:border sm:border-white/10">
        <div className="pointer-events-none absolute -top-20 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[80px]" />
        <div className="relative text-center">
          <Wordmark />
          <p className="mt-5 flex items-center justify-center gap-2 text-[11px] text-white/45">
            <Loader2 size={13} className="animate-spin text-emerald-400" /> {label}
          </p>
        </div>
      </div>
    </div>
  )
}

function Gate() {
  const app = useApp()
  if (app.auth.status === 'checking') return <Splash label={tr("Checking your session…")} />
  if (app.auth.status === 'signedOut') return <AuthScreen />
  if (!app.me) return <Splash label={tr("Syncing your squad…")} />
  if (app.me.profileComplete === false) return <Onboarding />
  return <Shell />
}

export default function App() {
  return (
    <LanguageProvider>
      <AppProvider>
        <Gate />
      </AppProvider>
    </LanguageProvider>
  )
}
