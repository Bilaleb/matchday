import { MapPin, Clock, Users, Zap, ChevronRight, Check } from 'lucide-react'
import { Badge, ProgressBar, Avatar } from './ui'
import { dayLabel, money, timeLabel } from '../lib/utils'
import { tr } from '../lib/i18n'

export function MatchCard({ match, squadsFor, onOpen, onJoin, onJoinWaitlist, joined, compact = false }) {
  const filled = match.squad.length
  const spots = match.maxPlayers - filled
  const host = squadsFor(match)[0]?.player
  const urgent = match.urgent || []

  if (compact) {
    return (
      <button
        onClick={() => onOpen(match.id)}
        className="glass w-full rounded-2xl p-3.5 text-left transition active:scale-[0.99]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-semibold text-white">{match.venue}</p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-white/50">
              <MapPin size={11} /> {match.neighborhood} · {dayLabel(match.kickoff)} {timeLabel(match.kickoff)}
            </p>
          </div>
          <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-300">
            {money(match.price)}
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <ProgressBar value={filled} max={match.maxPlayers} />
          <span className="shrink-0 text-[10px] font-semibold text-white/60">
            {filled}/{match.maxPlayers}
          </span>
        </div>
      </button>
    )
  }

  return (
    <article className="glass card-sheen group relative overflow-hidden rounded-2xl p-4 anim-fade-up">
      <div className="flex items-start justify-between gap-3">
        <button onClick={() => onOpen(match.id)} className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2">
            <Badge tone={match.skill === 'Competitive' ? 'rose' : match.skill === 'Balanced' ? 'sky' : 'neutral'}>
              {match.skill}
            </Badge>
            <Badge tone="neutral">{match.format}</Badge>
            {match.visibility === 'private' && <Badge tone="amber">{tr("Private")}</Badge>}
          </div>
          <h3 className="mt-2 truncate font-display text-[17px] font-semibold leading-tight text-white">
            {match.venue}
          </h3>
          <p className="mt-1 flex items-center gap-1 text-[11.5px] text-white/50">
            <MapPin size={11} className="text-emerald-400/80" />
            {match.neighborhood} · {match.surface}
          </p>
        </button>
        <div className="shrink-0 text-right">
          <p className="font-display text-lg font-bold leading-none text-white">{match.price}</p>
          <p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-white/40">{tr("MAD / player")}</p>
          {match.fieldPrice > 0 && (
            <p className="mt-0.5 text-[9px] text-white/35">{match.fieldPrice}{' '}{tr("MAD field")}</p>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-white/65">
        <span className="inline-flex items-center gap-1.5">
          <Clock size={12} className="text-emerald-400/80" />
          <span className="font-semibold text-white/85">
            {dayLabel(match.kickoff)} {timeLabel(match.kickoff)}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Zap size={12} className="text-emerald-400/80" />
          {match.duration}{' '}{tr("min")}{' '}</span>
        <span className="inline-flex items-center gap-1.5">
          <Users size={12} className="text-emerald-400/80" />
          {match.format}
        </span>
      </div>

      <div className="mt-3.5 rounded-xl border border-white/[0.06] bg-black/20 p-3">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-white/75">
            {filled}/{match.maxPlayers}{' '}{tr("Players")}{' '}</span>
          <span className={spots <= 3 ? 'font-semibold text-amber-300' : 'text-white/40'}>
            {spots > 0 ? `${spots} spot${spots > 1 ? 's' : ''} left` : tr("Squad full")}
          </span>
        </div>
        <div className="mt-2">
          <ProgressBar value={filled} max={match.maxPlayers} tone={spots <= 3 ? 'amber' : tr("pitch")} />
        </div>
        {urgent.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {urgent.map((tag) => (
              <Badge key={tag} tone="amber">
                <span className="h-1 w-1 rounded-full bg-amber-400" />
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex -space-x-2">
            {squadsFor(match)
              .slice(0, 3)
              .map((entry) => (
                <Avatar key={entry.playerId} player={entry.player} size="xs" />
              ))}
            {filled > 3 && (
              <span className="grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-white/5 text-[9px] font-semibold text-white/60">
                +{filled - 3}
              </span>
            )}
          </div>
          <div className="leading-tight">
            <p className="text-[9px] uppercase tracking-wider text-white/35">{tr("Host")}</p>
            <p className="max-w-[100px] truncate text-[10.5px] font-medium text-white/70">
              {host ? host.name.split(' ')[0] : 'Matchday'}
            </p>
          </div>
        </div>

        {joined ? (
          <button
            onClick={() => onOpen(match.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200"
          >
            <Check size={14} />{' '}{tr("In squad")}{' '}<ChevronRight size={14} className="opacity-60" />
          </button>
        ) : spots > 0 ? (
          <button
            onClick={() => onJoin(match.id)}
            className="rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 px-5 py-2.5 text-xs font-bold text-[#04130d] shadow-[0_8px_20px_-8px_rgba(16,185,129,0.9)] transition active:scale-[0.97]"
          >{' '}{tr("Join Match")}{' '}</button>
        ) : (
          <button
            onClick={() => onJoinWaitlist?.(match.id)}
            className="rounded-xl border border-amber-400/30 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-200"
          >{' '}{tr("Join waitlist")}{' '}</button>
        )}
      </div>
    </article>
  )
}
