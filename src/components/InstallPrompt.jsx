import { useEffect, useState } from 'react'
import { Download, Share, Smartphone, X, Check } from 'lucide-react'
import { useApp } from '../store/AppStore'
import { Emblem } from './Logo'
import { Modal } from './ui'

export function InstallPrompt() {
  const app = useApp()
  const [deferred, setDeferred] = useState(null)
  const [standalone, setStandalone] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)')
    setStandalone(media.matches || window.navigator.standalone === true)
    const onChange = () => setStandalone(media.matches)
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    const onPrompt = (event) => {
      event.preventDefault()
      setDeferred(event)
    }
    const onInstalled = () => {
      setStandalone(true)
      app.showToast('Matchday installed')
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (app.installDismissed || standalone) return null

  const install = async () => {
    if (!deferred) {
      setHelpOpen(true)
      return
    }
    deferred.prompt()
    const choice = await deferred.userChoice
    setDeferred(null)
    if (choice.outcome === 'accepted') {
      app.showToast('Installing Matchday…')
      app.dismissInstall()
    } else {
      setHelpOpen(true)
    }
  }

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)

  return (
    <>
      <div className="absolute inset-x-3 bottom-[86px] z-40 anim-fade-up">
        <div className="glass-strong flex items-center gap-3 rounded-2xl border-emerald-400/25 p-2.5 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15">
            <Emblem size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-bold text-white">Install Matchday App</p>
            <p className="truncate text-[9.5px] text-white/45">
              Full screen, one tap to your next pitch
            </p>
          </div>
          <button
            onClick={install}
            className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-[10.5px] font-bold text-[#04130d]"
          >
            Install
          </button>
          <button
            onClick={app.dismissInstall}
            aria-label="Dismiss install banner"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/35 hover:text-white/70"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Add Matchday to your home screen">
        <div className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300">
            <Smartphone size={16} />
          </span>
          <p className="text-[11px] leading-relaxed text-white/55">
            {isIOS
              ? 'Safari does not allow one-tap installs. Add Matchday manually — it takes five seconds.'
              : 'Your browser does not expose the install prompt yet. You can still add the app manually.'}
          </p>
        </div>

        <ol className="mt-3 space-y-2">
          {(isIOS
            ? [
                'Tap the Share button in Safari',
                'Scroll down and choose "Add to Home Screen"',
                'Tap Add — Matchday opens full screen',
              ]
            : [
                'Open the browser menu (three dots)',
                'Choose "Install app" or "Add to Home screen"',
                'Confirm — Matchday opens full screen',
              ]
          ).map((step, index) => (
            <li
              key={step}
              className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
            >
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-[9px] font-bold text-emerald-300">
                {index + 1}
              </span>
              <span className="text-[11px] text-white/70">{step}</span>
            </li>
          ))}
        </ol>

        <div className="mt-3 flex items-center gap-2 text-[10px] text-white/35">
          {isIOS ? <Share size={12} /> : <Download size={12} />}
          <span>Works offline for match cards and chats you have opened.</span>
        </div>

        <button
          onClick={() => {
            app.dismissInstall()
            setHelpOpen(false)
          }}
          className="mt-4 w-full rounded-xl bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300"
        >
          <Check size={12} className="mr-1 inline" /> Got it
        </button>
      </Modal>
    </>
  )
}
