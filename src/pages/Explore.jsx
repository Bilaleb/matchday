import { useMemo, useState } from 'react'
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  LayoutGrid,
  Map,
  MapPin,
  MessageSquare,
  Award,
  AlertTriangle,
  CloudOff,
  Plus,
  SlidersHorizontal,
  Search,
  Shield,
  UserPlus,
  MessageCircle,
  X,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { ForYou, LeaderboardCard, OpenSubs, VenueMarket } from '../components/FeaturePanels'
import { tr, useLanguage } from '../lib/i18n'
import { Wordmark } from '../components/Logo'
import { Avatar } from '../components/ui'
import { VerifiedBadge } from '../components/VerifiedBadge'
import { MatchCard } from '../components/MatchCard'
import { PitchMap } from '../components/PitchMap'
import { Badge, EmptyState, Modal, Pill, Segmented } from '../components/ui'
import { cities } from '../data/appData'
import { dayLabel, isTomorrow, isWeekend, timeLabel } from '../lib/utils'

const FORMATS = ['All', '5v5', '6v6', '7v7', '8v8', '9v9', '10v10', '11v11']
const DAYS = ['All', 'Today', 'Tomorrow', 'Weekend']
const SKILLS = ['All', 'Casual', 'Balanced', 'Competitive']

const NOTIF_ICONS = {
  clock: Clock,
  alert: AlertTriangle,
  chat: MessageSquare,
  award: Award,
}

