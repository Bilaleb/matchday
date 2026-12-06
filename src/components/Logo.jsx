import { tr } from '../lib/i18n'

export function Emblem({ size = 32, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="md-emblem" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <path
        d="M32 4 55 12v20.5C55 45 46.4 54.9 32 60 17.6 54.9 9 45 9 32.5V12L32 4Z"
        fill="url(#md-emblem)"
      />
      <path
        d="M32 4 55 12v20.5C55 45 46.4 54.9 32 60 17.6 54.9 9 45 9 32.5V12L32 4Z"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1.2"
      />
      <circle cx="32" cy="32" r="12.5" fill="#052e22" stroke="#ffffff" strokeWidth="1.6" />
      <path
        d="M32 25.6 37.7 29.8 35.5 36.6H28.5L26.3 29.8 32 25.6Z"
        fill="#ffffff"
      />
      <path
        d="M32 19.5V25.6M43.2 27.8 37.7 29.8M39.8 42.4 35.5 36.6M24.2 42.4 28.5 36.6M20.8 27.8 26.3 29.8"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Wordmark({ compact = false }) {
  return (
    <div className="flex items-center gap-2">
      <Emblem size={compact ? 26 : 30} />
      <div className="leading-none">
        <p className="font-display text-[19px] font-extrabold tracking-tight text-white">{' '}{tr("Match")}<span className="text-emerald-400">{tr("day")}</span>
        </p>
        {!compact && (
          <p className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.24em] text-white/35">{' '}{tr("Book · Play · Repeat")}{' '}</p>
        )}
      </div>
    </div>
  )
}
