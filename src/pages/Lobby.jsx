import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  CreditCard,
  Crown,
  Lock,
  MapPin,
  Navigation,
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
import { Avatar, Badge, Modal, Pill, ProgressBar } from '../components/ui'
import { inviteUrl, shareInvite } from '../lib/share'
import { mapsLink } from '../lib/geo'
import { dayLabel, kickoffCountdown, money, timeLabel } from '../lib/utils'

const QUICK_STATUSES = ['On my way', 'Bringing bibs', '5 mins late']
const ROLES = ['GK', 'DEF', 'MID', 'FWD']
const ROLE_Y = { GK: 87, DEF: 68, MID: 46, FWD: 24 }

function MiniPitch({ entries, openSlots, maxPlayers, onSlotClick }) {
  const rows = ROLES.map((role) => ({
    role,
    players: entries.filter((entry) => entry.role === role),
  }))

  const markers = []
  let remaining = Math.min(openSlots, 6)
  while (remaining > 0) {
    const lightest = [...rows].sort((a, b) => a.players.length - b.players.length)[0]
    lightest.players = [...lightest.players, { open: true, role: lightest.role }]
    remaining -= 1
  }

  rows.forEach((row) => {
    row.players.forEach((entry, index) => {
      markers.push({
        ...entry,
        x: ((index + 1) / (row.players.length + 1)) * 100,
        y: ROLE_Y[row.role],
      })
    })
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
        marker.open ? (
          <button
            key={`open-${index}`}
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
        ) : (
          <div
            key={marker.playerId}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 anim-fade-in"
            style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
          >
            <div className="relative">
              <Avatar player={marker.player} size="sm" ring={false} className="ring-2 ring-black/30" />
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#04130d] px-1 text-[6.5px] font-bold tracking-wider text-emerald-300">
                {marker.role}
              </span>
            </div>
            <p className="mt-1.5 max-w-[52px] truncate text-center text-[7.5px] font-medium text-white/85">
              {marker.player.name.split(' ')[0]}
            </p>
          </div>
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

export function Lobby({ matchId, initialTab = 'lineup', onBack, onOpenDm }) {
  const app = useApp()
  const match = app.matches.find((m) => m.id === matchId)
  const [tab, setTab] = useState(initialTab)
  const [payOpen, setPayOpen] = useState(false)
  const [guestOpen, setGuestOpen] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestRole, setGuestRole] = useState('MID')
  const [draft, setDraft] = useState('')
  const [paying, setPaying] = useState(false)
  const [card, setCard] = useState({ number: '4242 4242 4242 4242', expiry: '08/29', cvc: '123' })
  const chatEnd = useRef(null)

  const joined = match?.squad.some((entry) => entry.playerId === app.me.id)
  const paid = app.paidMatchIds.includes(matchId)
  const entries = match ? app.squadsFor(match) : []
  const openSlots = match ? Math.max(0, match.maxPlayers - match.squad.length) : 0
  const host = match ? app.playerById(match.hostId) : null
  const guestUsed =
    app.guestSpotUsed ||
    Boolean(match?.squad.some((entry) => entry.addedBy === app.me.id && entry.guestName))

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
    app.joinMatch(match.id, role)
    setTab('lineup')
    app.showToast(`Spot added as ${role || app.me.position}`)
    setTimeout(() => setPayOpen(true), 250)
  }

  const handleSend = (text, quick = false) => {
    const value = (text || '').trim()
    if (!value) return
    app.sendLobbyMessage(match.id, value, quick)
    setDraft('')
  }

  const handlePay = () => {
    setPaying(true)
    setTimeout(() => {
      app.lockSpot(match.id)
      setPaying(false)
      setPayOpen(false)
      app.showToast(`${money(match.price)} paid — your spot is locked`)
    }, 900)
  }

  const handleAddGuest = (event) => {
    event.preventDefault()
    const name = guestName.trim()
    if (name.length < 2) return
    app.addGuestSpot(match.id, name, guestRole)
    setGuestOpen(false)
    setGuestName('')
    setGuestRole('MID')
    setTab('lineup')
    app.showToast(`${name} added — free guest spot`)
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

      <div className="mb-4 flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
        {[
          { id: 'lineup', label: 'Lineup', icon: Users },
          { id: 'chat', label: 'Lobby Chat', icon: Sparkles, badge: match.unread },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === item.id ? 'bg-white/10 text-white' : 'text-white/45'
            }`}
          >
            <item.icon size={13} />
            {item.label}
            {item.id === 'chat' && item.badge > 0 && tab !== 'chat' && (
              <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-[#1a1002]">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'lineup' ? (
        <div className="anim-fade-in space-y-4">
          <MiniPitch
            entries={entries}
            openSlots={openSlots}
            maxPlayers={match.maxPlayers}
            onSlotClick={handleJoin}
          />

          <div className="glass rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Squad</p>
              <p className="text-[11px] font-semibold text-white">
                {match.squad.length}/{match.maxPlayers} confirmed
              </p>
            </div>
            <div className="mt-2">
              <ProgressBar value={match.squad.length} max={match.maxPlayers} />
            </div>
            {match.urgent?.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {match.urgent.map((tag) => (
                  <Badge key={tag} tone="amber">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            {entries.map((entry) => (
              <div
                key={entry.playerId}
                className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5"
              >
                <Avatar player={entry.player} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[12.5px] font-semibold text-white">
                    {entry.playerId === app.me.id ? 'You' : entry.player.name}
                    {match.hostId === entry.playerId && (
                      <Crown size={11} className="shrink-0 text-amber-400" />
                    )}
                    {entry.guest && <Badge tone="amber">Guest</Badge>}
                  </p>
                  <p className="text-[10px] text-white/45">
                    {entry.role} · {entry.guest ? 'no account needed' : `${entry.player.foot} foot`}
                  </p>
                </div>
                <span className="flex items-center gap-1 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-1 text-[9.5px] font-bold text-emerald-300">
                  <Shield size={9} /> {entry.guest ? 'Free' : `${entry.player.reliability}%`}
                </span>
              </div>
            ))}

            {Array.from({ length: Math.min(openSlots, 3) }).map((_, index) => (
              <button
                key={`slot-${index}`}
                onClick={() => handleJoin()}
                className="flex w-full items-center gap-3 rounded-xl border border-dashed border-white/15 bg-white/[0.015] p-2.5 text-left transition hover:border-emerald-400/40 hover:bg-emerald-500/[0.06]"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full border border-dashed border-white/30 text-white/50">
                  +
                </span>
                <span className="flex-1">
                  <span className="block text-[12.5px] font-semibold text-white/75">Open spot</span>
                  <span className="block text-[10px] text-white/40">
                    Any position · {money(match.price)} per player
                  </span>
                </span>
                <ChevronRight size={14} className="text-white/35" />
              </button>
            ))}
            {openSlots > 3 && (
              <p className="pt-1 text-center text-[10px] text-white/35">
                +{openSlots - 3} more open spots
              </p>
            )}

            {joined && openSlots > 0 && (
              <button
                onClick={() => setGuestOpen(true)}
                disabled={guestUsed}
                className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                  guestUsed
                    ? 'border-white/[0.06] bg-white/[0.02] opacity-60'
                    : 'border-emerald-400/30 bg-emerald-500/[0.08] hover:bg-emerald-500/[0.14]'
                }`}
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-emerald-400/30 bg-emerald-500/10 text-emerald-300">
                  <UserPlus size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-emerald-100">
                    {guestUsed ? 'Free guest spot used' : 'Add a friend without the app'}
                  </span>
                  <span className="block text-[10px] text-white/45">
                    {guestUsed
                      ? 'Each player gets one free guest spot'
                      : 'No payment · pick their place — one free guest per player'}
                  </span>
                </span>
                {!guestUsed && <ChevronRight size={14} className="shrink-0 text-emerald-300/60" />}
              </button>
            )}
          </div>

          <div className="glass rounded-2xl p-3.5">
            <div className="flex items-center gap-2.5">
              <Avatar player={host} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-white">{host?.name}</p>
                <p className="text-[10px] text-white/45">Host · {host?.reliability}% reliability</p>
              </div>
              <button
                onClick={() => onOpenDm(host.id)}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-semibold text-white/75"
              >
                Message
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={handleShare}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] py-3 text-xs font-semibold text-white/85 transition active:scale-[0.99]"
            >
              <Share2 size={15} className="text-emerald-400" /> Share Invite Link
            </button>

            {!joined ? (
              <button
                onClick={() => handleJoin()}
                className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-[13px] font-bold text-[#04130d] shadow-[0_10px_24px_-10px_rgba(16,185,129,0.9)]"
              >
                Join this match · {money(match.price)}
              </button>
            ) : paid ? (
              <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 py-3.5 text-[12px] font-bold text-emerald-300">
                <Lock size={14} /> Spot confirmed & locked
              </div>
            ) : (
              <button
                onClick={() => setPayOpen(true)}
                className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-[13px] font-bold text-[#04130d] shadow-[0_10px_24px_-10px_rgba(16,185,129,0.9)]"
              >
                Confirm & Lock Spot · {money(match.price)}
              </button>
            )}
            <p className="px-1 text-center text-[9.5px] leading-relaxed text-white/30">
              Free cancellation up to 4h before kickoff. Invite code: <span className="text-white/50">{match.id.toUpperCase()}</span>
            </p>
          </div>
        </div>
      ) : !joined ? (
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

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Confirm & lock your spot"
        footer={
          <div className="space-y-2">
            <button
              onClick={handlePay}
              disabled={paying}
              className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3.5 text-[13px] font-bold text-[#04130d] disabled:opacity-60"
            >
              {paying ? 'Authorising…' : `Pay ${money(match.price)} & lock spot`}
            </button>
            <p className="text-center text-[9.5px] text-white/30">
              Demo checkout — no real card is charged.
            </p>
          </div>
        }
      >
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-white/50">Match</span>
            <span className="font-semibold text-white">{match.venue}</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-white/50">Kickoff</span>
            <span className="font-semibold text-white">
              {dayLabel(match.kickoff)} {timeLabel(match.kickoff)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-white/50">Your spot</span>
            <span className="font-semibold text-white">
              {match.squad.find((s) => s.playerId === app.me.id)?.role || app.me.position} · {match.format}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-white/50">Field price</span>
            <span className="font-semibold text-white">
              {match.fieldPrice > 0 ? money(match.fieldPrice) : '—'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-white/50">Your share · {match.maxPlayers} players</span>
            <span className="font-semibold text-white">{money(match.price)}</span>
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5">
            <span className="text-[11px] font-semibold text-white/70">You pay</span>
            <span className="font-display text-lg font-bold text-emerald-300">{money(match.price)}</span>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-white/40">
            Card number
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
            <CreditCard size={15} className="text-emerald-400" />
            <input
              value={card.number}
              onChange={(event) => setCard({ ...card, number: event.target.value })}
              className="w-full bg-transparent text-[12px] tracking-wider text-white focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={card.expiry}
              onChange={(event) => setCard({ ...card, expiry: event.target.value })}
              className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12px] text-white focus:border-emerald-400/40 focus:outline-none"
              aria-label="Expiry"
            />
            <input
              value={card.cvc}
              onChange={(event) => setCard({ ...card, cvc: event.target.value })}
              className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12px] text-white focus:border-emerald-400/40 focus:outline-none"
              aria-label="CVC"
            />
          </div>
        </div>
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
              Their position
            </span>
            <div className="flex gap-1.5">
              {ROLES.map((role) => (
                <Pill key={role} active={guestRole === role} onClick={() => setGuestRole(role)}>
                  {role}
                </Pill>
              ))}
            </div>
          </div>
        </form>
      </Modal>

    </div>
  )
}
