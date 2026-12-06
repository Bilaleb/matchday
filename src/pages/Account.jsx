import { useState } from 'react'
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Bell,
  ChevronRight,
  Footprints,
  Heart,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Medal,
  Pencil,
  Shield,
  Smartphone,
  Star,
  Trash2,
  Trophy,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { api } from '../lib/api'
import { tr, useLanguage } from '../lib/i18n'
import { Avatar, Badge, Modal, Pill, SectionTitle } from '../components/ui'
import { VerifiedBadge } from '../components/VerifiedBadge'
import { Emblem } from '../components/Logo'
import { openAddToHomeScreen } from '../components/InstallPrompt'
import { dateLabel } from '../lib/utils'

const RESULT_TONE = {
  W: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
  D: 'bg-white/10 text-white/70 border-white/15',
  L: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
}

function MvpVote({ entry }) {
  const app = useApp()
  const [selected, setSelected] = useState(null)
  const voted = entry.votedFor
  const votedPlayer = voted ? app.playerById(voted) : null

  return (
    <div className="mt-2.5 rounded-xl border border-white/[0.07] bg-black/20 p-2.5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-amber-300/90">
          <Medal size={11} />{' '}{tr("Vote MVP")}{' '}</p>
        {voted ? (
          <span className="flex items-center gap-1 text-[9.5px] font-semibold text-emerald-300">
            <BadgeCheck size={11} />{' '}{tr("Vote locked")}{' '}</span>
        ) : (
          <span className="text-[9px] text-white/35">{tr("Open for 24h")}</span>
        )}
      </div>

      {voted ? (
        <div className="mt-2 flex items-center gap-2">
          <Avatar player={votedPlayer} size="xs" />
          <p className="text-[11px] text-white/70">{' '}{tr("You voted")}{' '}<span className="font-semibold text-white">{votedPlayer?.name}</span>{' '}{tr("as MVP")}{' '}</p>
        </div>
      ) : (
        <>
          <div className="mt-2 flex gap-1.5">
            {entry.candidates.map((candidateId) => {
              const candidate = app.playerById(candidateId)
              const active = selected === candidateId
              return (
                <button
                  key={candidateId}
                  onClick={() => setSelected(candidateId)}
                  className={`flex flex-1 items-center gap-1.5 rounded-lg border px-1.5 py-1.5 transition ${
                    active
                      ? 'border-emerald-400/45 bg-emerald-500/15'
                      : 'border-white/[0.07] bg-white/[0.03]'
                  }`}
                >
                  <Avatar player={candidate} size="xs" ring={false} />
                  <span className="min-w-0 text-left">
                    <span className="block truncate text-[9.5px] font-semibold text-white">
                      {candidate?.name.split(' ')[0]}
                    </span>
                    <span className="block text-[8px] text-white/35">{candidate?.position}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <button
            disabled={!selected}
            onClick={() => {
              if (!selected) return
              app.voteMvp(entry.id, selected)
              app.showToast(`MVP vote sent for ${app.playerById(selected)?.name.split(' ')[0]}`)
            }}
            className="mt-2 w-full rounded-lg bg-emerald-500/20 py-1.5 text-[10px] font-bold text-emerald-300 disabled:opacity-35"
          >{' '}{tr("Confirm MVP vote")}{' '}</button>
        </>
      )}
    </div>
  )
}

export function Account({ onBack }) {
  const app = useApp()
  const { language, setLanguage, t, languages } = useLanguage()
  const me = app.me
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [emailOpen, setEmailOpen] = useState(false)
  const [emailSaving, setEmailSaving] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [emailNotice, setEmailNotice] = useState('')
  const [emailForm, setEmailForm] = useState({ email: '', password: '', code: '', step: 'email' })
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteSaving, setDeleteSaving] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [form, setForm] = useState({
    name: '',
    position: 'MID',
    foot: 'Right',
    neighborhood: '',
    bio: '',
  })
  const mvpTotal = me.mvps + app.history.filter((h) => h.votedFor === me.id).length
  const reliability = Math.min(99, me.reliability)

  const enablePush = async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Push notifications are not supported here')
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      const { publicKey } = await api.pushPublicKey()
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      })
      await api.pushSubscribe(subscription.toJSON())
      app.showToast('Notifications enabled')
    } catch (failure) {
      app.showToast(failure?.message || 'Could not enable notifications')
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const rawData = window.atob(base64)
    const outputArray = new Uint8Array(rawData.length)
    for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i)
    return outputArray
  }

  const openEditor = () => {
    setForm({
      name: me.name || '',
      position: me.position || 'MID',
      foot: me.foot || 'Right',
      neighborhood: me.neighborhood || '',
      bio: me.bio || '',
    })
    setError('')
    setEditing(true)
  }

  const openPassword = () => {
    setPwForm({ currentPassword: '', newPassword: '', confirm: '' })
    setPwError('')
    setPasswordOpen(true)
  }

  const savePassword = async (event) => {
    event.preventDefault()
    if (pwSaving) return
    setPwError('')
    if (pwForm.newPassword.length < 8) {
      setPwError('New password must be at least 8 characters')
      return
    }
    if (pwForm.newPassword !== pwForm.confirm) {
      setPwError('New passwords do not match')
      return
    }
    setPwSaving(true)
    try {
      await app.changePassword({
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      })
      app.showToast(me.hasPassword ? 'Password updated' : 'Password set')
      setPasswordOpen(false)
    } catch (failure) {
      setPwError(failure?.message || 'Could not update your password')
    } finally {
      setPwSaving(false)
    }
  }

  const openEmail = () => {
    setEmailForm({ email: '', password: '', code: '', step: 'email' })
    setEmailError('')
    setEmailNotice('')
    setEmailOpen(true)
  }

  const sendEmailCode = async (event) => {
    event.preventDefault()
    if (emailSaving) return
    setEmailError('')
    setEmailSaving(true)
    try {
      const result = await app.startEmailChange({
        email: emailForm.email,
        password: emailForm.password,
      })
      setEmailForm((current) => ({ ...current, step: 'code', code: '' }))
      setEmailNotice(
        result?.emailDelivered
          ? `We sent a 6-digit code to ${result.email}.`
          : `Email delivery is not configured yet — the code for ${result.email} is in the server log.`,
      )
    } catch (failure) {
      setEmailError(failure?.message || 'Could not send the code')
    } finally {
      setEmailSaving(false)
    }
  }

  const confirmEmailCode = async (event) => {
    event.preventDefault()
    if (emailSaving) return
    setEmailError('')
    setEmailSaving(true)
    try {
      await app.confirmEmailChange({ code: emailForm.code })
      app.showToast('Email updated')
      setEmailOpen(false)
    } catch (failure) {
      setEmailError(failure?.message || 'Could not confirm that code')
    } finally {
      setEmailSaving(false)
    }
  }

  const saveProfile = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await app.updateProfile(form)
      app.showToast('Profile updated')
      setEditing(false)
    } catch (failure) {
      setError(failure?.message || 'Could not save your profile')
    } finally {
      setSaving(false)
    }
  }

  const fieldClass =
    'w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none'

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/90 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition active:bg-white/15"
            aria-label={tr("Back")}
          >
            <ArrowLeft size={17} />
          </button>
          <h1 className="font-display text-[22px] font-bold tracking-tight text-white">{tr("Account")}</h1>
        </div>
      </header>

      <div className="relative overflow-hidden rounded-[26px] border border-emerald-300/25 bg-[linear-gradient(145deg,#0b3b2d_0%,#0a2436_48%,#07131f_100%)] p-4 shadow-[0_24px_50px_-24px_rgba(16,185,129,0.55)]">
        <div className="pointer-events-none absolute -right-6 -top-8 opacity-[0.07]">
          <Emblem size={150} />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(115deg,rgba(255,255,255,0.05)_0_1px,transparent_1px_14px)] opacity-40" />

        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-[8px] font-bold uppercase tracking-[0.32em] text-emerald-200/70">{' '}{tr("Matchday Player")}{' '}</p>
            <p className="mt-0.5 text-[8px] font-semibold uppercase tracking-[0.18em] text-white/30">{' '}{tr("Season 26 · Casablanca")}{' '}</p>
          </div>
          <div className="text-right">
            <p className="font-display text-[30px] font-black leading-none text-emerald-300">{reliability}</p>
            <p className="-mt-1 text-[7.5px] font-bold uppercase tracking-[0.18em] text-emerald-100/50">{' '}{tr("Reliability")}{' '}</p>
          </div>
        </div>

        <div className="relative mt-3 flex items-center gap-3.5">
          <div className="relative">
            <Avatar player={me} size="xl" className="ring-4 ring-emerald-400/20" />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-emerald-300/40 bg-[#04130d] px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-emerald-300">
              {me.position}
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[22px] font-extrabold leading-tight tracking-tight text-white">
              {me.name}
              {me.verified && <VerifiedBadge size={18} className="ml-1.5" />}
            </h2>
            <p className="mt-1 flex items-center gap-1 text-[10.5px] text-white/50">
              <MapPin size={10} className="text-emerald-300/80" /> {me.neighborhood}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="pitch">
                <Footprints size={9} /> {me.foot}{' '}{tr("foot")}{' '}</Badge>
              <Badge tone="amber">
                <Trophy size={9} /> {mvpTotal}{' '}{tr("MVP")}{' '}</Badge>
            </div>
          </div>
        </div>

        <div className="relative mt-4 grid grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-black/25">
          {[
            { label: 'Matches', value: me.matches, icon: Shield },
            { label: 'MVPs', value: mvpTotal, icon: Trophy },
            { label: 'Reliability', value: `${reliability}%`, icon: Heart },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="px-2 py-2.5 text-center">
              <Icon size={11} className="mx-auto text-emerald-300/80" />
              <p className="mt-1 font-display text-[16px] font-bold leading-none text-white">{value}</p>
              <p className="mt-1 text-[8px] font-semibold uppercase tracking-wider text-white/35">
                {label}
              </p>
            </div>
          ))}
        </div>

        <div className="relative mt-3">
          <div className="h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-teal-500"
              style={{ width: `${reliability}%` }}
            />
          </div>
          <p className="mt-1.5 text-[8.5px] text-white/35">{' '}{tr("Shows up ·")}{' '}{me.bio}
          </p>
        </div>
      </div>


      <div className="mt-5">
        <SectionTitle>{tr("Player details")}</SectionTitle>
        <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          {[
            { icon: MapPin, label: 'Preferred position', value: me.position },
            { icon: Footprints, label: 'Dominant foot', value: me.foot },
            { icon: Award, label: 'On Matchday since', value: me.since },
            { icon: Shield, label: 'Games completed', value: `${me.matches} matches` },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 px-3.5 py-3">
              <Icon size={14} className="text-emerald-400/80" />
              <span className="flex-1 text-[11.5px] text-white/55">{label}</span>
              <span className="text-[11.5px] font-semibold text-white">{value}</span>
              <ChevronRight size={13} className="text-white/20" />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <SectionTitle>{tr("Account")}</SectionTitle>
        <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          <button
            onClick={openEditor}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <Pencil size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{tr("Edit profile")}</span>
              <span className="block text-[10px] text-white/40">{' '}{tr("Name, position, foot, neighborhood and bio")}{' '}</span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <button
            onClick={openEmail}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <Mail size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">
                {me.email ? tr("Change email") : tr("Add email")}
              </span>
              <span className="block text-[10px] text-white/40">
                {me.email || tr("Needed to reset your password")}
              </span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <button
            onClick={openPassword}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <KeyRound size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">
                {me.hasPassword ? tr("Change password") : tr("Set password")}
              </span>
              <span className="block text-[10px] text-white/40">
                {me.hasPassword
                  ? tr("Signs out your other devices")
                  : tr("Add one so you can sign in without Google")}
              </span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <button
            onClick={openAddToHomeScreen}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <Smartphone size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{' '}{tr("Add to home screen")}{' '}</span>
              <span className="block text-[10px] text-white/40">{' '}{tr("Step-by-step guide for your browser")}{' '}</span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <button
            onClick={enablePush}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <Bell size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{tr("Enable notifications")}</span>
              <span className="block text-[10px] text-white/40">{tr("Get push alerts for new lobby messages")}</span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <div className="flex items-center gap-3 p-3.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/60">
              <span className="text-[11px] font-bold">Aa</span>
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{tr('Language')}</span>
              <span className="block text-[10px] text-white/40">{tr("Choose the app language")}</span>
            </span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] text-white"
            >
              {languages.map((code) => (
                <option key={code} value={code}>
                  {code.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => app.logout()}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-500/10 text-rose-300/80">
              <LogOut size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{tr("Log out")}</span>
              <span className="block text-[10px] text-white/40">{' '}{tr("End this session on this device")}{' '}</span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
          <button
            onClick={() => {
              setDeleteConfirm('')
              setDeleteError('')
              setDeleteOpen(true)
            }}
            className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-500/10 text-rose-300/80">
              <Trash2 size={14} />
            </span>
            <span className="flex-1">
              <span className="block text-[12px] font-semibold text-white">{tr("Delete account")}</span>
              <span className="block text-[10px] text-white/40">{' '}{tr("Permanently remove your account and data")}{' '}</span>
            </span>
            <ChevronRight size={14} className="text-white/25" />
          </button>
        </div>
        <p className="mt-3 px-1 text-center text-[9px] leading-relaxed text-white/25">{' '}{tr("Signed in as")}{' '}{me.username ? `@${me.username}` : me.name}{tr(". Your matches, joins and messages are saved to this Matchday account.")}{' '}</p>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title={tr("Edit profile")}>
        <form onSubmit={saveProfile} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Display name")}{' '}</span>
            <input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              maxLength={40}
              className={fieldClass}
              placeholder={tr("e.g. Jawad El Yamiq")}
            />
          </label>

          <div>
            <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Preferred position")}{' '}</span>
            <div className="flex gap-1.5">
              {['GK', 'DEF', 'MID', 'FWD'].map((option) => (
                <Pill
                  key={option}
                  active={form.position === option}
                  onClick={() => setForm({ ...form, position: option })}
                >
                  {option}
                </Pill>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Dominant foot")}{' '}</span>
            <div className="flex gap-1.5">
              {['Right', 'Left', 'Both'].map((option) => (
                <Pill
                  key={option}
                  active={form.foot === option}
                  onClick={() => setForm({ ...form, foot: option })}
                >
                  {option}
                </Pill>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Neighborhood")}{' '}</span>
            <input
              value={form.neighborhood}
              onChange={(event) => setForm({ ...form, neighborhood: event.target.value })}
              maxLength={60}
              className={fieldClass}
              placeholder={tr("e.g. Maârif")}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Bio")}{' '}</span>
            <textarea
              value={form.bio}
              onChange={(event) => setForm({ ...form, bio: event.target.value })}
              maxLength={140}
              rows={3}
              className={`${fieldClass} resize-none`}
              placeholder={tr("Shows up, plays both ways…")}
            />
          </label>

          {error && (
            <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12px] font-bold text-[#04130d] disabled:opacity-60"
          >
            {saving ? tr("Saving…") : tr("Save profile")}
          </button>
        </form>
      </Modal>

      <Modal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title={me.hasPassword ? tr("Change password") : tr("Set password")}
      >
        <form onSubmit={savePassword} className="space-y-3">
          {me.hasPassword && (
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Current password")}{' '}</span>
              <input
                type="password"
                value={pwForm.currentPassword}
                onChange={(event) => setPwForm({ ...pwForm, currentPassword: event.target.value })}
                className={fieldClass}
                autoComplete="current-password"
                placeholder={tr("Your current password")}
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("New password")}{' '}</span>
            <input
              type="password"
              value={pwForm.newPassword}
              onChange={(event) => setPwForm({ ...pwForm, newPassword: event.target.value })}
              className={fieldClass}
              autoComplete="new-password"
              placeholder={tr("At least 8 characters")}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Confirm new password")}{' '}</span>
            <input
              type="password"
              value={pwForm.confirm}
              onChange={(event) => setPwForm({ ...pwForm, confirm: event.target.value })}
              className={fieldClass}
              autoComplete="new-password"
              placeholder={tr("Repeat the new password")}
            />
          </label>

          {pwError && (
            <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
              {pwError}
            </p>
          )}

          <button
            type="submit"
            disabled={pwSaving}
            className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12px] font-bold text-[#04130d] disabled:opacity-60"
          >
            {pwSaving ? tr("Saving…") : me.hasPassword ? 'Update password' : 'Set password'}
          </button>
          <p className="px-1 text-center text-[9px] leading-relaxed text-white/25">
            {me.hasPassword
              ? tr("Changing it signs out every other device; this one stays signed in.")
              : tr("Your Google sign-in keeps working after you set a password.")}
          </p>
        </form>
      </Modal>

      <Modal open={emailOpen} onClose={() => setEmailOpen(false)} title={me.email ? tr("Change email") : tr("Add email")}>
        {emailForm.step === 'email' ? (
          <form onSubmit={sendEmailCode} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("New email address")}{' '}</span>
              <input
                type="email"
                value={emailForm.email}
                onChange={(event) => setEmailForm({ ...emailForm, email: event.target.value })}
                maxLength={254}
                className={fieldClass}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={tr("you@example.com")}
              />
            </label>

            {me.hasPassword && (
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Current password")}{' '}</span>
                <input
                  type="password"
                  value={emailForm.password}
                  onChange={(event) => setEmailForm({ ...emailForm, password: event.target.value })}
                  className={fieldClass}
                  autoComplete="current-password"
                  placeholder={tr("Confirm it's you")}
                />
              </label>
            )}

            {emailError && (
              <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {emailError}
              </p>
            )}

            <button
              type="submit"
              disabled={emailSaving}
              className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12px] font-bold text-[#04130d] disabled:opacity-60"
            >
              {emailSaving ? tr("Sending…") : tr("Send verification code")}
            </button>
            <p className="px-1 text-center text-[9px] leading-relaxed text-white/25">{' '}{tr("We email a code to the new address before it replaces")}{' '}{me.email ? tr("your current one") : 'anything'}{tr(". Your old address is told when it changes.")}{' '}</p>
          </form>
        ) : (
          <form onSubmit={confirmEmailCode} className="space-y-3">
            {emailNotice && (
              <p className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-100">
                {emailNotice}
              </p>
            )}

            <label className="block">
              <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Verification code")}{' '}</span>
              <input
                value={emailForm.code}
                onChange={(event) =>
                  setEmailForm({
                    ...emailForm,
                    code: event.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
                inputMode="numeric"
                maxLength={6}
                className={`${fieldClass} tracking-[0.3em]`}
                autoComplete="one-time-code"
                placeholder="6-digit code"
              />
            </label>

            {emailError && (
              <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {emailError}
              </p>
            )}

            <button
              type="submit"
              disabled={emailSaving}
              className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12px] font-bold text-[#04130d] disabled:opacity-60"
            >
              {emailSaving ? tr("Confirming…") : tr("Confirm email")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEmailForm((current) => ({ ...current, step: 'email', code: '' }))
                setEmailError('')
                setEmailNotice('')
              }}
              className="w-full py-1 text-center text-[10.5px] font-semibold text-white/45"
            >{' '}{tr("Use a different email")}{' '}</button>
          </form>
        )}
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={tr("Delete account")}>
        <div className="space-y-3">
          <p className="text-[11.5px] leading-relaxed text-white/70">{' '}{tr("This permanently deletes your account, matches you host, and all associated data. This cannot be undone.")}{' '}</p>
          <label className="block">
            <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">{' '}{tr("Type DELETE to confirm")}{' '}</span>
            <input
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              className={fieldClass}
              placeholder="DELETE"
            />
          </label>
          {deleteError && (
            <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
              {deleteError}
            </p>
          )}
          <button
            disabled={deleteSaving || deleteConfirm !== 'DELETE'}
            onClick={async () => {
              if (deleteConfirm !== 'DELETE') return
              setDeleteSaving(true)
              setDeleteError('')
              try {
                await app.deleteAccount()
                app.showToast('Account deleted')
                setDeleteOpen(false)
                onBack?.()
              } catch (failure) {
                setDeleteError(failure?.message || 'Could not delete your account')
              } finally {
                setDeleteSaving(false)
              }
            }}
            className="w-full rounded-xl bg-rose-500 py-3 text-[12px] font-bold text-white disabled:opacity-50"
          >
            {deleteSaving ? tr("Deleting…") : tr("Delete my account")}
          </button>
        </div>
      </Modal>
    </div>
  )
}
