import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Crown,
  Lock,
  MapPin,
  Navigation,
  Pencil,
  Trash2,
  Send,
  Share2,
  Shield,
  Shirt,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { api } from '../lib/api'
import { Avatar, Badge, Modal, Pill, ProgressBar } from '../components/ui'
import { inviteUrl, shareInvite } from '../lib/share'
import { mapsLink } from '../lib/geo'
import { dayLabel, kickoffCountdown, money, timeLabel } from '../lib/utils'

const QUICK_STATUSES = ['On my way', 'Bringing bibs', '5 mins late']
const ROLES = ['GK', 'DEF', 'MID', 'FWD']
const ROLE_Y = { GK: 87, DEF: 68, MID: 46, FWD: 24 }

const splitShare = (total, players) =>
  players > 0 ? Math.max(0, Math.round(Number(total) / players)) : 0

const pad = (value) => String(value).padStart(2, '0')
const toDateInput = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}
const toTimeInput = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

// One goalkeeper per lineup; every other place is outfield.  This keeps a
// 12-player lobby at 1 GK + 5 DEF + 4 MID + 2 FWD instead of two keepers.
function slotPlan(maxPlayers) {
  const total = Math.max(1, Number(maxPlayers) || 1)
  const outfield = Math.max(0, total - 1)
  const def = Math.ceil(outfield * 0.4)
  const fwd = outfield >= 3 ? Math.max(1, Math.floor(outfield * 0.2)) : 0
  const mid = Math.max(0, outfield - def - fwd)
  return [
    { role: 'GK', count: 1 },
    { role: 'DEF', count: def },
    { role: 'MID', count: mid },
    { role: 'FWD', count: fwd },
  ]
}

function openRoles(entries, maxPlayers) {
  const counts = entries.reduce((acc, entry) => {
    acc[entry.role] = (acc[entry.role] || 0) + 1
    return acc
  }, {})
  return slotPlan(maxPlayers).flatMap(({ role, count }) =>
    Array.from({ length: Math.max(0, count - (counts[role] || 0)) }, () => role),
  )
}

function MiniPitch({ entries, maxPlayers, onSlotClick }) {
  const markers = []
  slotPlan(maxPlayers).forEach(({ role, count }) => {
    const filled = entries.filter((entry) => entry.role === role)
    const total = Math.max(count, filled.length)
    for (let index = 0; index < total; index += 1) {
      markers.push({
        role,
        entry: filled[index],
        x: ((index + 1) / (total + 1)) * 100,
        y: ROLE_Y[role],
      })
    }
  })

  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-emerald-300/20 pitch-grad">
      <div className="pointer-events-none absolute inset-3 rounded-lg border border-white/25" />
      <div className="pointer-events-none absolute left-1/2 top-3 h-[18%] w-[46%] -translate-x-1/2 rounded-b-md border border-t-0 border-white/20" />
      <div className="pointer-events-none absolute bottom-3 left-1/2 h-[18%] w-[46%] -translate-x-1/2 rounded-t-md border border-b-0 border-white/20" />
      <div className="pointer-events-none absolute left-3 right-3 top-1/2 h-px -translate-y-1/2 bg-white/25" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40" />

      <div className="absolute left-3 top-3 rounded-md bg-black/35 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-widest text-white/60 backdrop-blur">
        {maxPlayers} max
      </div>

      {markers.map((marker, index) =>
        marker.entry ? (
          <div
            key={marker.entry.playerId}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 anim-fade-in"
            style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
          >
            <div className="relative">
              <Avatar
                player={marker.entry.player}
                size="sm"
                ring={false}
                className="ring-2 ring-black/30"
              />
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#04130d] px-1 text-[6.5px] font-bold tracking-wider text-emerald-300">
                {marker.role}
              </span>
            </div>
            <p className="mt-1.5 max-w-[52px] truncate text-center text-[7.5px] font-medium text-white/85">
              {marker.entry.player.name.split(' ')[0]}
            </p>
          </div>
        ) : (
          <button
            key={`open-${marker.role}-${index}`}
            onClick={() => onSlotClick(marker.role)}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
            aria-label={`Join open ${marker.role} spot`}
          >
            <span className="grid h-9 w-9 place-items-center rounded-full border border-dashed border-white/55 bg-black/25 text-base font-light text-white/80 backdrop-blur-sm">
              +
            </span>
            <span className="mt-1 block text-center text-[7px] font-bold uppercase tracking-wider text-white/75">
              {marker.role}
            </span>
          </button>
        ),
      )}
    </div>
  )
}