export function Explore({ city, onCityChange, onOpenMatch, onCreate, onOpenChats, onOpenDm }) {
  const app = useApp()
  const { language, setLanguage, languages } = useLanguage()
  const [format, setFormat] = useState('All')
  const [day, setDay] = useState('All')
  const [skill, setSkill] = useState('All')
  const [view, setView] = useState('feed')
  const [cityOpen, setCityOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [neighborhoodQuery, setNeighborhoodQuery] = useState('')
  const [userSearchOpen, setUserSearchOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [userQuery, setUserQuery] = useState('')
  const [userTerm, setUserTerm] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [timeOfDay, setTimeOfDay] = useState('any')
  const [positionNeeded, setPositionNeeded] = useState('All')
  const [nearMe, setNearMe] = useState(false)
  const [userLocation, setUserLocation] = useState(null)
  const [maxDistance, setMaxDistance] = useState(10)

  const requestLocation = () =>
    new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null)
        return
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const location = { lat: pos.coords.latitude, lng: pos.coords.longitude }
          setUserLocation(location)
          resolve(location)
        },
        () => {
          setUserLocation(null)
          resolve(null)
        },
        { timeout: 8000 },
      )
    })

  const unreadNotifications = app.notifications.filter((n) => n.unread).length

  const cityMatches = useMemo(
    () =>
      app.matches
        .filter((m) => m.city === city && m.visibility === 'public' && new Date(m.kickoff).getTime() + 3600000 > Date.now())
        .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff)),
    [app.matches, city],
  )

  const matches = useMemo(() => {
    return cityMatches.filter((match) => {
      if (format !== 'All' && match.format !== format) return false
      if (skill !== 'All' && match.skill !== skill) return false
      if (day === 'Today' && dayLabel(match.kickoff) !== 'Today') return false
      if (day === 'Tomorrow' && !isTomorrow(match.kickoff)) return false
      if (day === 'Weekend' && !isWeekend(match.kickoff)) return false
      if (neighborhoodQuery && !String(match.neighborhood || '').toLowerCase().includes(neighborhoodQuery.toLowerCase())) return false
      if (maxPrice && match.price > Number(maxPrice)) return false
      if (timeOfDay !== 'any') {
        const hour = new Date(match.kickoff).getHours()
        const bucket = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night'
        if (bucket !== timeOfDay) return false
      }
      if (positionNeeded !== 'All') {
        const counts = (match.squad || []).reduce((acc, e) => {
          acc[e.role] = (acc[e.role] || 0) + 1
          return acc
        }, {})
        const needed = positionNeeded
        // a slot is open if fewer than typical; simple check: not all filled for that role
        const hasOpen = (match.maxPlayers - (match.squad?.length || 0)) > 0
        if (!hasOpen) return false
        // heuristic: position needed if role count below a quarter of squad
        if ((counts[needed] || 0) >= Math.ceil(match.maxPlayers / 4)) return false
      }
      if (nearMe && userLocation && match.lat != null && match.lng != null) {
        const R = 6371
        const dLat = ((match.lat - userLocation.lat) * Math.PI) / 180
        const dLng = ((match.lng - userLocation.lng) * Math.PI) / 180
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((userLocation.lat * Math.PI) / 180) *
            Math.cos((match.lat * Math.PI) / 180) *
            Math.sin(dLng / 2) ** 2
        const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
        if (km > maxDistance) return false
      }
      return true
    })
  }, [cityMatches, format, day, skill, neighborhoodQuery, maxPrice, timeOfDay, positionNeeded, nearMe, userLocation, maxDistance])

  const joinedIds = app.matches
    .filter((m) => m.squad.some((s) => s.playerId === app.me.id))
    .map((m) => m.id)
  const myMatches = useMemo(
    () =>
      app.matches
        .filter(
          (m) =>
            (m.hostId === app.me.id || m.squad.some((s) => s.playerId === app.me.id)) &&
            new Date(m.kickoff).getTime() + 3600000 > Date.now(),
        )
        .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff)),
    [app.matches, app.me.id],
  )
  const hostingCount = myMatches.filter((m) => m.hostId === app.me.id).length
  const openSpots = matches.reduce((sum, m) => sum + Math.max(0, m.maxPlayers - m.squad.length), 0)
  const filterCount = [format !== 'All', day !== 'All', skill !== 'All', neighborhoodQuery, maxPrice, timeOfDay !== 'any', positionNeeded !== 'All', nearMe].filter(Boolean).length

  const clearFilters = () => {
    setFormat('All')
    setDay('All')
    setSkill('All')
    setNeighborhoodQuery('')
    setMaxPrice('')
    setTimeOfDay('any')
    setPositionNeeded('All')
    setNearMe(false)
    setMaxDistance(10)
  }

  const handleJoin = (id) => {
    app.joinMatch(id)
    app.showToast('Spot added — confirm it in the lobby')
    onOpenMatch(id)
  }

  const openNotifications = () => {
    setNotifOpen(true)
    app.markNotificationsRead()
  }

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/85 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <Wordmark />
          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="h-10 rounded-full border border-white/10 bg-white/5 px-2 text-[11px] text-white/70"
              aria-label={tr("Language")}
            >
              {languages.map((code) => (
                <option key={code} value={code}>{code.toUpperCase()}</option>
              ))}
            </select>
            <button
              onClick={() => setUserSearchOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10"
              aria-label={tr("Find players")}
            >
              <Search size={16} />
            </button>
            <button
              onClick={() => setRulesOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10"
              aria-label={tr("Community rules")}
            >
              <Shield size={16} />
            </button>
            <button
              onClick={openNotifications}
              className="relative grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10"
              aria-label={tr("Notifications")}
            >
              <Bell size={16} />
              {unreadNotifications > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-[#1a1002] ring-2 ring-[#0B0F19]">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>

        <button
          onClick={() => setCityOpen(true)}
          className="mt-3 flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2 text-left"
        >
          <span className="flex min-w-0 items-center gap-2">
            <MapPin size={14} className="shrink-0 text-emerald-400" />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-white">{city}</span>
              <span className="block text-[10px] text-white/40">
                {cityMatches.length}{' '}{tr("pitch")}{cityMatches.length === 1 ? '' : 'es'}{' '}{tr("live near you")}{' '}</span>
            </span>
          </span>
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">{' '}{tr("Change")}{' '}<ChevronDown size={13} />
          </span>
        </button>
      </header>

      <div className="mb-4 flex items-end justify-between px-1">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-400/80">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
          </p>
          <h1 className="mt-1 font-display text-[22px] font-bold leading-tight tracking-tight text-white">{' '}{tr("Find your next game")}{' '}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFiltersOpen(true)}
            className="relative grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-emerald-300"
            aria-label={filterCount > 0 ? `Open filters, ${filterCount} active` : tr("Open filters")}
          >
            <SlidersHorizontal size={17} />
            {filterCount > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-emerald-400 px-1 text-[9px] font-bold text-[#04130d] ring-2 ring-[#0B0F19]">
                {filterCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setView(view === 'feed' ? 'map' : 'feed')}
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-emerald-300"
            aria-label={tr("Toggle map")}
          >
            {view === 'feed' ? <Map size={17} /> : <LayoutGrid size={17} />}
          </button>
        </div>
      </div>

      {myMatches.length > 0 && (
        <section className="mb-4">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{' '}{tr("Your matches")}{' '}</h2>
            <span className="text-[10px] text-emerald-400/80">
              {hostingCount > 0 ? `${hostingCount} hosting` : `${myMatches.length} joined`}
            </span>
          </div>
          <div className="space-y-2">
            {myMatches.map((match) => (
              <button
                key={match.id}
                onClick={() => onOpenMatch(match.id)}
                className="glass flex w-full items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.995]"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 font-display text-[10.5px] font-bold text-emerald-300">
                  {match.format}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white">{match.venue}</p>
                  <p className="mt-0.5 truncate text-[10px] text-white/45">
                    {dayLabel(match.kickoff)} {timeLabel(match.kickoff)} · {match.neighborhood}
                  </p>
                </div>
                <Badge tone={match.hostId === app.me.id ? tr("pitch") : 'neutral'}>
                  {match.hostId === app.me.id ? tr("Hosting") : tr("Joined")}
                </Badge>
              </button>
            ))}
          </div>
        </section>
      )}

      <OpenSubs onOpenMatch={onOpenMatch} />
      <ForYou onOpenMatch={onOpenMatch} />

      <div className="-mx-4 mb-4 space-y-2 overflow-x-auto px-4 no-scrollbar">
        <div className="flex gap-2">
          {FORMATS.map((option) => (
            <Pill key={option} active={format === option} onClick={() => setFormat(option)}>
              {option === 'All' ? tr('All formats') : option}
            </Pill>
          ))}
        </div>
        <div className="flex gap-2">
          {DAYS.map((option) => (
            <Pill key={option} active={day === option} onClick={() => setDay(option)}>
              {option === 'All' ? tr('Any day') : tr(option)}
            </Pill>
          ))}
        </div>
        <div className="flex gap-2">
          {SKILLS.map((option) => (
            <Pill key={option} active={skill === option} onClick={() => setSkill(option)}>
              {option === 'All' ? tr('All levels') : option}
            </Pill>
          ))}
        </div>
        <div className="flex gap-2">
          {['All', 'GK', 'DEF', 'MID', 'FWD'].map((option) => (
            <Pill key={option} active={positionNeeded === option} onClick={() => setPositionNeeded(option)}>
              {option === 'All' ? tr('Any position') : option}
            </Pill>
          ))}
        </div>
        <div className="flex gap-2">
          <Pill
            active={nearMe}
            onClick={async () => {
              if (nearMe) {
                setNearMe(false)
                return
              }
              const location = userLocation || (await requestLocation())
              if (!location) {
                app.showToast('Location unavailable — allow access to use Near me')
                return
              }
              setNearMe(true)
            }}
          >
            {nearMe ? tr('Near me') : tr('Use my location')}
          </Pill>
          {nearMe && (
            <select
              value={maxDistance}
              onChange={(e) => setMaxDistance(Number(e.target.value))}
              className="rounded-full border border-white/10 bg-white/5 px-2 text-[10px] text-white/70"
            >
              {[5, 10, 25, 50].map((d) => (
                <option key={d} value={d}>{d}{' '}{tr("km")}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="mb-4">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'feed', label: 'Match feed', icon: <LayoutGrid size={13} /> },
            { value: 'map', label: 'Pitch map', icon: <Map size={13} /> },
          ]}
        />
      </div>

      <div className="mb-3 flex items-center justify-between px-1">
        <p className="text-[11px] text-white/45">
          <span className="font-semibold text-white/80">{matches.length}{' '}{tr("matches")}</span>
          {filterCount > 0 ? ` · ${filterCount} filter${filterCount > 1 ? 's' : ''} on` : tr("near you")}
        </p>
        <div className="flex items-center gap-2">
          {filterCount > 0 && (
            <button onClick={clearFilters} className="text-[11px] font-semibold text-emerald-400">{' '}{tr("Reset")}{' '}</button>
          )}
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-white/50">
            {openSpots}{' '}{tr("spots open")}{' '}</span>
        </div>
      </div>

      {view === 'map' ? (
        matches.length ? (
          <PitchMap
            matches={matches}
            onOpen={onOpenMatch}
            onJoin={handleJoin}
            joinedIds={joinedIds}
            squadsFor={app.squadsFor}
          />
        ) : (
          <EmptyState
            icon={<MapPin size={20} />}
            title={tr("No pins on this map")}
            body="Nothing matches those filters in this city yet. Widen the day or format to see more pitches."
            action={
              <button
                onClick={clearFilters}
                className="mt-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300"
              >{' '}{tr("Clear filters")}{' '}</button>
            }
          />
        )
      ) : matches.length ? (
        <div className="space-y-3">
          {matches.map((match) => (
            <MatchCard
              key={match.id}
              match={match}
              squadsFor={app.squadsFor}
              joined={joinedIds.includes(match.id)}
              onOpen={onOpenMatch}
              onJoin={handleJoin}
              onJoinWaitlist={(id) => {
                app.joinWaitlist(id)
                app.showToast('Added to the waitlist')
              }}
            />
          ))}
          <button
            onClick={onCreate}
            className="glass flex w-full items-center justify-center gap-2 rounded-2xl border-dashed py-4 text-xs font-semibold text-white/55"
          >
            <Plus size={14} />{' '}{tr("Can't find your pitch? Create a match")}{' '}</button>
        </div>
      ) : cityMatches.length === 0 ? (
        <EmptyState
          icon={<CloudOff size={20} />}
          title={`No matches in ${city} yet`}
          body="Matchday is live in Casablanca first. Switch city, or post the first game and fill it from the locker room."
          action={
            <button
              onClick={() => {
                onCityChange('Casablanca')
                setCityOpen(false)
              }}
              className="mt-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300"
            >{' '}{tr("Back to Casablanca")}{' '}</button>
          }
        />
      ) : (
        <EmptyState
          icon={<MapPin size={20} />}
          title={tr("No matches fit those filters")}
          body="Try a different day, format or skill tier — new lobbies are posted every evening."
          action={
            <button
              onClick={clearFilters}
              className="mt-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300"
            >{' '}{tr("Clear filters")}{' '}</button>
          }
        />
      )}

      <VenueMarket />
      <LeaderboardCard />

      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title={tr("More filters")}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Neighborhood")}{' '}</span>
            <input
              value={neighborhoodQuery}
              onChange={(event) => setNeighborhoodQuery(event.target.value)}
              placeholder={tr("e.g. Maârif")}
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Max price per player (MAD)")}{' '}</span>
            <input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              placeholder={tr("Any")}
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
          </label>
          <div>
            <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Time of day")}{' '}</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                { value: 'any', label: 'Any' },
                { value: 'morning', label: 'Morning' },
                { value: 'afternoon', label: 'Afternoon' },
                { value: 'evening', label: 'Evening' },
                { value: 'night', label: 'Night' },
              ].map((option) => (
                <Pill
                  key={option.value}
                  active={timeOfDay === option.value}
                  onClick={() => setTimeOfDay(option.value)}
                >
                  {option.label}
                </Pill>
              ))}
            </div>
          </div>
          <button
            onClick={clearFilters}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-[11px] font-semibold text-white/60 transition hover:bg-white/[0.06]"
          >{' '}{tr("Clear all filters")}{' '}</button>
          <button
            onClick={() => setFiltersOpen(false)}
            className="w-full rounded-xl bg-emerald-500/25 py-2.5 text-[11px] font-bold text-emerald-300"
          >{' '}{tr("Show")}{' '}{matches.length}{' '}{tr("match")}{matches.length === 1 ? '' : 'es'}
          </button>
        </div>
      </Modal>

      <Modal open={cityOpen} onClose={() => setCityOpen(false)} title={tr("Choose your city")}>
        <p className="-mt-2 mb-3 text-[11px] text-white/45">{' '}{tr("Matchday shows pitches within your city. We are expanding every month.")}{' '}</p>
        <div className="space-y-1.5">
          {cities.map((option) => {
            const count = app.matches.filter(
              (m) => m.city === option && m.visibility === 'public',
            ).length
            const active = option === city
            return (
              <button
                key={option}
                onClick={() => {
                  onCityChange(option)
                  setCityOpen(false)
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left transition ${
                  active
                    ? 'border-emerald-400/30 bg-emerald-500/10'
                    : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06]'
                }`}
              >
                <span>
                  <span className="block text-[13px] font-semibold text-white">{option}</span>
                  <span className="block text-[10.5px] text-white/40">
                    {count > 0 ? `${count} live matches` : tr("No matches yet")}
                  </span>
                </span>
                {active && <Check size={16} className="text-emerald-400" />}
              </button>
            )
          })}
        </div>
      </Modal>

      <Modal open={notifOpen} onClose={() => setNotifOpen(false)} title={tr("Notifications")}>
        <div className="space-y-2">
          {app.notifications.map((notification) => {
            const Icon = NOTIF_ICONS[notification.icon] || Bell
            return (
              <div
                key={notification.id}
                className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300">
                  <Icon size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-white">{notification.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-white/45">{notification.body}</p>
                </div>
              </div>
            )
          })}
        </div>
        <button
          onClick={() => {
            setNotifOpen(false)
            onOpenChats()
          }}
          className="mt-4 w-full rounded-xl bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300"
        >{' '}{tr("Open chats")}{' '}</button>
        <div className="mt-2 flex justify-center">
          <Badge tone="pitch">{tr("All caught up")}</Badge>
        </div>
      </Modal>

      <Modal open={userSearchOpen} onClose={() => setUserSearchOpen(false)} title={tr("Find players")}>
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={userQuery}
              onChange={(event) => setUserQuery(event.target.value)}
              placeholder={tr("Search by name or username")}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
            <button
              onClick={() => setUserTerm(userQuery.trim())}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500 text-[#04130d]"
              aria-label={tr("Search users")}
            >
              <Search size={15} />
            </button>
          </div>

          {userTerm && (
            <div className="space-y-2">
              {app.players
                .filter(
                  (p) =>
                    p.id !== app.me.id &&
                    (p.name.toLowerCase().includes(userTerm.toLowerCase()) ||
                      (p.username || '').toLowerCase().includes(userTerm.toLowerCase())),
                )
                .map((player) => {
                  const isFriend = (app.friends || []).includes(player.id)
                  const pendingOut = (app.invites || []).some(
                    (i) => i.fromId === app.me.id && i.toId === player.id && i.status === 'pending',
                  )
                  return (
                    <div key={player.id} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5">
                      <div className="relative">
                        <Avatar player={player} size="sm" />
                        <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0B0F19] ${player.online ? 'bg-emerald-400' : 'bg-white/25'}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-white">
                          {player.name}
                          {player.verified && <VerifiedBadge size={13} className="ml-1" />}
                        </p>
                        <p className="text-[9.5px] text-white/40">
                          @{player.username} · {player.online ? tr("Online") : tr("Offline")}
                        </p>
                      </div>
                      {!isFriend && !pendingOut && (
                        <button
                          onClick={() => app.sendInvite(player.id)}
                          className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                          aria-label={tr("Send invite")}
                        >
                          <UserPlus size={14} />
                        </button>
                      )}
                      {pendingOut && <span className="text-[9px] font-semibold text-amber-300">{tr("Pending")}</span>}
                      <button
                        onClick={() => {
                          app.ensureDm(player.id)
                          setUserSearchOpen(false)
                          onOpenDm?.(player.id)
                        }}
                        className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/70"
                        aria-label={tr("Chat")}
                      >
                        <MessageCircle size={14} />
                      </button>
                      <button
                        onClick={() => app.blockPlayer(player.id)}
                        className="grid h-8 w-8 place-items-center rounded-lg bg-rose-500/10 text-rose-300"
                        aria-label={tr("Block")}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )
                })}
              {app.players.filter(
                (p) =>
                  p.id !== app.me.id &&
                  (p.name.toLowerCase().includes(userTerm.toLowerCase()) ||
                    (p.username || '').toLowerCase().includes(userTerm.toLowerCase())),
              ).length === 0 && <p className="py-2 text-center text-[11px] text-white/40">{tr("No players found")}</p>}
            </div>
          )}
        </div>
      </Modal>

      <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={tr("Community rules")}>
        <div className="space-y-2 text-[11.5px] leading-relaxed text-white/70">
          <p>{tr("• Show up on time or cancel early — late cancellations and no-shows lower your reliability score.")}</p>
          <p>{tr("• Be respectful in chat. Hosts can delete messages; abuse can be reported.")}</p>
          <p>{tr("• Pay your share of the pitch.")}</p>
          <p>{tr("• Report players who ghost, harass, or cheat.")}</p>
          <p>{tr("• Blocked players cannot see your profile or message you.")}</p>
        </div>
      </Modal>
    </div>
  )
}
