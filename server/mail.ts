import nodemailer from 'nodemailer'

/** One mailbox for every website, or one per website: SMTP_URL_DUBAIHOLIDAYS wins over SMTP_URL for that site. */
const key = (slug: string) => slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')
const box = (slug: string) => {
  const own = process.env[`SMTP_URL_${key(slug)}`], url = own || process.env.SMTP_URL; if (!url) return null
  let user = ''; try { user = decodeURIComponent(new URL(url).username) } catch { return null }
  const from = (own && process.env[`MAIL_FROM_${key(slug)}`]) || (!own && process.env.MAIL_FROM) || (user.includes('@') ? user : '')
  return from ? { url, from } : null
}
export const mailFrom = (slug: string) => box(slug)?.from || ''
export interface Mail { slug: string; name: string; to: string[]; replyTo?: string; subject: string; html: string; text: string; files: { name: string; data: string }[] }
export async function sendMail(m: Mail) {
  const b = box(m.slug); if (!b) throw new Error('Email is not set up')
  const t = nodemailer.createTransport({ url: b.url, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000 })
  try {
    return await t.sendMail({ from: { name: m.name, address: b.from }, to: m.to, replyTo: m.replyTo || undefined, subject: m.subject, html: m.html, text: m.text, disableFileAccess: true, disableUrlAccess: true, attachments: m.files.map((f) => ({ filename: f.name, content: Buffer.from(f.data, 'base64'), contentType: 'application/pdf' })) })
  } finally { t.close() }
}
