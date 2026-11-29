// DRY RUN da divisão de pedido misto pelos envios (28/11/2026). Finge uma dúvida «mista» pendente para o pedido dado, lê os e-mails de envio
// REAIS da caixa e imprime o que lançaria. Nada é gravado (toda escrita é interceptada; tokens das caixas nunca são impressos).
// npx jiti scripts/test-home-split-dry.ts <pedido> <grand total> <recebido ISO> <slot>
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
import { resolveMixedOrders } from '../lib/homeRobot.server'

const env = fs.readFileSync('.env.local', 'utf8')
for (const l of env.split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL)
const key = fs.readFileSync('C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/us-service-key.txt', 'utf8').trim()
const real = createClient(url, key, { auth: { persistSession: false } })
const [order, grand, received, slot] = process.argv.slice(2)
const fakeEvent = { id: 'fake', kind: 'HOME_PURCHASE', status: 'DOUBT', detail: { mixed: true, order, grand: Number(grand), vendor: 'Amazon', slot: Number(slot || 4), received, date: received.slice(0, 10), home: 'Christina - Orlando (Luma 01-306)', card: null } }
const writes: string[] = []
const chain = (res: any): any => new Proxy(() => {}, { get: (_t, k) => k === 'then' ? (r: any) => r(res) : (k === 'single' || k === 'maybeSingle') ? () => Promise.resolve({ data: { id: 'dry' }, error: null }) : () => chain(res) })
const db: any = new Proxy(real, { get: (t: any, k) => {
  if (k !== 'from') return t[k]
  return (table: string) => {
    if (table === 'home_robot_events') return new Proxy({}, { get: (_x, m) => (v: any) => { if (m !== 'select') writes.push(`${String(m).toUpperCase()} home_robot_events ${JSON.stringify(v ?? {}).slice(0, 300)}`); return chain({ data: m === 'select' ? [fakeEvent] : [{ id: 'dry' }], error: null }) } })
    const b = t.from(table)
    return new Proxy(b, { get: (bt: any, m) => {
      if (['update', 'insert', 'upsert', 'delete'].includes(String(m))) return (v: any) => { writes.push(`${String(m).toUpperCase()} ${table} ${table === 'stream_mail_auth' ? '(token omitido)' : JSON.stringify(v ?? {}).slice(0, 300)}`); return chain({ data: [{ id: 'dry' }], error: null }) }
      const f = bt[m]; return typeof f === 'function' ? f.bind(bt) : f
    } })
  }
} })
resolveMixedOrders(db).then(r => { console.log(JSON.stringify(r, null, 1)); console.log('--- ESCRITAS INTERCEPTADAS'); for (const w of writes) if (!w.includes('stream_mail_auth')) console.log(w) }).catch(e => { console.error('FALHOU', e); process.exit(1) })
