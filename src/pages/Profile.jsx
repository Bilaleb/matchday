import { useEffect, useRef, useState } from 'react'
import {
  Award,
  Camera,
  ChevronRight,
  Footprints,
  Heart,
  MapPin,
  Medal,
  Pencil,
  Settings,
  Shield,
  Star,
  Trophy,
} from 'lucide-react'
import { useApp } from '../store/AppStore'
import { api } from '../lib/api'
import { tr, useLanguage } from '../lib/i18n'
import { Avatar, Badge, Modal, Pill, SectionTitle } from '../components/ui'
import { Emblem } from '../components/Logo'
import { VerifiedBadge } from '../components/VerifiedBadge'
import {
  AdminConsole,
  AppealCard,
  NotificationPrefsCard,
  ReferralCard,
  TeamAvailability,
} from '../components/FeaturePanels'
import { dateLabel } from '../lib/utils'
import { readAvatarFile } from '../lib/avatar'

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
            <Star size={11} />{' '}{tr("Vote locked")}{' '}</span>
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

export function Profile({ onOpenAccount }) {
  const app = useApp()
  const me = app.me
  const mvpTotal = me.mvps + app.history.filter((h) => h.votedFor === me.id).length
  const reliability = Math.min(99, me.reliability)
  const [teams, setTeams] = useState([])
  const [teamName, setTeamName] = useState('')
  const [teamMembers, setTeamMembers] = useState('')
  const [inviteTeamId, setInviteTeamId] = useState('')
  const [inviteMatchId, setInviteMatchId] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [editPositions, setEditPositions] = useState([])
  const [editSkill, setEditSkill] = useState(3)
  const [savingEdit, setSavingEdit] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoInput = useRef(null)

  const openEdit = () => {
    setEditPositions(me.preferredPositions?.length ? me.preferredPositions : [me.position])
    setEditSkill(me.skillRating ? Number(me.skillRating) : 3)
    setEditOpen(true)
  }

  const togglePosition = (pos) => {
    setEditPositions((current) =>
      current.includes(pos) ? current.filter((p) => p !== pos) : [...current, pos],
    )
  }

  const saveEdit = async () => {
    if (editPositions.length === 0) {
      app.showToast('Pick at least one position')
      return
    }
    setSavingEdit(true)
    try {
      await app.updateProfile({ preferredPositions: editPositions, skillRating: editSkill })
      app.showToast('Profile updated')
      setEditOpen(false)
    } catch (error) {
      app.showToast(error.message || 'Could not save profile')
    } finally {
      setSavingEdit(false)
    }
  }

  const changePhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPhotoBusy(true)
    try {
      const avatar = await readAvatarFile(file)
      await app.updateProfile({ avatar })
      app.showToast(tr('Profile photo updated'))
    } catch (error) {
      app.showToast(tr(error.message) || tr('Could not update photo'))
    } finally {
      setPhotoBusy(false)
    }
  }

  const removePhoto = async () => {
    setPhotoBusy(true)
    try {
      await app.updateProfile({ avatar: null })
      app.showToast(tr('Profile photo removed'))
    } catch {
      app.showToast(tr('Could not update photo'))
    } finally {
      setPhotoBusy(false)
    }
  }

  const loadTeams = () => {
    api.listTeams().then((d) => setTeams(d?.teams || [])).catch(() => {})
  }
  useEffect(() => {
    loadTeams()
  }, [])

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/90 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[22px] font-bold tracking-tight text-white">{tr("Profile")}</h1>
          <button
            onClick={onOpenAccount}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 transition active:bg-white/15"
            aria-label={tr("Account settings")}
          >
            <Settings size={17} />
          </button>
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
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={photoBusy}
              className="relative block rounded-full disabled:opacity-70"
              aria-label={tr('Change photo')}
            >
              <Avatar player={me} size="xl" className="ring-4 ring-emerald-400/20" />
              <span className="absolute -right-0.5 top-0 grid h-7 w-7 place-items-center rounded-full border border-white/15 bg-[#0B0F19] text-emerald-300 shadow-lg">
                <Camera size={13} />
              </span>
            </button>
            <input
              ref={photoInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={changePhoto}
              className="hidden"
            />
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
        <SectionTitle
          action={<span className="text-[10px] text-white/35">{app.history.length}{' '}{tr("played")}</span>}
        >{' '}{tr("Match history")}{' '}</SectionTitle>
        <div className="space-y-2.5">
          {app.history.map((entry) => (
            <div key={entry.id} className="glass rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-white">{entry.venue}</p>
                  <p className="mt-0.5 text-[10px] text-white/40">
                    {dateLabel(entry.date)} · {entry.format}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-[15px] font-bold text-white">
                    {entry.scoreFor}
                    <span className="mx-1 text-white/30">-</span>
                    {entry.scoreAgainst}
                  </span>
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-lg border text-[10px] font-bold ${RESULT_TONE[entry.result]}`}
                  >
                    {entry.result}
                  </span>
                </div>
              </div>
              <MvpVote entry={entry} />
            </div>
          ))}
        </div>
      </div>

      <ReferralCard />
      <AppealCard />

      <div className="mt-5">
        <SectionTitle
          action={
            <button
              onClick={openEdit}
              className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-emerald-300"
            >
              <Pencil size={10} />{' '}{tr("Edit")}{' '}</button>
          }
        >{' '}{tr("Player details")}{' '}</SectionTitle>
        <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          {[
            { icon: MapPin, label: 'Preferred position', value: me.position },
            { icon: Footprints, label: 'Dominant foot', value: me.foot },
            { icon: Award, label: 'On Matchday since', value: me.since },
            { icon: Shield, label: 'Games completed', value: `${me.matches} matches` },
            { icon: Star, label: 'Skill rating', value: me.skillRating ? `${Number(me.skillRating).toFixed(1)}/5` : '—' },
            { icon: Footprints, label: 'Preferred positions', value: (me.preferredPositions || []).join(', ') || me.position },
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
        <SectionTitle>{tr("My teams")}</SectionTitle>
        <div className="glass rounded-2xl p-3.5 space-y-3">
          <div className="flex gap-2">
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder={tr("Team name")}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
            <input
              value={teamMembers}
              onChange={(e) => setTeamMembers(e.target.value)}
              placeholder={tr("Member ids (comma)")}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
            <button
              disabled={!teamName.trim()}
              onClick={async () => {
                if (!teamName.trim()) return
                const ids = teamMembers.split(',').map((s) => s.trim()).filter(Boolean)
                try {
                  await app.createTeam(teamName.trim(), ids)
                } catch (error) {
                  app.showToast(error.message || 'Could not create team')
                }
                setTeamName('')
                setTeamMembers('')
                loadTeams()
              }}
              className="rounded-xl bg-emerald-500/20 px-3 py-2 text-[10px] font-bold text-emerald-300 transition disabled:cursor-not-allowed disabled:opacity-35"
            >{' '}{tr("Create")}{' '}</button>
          </div>
          {teams.map((team) => (
            <div key={team.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
              <p className="text-[12px] font-semibold text-white">{team.name}</p>
              <p className="text-[9.5px] text-white/40">{team.memberIds?.length || 0}{' '}{tr("members")}</p>
              <div className="mt-2 flex gap-2">
                <select
                  value={inviteMatchId}
                  onChange={(e) => setInviteMatchId(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] text-white"
                >
                  <option value="">{tr("Select match")}</option>
                  {app.matches.filter((m) => m.hostId === app.me.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.venue}</option>
                  ))}
                </select>
                <button
                  onClick={async () => {
                    if (!inviteMatchId) return
                    await api.inviteTeamToMatch(team.id, inviteMatchId)
                    app.showToast?.('Team invited')
                    loadTeams()
                  }}
                  className="rounded-xl bg-emerald-500/20 px-3 py-1.5 text-[10px] font-bold text-emerald-300"
                >{' '}{tr("Invite")}{' '}</button>
              </div>
              <TeamAvailability team={team} />
            </div>
          ))}
          {teams.length === 0 && <p className="text-[11px] text-white/40">{tr("No teams yet.")}</p>}
        </div>
      </div>

      <AdminConsole />
      <NotificationPrefsCard />

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={tr("Edit player details")}>
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
            <Avatar player={me} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold text-white">{tr('Profile photo')}</p>
              <p className="text-[9.5px] text-white/40">{tr('A clear square photo works best.')}</p>
            </div>
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={photoBusy}
              className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300 disabled:opacity-50"
            >
              {tr('Change photo')}
            </button>
            {me.avatarUrl && (
              <button
                type="button"
                onClick={removePhoto}
                disabled={photoBusy}
                className="rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[10px] font-semibold text-white/60 disabled:opacity-50"
              >
                {tr('Remove')}
              </button>
            )}
          </div>
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-white/40">{tr("Preferred positions")}</p>
            <div className="grid grid-cols-4 gap-1.5">
              {['GK', 'DEF', 'MID', 'FWD'].map((pos) => {
                const active = editPositions.includes(pos)
                return (
                  <button
                    key={pos}
                    onClick={() => togglePosition(pos)}
                    aria-pressed={active}
                    aria-label={`Preferred position ${pos}`}
                    className={`rounded-xl border py-2 text-[11px] font-bold transition ${
                      active
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                        : 'border-white/10 bg-white/5 text-white/50'
                    }`}
                  >
                    {pos}
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">{tr("Skill rating")}</p>
              <span className="text-[12px] font-bold text-emerald-300">{Number(editSkill).toFixed(1)}/5</span>
            </div>
            <input
              type="range"
              min="1"
              max="5"
              step="0.5"
              value={editSkill}
              onChange={(e) => setEditSkill(Number(e.target.value))}
              aria-label={tr("Skill rating out of 5")}
              className="h-6 w-full cursor-pointer accent-emerald-400"
            />
          </div>
          <button
            onClick={saveEdit}
            disabled={savingEdit}
            className="w-full rounded-xl bg-emerald-500/25 py-2.5 text-[12px] font-bold text-emerald-300 disabled:opacity-40"
          >
            {savingEdit ? tr("Saving…") : tr("Save changes")}
          </button>
        </div>
      </Modal>

    </div>
  )
}