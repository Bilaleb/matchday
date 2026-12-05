import { useState } from 'react'
import { ArrowRight, AtSign, Footprints, Loader2, MapPin, User } from 'lucide-react'
import { useApp } from '../store/AppStore'
import { Wordmark } from '../components/Logo'

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']
const FEET = ['Right', 'Left', 'Both']

const inputClass =
  'w-full rounded-xl border border-white/10 bg-white/[0.05] py-2.5 pl-9 pr-3 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none'

export function Onboarding() {
  const app = useApp()
  const me = app.me
  const [form, setForm] = useState({
    name: me.name || '',
    username: me.username || '',
    position: me.position || 'MID',
    foot: me.foot || 'Right',
    neighborhood: '',
    bio: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (patch) => setForm((current) => ({ ...current, ...patch }))

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!form.username.trim()) {
      setError('Pick a username so your squad can find you.')
      return
    }
    if (!form.name.trim()) {
      setError('Add the name you want on your player card.')
      return
    }
    if (!form.neighborhood.trim()) {
      setError('Add your neighborhood so we can show pitches near you.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await app.updateProfile(form)
      app.showToast('Player card ready — welcome to Matchday')
    } catch (failure) {
      setError(failure?.message || 'Could not save your details — try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[100dvh] w-full sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col overflow-y-auto bg-[#0B0F19] px-5 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))] no-scrollbar sm:min-h-[min(900px,calc(100dvh-3rem))] sm:rounded-[2.5rem] sm:border sm:border-white/10 sm:shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)]">
        <div className="pointer-events-none absolute -top-28 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[80px]" />
        <div className="pointer-events-none absolute bottom-24 -right-16 h-48 w-48 rounded-full bg-emerald-700/10 blur-[70px]" />

        <div className="relative z-10">
          <Wordmark />
          <h1 className="mt-6 font-display text-[26px] font-extrabold leading-tight tracking-tight text-white">
            Finish your player card
          </h1>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/45">
            Google gave us your name — add the rest so local players know who they are lining up
            with.
          </p>
        </div>

        <form onSubmit={submit} className="relative z-10 mt-6 space-y-3">
          <label className="block">
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Username
            </span>
            <span className="relative block">
              <AtSign size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={form.username}
                onChange={(event) =>
                  set({ username: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })
                }
                placeholder="e.g. youssef10"
                maxLength={20}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className={inputClass}
              />
            </span>
            <span className="mt-1 block px-0.5 text-[9.5px] text-white/30">
              3–20 characters, letters, numbers or underscore.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Display name
            </span>
            <span className="relative block">
              <User size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
                placeholder="Your name on the pitch"
                maxLength={40}
                className={inputClass}
                autoComplete="name"
              />
            </span>
          </label>

          <div>
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Preferred position
            </span>
            <div className="flex gap-1.5">
              {POSITIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => set({ position: option })}
                  className={`flex-1 rounded-lg border py-2 text-[11px] font-bold transition ${
                    form.position === option
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/50'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Dominant foot
            </span>
            <div className="flex gap-1.5">
              {FEET.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => set({ foot: option })}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-[11px] font-bold transition ${
                    form.foot === option
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/50'
                  }`}
                >
                  <Footprints size={11} />
                  {option}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Neighborhood
            </span>
            <span className="relative block">
              <MapPin size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={form.neighborhood}
                onChange={(event) => set({ neighborhood: event.target.value })}
                placeholder="e.g. Maârif"
                maxLength={60}
                className={inputClass}
              />
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block px-0.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Bio <span className="font-medium normal-case tracking-normal text-white/25">optional</span>
            </span>
            <textarea
              value={form.bio}
              onChange={(event) => set({ bio: event.target.value })}
              maxLength={140}
              rows={2}
              placeholder="Plays both ways, never late…"
              className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
          </label>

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
            {busy ? 'Saving…' : 'Start playing'}
          </button>
        </form>
      </div>
    </div>
  )
}
