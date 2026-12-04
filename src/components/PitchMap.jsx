import { useMemo, useState } from 'react'
import { Crosshair, Minus, Plus, Navigation } from 'lucide-react'
import { MatchCard } from './MatchCard'
import { dayLabel, timeLabel } from '../lib/utils'

const LABELS = [
  { text: 'MAÂRIF', x: 45, y: 26 },
  { text: 'ANFA', x: 20, y: 72 },
  { text: 'OASIS', x: 80, y: 33 },
  { text: 'SIDI MAÂROUF', x: 66, y: 88 },
  { text: 'BOURGOGNE', x: 30, y: 10 },
]

export function PitchMap({ matches, onOpen, onJoin, joinedIds, squadsFor }) {
  const [selectedId, setSelectedId] = useState(matches[0]?.id || null)
  const [zoom, setZoom] = useState(1)

  const selected = useMemo(() => matches.find((m) => m.id === selectedId), [matches, selectedId])

  return (
    <div className="anim-fade-in">
      <div className="relative h-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#0a1220]">
        {/* stylised map base */}
        <div
          className="absolute inset-0 origin-center transition-transform duration-300"
          style={{ transform: `scale(${zoom})` }}
        >
          <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_30%_20%,#16283a_0%,#0a1220_70%)]" />
          <svg viewBox="0 0 400 460" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
            <defs>
              <pattern id="blocks" width="40" height="36" patternUnits="userSpaceOnUse">
                <rect width="40" height="36" fill="none" />
                <rect x="4" y="4" width="32" height="28" rx="3" fill="#ffffff" opacity="0.028" />
              </pattern>
              <linearGradient id="coast" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0e2d3a" />
                <stop offset="100%" stopColor="#08202b" />
              </linearGradient>
            </defs>
            <rect width="400" height="460" fill="url(#blocks)" />
            {/* sea */}
            <path d="M0 300 C40 285 70 320 95 345 C120 370 150 400 200 430 L0 460 Z" fill="url(#coast)" opacity="0.9" />
            {/* main roads */}
            <g stroke="#ffffff" strokeOpacity="0.075" strokeLinecap="round">
              <path d="M-10 120 L420 90" strokeWidth="9" />
              <path d="M-10 120 L420 90" strokeWidth="2" strokeOpacity="0.12" />
              <path d="M120 -10 L160 470" strokeWidth="8" />
              <path d="M300 -10 L285 470" strokeWidth="6" />
              <path d="M-10 235 L420 250" strokeWidth="5" />
              <path d="M-10 380 L380 340" strokeWidth="4" />
              <path d="M40 -10 L70 420" strokeWidth="3" />
              <path d="M210 -10 L230 300" strokeWidth="3" />
            </g>
            {/* parks */}
            <rect x="200" y="130" width="55" height="40" rx="8" fill="#10b981" opacity="0.1" />
            <rect x="30" y="250" width="45" height="34" rx="8" fill="#10b981" opacity="0.08" />
            <rect x="240" y="355" width="60" height="42" rx="10" fill="#10b981" opacity="0.09" />
          </svg>

          {LABELS.map((label) => (
            <span
              key={label.text}
              className="absolute -translate-x-1/2 text-[8px] font-bold tracking-[0.18em] text-white/20"
              style={{ left: `${label.x}%`, top: `${label.y}%` }}
            >
              {label.text}
            </span>
          ))}

          {matches.map((match) => {
            const isSelected = match.id === selectedId
            const urgent = (match.urgent || []).length > 0
            return (
              <button
                key={match.id}
                onClick={() => setSelectedId(match.id)}
                className="absolute -translate-x-1/2 -translate-y-full"
                style={{ left: `${match.coords.x}%`, top: `${match.coords.y}%` }}
                aria-label={`${match.venue} pin`}
              >
                <span
                  className={`relative grid place-items-center rounded-full border-2 transition-all ${
                    isSelected
                      ? 'h-9 w-9 border-white bg-emerald-500 shadow-[0_0_0_5px_rgba(16,185,129,0.18)]'
                      : urgent
                        ? 'h-7 w-7 border-[#0B0F19] bg-amber-500'
                        : 'h-7 w-7 border-[#0B0F19] bg-emerald-500'
                  }`}
                >
                  <span className="text-[10px] font-black text-[#06130e]">{match.price}</span>
                  {isSelected && (
                    <span className="absolute -bottom-1 h-2 w-2 rotate-45 border-b-2 border-r-2 border-white bg-emerald-500" />
                  )}
                </span>
                <span
                  className={`mt-1 block max-w-[92px] truncate rounded-full px-2 py-0.5 text-[9px] font-semibold backdrop-blur ${
                    isSelected ? 'bg-white/15 text-white' : 'bg-black/40 text-white/55'
                  }`}
                >
                  {match.venue.split(' ').slice(0, 2).join(' ')}
                </span>
              </button>
            )
          })}
        </div>

        {/* map chrome */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <span className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/50 px-2.5 py-1.5 text-[10px] font-semibold text-white/70 backdrop-blur">
            <Crosshair size={11} className="text-emerald-400" /> {matches.length} pitches nearby
          </span>
          <div className="pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/50 backdrop-blur">
            <button
              onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
              className="grid h-8 w-8 place-items-center text-white/70 hover:bg-white/10"
              aria-label="Zoom in"
            >
              <Plus size={14} />
            </button>
            <span className="h-px bg-white/10" />
            <button
              onClick={() => setZoom((z) => Math.max(1, +(z - 0.15).toFixed(2)))}
              className="grid h-8 w-8 place-items-center text-white/70 hover:bg-white/10"
              aria-label="Zoom out"
            >
              <Minus size={14} />
            </button>
          </div>
        </div>

        <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-lg bg-black/45 px-2.5 py-1.5 text-[9px] font-medium text-white/60 backdrop-blur">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Open spots
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Urgent
          </span>
        </div>
      </div>

      {selected && (
        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
              <Navigation size={11} /> Selected pitch
            </p>
            <p className="text-[10px] text-white/40">
              {dayLabel(selected.kickoff)} · {timeLabel(selected.kickoff)}
            </p>
          </div>
          <MatchCard
            compact
            match={selected}
            squadsFor={squadsFor}
            joined={joinedIds.includes(selected.id)}
            onOpen={onOpen}
            onJoin={onJoin}
          />
        </div>
      )}
    </div>
  )
}
