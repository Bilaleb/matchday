import { useState } from 'react'
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Globe2,
  Link2,
  MapPin,
  Minus,
  Plus,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { Badge, Pill } from '../components/ui'
import { money, uid } from '../lib/utils'

const FORMATS = [
  { value: '5v5', max: 10 },
  { value: '7v7', max: 14 },
  { value: '11v11', max: 22 },
]
const SKILLS = ['Casual', 'Balanced', 'Competitive']
const DURATIONS = [60, 90]

function toDateInput(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

function Step({ index, title, children }) {
  return (
    <section className="glass rounded-2xl p-4">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
          {index}
        </span>
        <h2 className="font-display text-[13.5px] font-semibold text-white">{title}</h2>
      </div>
      {children}
    </section>
  )
}

const inputClass =
  'w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none'

export function CreateMatch({ city, onPublished }) {
  const app = useApp()
  const [venue, setVenue] = useState('')
  const [neighborhood, setNeighborhood] = useState('')
  const [date, setDate] = useState(toDateInput(new Date(Date.now() + 86400000)))
  const [time, setTime] = useState('20:00')
  const [duration, setDuration] = useState(90)
  const [format, setFormat] = useState('7v7')
  const [maxPlayers, setMaxPlayers] = useState(14)
  const [price, setPrice] = useState(70)
  const [skill, setSkill] = useState('Balanced')
  const [visibility, setVisibility] = useState('public')
  const [error, setError] = useState('')

  const pickFormat = (value) => {
    setFormat(value)
    setMaxPlayers(FORMATS.find((f) => f.value === value)?.max || 14)
  }

  const kickoff = new Date(`${date}T${time || '20:00'}`)

  const publish = () => {
    if (!venue.trim() || !neighborhood.trim()) {
      setError('Add a pitch name and a neighborhood so players can find you.')
      return
    }
    if (Number.isNaN(kickoff.getTime())) {
      setError('Pick a valid day and kickoff time.')
      return
    }
    setError('')
    const matchId = uid('m')
    app.createMatch({
      id: matchId,
      city,
      venue: venue.trim(),
      neighborhood: neighborhood.trim(),
      kickoff: kickoff.toISOString(),
      duration,
      format,
      maxPlayers,
      price,
      skill,
      visibility,
      hostId: app.me.id,
      surface: 'Artificial turf',
      coords: { x: 30 + Math.random() * 40, y: 30 + Math.random() * 40 },
      urgent: maxPlayers - 1 <= 5 ? ['Need more players'] : [],
      squad: [{ playerId: app.me.id, role: app.me.position }],
      unread: 0,
      poll: { dark: 1, white: 0, mine: 'dark' },
      messages: [
        {
          id: uid('msg'),
          authorId: null,
          system: true,
          text: `Lobby created by ${app.me.name}`,
          t: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        },
      ],
    })
    app.showToast('Match published — lobby is live')
    onPublished(matchId)
    setVenue('')
    setNeighborhood('')
  }

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/90 px-4 pb-3 pt-4 backdrop-blur-xl">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-400/80">
          Host a game
        </p>
        <h1 className="mt-1 font-display text-[22px] font-bold tracking-tight text-white">
          Create a match
        </h1>
        <p className="mt-1 text-[11px] text-white/45">
          Two minutes to a full squad. Shared straight to {city}.
        </p>
      </header>

      <div className="space-y-3">
        <Step index={1} title="Pitch / venue">
          <div className="space-y-2.5">
            <div className="relative">
              <MapPin size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={venue}
                onChange={(event) => setVenue(event.target.value)}
                placeholder="e.g. Maârif Sports Complex, Pitch 2"
                className={`${inputClass} pl-9`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={neighborhood}
                onChange={(event) => setNeighborhood(event.target.value)}
                placeholder="Neighborhood"
                className={inputClass}
              />
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <span className="text-[12px] text-white/70">{city}</span>
                <ChevronDown size={13} className="text-white/30" />
              </div>
            </div>
          </div>
        </Step>

        <Step index={2} title="Day, kickoff & duration">
          <div className="grid grid-cols-2 gap-2">
            <label className="relative block">
              <Calendar size={13} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={`${inputClass} pl-8 [color-scheme:dark]`}
              />
            </label>
            <label className="relative block">
              <Clock size={13} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className={`${inputClass} pl-8 [color-scheme:dark]`}
              />
            </label>
          </div>
          <div className="mt-2.5 flex gap-2">
            {DURATIONS.map((option) => (
              <Pill key={option} active={duration === option} onClick={() => setDuration(option)}>
                {option} min
              </Pill>
            ))}
          </div>
        </Step>

        <Step index={3} title="Format & squad size">
          <div className="flex gap-2">
            {FORMATS.map((option) => (
              <Pill
                key={option.value}
                active={format === option.value}
                onClick={() => pickFormat(option.value)}
              >
                {option.value}
              </Pill>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[12px] text-white/70">
              <Users size={14} className="text-emerald-400/80" /> Max players
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMaxPlayers((n) => Math.max(4, n - 1))}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white"
                aria-label="Fewer players"
              >
                <Minus size={13} />
              </button>
              <span className="w-7 text-center font-display text-sm font-bold text-white">
                {maxPlayers}
              </span>
              <button
                onClick={() => setMaxPlayers((n) => Math.min(30, n + 1))}
                className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                aria-label="More players"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
        </Step>

        <Step index={4} title="Price & level">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[12px] text-white/70">
              <Wallet size={14} className="text-emerald-400/80" /> Per player
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPrice((n) => Math.max(0, n - 5))}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white"
                aria-label="Cheaper"
              >
                <Minus size={13} />
              </button>
              <span className="w-16 text-center font-display text-sm font-bold text-white">
                {money(price)}
              </span>
              <button
                onClick={() => setPrice((n) => Math.min(400, n + 5))}
                className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                aria-label="Pricier"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
          <div className="mt-2.5 flex gap-2">
            {SKILLS.map((option) => (
              <Pill key={option} active={skill === option} onClick={() => setSkill(option)}>
                {option}
              </Pill>
            ))}
          </div>
        </Step>

        <Step index={5} title="Visibility">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setVisibility('public')}
              className={`rounded-xl border p-3 text-left transition ${
                visibility === 'public'
                  ? 'border-emerald-400/40 bg-emerald-500/10'
                  : 'border-white/[0.08] bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center justify-between">
                <Globe2 size={16} className={visibility === 'public' ? 'text-emerald-300' : 'text-white/45'} />
                {visibility === 'public' && <Check size={13} className="text-emerald-400" />}
              </div>
              <p className="mt-2 text-[12px] font-semibold text-white">Public match</p>
              <p className="mt-0.5 text-[9.5px] leading-relaxed text-white/40">
                Listed on Explore for anyone nearby
              </p>
            </button>
            <button
              onClick={() => setVisibility('private')}
              className={`rounded-xl border p-3 text-left transition ${
                visibility === 'private'
                  ? 'border-emerald-400/40 bg-emerald-500/10'
                  : 'border-white/[0.08] bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center justify-between">
                <Link2 size={16} className={visibility === 'private' ? 'text-emerald-300' : 'text-white/45'} />
                {visibility === 'private' && <Check size={13} className="text-emerald-400" />}
              </div>
              <p className="mt-2 text-[12px] font-semibold text-white">Private lobby</p>
              <p className="mt-0.5 text-[9.5px] leading-relaxed text-white/40">
                Hidden — only people with your link
              </p>
            </button>
          </div>
        </Step>

        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-2">
            <Sparkles size={13} className="text-emerald-400" />
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
              Match summary
            </p>
          </div>
          <p className="mt-2 font-display text-[15px] font-semibold text-white">
            {venue.trim() || 'Your pitch'}
          </p>
          <p className="mt-0.5 text-[11px] text-white/45">
            {(neighborhood.trim() || 'Neighborhood') + ', ' + city}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="pitch">{format}</Badge>
            <Badge tone="neutral">{maxPlayers} max</Badge>
            <Badge tone="neutral">{duration} min</Badge>
            <Badge tone="neutral">{money(price)}</Badge>
            <Badge tone={visibility === 'public' ? 'pitch' : 'amber'}>
              {visibility === 'public' ? 'Public' : 'Private link'}
            </Badge>
          </div>
          <p className="mt-3 text-[11px] text-white/55">
            {kickoff.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
            {' · '}
            {kickoff.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} kickoff
          </p>
        </div>

        {error && (
          <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {error}
          </p>
        )}

        <button
          onClick={publish}
          className="sticky bottom-3 w-full rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-4 text-[13px] font-bold text-[#04130d] shadow-[0_14px_30px_-12px_rgba(16,185,129,0.9)] active:scale-[0.99]"
        >
          Publish match & open lobby
        </button>
        <p className="pb-2 text-center text-[9.5px] text-white/30">
          You will be added as host and first player. Edit or cancel any time from the lobby.
        </p>
      </div>
    </div>
  )
}
