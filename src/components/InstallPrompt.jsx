import { useEffect, useState } from 'react'
import { Check, Download, MoreVertical, Share, Smartphone } from 'lucide-react'
import { Emblem } from './Logo'
import { Modal } from './ui'
import { tr } from '../lib/i18n'

const DISMISS_KEY = 'matchday.a2hs.dismissed'

// Lets other screens (the Profile account list) reopen the guide.
export function openAddToHomeScreen() {
  window.dispatchEvent(new Event('matchday:a2hs'))
}

export function InstallPrompt() {
  const [open, setOpen] = useState(false)
  const [standalone, setStandalone] = useState(false)
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)')
    const isStandalone = () => media.matches || window.navigator.standalone === true

    setStandalone(isStandalone())
    let dismissed = false
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      /* storage unavailable — show the guide anyway */
    }

    const timer =
      !isStandalone() && !dismissed ? setTimeout(() => setOpen(true), 2500) : null
    const show = () => setOpen(true)

    window.addEventListener('matchday:a2hs', show)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('matchday:a2hs', show)
    }
  }, [])

  const dismissForever = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignore */
    }
    setOpen(false)
  }

  const steps = isIOS
    ? [
        'Open Matchday in Safari and tap the Share button at the bottom.',
        'Scroll down and choose “Add to Home Screen”.',
        'Tap Add — Matchday opens full screen, like an app.',
      ]
    : [
        'Open the browser menu (⋮ in Chrome, … in Firefox).',
        'Tap “Add to Home screen” — on some phones it says “Install app”.',
        'Confirm — Matchday opens full screen from your home screen.',
      ]

  return (
    <Modal open={open} onClose={() => setOpen(false)} title={tr("Add Matchday to your home screen")}>
      <div className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15">
          <Emblem size={24} />
        </span>
        <p className="text-[11px] leading-relaxed text-white/60">
          {standalone
            ? tr("Matchday is already on your home screen. You are using the full-screen app right now.")
            : tr("No download, no app store. Add Matchday to your home screen and it opens full screen with one tap.")}
        </p>
      </div>

      {!standalone && (
        <>
          <ol className="mt-3 space-y-2">
            {steps.map((step, index) => (
              <li
                key={step}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
                  {index + 1}
                </span>
                <span className="text-[11px] leading-relaxed text-white/70">{step}</span>
              </li>
            ))}
          </ol>

          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.07] px-3 py-2">
            {isIOS ? (
              <Share size={14} className="shrink-0 text-emerald-300" />
            ) : (
              <MoreVertical size={14} className="shrink-0 text-emerald-300" />
            )}
            <p className="text-[10px] leading-relaxed text-emerald-100/70">
              {isIOS
                ? tr("The Share icon is the square with an arrow pointing up.")
                : tr("The menu sits in your browser's top-right corner.")}
            </p>
          </div>
        </>
      )}

      <div className="mt-4 flex gap-2">
        <button
          onClick={() => setOpen(false)}
          className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-[11.5px] font-semibold text-white/65"
        >{' '}{tr("Not now")}{' '}</button>
        <button
          onClick={dismissForever}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-2.5 text-[11.5px] font-bold text-emerald-300"
        >
          <Check size={13} />{' '}{tr("Got it")}{' '}</button>
      </div>

      <p className="mt-2 flex items-center justify-center gap-1.5 text-[9px] text-white/25">
        {isIOS ? <Smartphone size={10} /> : <Download size={10} />}{' '}{tr("Works offline for match cards and chats you have already opened.")}{' '}</p>
    </Modal>
  )
}
