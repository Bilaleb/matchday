import { tr } from '../lib/i18n'

export function VerifiedBadge({ size = 14, className = '' }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
      aria-label={tr("Verified")}
      title={tr("Verified")}
    >
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="20" cy="20" r="18" fill="#3897f0" />
        <path
          d="M12.5 20.5l5 5 10-11"
          stroke="#ffffff"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    </span>
  )
}