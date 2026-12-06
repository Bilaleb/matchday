import { useEffect, useId } from 'react'
import { avatarGradient, initials } from '../lib/utils'
import { Check, X } from 'lucide-react'
import { tr } from '../lib/i18n'

export function Avatar({ player, size = 'md', ring = true, className = '' }) {
  const sizes = {
    xs: 'h-7 w-7 text-[9px]',
    sm: 'h-9 w-9 text-[10px]',
    md: 'h-11 w-11 text-xs',
    lg: 'h-16 w-16 text-lg',
    xl: 'h-24 w-24 text-2xl',
  }
  const name = player?.name || 'Open slot'
  return (
    <div
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br ${avatarGradient(
        name,
      )} font-bold tracking-wide text-white/95 ${sizes[size]} ${
        ring ? 'ring-2 ring-white/15' : ''
      } ${className}`}
      title={name}
    >
      {player?.avatarUrl ? (
        <img src={player.avatarUrl} alt={name} loading="lazy" className="h-full w-full object-cover" />
      ) : (
        initials(name)
      )}
    </div>
  )
}

export function Badge({ children, tone = 'neutral', className = '' }) {
  const tones = {
    neutral: 'bg-white/10 text-white/70 border-white/10',
    pitch: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
    amber: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    sky: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
    rose: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function ProgressBar({ value, max, tone = 'pitch' }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100))
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div
        className={`h-full rounded-full ${
          tone === 'amber'
            ? 'bg-gradient-to-r from-amber-400 to-amber-500'
            : 'bg-gradient-to-r from-emerald-400 to-teal-500'
        } transition-all duration-500`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function SectionTitle({ children, action }) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <h2 className="font-display text-[15px] font-semibold tracking-tight text-white">{children}</h2>
      {action}
    </div>
  )
}

export function Modal({ open, onClose, title, children, footer }) {
  const titleId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm anim-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : 'Dialog'}
        className="glass-strong anim-slide-up relative z-10 max-h-[88%] w-full overflow-y-auto overscroll-contain rounded-t-3xl p-5 pb-6 no-scrollbar"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 id={titleId} className="font-display text-lg font-semibold text-white">{title}</h3>
          <button
            onClick={onClose}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/5 text-white/60 transition hover:bg-white/10 hover:text-white"
            aria-label={tr("Close dialog")}
          >
            <X size={16} />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5">{footer}</div>}
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, body, action }) {
  return (
    <div className="glass flex flex-col items-center gap-3 rounded-2xl px-6 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-300">
        {icon}
      </div>
      <div>
        <p className="font-display text-sm font-semibold text-white">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-white/50">{body}</p>
      </div>
      {action}
    </div>
  )
}

export function Toast({ toast }) {
  if (!toast) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-24 z-[60] flex justify-center px-6"
    >
      <div className="anim-fade-up flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-medium text-emerald-100 backdrop-blur-xl">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-400/25">
          <Check size={12} />
        </span>
        {toast.text}
      </div>
    </div>
  )
}

export function Pill({ active, children, onClick, className = '', disabled = false }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={typeof active === 'boolean' ? active : undefined}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
        active
          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
          : 'border-white/10 bg-white/[0.04] text-white/55 hover:border-white/20 hover:text-white/80'
      } ${disabled ? 'cursor-not-allowed opacity-40' : ''} ${className}`}
    >
      {children}
    </button>
  )
}

export function Segmented({ options, value, onChange }) {
  return (
    <div role="group" className="flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            value === option.value
              ? 'bg-white/10 text-white shadow-sm'
              : 'text-white/45 hover:text-white/75'
          }`}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}
