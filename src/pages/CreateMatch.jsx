import { useEffect, useState } from 'react'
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
import { api } from '../lib/api'
import { Badge, Modal, Pill } from '../components/ui'
import { LocationMap } from '../components/LocationMap'
import { formatCoords, mapsLink, reverseGeocode } from '../lib/geo'
import { money, uid } from '../lib/utils'
import { tr } from '../lib/i18n'

// Every balanced format from 5v5 to 11v11 (squad size is twice the format).
const FORMATS = Array.from({ length: 7 }, (_, index) => {
  const size = index + 5
  return { value: `${size}v${size}`, max: size * 2 }
})

const splitShare = (total, players) =>
  players > 0 ? Math.max(0, Math.round(Number(total) / players)) : 0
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
  const [fieldPrice, setFieldPrice] = useState(150)
  const [price, setPrice] = useState(splitShare(150, 14))
  const [perPlayerManual, setPerPlayerManual] = useState(false)
  const [skill, setSkill] = useState('Balanced')
  const [visibility, setVisibility] = useState('public')
  const [location, setLocation] = useState(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [pinning, setPinning] = useState(false)
  const [error, setError] = useState('')
  const [hasTemplate, setHasTemplate] = useState(() => Boolean(localStorage.getItem('matchday.matchTemplate')))
  const [repeatWeekly, setRepeatWeekly] = useState(false)
  const [venues, setVenues] = useState([])
  const [venueId, setVenueId] = useState('')
  const [venueFormOpen, setVenueFormOpen] = useState(false)
  const [venueSaving, setVenueSaving] = useState(false)
  const [venueForm, setVenueForm] = useState({
    name: '',
    neighborhood: '',
    pricePerHour: '',
    phone: '',
    openHour: 8,
    closeHour: 23,
  })

  useEffect(() => {
    let cancelled = false
    api.listVenues(city).then((data) => {
      if (!cancelled) setVenues(data?.venues || [])
    }).catch(() => {})
    return () => { cancelled = true }
  }, [city])

  const applyVenue = (id, list = venues) => {
    const v = list.find((x) => x.id === id)
    setVenueId(id)
    if (!v) return
    setVenue(v.name)
    if (v.neighborhood) setNeighborhood(v.neighborhood)
    if (v.lat != null && v.lng != null) setLocation({ lat: v.lat, lng: v.lng })
  }

  const openVenueForm = () => {
    setVenueForm({
      name: venue.trim(),
      neighborhood: neighborhood.trim(),
      pricePerHour: '',
      phone: '',
      openHour: 8,
      closeHour: 23,
    })
    setVenueFormOpen(true)
  }

  const saveVenue = async () => {
    const name = venueForm.name.trim()
    if (!name) {
      app.showToast('Give the venue a name')
      return
    }
    if (Number(venueForm.closeHour) <= Number(venueForm.openHour)) {
      app.showToast('Closing hour must be after opening hour')
      return
    }
    setVenueSaving(true)
    try {
      const data = await api.createVenue({
        name,
        neighborhood: venueForm.neighborhood.trim(),
        city,
        pricePerHour: venueForm.pricePerHour === '' ? null : Number(venueForm.pricePerHour),
        phone: venueForm.phone.trim(),
        openHour: Number(venueForm.openHour),
        closeHour: Number(venueForm.closeHour),
      })
      const list = data?.venues || []
      setVenues(list)
      const created = list.find((entry) => entry.name === name)
      if (created) applyVenue(created.id, list)
      app.showToast('Venue saved with its price, phone and hours')
      setVenueFormOpen(false)
    } catch (error) {
      app.showToast(error.message || 'Could not save the venue')
    } finally {
      setVenueSaving(false)
    }
  }

  const chooseLocation = async (point) => {
    setLocation(point)
    setMapOpen(false)
    if (!neighborhood.trim()) {
      setPinning(true)
      const place = await reverseGeocode(point.lat, point.lng)
      if (place?.neighborhood) setNeighborhood(place.neighborhood)
      setPinning(false)
    }
  }

  const saveTemplate = () => {
    localStorage.setItem(
      'matchday.matchTemplate',
      JSON.stringify({ venue, neighborhood, duration, format, maxPlayers, fieldPrice, price, perPlayerManual, skill, visibility, location }),
    )
    setHasTemplate(true)
    app.showToast('Match template saved')
  }

  const applyTemplate = () => {
    try {
      const template = JSON.parse(localStorage.getItem('matchday.matchTemplate') || '{}')
      if (template.venue !== undefined) setVenue(template.venue || '')
      if (template.neighborhood !== undefined) setNeighborhood(template.neighborhood || '')
      if (template.duration !== undefined) setDuration(template.duration)
      if (template.format !== undefined) setFormat(template.format)
      if (template.maxPlayers !== undefined) setMaxPlayers(template.maxPlayers)
      if (template.fieldPrice !== undefined) setFieldPrice(template.fieldPrice)
      if (template.price !== undefined) setPrice(template.price)
      if (template.perPlayerManual !== undefined) setPerPlayerManual(Boolean(template.perPlayerManual))
      if (template.skill !== undefined) setSkill(template.skill)
      if (template.visibility !== undefined) setVisibility(template.visibility)
      if (template.location) setLocation(template.location)
      app.showToast('Template applied')
    } catch {
      app.showToast('Could not read the saved template')
    }
  }

  // Picking a format and editing the squad size stay in sync: squad size is
  // always twice the format, so 6v6 or 9v9 can never drift into a bad label.
  const applySquadSize = (size) => {
    const next = Math.min(22, Math.max(10, size))
    setMaxPlayers(next)
    setFormat(`${next / 2}v${next / 2}`)
    if (!perPlayerManual) setPrice(splitShare(fieldPrice, next))
  }

  const pickFormat = (value) => {
    applySquadSize(FORMATS.find((f) => f.value === value)?.max || 14)
  }

  const changeFieldPrice = (delta) => {
    const next = Math.min(100000, Math.max(0, fieldPrice + delta))
    setFieldPrice(next)
    if (!perPlayerManual) setPrice(splitShare(next, maxPlayers))
  }

  const changePrice = (delta) => {
    setPerPlayerManual(true)
    setPrice((n) => Math.min(1000, Math.max(0, n + delta)))
  }

  const kickoff = new Date(`${date}T${time || '20:00'}`)

  const publish = () => {
    if (!venue.trim() || !neighborhood.trim()) {
      setError('Add a pitch name and a neighborhood so players can find you.')
      return
    }
    if (!location) {
      setError('Pin the pitch on the map so players know exactly where to go.')
      return
    }
    if (Number.isNaN(kickoff.getTime())) {
      setError('Pick a valid day and kickoff time.')
      return
    }
    setError('')
    const weeks = repeatWeekly ? 4 : 1
    let firstId = null
    for (let week = 0; week < weeks; week += 1) {
      const weekKickoff = new Date(kickoff.getTime() + week * 7 * 86400000)
      const matchId = week === 0 ? uid('m') : uid('m')
      if (week === 0) firstId = matchId
      app.createMatch({
        id: matchId,
        ...{
          city,
          venue: venue.trim(),
          neighborhood: neighborhood.trim(),
          kickoff: weekKickoff.toISOString(),
        },
        duration,
        format,
        maxPlayers,
        price,
        fieldPrice,
        skill,
        visibility,
        hostId: app.me.id,
        surface: 'Artificial turf',
        lat: location.lat,
        lng: location.lng,
        venueId,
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
    }
    app.showToast(repeatWeekly ? '4 weekly matches published' : 'Match published — lobby is live')
    if (firstId) onPublished(firstId)
    setVenue('')
    setNeighborhood('')
  }

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/90 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-400/80">{' '}{tr("Host a game")}{' '}</p>
        <h1 className="mt-1 font-display text-[22px] font-bold tracking-tight text-white">{' '}{tr("Create a match")}{' '}</h1>
        <p className="mt-1 text-[11px] text-white/45">{' '}{tr("Two minutes to a full squad. Shared straight to")}{' '}{city}.
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={saveTemplate}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10.5px] font-semibold text-white/70"
          >{' '}{tr("Save as template")}{' '}</button>
          {hasTemplate && (
            <button
              type="button"
              onClick={applyTemplate}
              className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-[10.5px] font-semibold text-emerald-300"
            >{' '}{tr("Use saved template")}{' '}</button>
          )}
        </div>
      </header>

      <div className="space-y-3">
        <Step index={1} title={tr("Pitch / venue")}>
          <div className="space-y-2.5">
            {venues.length > 0 && (
              <select
                value={venueId}
                onChange={(event) => applyVenue(event.target.value)}
                className={inputClass}
              >
                <option value="">{tr("Select a saved venue (optional)")}</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}{v.neighborhood ? ` — ${v.neighborhood}` : ''}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={openVenueForm}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400/30 bg-emerald-500/[0.06] py-2 text-[10.5px] font-semibold text-emerald-300"
            >{' '}{tr("+ Add this venue with price, phone & opening hours")}{' '}</button>
            <div className="relative">
              <MapPin size={14} className="absolute left-3 top-3 text-emerald-400/70" />
              <input
                value={venue}
                onChange={(event) => setVenue(event.target.value)}
                placeholder={tr("e.g. Maârif Sports Complex, Pitch 2")}
                className={`${inputClass} pl-9`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={neighborhood}
                onChange={(event) => setNeighborhood(event.target.value)}
                placeholder={tr("Neighborhood")}
                className={inputClass}
              />
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <span className="text-[12px] text-white/70">{city}</span>
                <ChevronDown size={13} className="text-white/30" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                location
                  ? 'border-emerald-400/30 bg-emerald-500/10'
                  : 'border-dashed border-emerald-400/35 bg-emerald-500/[0.06]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <MapPin size={14} className="shrink-0 text-emerald-400" />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-semibold text-emerald-200">
                    {location ? tr("Pitch pinned on the map") : tr("Pin the exact pitch on the map")}
                  </span>
                  <span className="block truncate text-[9.5px] text-white/40">
                    {pinning
                      ? tr("Looking up the neighborhood…")
                      : location
                        ? formatCoords(location.lat, location.lng)
                        : 'Tap the map so players navigate straight to the field'}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">
                {location ? tr("Change") : tr("Open map")}
              </span>
            </button>

            {location && (
              <div className="flex items-center justify-between px-1">
                <a
                  href={mapsLink(location.lat, location.lng)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-semibold text-emerald-400/80"
                >{' '}{tr("Preview in Maps")}{' '}</a>
                <button
                  type="button"
                  onClick={() => setLocation(null)}
                  className="text-[10px] font-semibold text-white/35"
                >{' '}{tr("Remove pin")}{' '}</button>
              </div>
            )}
          </div>
        </Step>

        <Step index={2} title={tr("Day, kickoff & duration")}>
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
                {option}{' '}{tr("min")}{' '}</Pill>
            ))}
          </div>
          <label className="mt-2.5 flex items-center gap-2 text-[11px] text-white/60">
            <input
              type="checkbox"
              checked={repeatWeekly}
              onChange={(event) => setRepeatWeekly(event.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-white/[0.05]"
            />{' '}{tr("Repeat weekly for 4 weeks")}{' '}</label>
        </Step>

        <Step index={3} title={tr("Format & squad size")}>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5">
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
              <Users size={14} className="text-emerald-400/80" />{' '}{tr("Max players")}{' '}</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => applySquadSize(maxPlayers - 2)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white"
                aria-label={tr("Fewer players")}
              >
                <Minus size={13} />
              </button>
              <span className="w-7 text-center font-display text-sm font-bold text-white">
                {maxPlayers}
              </span>
              <button
                onClick={() => applySquadSize(maxPlayers + 2)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                aria-label={tr("More players")}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
        </Step>

        <Step index={4} title={tr("Price & level")}>
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[12px] text-white/70">
              <Wallet size={14} className="text-emerald-400/80" />{' '}{tr("Field price")}{' '}<span className="text-[9.5px] text-white/35">{tr("whole pitch")}</span>
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => changeFieldPrice(-50)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white"
                aria-label={tr("Cheaper field")}
              >
                <Minus size={13} />
              </button>
              <span className="w-16 text-center font-display text-sm font-bold text-white">
                {money(fieldPrice)}
              </span>
              <button
                onClick={() => changeFieldPrice(50)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                aria-label={tr("Pricier field")}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[12px] text-white/70">
              <Wallet size={14} className="text-emerald-400/80" />{' '}{tr("Per player")}{' '}<span className="text-[9.5px] text-white/35">{tr("split of the field")}</span>
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => changePrice(-5)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white"
                aria-label={tr("Cheaper")}
              >
                <Minus size={13} />
              </button>
              <span className="w-16 text-center font-display text-sm font-bold text-white">
                {money(price)}
              </span>
              <button
                onClick={() => changePrice(5)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                aria-label={tr("Pricier")}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
          <p className="mt-2 px-1 text-[9.5px] leading-relaxed text-white/35">
            {money(fieldPrice)} ÷ {maxPlayers}{' '}{tr("players ≈")}{' '}{money(splitShare(fieldPrice, maxPlayers))}{' '}{' '}{tr("each. Players pay their share of the pitch, not a separate fee.")}{' '}{perPlayerManual ? tr("Per-player price set manually.") : ''}
          </p>
          <div className="mt-2.5 flex gap-2">
            {SKILLS.map((option) => (
              <Pill key={option} active={skill === option} onClick={() => setSkill(option)}>
                {option}
              </Pill>
            ))}
          </div>
        </Step>

        <Step index={5} title={tr("Visibility")}>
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
              <p className="mt-2 text-[12px] font-semibold text-white">{tr("Public match")}</p>
              <p className="mt-0.5 text-[9.5px] leading-relaxed text-white/40">{' '}{tr("Listed on Explore for anyone nearby")}{' '}</p>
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
              <p className="mt-2 text-[12px] font-semibold text-white">{tr("Private lobby")}</p>
              <p className="mt-0.5 text-[9.5px] leading-relaxed text-white/40">{' '}{tr("Hidden — only people with your link")}{' '}</p>
            </button>
          </div>
        </Step>

        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-2">
            <Sparkles size={13} className="text-emerald-400" />
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">{' '}{tr("Match summary")}{' '}</p>
          </div>
          <p className="mt-2 font-display text-[15px] font-semibold text-white">
            {venue.trim() || tr("Your pitch")}
          </p>
          <p className="mt-0.5 text-[11px] text-white/45">
            {(neighborhood.trim() || 'Neighborhood') + ', ' + city}
            {location ? ` · ${formatCoords(location.lat, location.lng)}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="pitch">{format}</Badge>
            <Badge tone="neutral">{maxPlayers}{' '}{tr("max")}</Badge>
            <Badge tone="neutral">{duration}{' '}{tr("min")}</Badge>
            <Badge tone="neutral">{money(fieldPrice)}{' '}{tr("field")}</Badge>
            <Badge tone="neutral">{money(price)}{tr("/player")}</Badge>
            <Badge tone={visibility === 'public' ? tr("pitch") : 'amber'}>
              {visibility === 'public' ? tr("Public") : tr("Private link")}
            </Badge>
          </div>
          <p className="mt-3 text-[11px] text-white/55">
            {kickoff.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
            {' · '}
            {kickoff.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}{' '}{tr("kickoff")}{' '}</p>
        </div>

        {error && (
          <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {error}
          </p>
        )}

        <button
          onClick={publish}
          className="sticky bottom-3 w-full rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-4 text-[13px] font-bold text-[#04130d] shadow-[0_14px_30px_-12px_rgba(16,185,129,0.9)] active:scale-[0.99]"
        >{' '}{tr("Publish match & open lobby")}{' '}</button>
        <p className="pb-2 text-center text-[9.5px] text-white/30">{' '}{tr("You will be added as host and first player. Edit or cancel any time from the lobby.")}{' '}</p>
      </div>

      <Modal open={venueFormOpen} onClose={() => setVenueFormOpen(false)} title={tr("Add a venue")}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Venue name")}</span>
            <input
              value={venueForm.name}
              onChange={(event) => setVenueForm({ ...venueForm, name: event.target.value })}
              placeholder={tr("e.g. Maârif Sports Complex, Pitch 2")}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Neighborhood")}</span>
            <input
              value={venueForm.neighborhood}
              onChange={(event) => setVenueForm({ ...venueForm, neighborhood: event.target.value })}
              placeholder={tr("e.g. Maârif")}
              className={inputClass}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Price / hour (MAD)")}</span>
              <input
                type="number"
                min="0"
                value={venueForm.pricePerHour}
                onChange={(event) => setVenueForm({ ...venueForm, pricePerHour: event.target.value })}
                placeholder={tr("e.g. 300")}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Phone")}</span>
              <input
                type="tel"
                value={venueForm.phone}
                onChange={(event) => setVenueForm({ ...venueForm, phone: event.target.value })}
                placeholder="+212 6…"
                className={inputClass}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Opens")}</span>
              <select
                value={venueForm.openHour}
                onChange={(event) => setVenueForm({ ...venueForm, openHour: Number(event.target.value) })}
                className={inputClass}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Closes")}</span>
              <select
                value={venueForm.closeHour}
                onChange={(event) => setVenueForm({ ...venueForm, closeHour: Number(event.target.value) })}
                className={inputClass}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={saveVenue}
            disabled={venueSaving || !venueForm.name.trim()}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-[12px] font-bold text-[#04130d] disabled:opacity-40"
          >
            {venueSaving ? tr("Saving…") : tr("Save venue")}
          </button>
          <p className="text-[9px] leading-relaxed text-white/35">{' '}{tr("These details appear on the venue card in Explore, including the hourly price and booking hours.")}{' '}</p>
        </div>
      </Modal>

      <LocationMap
        open={mapOpen}
        value={location}
        onClose={() => setMapOpen(false)}
        onConfirm={chooseLocation}
      />
    </div>
  )
}
