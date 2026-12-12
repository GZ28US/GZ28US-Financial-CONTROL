/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — A CAIXA DE SAÍDA DAS CONVERSAS NOVAS (29/11/2026, Márcio via Parts Chasing / Quotes: «yes, send the request to App Development,
// option 2» — Gmail vira o padrão das conversas NOVAS; o Hotmail fica só para responder dentro das threads que já moram lá).
// Por quê: o gz28us@hotmail.com devolve, de forma intermitente, «550 5.7.501 Spam abuse detected from IP range» — é o IP de saída da
// Microsoft, não o conteúdo. Em 29/11 18:46 Orlando um e-mail à MechTech voltou duas vezes pelo slot 1 e saiu de primeira pelo slot 4.
// Tudo que o app manda por conta própria a um cliente (link do documento, PDF da invoice/quote, avisos do portal) é conversa nova → sai daqui.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getMailAuth, freshAccessToken, mailProvider } from './streamMail.server'

export const NEW_MAIL_SLOT = 4   // gz28us@gmail.com
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
export type OutAttachment = { name: string; contentType?: string; base64: string }

const encSubject = (s: string) => /[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=` : s
const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function buildMime(o: { from: string; to: string[]; cc?: string[]; subject: string; html: string; attachments?: OutAttachment[]; extraHeaders?: string[] }): string {
  const headers = [`From: ${o.from}`, `To: ${o.to.join(', ')}`, ...(o.cc?.length ? [`Cc: ${o.cc.join(', ')}`] : []), `Subject: ${encSubject(o.subject)}`, ...(o.extraHeaders || []), 'MIME-Version: 1.0']
  const htmlPart = ['Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', Buffer.from(o.html, 'utf8').toString('base64')].join('\r\n')
  const atts = o.attachments || []
  if (!atts.length) return [...headers, htmlPart].join('\r\n')
  const boundary = 'gz28-' + Math.random().toString(36).slice(2)
  return [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, htmlPart,
    ...atts.flatMap(a => [`--${boundary}`, `Content-Type: ${a.contentType || 'application/octet-stream'}; name="${a.name}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${a.name}"`, '', a.base64]),
    `--${boundary}--`].join('\r\n')
}

// NOME E RODAPÉ DA CAIXA (11/12/2026, Márcio: «I want the footer to have all my infos, everywhere»). A API do Gmail manda o
// MIME cru: sem isto o e-mail sai só com o endereço no From e SEM a assinatura que a pessoa configurou no Gmail. A fonte é
// UMA só — o próprio Gmail (Configurações → Assinatura / «Send mail as» → nome); o app só lê (sendAs.get aceita o escopo
// mail.google.com). Sem assinatura configurada, nada muda. Falha de leitura → segue sem, nunca trava um envio.
// Nome: o do Gmail vence; vazio (a conta principal devolve "" mesmo com o nome trocado na tela, provado 11/12) → stream_mail_auth.display_name.
export async function gmailIdentity(token: string, account: string, fallbackName?: string | null): Promise<{ from: string; signature: string }> {
  try {
    const r = await fetch(`${API}/settings/sendAs/${encodeURIComponent(account)}`, { headers: { Authorization: `Bearer ${token}` } })
    const j: any = r.ok ? await r.json() : null
    const name = String(j?.displayName || fallbackName || '').replace(/[\r\n"]/g, '').trim()
    return { from: name ? `"${encSubject(name)}" <${account}>`.replace(/^"(=\?.*\?=)"/, '$1') : account, signature: String(j?.signature || '').trim() }
  } catch { const n = String(fallbackName || '').replace(/[\r\n"]/g, '').trim(); return { from: n ? `"${encSubject(n)}" <${account}>`.replace(/^"(=\?.*\?=)"/, '$1') : account, signature: '' } }
}

// Corpo + assinatura: a assinatura entra antes da citação de uma resposta (como o Gmail faz), e nunca duas vezes.
export function withSignature(html: string, signature: string): string {
  if (!signature || html.includes(signature)) return html
  const sig = `<br><div class="gmail_signature">${signature}</div>`
  const q = html.search(/<br><br><div>On [^<]*wrote:<\/div><blockquote/i)
  return q >= 0 ? html.slice(0, q) + sig + html.slice(q) : html + sig
}

// Uma conversa NOVA pelo Gmail. Devolve null se saiu, ou o motivo. Não espera devolução (quem chama está numa tela ou num robô).
export async function sendNewMail(db: SupabaseClient, o: { to: string | string[]; cc?: string[]; subject: string; html: string; attachments?: OutAttachment[] }): Promise<string | null> {
  const auth = await getMailAuth(db, NEW_MAIL_SLOT)
  if (!auth?.refresh_token) return 'mailbox not connected (gmail, slot 4)'
  if (mailProvider(auth) !== 'gmail') return 'slot 4 is not a Gmail box'
  const token = await freshAccessToken(db, auth)
  if (!token) return 'mail token refresh failed (gmail, slot 4)'
  const id = await gmailIdentity(token, String(auth.account || 'gz28us@gmail.com'), (auth as any).display_name)
  const raw = b64url(buildMime({ from: id.from, to: Array.isArray(o.to) ? o.to : [o.to], cc: o.cc, subject: o.subject, html: withSignature(o.html, id.signature), attachments: o.attachments }))
  const r = await fetch(`${API}/messages/send`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }) })
  const j: any = await r.json().catch(() => null)
  return r.ok && j?.id ? null : `gmail ${r.status}: ${String(j?.error?.message || 'send failed').slice(0, 200)}`
}

// DEVOLUÇÃO no Gmail: o aviso do mailer-daemon entra NA MESMA THREAD do envio. Espera até ~16 s e devolve o trecho do motivo, ou null.
export async function gmailBounce(token: string, threadId: string, sentId: string, waitMs = 16000): Promise<{ checked: boolean; bounce: { reason: string; failed: string[] } | null; error?: string }> {
  const H = { Authorization: `Bearer ${token}` }
  const until = Date.now() + waitMs
  let lastErr = ''
  for (;;) {
    try {
      const t: any = await (await fetch(`${API}/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=X-Failed-Recipients`, { headers: H })).json()
      if (t?.error) lastErr = String(t.error.message || '').slice(0, 120)
      for (const m of t?.messages || []) {
        if (m.id === sentId) continue
        const hdr = (n: string) => (m.payload?.headers || []).find((h: any) => String(h.name).toLowerCase() === n.toLowerCase())?.value || ''
        if (/mailer-daemon|postmaster/i.test(hdr('From'))) {
          return { checked: true, bounce: { reason: String(m.snippet || 'delivery failed').slice(0, 240), failed: hdr('X-Failed-Recipients').split(',').map((s: string) => s.trim()).filter(Boolean) } }
        }
      }
      if (!t?.error) lastErr = ''
    } catch (e) { lastErr = String((e as Error).message).slice(0, 120) }
    if (Date.now() >= until) break
    await new Promise(res => setTimeout(res, 4000))
  }
  return lastErr ? { checked: false, bounce: null, error: lastErr } : { checked: true, bounce: null }
}
