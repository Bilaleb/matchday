import { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from 'lucide-react'
import { useApp } from '../store/AppStore'
import { googleSignInUrl } from '../lib/api'
import { Wordmark } from '../components/Logo'

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']

const inputClass =
  'w-full rounded-xl border border-white/10 bg-white/[0.05] py-2.5 pl-9 pr-10 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none'

function GoogleMark() {
  return (
    <svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"
      />
    </svg>
  )
}

export function AuthScreen() {
  const app = useApp()
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [position, setPosition] = useState('MID')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const authError = params.get('authError')
    if (authError) {
      setError(
        authError === 'google_failed'
          ? 'Google sign-in failed. Try again or use a username and password.'
          : 'Google sign-in was cancelled.',
      )
    }
    if (params.has('authError')) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await app.signIn({ mode, username, password, name, position })
    } catch (failure) {
      setError(failure?.message || 'Something went wrong — try again.')
    } finally {
      setBusy(false)
    }
  }

  const switchMode = (next) => {
    setMode(next)
    setError('')
  }

  return (
    <div className="min-h-[100dvh] w-full sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-[#0B0F19] px-5 pb-8 pt-[max(2.5rem,env(safe-area-inset-top))] sm:min-h-[min(900px,calc(100dvh-3rem))] sm:rounded-[2.5rem] sm:border sm:border-white/10 sm:shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)]">
        <div className="pointer-events-none absolute -top-28 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[80px]" />
        <div className="pointer-events-none absolute bottom-24 -right-16 h-48 w-48 rounded-full bg-emerald-700/10 blur-[70px]" />

        <div className="relative z-10">
          <Wordmark />
          <h1 className="mt-6 font-display text-[26px] font-extrabold leading-tight tracking-tight text-white">
            {mode === 'login' ? 'Back on the pitch' : 'Claim your kit'}
          </h1>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/45">
            {mode === 'login'
              ? 'Sign in to pick up your lobbies, chats and match history.'
              : 'Create a Matchday account to host games and chat with local players.'}
          </p>
        </div>

        <div className="relative z-10 mt-6 flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
          {[
            { id: 'login', label: 'Sign in' },
            { id: 'signup', label: 'Create account' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => switchMode(tab.id)}
              className={`flex-1 rounded-lg py-2 text-[11.5px] font-semibold transition ${
                mode === tab.id ? 'bg-emerald-500/20 text-emerald-200' : 'text-white/45'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="relative z-10 mt-4 space-y-2.5">
          {mode === 'signup' && (
            <div className="relative">
              <User size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Display name (e.g. Youssef Amrani)"
                maxLength={40}
                className={inputClass}
                autoComplete="name"
              />
            </div>
          )}

          <div className="relative">
            <User size={14} className="absolute left-3 top-3 text-emerald-400/70" />
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={20}
              className={inputClass}
              autoComplete="username"
            />
          </div>

          <div className="relative">
            <Lock size={14} className="absolute left-3 top-3 text-emerald-400/70" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password (8+ characters)"
              maxLength={200}
              className={inputClass}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2.5 top-2.5 text-white/40"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>

          {mode === 'signup' && (
            <div>
              <p className="mb-1.5 px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                Preferred position
              </p>
              <div className="flex gap-1.5">
                {POSITIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPosition(option)}
                    className={`flex-1 rounded-lg border py-2 text-[11px] font-bold transition ${
                      position === option
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/[0.08] bg-white/[0.03] text-white/50'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12.5px] font-bold text-[#04130d] shadow-[0_14px_30px_-12px_rgba(16,185,129,0.9)] disabled:opacity-60"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="relative z-10 my-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/10" />
          <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/25">
            or
          </span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {app.auth.googleEnabled ? (
          <a
            href={googleSignInUrl}
            className="relative z-10 flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] py-3 text-[12px] font-semibold text-white/85"
          >
            <GoogleMark /> Continue with Google
          </a>
        ) : (
          <button
            type="button"
            onClick={() =>
              setError(
                'Google sign-in is not configured on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable it.',
              )
            }
            className="relative z-10 flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.03] py-3 text-[12px] font-semibold text-white/40"
          >
            <GoogleMark /> Continue with Google
          </button>
        )}

        <p className="relative z-10 mt-4 flex items-start gap-1.5 px-1 text-[9.5px] leading-relaxed text-white/30">
          <ShieldCheck size={11} className="mt-0.5 shrink-0 text-emerald-400/60" />
          Passwords are hashed on the server. Your session stays on this device for 30 days.
        </p>
      </div>
    </div>
  )
}
