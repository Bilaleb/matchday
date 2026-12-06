import { useMemo, useState } from 'react'
import {
  BadgeCheck,
  CalendarClock,
  Check,
  CircleDollarSign,
  Clock,
  Megaphone,
  ShieldAlert,
  Swords,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { tr, useLanguage } from '../lib/i18n'
import { Badge, Modal, Pill, SectionTitle } from './ui'

const fmtKickoff = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

const card = 'glass rounded-2xl p-3.5'

function firstName(player) {
  return player?.name?.split(' ')[0] || 'Player'
}

/* --------------------------------------------------------- offline queue chip */

export function PendingSyncChip() {
  const app = useApp()
  const { t } = useLanguage()
  if (!app.pendingOps && app.syncStatus === 'online') return null
  const label =
    app.pendingOps > 0
      ? `${app.pendingOps} change${app.pendingOps === 1 ? '' : 's'} waiting to sync`
      : app.syncStatus === 'syncing'
        ? 'Syncing your changes…'
        : 'Offline — changes are saved on this device'
  return (
    <div
      role="status"
      aria-live="polite"
      className="relative z-20 mx-4 mt-2 flex items-center justify-between gap-2 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-1.5 text-[10.5px] font-semibold text-sky-200"
    >
      <span>{label}</span>
      {app.pendingOps > 0 && (
        <button
          onClick={() => app.syncNow?.()}
          className="rounded-md bg-sky-400/20 px-2 py-1 text-[9.5px] font-bold text-sky-100"
        >{' '}{tr("Retry")}{' '}</button>
      )}
    </div>
  )
}

/* --------------------------------------------------------------- for you feed */

export function ForYou({ onOpenMatch }) {
  const app = useApp()
  const { t } = useLanguage()
  const picks = useMemo(
    () =>
      (app.recommendations || [])
        .map((rec) => ({ ...rec, match: app.matches.find((m) => m.id === rec.matchId) }))
        .filter((rec) => rec.match)
        .slice(0, 5),
    [app.recommendations, app.matches],
  )
  if (!picks.length) return null
  return (
    <section className="mb-4">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{tr('For you')}</h2>
        <span className="text-[10px] text-emerald-400/80">{tr('Matched to your profile')}</span>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
        {picks.map(({ match, reason }) => (
          <button
            key={match.id}
            onClick={() => onOpenMatch?.(match.id)}
            className="w-[190px] shrink-0 rounded-2xl border border-emerald-400/20 bg-[linear-gradient(160deg,rgba(16,185,129,0.14),rgba(11,15,25,0.9))] p-3 text-left"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                {reason}
              </span>
              <span className="text-[9px] text-white/40">{match.format}</span>
            </div>
            <p className="mt-2 truncate text-[12px] font-semibold text-white">{match.venue}</p>
            <p className="mt-0.5 truncate text-[9.5px] text-white/45">
              {fmtKickoff(match.kickoff)} · {match.neighborhood}
            </p>
            <p className="mt-1.5 text-[9.5px] font-semibold text-emerald-300/90">
              {Math.max(0, match.maxPlayers - match.squad.length)}{' '}{tr("spots left")}{' '}</p>
          </button>
        ))}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ open sub requests */

export function OpenSubs({ onOpenMatch }) {
  const app = useApp()
  const { t } = useLanguage()
  const open = (app.subRequests || []).filter(
    (sub) => sub.status === 'open' && sub.createdBy !== app.me.id,
  )
  if (!open.length) return null
  return (
    <section className="mb-4 space-y-2">
      {open.map((sub) => {
        const match = app.matches.find((m) => m.id === sub.matchId)
        if (!match) return null
        const joined = match.squad.some((entry) => entry.playerId === app.me.id)
        if (joined) return null
        return (
          <div
            key={sub.id}
            className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-400/20 text-amber-200">
              <Megaphone size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-semibold text-amber-100">
                {match.venue}{' '}{tr("needs")}{' '}{sub.position || tr("a player")}
              </p>
              <p className="truncate text-[9.5px] text-amber-100/60">
                {fmtKickoff(match.kickoff)} · {sub.note || tr("First to claim plays")}
              </p>
            </div>
            <button
              onClick={async () => {
                try {
                  await app.claimSub(sub.id)
                  app.showToast('Spot claimed — you are in')
                  onOpenMatch?.(match.id)
                } catch (error) {
                  app.showToast(error.message || 'Could not claim the spot')
                }
              }}
              className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[10px] font-bold text-[#1a1002]"
            >{' '}{tr("Claim")}{' '}</button>
          </div>
        )
      })}
    </section>
  )
}

/* ----------------------------------------------------------------- leaderboard */

export function LeaderboardCard() {
  const app = useApp()
  const { t } = useLanguage()
  const board = app.leaderboard || []
  if (!board.length) return null
  return (
    <section className="mt-5">
      <SectionTitle action={<span className="text-[10px] text-white/35">{tr("Last 120 days")}</span>}>
        {tr('Season leaderboard')}
      </SectionTitle>
      <div className={card}>
        <div className="space-y-1.5">
          {board.slice(0, 6).map((row, index) => (
            <div key={row.id} className="flex items-center gap-2.5">
              <span
                className={`grid h-6 w-6 place-items-center rounded-lg text-[10px] font-bold ${
                  index === 0
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-white/[0.06] text-white/50'
                }`}
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-white">
                {row.name}
                {row.id === app.me.id && <span className="ml-1 text-[9px] text-emerald-300">{tr("you")}</span>}
              </span>
              <span className="text-[10px] text-white/45">{row.position || '—'}</span>
              <span className="w-10 text-right text-[11px] font-bold text-emerald-300">{row.goals}G</span>
              <span className="w-10 text-right text-[11px] font-bold text-white/70">{row.assists}A</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[9px] text-white/30">{' '}{tr("Built from confirmed results. Goals, assists and clean sheets only count once both sides confirm.")}{' '}</p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------- venue market */

export function VenueMarket() {
  const app = useApp()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [venueId, setVenueId] = useState('')
  const [date, setDate] = useState('')
  const [start, setStart] = useState('19:00')
  const [end, setEnd] = useState('20:30')
  const [saving, setSaving] = useState(false)
  const venues = app.venues || []
  const mine = (app.venueBookings || []).filter(
    (booking) => booking.bookedBy === app.me.id && booking.status !== 'cancelled',
  )
  const incoming = (app.venueBookings || []).filter((booking) => {
    const venue = venues.find((v) => v.id === booking.venueId)
    return venue?.ownerId === app.me.id && booking.bookedBy !== app.me.id && booking.status === 'requested'
  })
  if (!venues.length && !mine.length) return null

  const submit = async () => {
    if (!venueId || !date) {
      app.showToast('Pick a pitch and a date')
      return
    }
    setSaving(true)
    try {
      await app.requestVenueBooking(venueId, { date, start, end })
      app.showToast('Pitch request sent')
      setOpen(false)
      setDate('')
    } catch (error) {
      app.showToast(error.message || 'Could not request that slot')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-5">
      <SectionTitle action={<span className="text-[10px] text-white/35">{venues.length}{' '}{tr("venues")}</span>}>
        {tr('Pitches for hire')}
      </SectionTitle>
      <div className={card}>
        <div className="space-y-2">
          {venues.slice(0, 5).map((venue) => {
            const booked = venue.bookings?.filter((b) => b.status === 'confirmed') || []
            return (
              <div key={venue.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-white">{venue.name}</p>
                    <p className="truncate text-[9.5px] text-white/40">
                      {venue.neighborhood || venue.city} · {String(venue.openHour).padStart(2, '0')}:00–
                      {String(venue.closeHour).padStart(2, '0')}:00
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300">
                    {venue.pricePerHour ? `${venue.pricePerHour} MAD/h` : tr("Ask price")}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[9px] text-white/35">
                    {booked.length ? `${booked.length} confirmed slot${booked.length === 1 ? '' : 's'}` : tr("No bookings yet")}
                  </span>
                  <button
                    onClick={() => {
                      setVenueId(venue.id)
                      setOpen(true)
                    }}
                    className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[9.5px] font-bold text-emerald-300"
                  >{' '}{tr("Request slot")}{' '}</button>
                </div>
              </div>
            )
          })}
        </div>

        {mine.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-white/35">{tr("Your requests")}</p>
            {mine.map((booking) => (
              <div key={booking.id} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate text-[10.5px] text-white/70">
                  {booking.venueName} · {booking.date} {booking.start}–{booking.end}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[8.5px] font-bold ${
                    booking.status === 'confirmed'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : booking.status === 'declined'
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {booking.status}
                </span>
                {booking.status === 'requested' && (
                  <button
                    onClick={() => app.decideVenueBooking(booking.id, 'cancelled')}
                    aria-label={tr("Cancel request")}
                    className="text-white/35"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {incoming.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300/80">{' '}{tr("Requests for your venues")}{' '}</p>
            {incoming.map((booking) => (
              <div key={booking.id} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate text-[10.5px] text-white/70">
                  {app.playerById(booking.bookedBy)?.name || tr("Player")} · {booking.date} {booking.start}–{booking.end}
                </span>
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => app.decideVenueBooking(booking.id, 'confirmed')}
                    aria-label={tr("Confirm booking")}
                    className="grid h-6 w-6 place-items-center rounded-md bg-emerald-500/20 text-emerald-300"
                  >
                    <Check size={11} />
                  </button>
                  <button
                    onClick={() => app.decideVenueBooking(booking.id, 'declined')}
                    aria-label={tr("Decline booking")}
                    className="grid h-6 w-6 place-items-center rounded-md bg-rose-500/15 text-rose-300"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={tr("Request a pitch")}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Venue")}</span>
            <select
              value={venueId}
              onChange={(event) => setVenueId(event.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[12px] text-white"
            >
              <option value="">{tr("Pick a venue")}</option>
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("Date")}</span>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-[11px] text-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">{tr("From")}</span>
              <input
                type="time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-[11px] text-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider text-white/35">To</span>
              <input
                type="time"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-[11px] text-white"
              />
            </label>
          </div>
          <button
            onClick={submit}
            disabled={saving}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-[12px] font-bold text-[#04130d] disabled:opacity-40"
          >
            {saving ? tr("Sending…") : tr("Send request to the venue")}
          </button>
        </div>
      </Modal>
    </section>
  )
}

/* ---------------------------------------------------------------- team balancing */

export function TeamsBalance({ match }) {
  const app = useApp()
  const { t } = useLanguage()
  const balance = app.balances?.[match.id]
  const players = app.squadsFor(match)
  if (players.length < 4) return null
  const nameFor = (ids) =>
    ids.map((id) => firstName(app.playerById(id))).filter(Boolean) || []
  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
          <Swords size={13} className="text-emerald-400" /> {tr('Skill-balanced teams')}
        </p>
        <button
          onClick={async () => {
            try {
              await app.balanceTeams(match.id)
              app.showToast('Teams split by skill and position')
            } catch (error) {
              app.showToast(error.message || 'Could not balance teams')
            }
          }}
          className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] font-bold text-emerald-300"
        >
          {balance ? tr("Re-balance") : tr("Balance")}
        </button>
      </div>
      {balance ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[
            { label: 'Dark', side: balance.dark, tone: 'text-white' },
            { label: 'White', side: balance.white, tone: 'text-white/80' },
          ].map(({ label, side, tone }) => (
            <div key={label} className="rounded-xl border border-white/[0.07] bg-black/20 p-2">
              <p className={`text-[9px] font-bold uppercase tracking-wider ${tone}`}>
                {label} · {side.rating}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/55">
                {nameFor(side.playerIds).join(', ') || tr("Empty")}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 text-[9.5px] leading-relaxed text-white/40">{' '}{tr("Splits the confirmed squad into two fair sides using skill ratings, keeping a keeper on each side.")}{' '}</p>
      )}
    </div>
  )
}

/* ------------------------------------------------------- sub requests + results */

export function MatchOps({ match }) {
  const app = useApp()
  const { t } = useLanguage()
  const isHost = match.hostId === app.me.id
  const isMember = match.squad.some((entry) => entry.playerId === app.me.id)
  const openSub = (app.subRequests || []).find(
    (sub) => sub.matchId === match.id && sub.status === 'open',
  )
  const result = app.results?.[match.id]
  const [position, setPosition] = useState('MID')
  const [note, setNote] = useState('')
  const [resultOpen, setResultOpen] = useState(false)
  const [homeScore, setHomeScore] = useState(result?.homeScore ?? 0)
  const [awayScore, setAwayScore] = useState(result?.awayScore ?? 0)
  const [stats, setStats] = useState(() =>
    Object.fromEntries(
      match.squad
        .filter((entry) => !entry.guestName)
        .map((entry, index) => [
          entry.playerId,
          { team: index % 2 === 0 ? 'home' : 'white', goals: 0, assists: 0, cleanSheet: false },
        ]),
    ),
  )
  if (!isMember && !isHost) return null

  const showResult = result && (result.confirmed || result.submittedBy === app.me.id || isHost)

  if (!isHost && !result) return null

  return (
    <>
      {isHost && (
        <div className={card}>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
            <Megaphone size={13} className="text-emerald-400" /> {tr('Last-minute sub')}
          </p>
          {openSub ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 p-2">
              <p className="min-w-0 text-[10.5px] text-amber-100">{' '}{tr("Looking for")}{' '}{openSub.position || tr("a player")}
                {openSub.note ? ` · ${openSub.note}` : ''}
              </p>
              <button
                onClick={() => app.cancelSub(openSub.id)}
                className="shrink-0 rounded-md bg-white/10 px-2 py-1 text-[9px] font-bold text-white/70"
              >{' '}{tr("Cancel")}{' '}</button>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="flex gap-1.5">
                {['GK', 'DEF', 'MID', 'FWD'].map((role) => (
                  <Pill key={role} active={position === role} onClick={() => setPosition(role)}>
                    {role}
                  </Pill>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={tr("Optional note (e.g. 7pm, bring bibs)")}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10.5px] text-white placeholder:text-white/30"
                />
                <button
                  onClick={async () => {
                    try {
                      await app.requestSub(match.id, position, note)
                      setNote('')
                      app.showToast('Nearby players were notified')
                    } catch (error) {
                      app.showToast(error.message || 'Could not ask for a sub')
                    }
                  }}
                  className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[10px] font-bold text-[#1a1002]"
                >{' '}{tr("Ask")}{' '}</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className={card}>
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
            <Trophy size={13} className="text-emerald-400" /> {tr('Result & stats')}
          </p>
          <button
            onClick={() => setResultOpen(true)}
            className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300"
          >
            {result ? tr("Edit result") : tr("Submit result")}
          </button>
        </div>
        {showResult ? (
          <div className="mt-2 rounded-xl border border-white/[0.07] bg-black/20 p-2.5">
            <div className="flex items-center justify-between">
              <p className="font-display text-[18px] font-bold text-white">
                {result.homeScore}<span className="mx-1 text-white/30">–</span>{result.awayScore}
              </p>
              <Badge tone={result.confirmed ? tr("pitch") : 'amber'}>
                {result.confirmed ? tr("Confirmed") : tr("Awaiting confirm")}
              </Badge>
            </div>
            {!result.confirmed && result.submittedBy !== app.me.id && (
              <button
                onClick={async () => {
                  try {
                    await app.confirmResult(match.id)
                    app.showToast('Result confirmed — stats and history updated')
                  } catch (error) {
                    app.showToast(error.message || 'Could not confirm the result')
                  }
                }}
                className="mt-2 w-full rounded-lg bg-emerald-500 py-1.5 text-[10.5px] font-bold text-[#04130d]"
              >{' '}{tr("Confirm this score")}{' '}</button>
            )}
            {!result.confirmed && result.submittedBy === app.me.id && (
              <p className="mt-1.5 text-[9.5px] text-white/40">{' '}{tr("Waiting for another player to confirm before stats are counted.")}{' '}</p>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-[9.5px] leading-relaxed text-white/40">{' '}{tr("Submit the final score and individual goals/assists. Another player confirms it before the leaderboard updates.")}{' '}</p>
        )}
      </div>

      <Modal open={resultOpen} onClose={() => setResultOpen(false)} title={tr("Submit the result")}>
        <div className="space-y-3">
          <div className="flex items-end justify-center gap-3">
            <label className="text-center">
              <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-white/40">{tr("Dark")}</span>
              <input
                type="number"
                min="0"
                max="99"
                value={homeScore}
                onChange={(event) => setHomeScore(Number(event.target.value))}
                className="w-16 rounded-xl border border-white/10 bg-white/5 py-2 text-center text-[18px] font-bold text-white"
              />
            </label>
            <span className="pb-2 text-white/30">–</span>
            <label className="text-center">
              <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-white/40">{tr("White")}</span>
              <input
                type="number"
                min="0"
                max="99"
                value={awayScore}
                onChange={(event) => setAwayScore(Number(event.target.value))}
                className="w-16 rounded-xl border border-white/10 bg-white/5 py-2 text-center text-[18px] font-bold text-white"
              />
            </label>
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {match.squad
              .filter((entry) => !entry.guestName)
              .map((entry) => {
                const player = app.playerById(entry.playerId)
                const row = stats[entry.playerId] || { team: 'home', goals: 0, assists: 0, cleanSheet: false }
                return (
                  <div key={entry.playerId} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
                    <span className="min-w-0 flex-1 truncate text-[10.5px] text-white/75">
                      {firstName(player)}
                    </span>
                    <button
                      onClick={() =>
                        setStats((current) => ({
                          ...current,
                          [entry.playerId]: { ...row, team: row.team === 'home' ? 'white' : 'home' },
                        }))
                      }
                      className={`w-12 rounded-md px-1 py-0.5 text-[8.5px] font-bold ${
                        row.team === 'home'
                          ? 'bg-white/15 text-white'
                          : 'bg-white/[0.07] text-white/50'
                      }`}
                    >
                      {row.team === 'home' ? tr("Dark") : tr("White")}
                    </button>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      aria-label={tr("Goals")}
                      value={row.goals}
                      onChange={(event) =>
                        setStats((current) => ({
                          ...current,
                          [entry.playerId]: { ...row, goals: Number(event.target.value) || 0 },
                        }))
                      }
                      className="w-10 rounded-md border border-white/10 bg-white/5 text-center text-[10px] text-white"
                    />
                    <input
                      type="number"
                      min="0"
                      max="20"
                      aria-label={tr("Assists")}
                      value={row.assists}
                      onChange={(event) =>
                        setStats((current) => ({
                          ...current,
                          [entry.playerId]: { ...row, assists: Number(event.target.value) || 0 },
                        }))
                      }
                      className="w-10 rounded-md border border-white/10 bg-white/5 text-center text-[10px] text-white"
                    />
                    <button
                      onClick={() =>
                        setStats((current) => ({
                          ...current,
                          [entry.playerId]: { ...row, cleanSheet: !row.cleanSheet },
                        }))
                      }
                      className={`rounded-md px-1.5 py-0.5 text-[8px] font-bold ${
                        row.cleanSheet
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/[0.06] text-white/35'
                      }`}
                    >
                      CS
                    </button>
                  </div>
                )
              })}
          </div>
          <p className="text-[9px] text-white/35">{tr("Goals · Assists · CS (clean sheet) for each player.")}</p>
          <button
            onClick={async () => {
              try {
                await app.submitResult(match.id, {
                  homeScore,
                  awayScore,
                  stats: Object.entries(stats).map(([playerId, entry]) => ({ playerId, ...entry })),
                })
                setResultOpen(false)
                app.showToast('Result submitted — waiting for a second confirmation')
              } catch (error) {
                app.showToast(error.message || 'Could not submit the result')
              }
            }}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-[12px] font-bold text-[#04130d]"
          >{' '}{tr("Submit for confirmation")}{' '}</button>
        </div>
      </Modal>
    </>
  )
}

/* ------------------------------------------------------- squad availability polls */

export function TeamAvailability({ team }) {
  const app = useApp()
  const { t } = useLanguage()
  const polls = (app.availability || []).filter((poll) => poll.teamId === team.id)
  const poll = polls[0]
  const isOwner = team.ownerId === app.me.id
  const canSchedule = poll && poll.createdBy === app.me.id && poll.counts?.in >= 2

  return (
    <div className="mt-2 rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-white/40">
          <CalendarClock size={11} className="text-emerald-400/80" />{' '}{tr("Availability")}{' '}</p>
        {!poll && isOwner && (
          <button
            onClick={async () => {
              try {
                await app.createAvailability(team.id)
                app.showToast('Availability poll opened')
              } catch (error) {
                app.showToast(error.message || 'Could not open the poll')
              }
            }}
            className="rounded-md bg-emerald-500/15 px-2 py-1 text-[9px] font-bold text-emerald-300"
          >{' '}{tr("Open poll")}{' '}</button>
        )}
      </div>
      {poll ? (
        <>
          <p className="mt-1 text-[9.5px] text-white/40">{tr("Week of")}{' '}{poll.weekStart}</p>
          <div className="mt-1.5 flex items-center gap-1.5">
            {[
              { value: 'in', label: `In (${poll.counts?.in || 0})` },
              { value: 'maybe', label: `Maybe (${poll.counts?.maybe || 0})` },
              { value: 'out', label: `Out (${poll.counts?.out || 0})` },
            ].map((option) => (
              <Pill
                key={option.value}
                active={poll.mine === option.value}
                onClick={() => app.voteAvailability(poll.id, option.value)}
              >
                {option.label}
              </Pill>
            ))}
          </div>
          {canSchedule && (
            <button
              onClick={async () => {
                try {
                  const data = await app.createMatchFromPoll(poll.id, {})
                  app.showToast('Weekly match created — players added from the poll')
                  if (data?.matchId) app.refresh?.()
                } catch (error) {
                  app.showToast(error.message || 'Could not schedule the match')
                }
              }}
              className="mt-2 w-full rounded-lg bg-emerald-500/20 py-1.5 text-[9.5px] font-bold text-emerald-300"
            >{' '}{tr("Create the weekly match")}{' '}</button>
          )}
        </>
      ) : (
        <p className="mt-1 text-[9.5px] text-white/35">
          {isOwner ? tr("Ask the squad who is in this week.") : tr("The owner has not opened a poll yet.")}
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------- referrals */

export function ReferralCard() {
  const app = useApp()
  const { t } = useLanguage()
  const referral = app.referral
  if (!referral?.code) return null
  const link = `${window.location.origin}/?ref=${encodeURIComponent(referral.code)}`
  return (
    <section className="mt-5">
      <SectionTitle action={<span className="text-[10px] text-white/35">{referral.credits}{' '}{tr("credit")}{referral.credits === 1 ? '' : 's'}</span>}>
        {tr('Invite friends')}
      </SectionTitle>
      <div className={card}>
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <UserPlus size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-semibold text-white">{tr("Your code:")}{' '}{referral.code}</p>
            <p className="text-[9.5px] text-white/40">
              {referral.invited.length > 0
                ? `${referral.invited.length} player${referral.invited.length === 1 ? '' : 's'} joined with it`
                : tr("Share it — you earn a credit when a friend joins")}
            </p>
          </div>
          <button
            onClick={async () => {
              try {
                if (navigator.share) await navigator.share({ title: 'Matchday', url: link })
                else await navigator.clipboard.writeText(link)
                app.showToast('Referral link ready to share')
              } catch {
                app.showToast('Could not share the link')
              }
            }}
            className="shrink-0 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[9.5px] font-bold text-emerald-300"
          >{' '}{tr("Share")}{' '}</button>
        </div>
        <p className="mt-2 truncate rounded-lg bg-black/30 px-2 py-1.5 text-[9px] text-white/40">{link}</p>
      </div>
    </section>
  )
}

/* ----------------------------------------------------- notification preferences */

const PREF_ROWS = [
  { key: 'reminders', label: 'Match reminders', note: 'The day before and three hours before kickoff' },
  { key: 'invites', label: 'Invites & subs', note: 'Friend invites, sub requests and pitch answers' },
  { key: 'results', label: 'Results & ratings', note: 'Score confirmations and rate-your-match prompts' },
  { key: 'chat', label: 'Chat messages', note: 'Lobby and channel messages' },
  { key: 'digest', label: 'Weekly email digest', note: 'Upcoming matches near you, once a day' },
]

export function NotificationPrefsCard() {
  const app = useApp()
  const { t } = useLanguage()
  const prefs = app.notificationPrefs || {}
  const [saving, setSaving] = useState(false)

  const update = async (patch) => {
    setSaving(true)
    try {
      await app.saveNotificationPrefs({ ...prefs, ...patch })
      app.showToast('Notification preferences saved')
    } catch (error) {
      app.showToast(error.message || 'Could not save preferences')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-5">
      <SectionTitle>{tr('Notifications')}</SectionTitle>
      <div className={card}>
        <div className="space-y-2.5">
          {PREF_ROWS.map((row) => (
            <div key={row.key} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold text-white">{tr(row.label)}</p>
                <p className="text-[9px] text-white/35">{tr(row.note)}</p>
              </div>
              <button
                role="switch"
                aria-checked={Boolean(prefs[row.key])}
                aria-label={tr(row.label)}
                disabled={saving}
                onClick={() => update({ [row.key]: !prefs[row.key] })}
                className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                  prefs[row.key] ? 'bg-emerald-500' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                    prefs[row.key] ? 'left-[18px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 border-t border-white/[0.06] pt-2.5">
          <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-white/35">{' '}{tr("Quiet hours (no push)")}{' '}</p>
          <div className="flex items-center gap-2">
            <select
              value={prefs.quietStart ?? ''}
              onChange={(event) =>
                update({ quietStart: event.target.value === '' ? null : Number(event.target.value) })
              }
              className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10.5px] text-white"
            >
              <option value="">{tr("Off")}</option>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {String(hour).padStart(2, '0')}:00
                </option>
              ))}
            </select>
            <span className="text-[9px] text-white/35">{tr("to")}</span>
            <select
              value={prefs.quietEnd ?? ''}
              onChange={(event) =>
                update({ quietEnd: event.target.value === '' ? null : Number(event.target.value) })
              }
              className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10.5px] text-white"
            >
              <option value="">{tr("Off")}</option>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {String(hour).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-white/30">{' '}{tr("In-app notifications are always kept. Quiet hours only mute push notifications.")}{' '}</p>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------- moderation */

export function AdminConsole() {
  const app = useApp()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState(7)
  if (!app.isAdmin) return null
  const moderation = app.moderation || { reports: [], appeals: [], actions: [] }
  const openReports = moderation.reports.filter((report) => report.status !== 'resolved')
  const openAppeals = moderation.appeals.filter((appeal) => appeal.status === 'open')

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-between rounded-2xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-3"
      >
        <span className="flex items-center gap-2 text-[11.5px] font-semibold text-rose-200">
          <ShieldAlert size={14} />{' '}{tr("Moderation")}{' '}</span>
        <span className="text-[10px] font-semibold text-rose-200/70">
          {openReports.length}{' '}{tr("report")}{openReports.length === 1 ? '' : 's'} · {openAppeals.length}{' '}{tr("appeal")}{' '}{openAppeals.length === 1 ? '' : 's'}
        </span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={tr("Moderation")}>
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[9.5px] font-bold uppercase tracking-wider text-white/40">{tr("Open reports")}</p>
              <label className="flex items-center gap-1 text-[9px] text-white/40">{' '}{tr("Restrict for")}{' '}<select
                  value={days}
                  onChange={(event) => setDays(Number(event.target.value))}
                  className="rounded-md border border-white/10 bg-white/5 px-1 py-0.5 text-[9px] text-white"
                >
                  {[1, 3, 7, 30].map((value) => (
                    <option key={value} value={value}>
                      {value}d
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {openReports.length === 0 && <p className="text-[10.5px] text-white/35">{tr("Nothing waiting.")}</p>}
            {openReports.map((report) => (
              <div key={report.id} className="mb-1.5 rounded-xl border border-white/[0.07] bg-black/20 p-2.5">
                <p className="text-[11px] font-semibold text-white">
                  {report.target} <span className="text-[9px] font-normal text-white/40">{tr("reported by")}{' '}{report.reporter}</span>
                </p>
                <p className="mt-0.5 text-[10px] text-white/50">{report.reason || tr("No reason given")}</p>
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    onClick={() => app.resolveReport(report.id, { action: 'dismiss' })}
                    className="rounded-md bg-white/[0.07] px-2 py-1 text-[9px] font-bold text-white/60"
                  >{' '}{tr("Dismiss")}{' '}</button>
                  <button
                    onClick={() => app.resolveReport(report.id, { action: 'warn' })}
                    className="rounded-md bg-amber-500/15 px-2 py-1 text-[9px] font-bold text-amber-200"
                  >{' '}{tr("Warn")}{' '}</button>
                  <button
                    onClick={() => app.resolveReport(report.id, { action: 'restrict', days })}
                    className="rounded-md bg-rose-500/15 px-2 py-1 text-[9px] font-bold text-rose-200"
                  >{' '}{tr("Restrict")}{' '}{days}d
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-1.5 text-[9.5px] font-bold uppercase tracking-wider text-white/40">{tr("Appeals")}</p>
            {openAppeals.length === 0 && <p className="text-[10.5px] text-white/35">{tr("No open appeals.")}</p>}
            {openAppeals.map((appeal) => (
              <div key={appeal.id} className="mb-1.5 rounded-xl border border-white/[0.07] bg-black/20 p-2.5">
                <p className="text-[11px] font-semibold text-white">{appeal.player}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-white/55">{appeal.text}</p>
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    onClick={() => app.resolveAppeal(appeal.id, true)}
                    className="rounded-md bg-emerald-500/15 px-2 py-1 text-[9px] font-bold text-emerald-300"
                  >{' '}{tr("Grant")}{' '}</button>
                  <button
                    onClick={() => app.resolveAppeal(appeal.id, false)}
                    className="rounded-md bg-white/[0.07] px-2 py-1 text-[9px] font-bold text-white/60"
                  >{' '}{tr("Deny")}{' '}</button>
                </div>
              </div>
            ))}
          </div>

          {moderation.actions?.length > 0 && (
            <div>
              <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-white/40">{tr("Recent actions")}</p>
              {moderation.actions.slice(0, 6).map((action) => (
                <p key={action.id} className="py-0.5 text-[9.5px] text-white/45">
                  {action.player} · {action.action}
                  {action.until ? ` until ${new Date(action.until).toLocaleDateString('en-GB')}` : ''}
                </p>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}

export function AppealCard() {
  const app = useApp()
  const { t } = useLanguage()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  if (!app.restrictedUntil) return null
  return (
    <section className="mt-5">
      <SectionTitle>{tr("Account restricted")}</SectionTitle>
      <div className="rounded-2xl border border-rose-400/25 bg-rose-500/10 p-3.5">
        <p className="text-[10.5px] leading-relaxed text-rose-100/80">{' '}{tr("You can still browse, but posting and joining are paused until")}{' '}
          {new Date(app.restrictedUntil).toLocaleString('en-GB')}{tr(". Send one appeal if you think this is wrong.")}{' '}</p>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          placeholder={tr("Explain what happened…")}
          className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-2.5 py-2 text-[11px] text-white placeholder:text-white/30"
        />
        <button
          disabled={sending || text.trim().length < 10}
          onClick={async () => {
            setSending(true)
            try {
              await app.submitAppeal(text.trim())
              setText('')
              app.showToast('Appeal sent to the moderators')
            } catch (error) {
              app.showToast(error.message || 'Could not send the appeal')
            } finally {
              setSending(false)
            }
          }}
          className="mt-2 w-full rounded-xl bg-rose-400/20 py-2 text-[11px] font-bold text-rose-100 disabled:opacity-40"
        >{' '}{tr("Send appeal")}{' '}</button>
      </div>
    </section>
  )
}
