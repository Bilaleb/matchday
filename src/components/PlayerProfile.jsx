import {
  Footprints,
  Heart,
  MapPin,
  MessageCircle,
  Shield,
  Star,
  Trophy,
  UserPlus,
} from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../store/AppStore'
import { tr } from '../lib/i18n'
import { Avatar, Badge, Modal } from './ui'
import { VerifiedBadge } from './VerifiedBadge'

/**
 * Compact public profile shown when someone taps a name or avatar in chat.
 * Everything here comes from the bootstrap payload: no extra request needed.
 */
export function PlayerProfileModal({ playerId, onClose, onMessage }) {
  const app = useApp()
  const player = playerId ? app.playerById(playerId) : null
  const [busy, setBusy] = useState(false)
  const isMe = player?.id === app.me?.id
  const isFriend = (app.friends || []).includes(player?.id)
  const invitePending = (app.invites || []).some(
    (invite) =>
      invite.fromId === app.me?.id && invite.toId === player?.id && invite.status === 'pending',
  )

  const invite = async () => {
    if (!player || busy) return
    setBusy(true)
    try {
      await app.sendInvite(player.id)
      app.showToast(tr('Invite sent'))
    } catch (error) {
      app.showToast(error.message || tr('Could not send invite'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={Boolean(player)} onClose={onClose} title={tr('Player profile')}>
      {!player ? null : (
        <div className="space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="relative">
              <Avatar player={player} size="lg" className="ring-4 ring-emerald-400/20" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#0B0F19] ${
                  player.online ? 'bg-emerald-400' : 'bg-white/25'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h3 className="flex items-center gap-1 font-display text-[18px] font-bold leading-tight text-white">
                <span className="truncate">{player.name}</span>
                {player.verified && <VerifiedBadge size={16} />}
              </h3>
              <p className="mt-0.5 truncate text-[11px] text-white/45">@{player.username || 'player'}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold">
                <span className={player.online ? 'text-emerald-300' : 'text-white/40'}>
                  {player.online ? tr('Online') : tr('Offline')}
                </span>
                {player.neighborhood && (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="flex items-center gap-1 text-white/45">
                      <MapPin size={10} /> {player.neighborhood}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-black/25">
            {[
              { label: tr('Matches'), value: player.matches ?? 0, icon: Shield },
              { label: tr('MVPs'), value: player.mvps ?? 0, icon: Trophy },
              { label: tr('Reliability'), value: `${player.reliability ?? 0}%`, icon: Heart },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="px-2 py-2.5 text-center">
                <Icon size={11} className="mx-auto text-emerald-300/80" />
                <p className="mt-1 font-display text-[15px] font-bold leading-none text-white">{value}</p>
                <p className="mt-1 text-[8px] font-semibold uppercase tracking-wider text-white/35">
                  {label}
                </p>
              </div>
            ))}
          </div>

          {player.bio && (
            <p className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-[11.5px] leading-relaxed text-white/60">
              {player.bio}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            <Badge tone="pitch">
              <Footprints size={9} /> {player.position || '—'}
            </Badge>
            {player.foot && <Badge>{tr('Dominant foot')}: {player.foot}</Badge>}
            {player.skillRating ? (
              <Badge tone="amber">
                <Star size={9} /> {Number(player.skillRating).toFixed(1)}/5
              </Badge>
            ) : null}
            {player.since && <Badge>{player.since}</Badge>}
          </div>

          {(player.preferredPositions || []).length > 0 && (
            <div>
              <p className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/35">
                {tr('Preferred positions')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {player.preferredPositions.map((position) => (
                  <span
                    key={position}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-semibold text-white/70"
                  >
                    {position}
                  </span>
                ))}
              </div>
            </div>
          )}

          {!isMe && (
            <div className="flex gap-2">
              <button
                onClick={() => {
                  app.ensureDm(player.id)
                  onMessage?.(player.id)
                  onClose?.()
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-[12px] font-bold text-[#04130d]"
              >
                <MessageCircle size={14} /> {tr('Message')}
              </button>
              {!isFriend && !invitePending && (
                <button
                  onClick={invite}
                  disabled={busy}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 py-2.5 text-[12px] font-bold text-emerald-300 disabled:opacity-50"
                >
                  <UserPlus size={14} /> {tr('Invite')}
                </button>
              )}
              {invitePending && (
                <span className="flex flex-1 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10 py-2.5 text-[11px] font-semibold text-amber-300">
                  {tr('Invite pending')}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
