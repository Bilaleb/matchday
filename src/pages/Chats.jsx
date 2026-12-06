import { ArrowLeft, Flag, Hash, ChevronRight, MessageCircle, Radio, Send, Users, Search, UserPlus, Check, X, Star } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store/AppStore'
import { Avatar, Badge, EmptyState } from '../components/ui'
import { PlayerProfileModal } from '../components/PlayerProfile'
import { VerifiedBadge } from '../components/VerifiedBadge'
import { dateLabel, dayLabel, kickoffCountdown, nowTime, timeLabel } from '../lib/utils'
import { tr } from '../lib/i18n'

// Small presence dot shared by every avatar in the chat screens.
function PresenceDot({ online }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0B0F19] ${
        online ? 'bg-emerald-400' : 'bg-white/25'
      }`}
    />
  )
}

export function Chats({ onOpenLobby, onOpenChannel, onOpenDm }) {
  const app = useApp()
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [profileId, setProfileId] = useState(null)
  const myLobbies = app.matches
    .filter((match) => match.squad.some((entry) => entry.playerId === app.me.id))
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))
  const unreadLobbies = myLobbies.reduce((sum, m) => sum + (m.unread || 0), 0)
  const unreadChannels = app.channels.reduce((sum, c) => sum + (c.unread || 0), 0)
  const unreadDms = app.dms.reduce((sum, d) => sum + (d.unread || 0), 0)
  const totalUnread = unreadLobbies + unreadChannels + unreadDms

  const lastMessage = (list) => list[list.length - 1]

  // Most recent conversations across DMs and match lobbies, newest first.
  const recentChats = [
    ...app.dms.map((dm) => {
      const player = app.playerById(dm.playerId)
      const last = lastMessage(dm.messages || [])
      return {
        key: `dm-${dm.id}`,
        type: 'dm',
        id: dm.playerId,
        name: player?.name || tr('Player'),
        player,
        last,
        at: last?.createdAt || null,
        unread: dm.unread || 0,
        preview: last
          ? `${last.authorId === app.me.id ? `${tr('You')}: ` : ''}${last.text}`
          : tr('No messages yet'),
      }
    }),
    ...myLobbies.map((match) => {
      const last = lastMessage(match.messages || [])
      return {
        key: `lobby-${match.id}`,
        type: 'lobby',
        id: match.id,
        name: match.venue,
        player: null,
        format: match.format,
        last,
        at: last?.createdAt || null,
        unread: match.unread || 0,
        preview: last?.text || tr('Lobby chat opened — say hello'),
      }
    }),
  ]
    .filter((chat) => chat.last)
    .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
    .slice(0, 6)

  return (
    <div className="pb-6">
      <header className="sticky top-0 z-30 -mx-4 mb-4 border-b border-white/[0.06] bg-[#0B0F19]/90 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-[22px] font-bold tracking-tight text-white">{tr("Chats")}</h1>
          {totalUnread > 0 && (
            <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-300">
              {totalUnread}{' '}{tr("unread")}{' '}</span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-white/45">{' '}{tr("Squad talk, subs and side-pitch gossip in one place.")}{' '}</p>
      </header>

      {recentChats.length > 0 && (
        <section className="mb-5">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
              {' '}{tr("Recent chats")}{' '}
            </h2>
            <span className="text-[10px] text-white/30">{tr("your last conversations")}</span>
          </div>
          <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
            {recentChats.map((chat) => (
              <button
                key={chat.key}
                onClick={() =>
                  chat.type === 'lobby' ? onOpenLobby(chat.id) : onOpenDm(chat.id)
                }
                className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-white/[0.03]"
              >
                {chat.type === 'lobby' ? (
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 font-display text-[10px] font-bold text-emerald-300">
                    {chat.format}
                  </span>
                ) : (
                  <span className="relative shrink-0">
                    <Avatar player={chat.player} size="sm" />
                    <PresenceDot online={chat.player?.online} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-semibold text-white">{chat.name}</span>
                    <span className="shrink-0 text-[9px] text-white/30">
                      {chat.at ? dateLabel(chat.at) : ''}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-white/45">{chat.preview}</span>
                </span>
                {chat.unread > 0 && (
                  <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-[#1a1002]">
                    {chat.unread}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{' '}{tr("Find players")}{' '}</h2>
          <span className="text-[10px] text-white/30">{tr("search & invite")}</span>
        </div>
        <div className="glass rounded-2xl p-3">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("Search by name or username")}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
            />
            <button
              onClick={() => setTerm(query.trim())}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500 text-[#04130d]"
              aria-label={tr("Search users")}
            >
              <Search size={15} />
            </button>
          </div>

          {(app.invites || []).filter((i) => i.toId === app.me.id && i.status === 'pending').length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-amber-300/90">{' '}{tr("Pending invites")}{' '}</p>
              {(app.invites || [])
                .filter((i) => i.toId === app.me.id && i.status === 'pending')
                .map((invite) => {
                  const player = app.playerById(invite.fromId)
                  return (
                    <div key={invite.id} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5">
                      <div className="relative">
                        <Avatar player={player} size="sm" />
                        <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0B0F19] ${player?.online ? 'bg-emerald-400' : 'bg-white/25'}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-white">
                          {player?.name}
                          {player?.verified && <VerifiedBadge size={13} className="ml-1" />}
                        </p>
                        <p className="text-[9.5px] text-white/40">@{player?.username} · {player?.online ? tr("Online") : tr("Offline")}</p>
                      </div>
                      <button
                        onClick={() => app.acceptInvite(invite.id)}
                        className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                        aria-label="Accept invite"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        onClick={() => app.declineInvite(invite.id)}
                        className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/50"
                        aria-label={tr("Decline invite")}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )
                })}
            </div>
          )}

          {term && (
            <div className="mt-3 space-y-2">
              {app.players
                .filter(
                  (p) =>
                    p.id !== app.me.id &&
                    (p.name.toLowerCase().includes(term.toLowerCase()) ||
                      (p.username || '').toLowerCase().includes(term.toLowerCase())),
                )
                .map((player) => {
                  const isFriend = (app.friends || []).includes(player.id)
                  const pendingOut = (app.invites || []).some(
                    (i) => i.fromId === app.me.id && i.toId === player.id && i.status === 'pending',
                  )
                  return (
                    <div key={player.id} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5">
                      <button
                        onClick={() => setProfileId(player.id)}
                        className="relative shrink-0"
                        aria-label={tr("View profile")}
                      >
                        <Avatar player={player} size="sm" />
                        <PresenceDot online={player?.online} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => setProfileId(player.id)}
                          className="flex max-w-full items-center gap-1 text-left text-[12px] font-semibold text-white"
                        >
                          <span className="truncate">{player.name}</span>
                          {player.verified && <VerifiedBadge size={13} />}
                        </button>
                        <p className="text-[9.5px] text-white/40">
                          @{player.username} · {player.reliability}{tr("% reliability")}{' '}</p>
                      </div>
                      {!isFriend && !pendingOut && (
                        <button
                          onClick={() => app.sendInvite(player.id)}
                          className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300"
                          aria-label={tr("Send invite")}
                        >
                          <UserPlus size={14} />
                        </button>
                      )}
                      {pendingOut && (
                        <span className="text-[9px] font-semibold text-amber-300">{tr("Pending")}</span>
                      )}
                      <button
                        onClick={() => {
                          app.ensureDm(player.id)
                          onOpenDm(player.id)
                        }}
                        className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-white/70"
                        aria-label={tr("Chat")}
                      >
                        <MessageCircle size={14} />
                      </button>
                    </div>
                  )
                })}
              {app.players.filter(
                (p) =>
                  p.id !== app.me.id &&
                  (p.name.toLowerCase().includes(term.toLowerCase()) ||
                    (p.username || '').toLowerCase().includes(term.toLowerCase())),
              ).length === 0 && (
                <p className="py-2 text-center text-[11px] text-white/40">{tr("No players found")}</p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{' '}{tr("Match lobbies")}{' '}</h2>
          <span className="text-[10px] text-emerald-400/80">{myLobbies.length}{' '}{tr("active")}</span>
        </div>
        <div className="space-y-2">
          {myLobbies.length === 0 && (
            <EmptyState
              icon={<Users size={18} />}
              title={tr("No lobbies yet")}
              body="Join a match from Explore and its group chat will show up here."
            />
          )}
          {myLobbies.map((match) => {
            const last = lastMessage(match.messages)
            const author = last?.authorId ? app.playerById(last.authorId) : null
            return (
              <button
                key={match.id}
                onClick={() => onOpenLobby(match.id)}
                className="glass flex w-full items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.995]"
              >
                <div className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500/15 font-display text-[11px] font-bold text-emerald-300">
                  {match.format}
                  <span className="absolute -bottom-1 -right-1 rounded-full border border-[#0B0F19] bg-[#0B0F19] px-1 text-[7.5px] font-bold text-white/70">
                    {match.squad.length}/{match.maxPlayers}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[12.5px] font-semibold text-white">{match.venue}</p>
                    {match.unread > 0 && (
                      <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-[#1a1002]">
                        {match.unread}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] text-white/45">
                    {last
                      ? `${last.system ? '' : `${author?.name.split(' ')[0] || 'You'}: `}${last.text}`
                      : tr("Lobby chat opened — say hello")}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[9px] font-medium text-emerald-300/80">
                    <Radio size={8} /> {kickoffCountdown(match.kickoff)}
                    <span className="text-white/25">·</span>
                    <span className="text-white/35">
                      {dayLabel(match.kickoff)} {timeLabel(match.kickoff)}
                    </span>
                  </p>
                </div>
                <ChevronRight size={14} className="shrink-0 text-white/25" />
              </button>
            )
          })}
        </div>
      </section>

      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{' '}{tr("Locker room channels")}{' '}</h2>
          <span className="text-[10px] text-white/30">{app.channels.length}{' '}{tr("channels")}</span>
        </div>
        <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          {app.channels.map((channel) => {
            const last = lastMessage(channel.messages)
            return (
              <button
                key={channel.id}
                onClick={() => onOpenChannel(channel.id)}
                className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-white/[0.03]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-white/60">
                  <Hash size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[12.5px] font-semibold text-white">{channel.slug}</p>
                    {channel.unread > 0 && (
                      <span className="rounded-full bg-emerald-500 px-1.5 text-[8.5px] font-bold text-[#04130d]">{' '}{tr("new")}{' '}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] text-white/40">
                    {last?.text || channel.description}
                  </p>
                </div>
                <span className="shrink-0 text-[9px] text-white/30">
                  {(channel.members / 1000).toFixed(1)}k
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{' '}{tr("Direct messages")}{' '}</h2>
          <Badge tone="pitch">{tr("Recruit ringers")}</Badge>
        </div>
        <div className="space-y-2">
          {app.dms.length === 0 && (
            <EmptyState
              icon={<MessageCircle size={18} />}
              title={tr("No chats yet")}
              body={tr("Find a player above and send them a message.")}
            />
          )}
          {app.dms.map((dm) => {
            const player = app.playerById(dm.playerId)
            const last = lastMessage(dm.messages)
            return (
              <div
                key={dm.id}
                className="glass flex w-full items-center gap-3 rounded-2xl p-3"
              >
                <button
                  onClick={() => setProfileId(player?.id)}
                  className="relative shrink-0"
                  aria-label={tr("View profile")}
                >
                  <Avatar player={player} size="sm" />
                  <PresenceDot online={player?.online} />
                </button>
                <button
                  onClick={() => onOpenDm(player.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-[12.5px] font-semibold text-white">
                      <span className="truncate">{player?.name}</span>
                      {player?.verified && <VerifiedBadge size={13} />}
                    </span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-white/45">
                      {last?.authorId === app.me.id ? `${tr('You')}: ` : ''}
                      {last?.text}
                    </span>
                    <span
                      className={`mt-0.5 block text-[9px] ${
                        player?.online ? 'text-emerald-300/80' : 'text-white/30'
                      }`}
                    >
                      {player?.online ? tr('Online') : tr('Offline')}
                    </span>
                  </span>
                  {dm.unread > 0 ? (
                    <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-[#1a1002]">
                      {dm.unread}
                    </span>
                  ) : (
                    <span className="shrink-0 text-[9px] text-white/25">{last?.t}</span>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <PlayerProfileModal
        playerId={profileId}
        onClose={() => setProfileId(null)}
        onMessage={(playerId) => onOpenDm(playerId)}
      />
    </div>
  )
}

export function ChatRoom({ kind, id, onBack, onOpenDm }) {
  const app = useApp()
  const isChannel = kind === 'channel'
  const channel = isChannel ? app.channels.find((c) => c.id === id) : null
  const dm = !isChannel ? app.dms.find((d) => d.playerId === id) : null
  const player = dm ? app.playerById(dm.playerId) : app.playerById(id)
  const [draft, setDraft] = useState('')
  const [profileId, setProfileId] = useState(null)
  const endRef = useRef(null)

  useEffect(() => {
    if (isChannel) app.markChannelRead(id)
    else app.ensureDm(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kind])

  useEffect(() => {
    if (!isChannel && dm?.id) app.markDmRead(dm.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dm?.id])

  const messages = isChannel ? channel?.messages || [] : dm?.messages || []

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  const send = (event) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    if (isChannel) app.sendChannelMessage(id, text)
    else if (dm) app.sendDm(dm.id, text)
    setDraft('')
  }

  if (!channel && !dm) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-white/60">{tr("Conversation not found")}</p>
        <button onClick={onBack} className="text-xs font-semibold text-emerald-400">{' '}{tr("Go back")}{' '}</button>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="-mx-4 flex items-center gap-3 border-b border-white/[0.06] bg-[#0B0F19]/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <button
          onClick={onBack}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white transition active:bg-white/15"
          aria-label={tr("Back")}
        >
          <ArrowLeft size={17} />
        </button>
        {isChannel ? (
          <>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.06] text-white/70">
              <Hash size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[14px] font-semibold text-white">
                {channel.slug}
              </p>
              <p className="truncate text-[10px] text-white/40">
                {channel.members.toLocaleString()}{' '}{tr("members ·")}{' '}{channel.description}
              </p>
            </div>
          </>
        ) : (
          <>
            <button
              onClick={() => setProfileId(player?.id)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              aria-label={tr("View profile")}
            >
              <span className="relative shrink-0">
                <Avatar player={player} size="sm" />
                <PresenceDot online={player?.online} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 font-display text-[14px] font-semibold text-white">
                  <span className="truncate">{player?.name}</span>
                  {player?.verified && <VerifiedBadge size={14} />}
                </span>
                <span className="block text-[10px] text-white/40">
                  {player?.position} · {player?.reliability}{tr("% reliability")}{' '}</span>
              </span>
            </button>
            <button
              onClick={() => {
                if (window.confirm('Report this player to moderators?')) app.reportPlayer(player.id, 'Reported from chat')
              }}
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.05] text-white/50"
              aria-label={tr("Report player")}
            >
              <Flag size={13} />
            </button>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-wider ${
                player?.online
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-white/[0.07] text-white/45'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  player?.online ? 'bg-emerald-400' : 'bg-white/30'
                }`}
              />
              {player?.online ? tr('Online') : tr('Offline')}
            </span>
          </>
        )}
      </header>

      <div className="-mx-4 flex-1 space-y-3 overflow-y-auto px-4 py-4 no-scrollbar">
        {isChannel && (
          <div className="mb-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <p className="text-[10.5px] leading-relaxed text-white/40">{' '}{tr("Public channel for")}{' '}{channel.description.toLowerCase()}{tr(". Be useful, be quick, no spam.")}{' '}</p>
          </div>
        )}
        {messages.map((message) => {
          const author = app.playerById(message.authorId)
          const mine = message.authorId === app.me.id
          if (message.system) {
            return (
              <div key={message.id} className="flex justify-center">
                <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[9.5px] text-white/50">
                  {message.text}
                </span>
              </div>
            )
          }
          return (
            <div key={message.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
              {!mine && (
                <button
                  onClick={() => author?.id && setProfileId(author.id)}
                  className="shrink-0"
                  aria-label={tr("View profile")}
                >
                  <Avatar player={author} size="xs" />
                </button>
              )}
              <div className={`max-w-[78%] ${mine ? 'text-right' : ''}`}>
                <div className={`flex items-baseline gap-1.5 ${mine ? 'justify-end' : ''}`}>
                  <button
                    onClick={() => author?.id && setProfileId(author.id)}
                    className="text-[10px] font-semibold text-white/75"
                  >
                    {mine ? tr("You") : author?.name}
                  </button>
                  <span className="text-[8.5px] text-white/30">{message.t}</span>
                </div>
                <div
                  className={`mt-1 inline-block rounded-2xl px-3 py-2 text-left text-[11.5px] leading-relaxed ${
                    mine
                      ? 'rounded-tr-sm bg-emerald-500/20 text-emerald-50'
                      : 'rounded-tl-sm border border-white/[0.07] bg-white/[0.055] text-white/85'
                  }`}
                >
                  {message.text}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={send}
        className="-mx-4 flex items-center gap-2 border-t border-white/[0.06] bg-[#0B0F19]/95 px-4 py-3 backdrop-blur-xl"
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={isChannel ? `Message ${channel.slug}` : `Message ${player?.name.split(' ')[0]}`}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-[12px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500 text-[#04130d] disabled:opacity-40"
          aria-label={tr("Send")}
        >
          <Send size={15} />
        </button>
      </form>

      <PlayerProfileModal
        playerId={profileId}
        onClose={() => setProfileId(null)}
        onMessage={(playerId) => onOpenDm?.(playerId)}
      />
    </div>
  )
}
