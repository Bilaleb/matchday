export function inviteUrl(matchId) {
  return `${window.location.origin}${window.location.pathname}#/match/${matchId}`
}

export async function shareInvite(match) {
  const url = inviteUrl(match.id)
  const payload = {
    title: `${match.venue} · ${match.format} on Matchday`,
    text: `We need players for ${match.format} at ${match.venue}. Kickoff ${new Date(
      match.kickoff,
    ).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.`,
    url,
  }

  if (navigator.share) {
    try {
      await navigator.share(payload)
      return { ok: true, method: 'share' }
    } catch (error) {
      if (error?.name === 'AbortError') return { ok: false, method: 'cancelled' }
    }
  }

  try {
    await navigator.clipboard.writeText(url)
    return { ok: true, method: 'clipboard' }
  } catch {
    return { ok: false, method: 'failed', url }
  }
}
