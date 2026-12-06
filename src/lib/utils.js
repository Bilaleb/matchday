import { currentLocale, tr } from './i18n'

const DAY = 86400000

export function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export function atOffset(days, hours, minutes = 0) {
  const d = startOfToday()
  d.setDate(d.getDate() + days)
  d.setHours(hours, minutes, 0, 0)
  return d.toISOString()
}

export function dayLabel(iso) {
  const d = new Date(iso)
  const now = startOfToday()
  const target = new Date(d)
  target.setHours(0, 0, 0, 0)
  const diff = Math.round((target - now) / DAY)
  if (diff === 0) return tr('Today')
  if (diff === 1) return tr('Tomorrow')
  if (diff < 7) return d.toLocaleDateString(currentLocale(), { weekday: 'short' })
  return d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })
}

export function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' })
}

export function dateLabel(iso) {
  return new Date(iso).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })
}

export function kickoffCountdown(iso) {
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return tr('Kicking off')
  const mins = Math.floor(ms / 60000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}d ${h}h ${tr('to kickoff')}`
  if (h > 0) return `${h}h ${m}m ${tr('to kickoff')}`
  return `${m}m ${tr('to kickoff')}`
}

export function isWeekend(iso) {
  const day = new Date(iso).getDay()
  return day === 0 || day === 6
}

export function isToday(iso) {
  const d = new Date(iso)
  const now = new Date()
  return (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  )
}

export function isTomorrow(iso) {
  const d = new Date(iso)
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  return (
    d.getDate() === tomorrow.getDate() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getFullYear() === tomorrow.getFullYear()
  )
}

export function nowTime() {
  return new Date().toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' })
}

export function money(value) {
  return `${value} MAD`
}

export function initials(name) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

const GRADIENTS = [
  'from-emerald-400/90 to-teal-700/90',
  'from-amber-400/90 to-orange-700/90',
  'from-sky-400/90 to-indigo-700/90',
  'from-rose-400/90 to-fuchsia-700/90',
  'from-lime-300/90 to-emerald-700/90',
  'from-violet-400/90 to-indigo-800/90',
  'from-cyan-300/90 to-blue-700/90',
  'from-red-400/90 to-rose-800/90',
]

export function avatarGradient(seed = '') {
  let sum = 0
  for (let i = 0; i < seed.length; i += 1) sum += seed.charCodeAt(i)
  return GRADIENTS[sum % GRADIENTS.length]
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export const ROLE_ORDER = ['GK', 'DEF', 'MID', 'FWD']
