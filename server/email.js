/**
 * Auth emails (signup verification codes and password resets).
 *
 * Sends through Gmail SMTP by default, from EMAIL_USER (falling back to the
 * project's noreply address). EMAIL_PASSWORD must be a Gmail App Password —
 * a normal account password is refused by Google.
 *
 * When no app password is configured the code is written to the server log
 * instead, so local development still works. Set EMAIL_PASSWORD to deliver
 * real email.
 */
import nodemailer from 'nodemailer'
import { HttpError } from './db.js'

const DEFAULT_SENDER = 'bilalelaouab16+noreply@gmail.com'

const sender = () => process.env.EMAIL_FROM || DEFAULT_SENDER

export function emailConfigured() {
  return Boolean(process.env.EMAIL_USER && (process.env.EMAIL_PASSWORD || process.env.SMTP_PASSWORD))
}

function getTransport() {
  const port = Number(process.env.SMTP_PORT || 465)
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE !== 'false' : port === 465,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD || process.env.SMTP_PASSWORD || '' },
  })
}

const SUBJECTS = {
  verification: 'Your Matchday verification code',
  reset: 'Reset your Matchday password',
  email: 'Confirm your new Matchday email',
}

const INTROS = {
  verification: 'Use this code to finish creating your Matchday account.',
  reset: 'Use this code to choose a new Matchday password.',
  email: 'Use this code to confirm this address for your Matchday account.',
}

/**
 * Send a 6-digit code. Returns { delivered } — false when SMTP is not
 * configured and the code was only logged for local development.
 */
export async function sendAuthCode(to, code, purpose = 'verification') {
  const subject = SUBJECTS[purpose] || SUBJECTS.verification
  const intro = INTROS[purpose] || INTROS.verification

  if (!emailConfigured()) {
    console.warn(
      `[matchday] email is not configured — ${purpose} code for ${to} is ${code}. ` +
        'Set EMAIL_USER and EMAIL_PASSWORD to send it by email.',
    )
    return { delivered: false }
  }

  const text = `${intro}\n\n${code}\n\nThis code expires in 10 minutes. If you did not ask for it, ignore this email.`
  const html = `<!doctype html><html><body style="margin:0;background:#0b0f19;padding:32px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e9edf5">
  <div style="max-width:420px;margin:0 auto;background:#111827;border:1px solid rgba(255,255,255,0.08);border-radius:20px;padding:28px">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#34d399;font-weight:700">Matchday</p>
    <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#ffffff">${subject}</h1>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:rgba(255,255,255,0.62)">${intro}</p>
    <p style="margin:0 0 18px;padding:14px;text-align:center;font-size:28px;letter-spacing:0.32em;font-weight:800;background:rgba(16,185,129,0.12);border:1px solid rgba(52,211,153,0.35);border-radius:14px;color:#a7f3d0">${code}</p>
    <p style="margin:0;font-size:11px;line-height:1.6;color:rgba(255,255,255,0.38)">This code expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>
  </div>
</body></html>`

  try {
    await getTransport().sendMail({ from: sender(), to, subject, text, html })
    return { delivered: true }
  } catch (failure) {
    console.error('[matchday] could not send auth email:', failure?.message || failure)
    throw new HttpError(502, 'Could not send the email — try again in a moment')
  }
}

/**
 * A short "something changed on your account" note (password or email). Best
 * effort: a mail problem must never fail the change the user just made.
 */
export async function sendSecurityNotice(to, { subject, text }) {
  if (!to) return { delivered: false }
  if (!emailConfigured()) {
    console.warn(`[matchday] email is not configured — notice "${subject}" for ${to} was not sent.`)
    return { delivered: false }
  }
  try {
    await getTransport().sendMail({
      from: sender(),
      to,
      subject,
      text: `${text}\n\n— Matchday`,
    })
    return { delivered: true }
  } catch (failure) {
    console.error('[matchday] could not send security notice:', failure?.message || failure)
    return { delivered: false }
  }
}
