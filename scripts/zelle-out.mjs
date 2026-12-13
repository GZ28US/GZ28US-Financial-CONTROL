// Zelles ENVIADOS pela Regions a uma pessoa, lidos dos avisos «Your payment to X is complete» (caixa 1, gz28us@hotmail,
// a caixa INTEIRA). Só leitura. Uso: node scripts/zelle-out.mjs "Edward Lopez" 2026-12-07
// Saída: uma linha JSON por Zelle — { date (dia em Orlando), amount, conf, to, memo }.
import fs from 'fs'
const [name, since] = process.argv.slice(2)
if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(since || '')) { console.error('uso: node scripts/zelle-out.mjs "<nome>" <YYYY-MM-DD>'); process.exit(1) }
const M = 'C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/'
const key = fs.readFileSync(M + 'us-service-key.txt', 'utf8').trim()
const U = 'https://fvgpkbpqacnqxtrjsmpi.supabase.co/rest/v1/'
const H = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
const dayET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
const [auth] = await (await fetch(U + 'stream_mail_auth?account=eq.gz28us@hotmail.com&select=*', { headers: H })).json()
const tk = await (await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: auth.client_id, grant_type: 'refresh_token', refresh_token: auth.refresh_token, scope: 'https://graph.microsoft.com/Mail.ReadWrite offline_access' }) })).json()
if (!tk.access_token) { console.error('sem token da caixa 1:', tk.error || ''); process.exit(1) }
if (tk.refresh_token && tk.refresh_token !== auth.refresh_token) await fetch(U + 'stream_mail_auth?id=eq.' + auth.id, { method: 'PATCH', headers: H, body: JSON.stringify({ refresh_token: tk.refresh_token }) })
let url = `https://graph.microsoft.com/v1.0/me/messages?$filter=receivedDateTime ge ${since}T05:00:00Z&$orderby=receivedDateTime desc&$top=100&$select=subject,receivedDateTime,body`
const first = name.trim().split(/\s+/)[0].toLowerCase()
let n = 0
for (let page = 0; url && page < 20; page++) {
  const r = await (await fetch(url, { headers: { Authorization: 'Bearer ' + tk.access_token } })).json()
  if (r.error) { console.error('erro na leitura:', r.error.message); process.exit(1) }
  for (const m of r.value || []) {
    if (!/payment to .* is complete/i.test(m.subject || '')) continue
    const t = String(m.body?.content || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
    const conf = (t.match(/Confirmation Number\s*(\d+)/i) || [])[1], amount = Number(((t.match(/Amount\s*\$([\d,]+\.\d{2})/i) || [])[1] || '').replace(/,/g, ''))
    const to = ((t.match(/XXXX\w*\s+To\s+(.+?)\s+(?:Message|As of)\b/i) || t.match(/.*\bTo\s+(.+?)\s+(?:Message|As of)\b/i) || [])[1] || '').trim()
    const memo = ((t.match(/\bMessage\s+(.+?)\s+As of\b/i) || [])[1] || '').trim()
    if (!conf || !amount || !to.toLowerCase().includes(first)) continue
    console.log(JSON.stringify({ date: dayET.format(new Date(m.receivedDateTime)), amount, conf, to, memo })); n++
  }
  url = r['@odata.nextLink'] || null
}
if (!n) console.error(`nenhum Zelle enviado a «${name}» desde ${since} na caixa 1`)