function JerseyPoll({ match }) {
  const app = useApp()
  const { poll } = match
  const total = Math.max(1, poll.dark + poll.white)
  const darkPct = Math.round((poll.dark / total) * 100)
  const whitePct = 100 - darkPct

  return (
    <div className="glass rounded-2xl p-3.5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
          <Shirt size={13} className="text-emerald-400" /> Jersey colour poll
        </p>
        <span className="text-[9.5px] text-white/40">{poll.dark + poll.white} votes</span>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button
          onClick={() => app.votePoll(match.id, 'dark')}
          className={`rounded-xl border p-2.5 text-left transition ${
            poll.mine === 'dark'
              ? 'border-emerald-400/45 bg-emerald-500/15'
              : 'border-white/[0.08] bg-white/[0.03] hover:border-white/20'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
              <span className="h-4 w-4 rounded-full border border-white/30 bg-[#10151f]" />
              Dark shirts
            </span>
            {poll.mine === 'dark' && <Check size={12} className="text-emerald-400" />}
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/40">
            <div className="h-full rounded-full bg-slate-300/80" style={{ width: `${darkPct}%` }} />
          </div>
          <p className="mt-1 text-[9.5px] text-white/45">
            {poll.dark} votes · {darkPct}%
          </p>
        </button>
        <button
          onClick={() => app.votePoll(match.id, 'white')}
          className={`rounded-xl border p-2.5 text-left transition ${
            poll.mine === 'white'
              ? 'border-emerald-400/45 bg-emerald-500/15'
              : 'border-white/[0.08] bg-white/[0.03] hover:border-white/20'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
              <span className="h-4 w-4 rounded-full border border-white/60 bg-white/90" />
              White shirts
            </span>
            {poll.mine === 'white' && <Check size={12} className="text-emerald-400" />}
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/40">
            <div className="h-full rounded-full bg-white/85" style={{ width: `${whitePct}%` }} />
          </div>
          <p className="mt-1 text-[9.5px] text-white/45">
            {poll.white} votes · {whitePct}%
          </p>
        </button>
      </div>
    </div>
  )
}

export function Lobby({ matchId, initialTab = 'chat', onBack, onOpenDm }) {
  const app = useApp()
  const match = app.matches.find((m) => m.id === matchId)
  const [tab, setTab] = useState(initialTab)
  const [editOpen, setEditOpen] = useState(false)
  const [edit, setEdit] = useState(null)
  const [guestOpen, setGuestOpen] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestRole, setGuestRole] = useState('MID')
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [ratedPlayers, setRatedPlayers] = useState(() => new Set())
  const [venueOpen, setVenueOpen] = useState(false)
  const [venue, setVenue] = useState(null)
  const [draft, setDraft] = useState('')
  const chatEnd = useRef(null)

  useEffect(() => {
    if (!match?.venueId) return
    let cancelled = false
    api.getVenue(match.venueId).then((data) => {
      if (!cancelled) setVenue(data?.venue || null)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [match?.venueId])

  const joined = match?.squad.some((entry) => entry.playerId === app.me.id)
  const paid = app.paidMatchIds.includes(matchId)
  const entries = match ? app.squadsFor(match) : []
  const openSlots = match ? Math.max(0, match.maxPlayers - match.squad.length) : 0
  const host = match ? app.playerById(match.hostId) : null
  const guestUsed =
    app.guestSpotUsed ||
    Boolean(match?.squad.some((entry) => entry.addedBy === app.me.id && entry.guestName))
  const openRoleList = match ? openRoles(entries, match.maxPlayers) : []
  const roleCounts = entries.reduce((acc, entry) => {
    acc[entry.role] = (acc[entry.role] || 0) + 1
    return acc
  }, {})
  const rolesLeft = match
    ? slotPlan(match.maxPlayers)
        .filter(({ role, count }) => (roleCounts[role] || 0) < count)
        .map(({ role }) => role)
    : []

  useEffect(() => {
    if (match) app.markLobbyRead(match.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId])

  useEffect(() => {
    if (tab === 'chat' && chatEnd.current) {
      chatEnd.current.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }
  }, [tab, match?.messages.length])

  const invite = useMemo(() => (match ? inviteUrl(match.id) : ''), [match])

  if (!match) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-display text-lg font-semibold text-white">Lobby not found</p>
        <button onClick={onBack} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">
          Back to explore
        </button>
      </div>
    )
  }

  const handleShare = async () => {
    const result = await shareInvite(match)
    if (result.method === 'clipboard') app.showToast('Invite link copied to clipboard')
    else if (result.method === 'share') app.showToast('Invite shared')
    else if (result.method === 'cancelled') return
    else app.showToast('Could not share — link is on screen')
  }

  const handleJoin = (role) => {
    const nextRole = role || openRoleList[0] || app.me.position
    app.joinMatch(match.id, nextRole)
    setTab('chat')
    app.showToast(`Spot added as ${nextRole}`)
  }

  const handleSend = (text, quick = false) => {
    const value = (text || '').trim()
    if (!value) return
    app.sendLobbyMessage(match.id, value, quick)
    setDraft('')
  }

  const confirmSpot = () => {
    app.lockSpot(match.id)
    app.showToast('Spot locked — pay your share at the pitch')
  }

  const openEdit = () => {
    const kick = new Date(match.kickoff)
    setEdit({
      venue: match.venue,
      neighborhood: match.neighborhood,
      date: toDateInput(kick),
      time: toTimeInput(kick),
      duration: match.duration,
      fieldPrice: match.fieldPrice ?? 0,
      price: match.price,
      skill: match.skill,
    })
    setEditOpen(true)
  }

  const saveEdit = (event) => {
    event.preventDefault()
    if (!edit) return
    const kickoff = new Date(`${edit.date}T${edit.time || '20:00'}`)
    if (!edit.venue.trim() || !edit.neighborhood.trim() || Number.isNaN(kickoff.getTime())) {
      app.showToast('Add a venue, neighborhood and a valid kickoff')
      return
    }
    app.updateMatch(match.id, {
      venue: edit.venue.trim(),
      neighborhood: edit.neighborhood.trim(),
      kickoff: kickoff.toISOString(),
      duration: edit.duration,
      fieldPrice: edit.fieldPrice,
      price: edit.price,
      skill: edit.skill,
    })
    setEditOpen(false)
    app.showToast('Lobby updated')
  }

  const handleAddGuest = (event) => {
    event.preventDefault()
    const name = guestName.trim()
    if (name.length < 2) return
    const role = rolesLeft.includes(guestRole) ? guestRole : rolesLeft[0] || 'MID'
    app.addGuestSpot(match.id, name, role)
    setGuestOpen(false)
    setGuestName('')
    setGuestRole('MID')
    setTab('chat')
    app.showToast(`${name} starts at ${role} — free guest spot`)
  }

  const downloadCalendar = () => {
    const start = new Date(match.kickoff)
    const end = new Date(start.getTime() + (match.duration || 90) * 60000)
    const formatIcs = (date) => date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Matchday//EN',
      'BEGIN:VEVENT',
      `UID:${match.id}@matchday`,
      `DTSTAMP:${formatIcs(new Date())}`,
      `DTSTART:${formatIcs(start)}`,
      `DTEND:${formatIcs(end)}`,
      `SUMMARY:${match.venue} — ${match.format}`,
      `DESCRIPTION:${match.neighborhood}, ${match.city}`,
      `LOCATION:${match.venue}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${match.venue.replace(/[^a-z0-9]+/gi, '-')}.ics`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="pb-4">
      <header className="sticky top-0 z-30 -mx-4 mb-3 border-b border-white/[0.06] bg-[#0B0F19]/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onBack}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition active:bg-white/15"
            aria-label="Back"
          >
            <ArrowLeft size={17} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[15px] font-semibold leading-tight text-white">
              {match.venue}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-white/45">
              <MapPin size={10} /> {match.neighborhood}, {match.city}
            </p>
          </div>
          {match.hostId === app.me.id && (
            <button
              onClick={openEdit}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition active:bg-white/15"
              aria-label="Edit match"
            >
              <Pencil size={15} />
            </button>
          )}
          <button
            onClick={handleShare}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition active:bg-white/15"
            aria-label="Share invite"
          >
            <Share2 size={16} />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {[
            { icon: Calendar, label: dayLabel(match.kickoff) },
            { icon: Clock, label: timeLabel(match.kickoff) },
            { icon: Zap, label: `${match.duration} min` },
            { icon: Users, label: `${match.squad.length}/${match.maxPlayers}` },
          ].map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-1 py-1.5 text-center"
            >
              <Icon size={11} className="mx-auto text-emerald-400/80" />
              <p className="mt-1 truncate text-[9.5px] font-semibold text-white/75">{label}</p>
            </div>
          ))}
        </div>

        {match.lat != null && match.lng != null && (
          <a
            href={mapsLink(match.lat, match.lng)}
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 py-2 text-[10.5px] font-semibold text-emerald-200"
          >
            <Navigation size={11} /> Open the pitch location in Maps
          </a>
        )}
        {match.venueId && (
          <button
            onClick={() => setVenueOpen(true)}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 py-2 text-[10.5px] font-semibold text-emerald-200"
          >
            Venue details & amenities
          </button>
        )}
        <button
          onClick={downloadCalendar}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[10.5px] font-semibold text-white/70"
        >
          <Calendar size={11} /> Add match to calendar
        </button>
        {joined && match.hostId !== app.me.id && (
          <button
            onClick={() => {
              app.leaveMatch(match.id)
              onBack()
            }}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/25 bg-rose-500/10 py-2 text-[10.5px] font-semibold text-rose-200"
          >
            Leave match
          </button>
        )}
      </header>

      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={match.skill === 'Competitive' ? 'rose' : match.skill === 'Balanced' ? 'sky' : 'neutral'}>
            {match.skill}
          </Badge>
          <Badge tone="neutral">{match.format}</Badge>
          <Badge tone="pitch">{money(match.price)}/player</Badge>
          {match.fieldPrice > 0 && <Badge tone="neutral">{money(match.fieldPrice)} field</Badge>}
        </div>
        <span className="whitespace-nowrap text-[10px] font-semibold text-emerald-300/90">
          {kickoffCountdown(match.kickoff)}
        </span>
      </div>

      {!joined ? (
        <div className="glass anim-fade-in rounded-2xl px-6 py-10 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-300">
            <Lock size={20} />
          </div>
          <p className="mt-3 font-display text-sm font-semibold text-white">Lobby chat is for the squad</p>
          <p className="mx-auto mt-1 max-w-[240px] text-[11px] leading-relaxed text-white/45">
            Join the match to see tactics, shirt colours and last-minute updates from confirmed players.
          </p>
          <button
            onClick={() => handleJoin()}
            className="mt-4 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#04130d]"
          >
            Take a spot
          </button>
        </div>
      ) : (
        <div className="anim-fade-in space-y-3">
          <JerseyPoll match={match} />

          <div className="glass rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <Users size={13} className="text-emerald-400" /> Auto-balance teams
              </p>
              <button
                onClick={() => {
                  // Balance by position first, then by reliability, so each side
                  // keeps a goalkeeper and a fair mix of outfield roles.
                  const byRole = entries.reduce((acc, entry) => {
                    const role = entry.role || 'MID'
                    if (!acc[role]) acc[role] = []
                    acc[role].push(entry)
                    return acc
                  }, {})
                  const teamA = []
                  const teamB = []
                  let scoreA = 0
                  let scoreB = 0
                  for (const role of ['GK', 'DEF', 'MID', 'FWD']) {
                    const group = (byRole[role] || []).sort(
                      (a, b) => (b.player?.reliability || 50) - (a.player?.reliability || 50),
                    )
                    group.forEach((entry, index) => {
                      const weight = entry.player?.reliability || 50
                      // Alternate within a role, but steer toward the weaker side.
                      if (index % 2 === 0 && scoreA <= scoreB + weight) {
                        teamA.push(entry)
                        scoreA += weight
                      } else if (index % 2 !== 0 && scoreB < scoreA + weight) {
                        teamB.push(entry)
                        scoreB += weight
                      } else if (scoreA <= scoreB) {
                        teamA.push(entry)
                        scoreA += weight
                      } else {
                        teamB.push(entry)
                        scoreB += weight
                      }
                    })
                  }
                  const namesA = teamA.map((e) => e.player?.name?.split(' ')[0] || 'Player').join(', ')
                  const namesB = teamB.map((e) => e.player?.name?.split(' ')[0] || 'Player').join(', ')
                  app.sendLobbyMessage(
                    match.id,
                    `Auto-balanced teams — Dark: ${namesA || '—'} | White: ${namesB || '—'}`,
                    true,
                  )
                  app.showToast('Teams balanced and posted to chat')
                }}
                className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] font-bold text-emerald-300"
              >
                Balance
              </button>
            </div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-white/40">
              Splits the squad into two sides by position and reliability, then posts the result to chat.
            </p>
          </div>

          {match.hostId === app.me.id && (
            <div className="glass rounded-2xl p-3.5">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
                Mark no-shows
              </p>
              <div className="space-y-1.5">
                {entries
                  .filter((entry) => entry.playerId !== app.me.id)
                  .map((entry) => (
                    <div key={entry.playerId} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-white/75">{entry.player.name}</span>
                      <button
                        onClick={() => app.markNoShow(match.id, entry.playerId)}
                        className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 text-[9.5px] font-semibold text-rose-200"
                      >
                        No-show
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {joined && (
            <div className="glass rounded-2xl p-3.5">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
                Attendance verification
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => app.confirmAttendance(match.id)}
                  className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] font-bold text-emerald-300"
                >
                  Confirm I attended
                </button>
                <button
                  onClick={() => {
                    const reason = window.prompt('Why are you disputing?')
                    if (reason !== null) app.disputeAttendance(match.id, reason)
                  }}
                  className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-[10px] font-bold text-amber-200"
                >
                  Dispute no-show
                </button>
              </div>
              {match.hostId === app.me.id && (
                <div className="mt-2.5 space-y-1.5">
                  {entries
                    .filter((entry) => entry.playerId !== app.me.id)
                    .map((entry) => (
                      <div key={entry.playerId} className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] text-white/75">{entry.player.name}</span>
                        <button
                          onClick={() => app.hostCheckIn(match.id, entry.playerId)}
                          className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 text-[9.5px] font-semibold text-sky-200"
                        >
                          Check in
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {joined && (
            <div className="glass rounded-2xl p-3.5">
              <button
                onClick={() => setFeedbackOpen((value) => !value)}
                className="flex w-full items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em] text-white/40"
              >
                <span>Rate teammates</span>
                <span>{feedbackOpen ? 'Hide' : 'Show'}</span>
              </button>
              {feedbackOpen && (
                <div className="mt-2.5 space-y-2.5">
                  {entries
                    .filter((entry) => entry.playerId !== app.me.id)
                    .map((entry) => (
                      <div key={entry.playerId} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
                        <p className="text-[11px] font-semibold text-white">{entry.player.name}</p>
                        <div className="mt-2 flex gap-1.5">
                          {[1, 2, 3, 4, 5].map((rating) => (
                            <button
                              key={rating}
                              disabled={ratedPlayers.has(entry.playerId)}
                              onClick={() => {
                                app.submitFeedback(match.id, entry.playerId, rating, '', {
                                  attendance: rating,
                                  skill: rating,
                                  position: rating,
                                })
                                setRatedPlayers((current) => new Set(current).add(entry.playerId))
                                app.showToast(`Rated ${entry.player.name.split(' ')[0]}`)
                              }}
                              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-[10px] font-bold text-white/70 disabled:opacity-35"
                            >
                              {rating}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3 pb-2">
            {match.messages.map((message) => {
              if (message.system) {
                return (
                  <div key={message.id} className="flex justify-center">
                    <span className="rounded-full border border-emerald-400/15 bg-emerald-500/[0.08] px-3 py-1 text-[9.5px] font-medium text-emerald-200/80">
                      {message.text}
                    </span>
                  </div>
                )
              }
              const author = app.playerById(message.authorId)
              const mine = message.authorId === app.me.id
              return (
                <div key={message.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  <Avatar player={author} size="xs" />
                  <div className={`max-w-[76%] ${mine ? 'items-end text-right' : ''}`}>
                    <div className={`flex items-baseline gap-1.5 ${mine ? 'justify-end' : ''}`}>
                      <span className="text-[10px] font-semibold text-white/75">
                        {mine ? 'You' : author?.name.split(' ')[0]}
                      </span>
                      <span className="text-[8.5px] text-white/30">{message.t}</span>
                    </div>
                    <div
                      className={`mt-1 inline-block rounded-2xl px-3 py-2 text-left text-[11.5px] leading-relaxed ${
                        mine
                          ? 'rounded-tr-sm bg-emerald-500/20 text-emerald-50'
                          : 'rounded-tl-sm border border-white/[0.07] bg-white/[0.055] text-white/85'
                      }`}
                    >
                      {message.quick && <Shirt size={10} className="mr-1 inline text-emerald-400" />}
                      {message.text}
                    </div>
                    {match.hostId === app.me.id && !message.system && (
                      <button
                        onClick={() => app.deleteLobbyMessage(match.id, message.id)}
                        className="mt-1 text-[9px] text-rose-300/70 hover:text-rose-300"
                      >
                        delete
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
            <div ref={chatEnd} />
          </div>

          <div className="sticky bottom-0 -mx-1 rounded-2xl border border-white/10 bg-[#0B0F19]/95 p-2 backdrop-blur-xl">
            <div className="-mx-0.5 mb-2 flex gap-1.5 overflow-x-auto px-0.5 no-scrollbar">
              {QUICK_STATUSES.map((status) => (
                <button
                  key={status}
                  onClick={() => handleSend(status, true)}
                  className="shrink-0 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200"
                >
                  {status}
                </button>
              ))}
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                handleSend(draft)
              }}
              className="flex items-center gap-2"
            >
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Message the squad..."
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
              />
              <button
                type="submit"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500 text-[#04130d] disabled:opacity-40"
                disabled={!draft.trim()}
                aria-label="Send message"
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        </div>
      )}

      <Modal open={venueOpen} onClose={() => setVenueOpen(false)} title={venue?.name || 'Venue'}>
        {venue ? (
          <div className="space-y-3">
            <p className="text-[11px] text-white/60">{venue.neighborhood}, {venue.city}</p>
            {venue.amenities?.length > 0 && (
              <div>
                <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-white/40">Amenities</p>
                <div className="flex flex-wrap gap-1.5">
                  {venue.amenities.map((a) => (
                    <span key={a} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-white/70">{a}</span>
                  ))}
                </div>
              </div>
            )}
            {venue.availability && (
              <p className="text-[11px] text-white/60">Availability: {venue.availability}</p>
            )}
            {venue.lat != null && venue.lng != null && (
              <a href={mapsLink(venue.lat, venue.lng)} target="_blank" rel="noreferrer" className="block text-[11px] font-semibold text-emerald-400">Open in Maps</a>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-white/40">Loading…</p>
        )}
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit this lobby"
        footer={
          <div className="space-y-2">
            <button
              type="submit"
              form="edit-match-form"
              className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-[13px] font-bold text-[#04130d]"
            >
              Save changes
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('Delete this match and its lobby? This cannot be undone.')) return
                try {
                  await app.deleteMatch(match.id)
                  setEditOpen(false)
                  app.showToast('Match deleted')
                  onBack?.()
                } catch (failure) {
                  app.showToast(failure?.message || 'Could not delete the match')
                }
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 py-3 text-[12px] font-bold text-rose-200"
            >
              <Trash2 size={14} /> Delete match
            </button>
          </div>
        }
      >
        {edit && (
          <form id="edit-match-form" onSubmit={saveEdit} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                Pitch / venue
              </span>
              <input
                value={edit.venue}
                onChange={(event) => setEdit({ ...edit, venue: event.target.value })}
                maxLength={120}
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white focus:border-emerald-400/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                Neighborhood
              </span>
              <input
                value={edit.neighborhood}
                onChange={(event) => setEdit({ ...edit, neighborhood: event.target.value })}
                maxLength={120}
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white focus:border-emerald-400/40 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                  Day
                </span>
                <input
                  type="date"
                  value={edit.date}
                  onChange={(event) => setEdit({ ...edit, date: event.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12px] text-white [color-scheme:dark] focus:border-emerald-400/40 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                  Kickoff
                </span>
                <input
                  type="time"
                  value={edit.time}
                  onChange={(event) => setEdit({ ...edit, time: event.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12px] text-white [color-scheme:dark] focus:border-emerald-400/40 focus:outline-none"
                />
              </label>
            </div>
            <div>
              <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                Duration
              </span>
              <div className="flex gap-1.5">
                {[60, 90].map((option) => (
                  <Pill
                    key={option}
                    active={edit.duration === option}
                    onClick={() => setEdit({ ...edit, duration: option })}
                  >
                    {option} min
                  </Pill>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                  Field price · MAD
                </span>
                <input
                  type="number"
                  min="0"
                  value={edit.fieldPrice}
                  onChange={(event) => {
                    const fieldPrice = Number(event.target.value)
                    setEdit({
                      ...edit,
                      fieldPrice,
                      price: splitShare(fieldPrice, match.maxPlayers),
                    })
                  }}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white focus:border-emerald-400/40 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                  Per player · MAD
                </span>
                <input
                  type="number"
                  min="0"
                  value={edit.price}
                  onChange={(event) => setEdit({ ...edit, price: Number(event.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white focus:border-emerald-400/40 focus:outline-none"
                />
              </label>
            </div>
            <div>
              <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                Level
              </span>
              <div className="flex gap-1.5">
                {['Casual', 'Balanced', 'Competitive'].map((option) => (
                  <Pill
                    key={option}
                    active={edit.skill === option}
                    onClick={() => setEdit({ ...edit, skill: option })}
                  >
                    {option}
                  </Pill>
                ))}
              </div>
            </div>
            <p className="text-[9.5px] leading-relaxed text-white/35">
              Players already in the squad stay in the lobby. They see the update in chat.
            </p>
          </form>
        )}
      </Modal>

      <Modal
        open={guestOpen}
        onClose={() => setGuestOpen(false)}
        title="Add a friend without the app"
        footer={
          <button
            type="submit"
            form="guest-spot-form"
            disabled={guestName.trim().length < 2}
            className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-[13px] font-bold text-[#04130d] disabled:opacity-50"
          >
            Save the spot for free
          </button>
        }
      >
        <form id="guest-spot-form" onSubmit={handleAddGuest} className="space-y-3">
          <div className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.08] p-3">
            <Wallet size={14} className="mt-0.5 shrink-0 text-emerald-300" />
            <p className="text-[10.5px] leading-relaxed text-white/60">
              Your guest gets a place in the lineup without paying and without an account.
              It is free, and every player gets one guest spot in total.
            </p>
          </div>
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Friend&apos;s name
            </span>
            <input
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
              maxLength={40}
              autoFocus
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
              placeholder="e.g. Youssef"
            />
          </label>
          <div>
            <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
              Position in the starting lineup
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map((role) => {
                const taken = !rolesLeft.includes(role)
                return (
                  <Pill
                    key={role}
                    active={guestRole === role}
                    disabled={taken}
                    onClick={() => setGuestRole(role)}
                  >
                    {role}
                    {taken ? ' taken' : ''}
                  </Pill>
                )
              })}
            </div>
            <p className="mt-1.5 text-[9.5px] text-white/35">
              One goalkeeper per lineup — every other place is outfield.
            </p>
          </div>
        </form>
      </Modal>

    </div>
  )
}
