// DRY RUN do ROBÔ HOME (28/11/2026): lê o banco e as caixas de verdade, INTERCEPTA toda escrita (update/insert/delete/upsert/rpc)
// e imprime o que faria. Nada é gravado. npx jiti scripts/test-home-robot-dry.ts <horas>
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
import { runHomeRobot } from '../lib/homeRobot.server'

const env = fs.readFileSync('.env.local', 'utf8')
const url = env.match(/^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m)![1].trim().replace(/^"|"$/g, '')
const key = fs.readFileSync('C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/us-service-key.txt', 'utf8').trim()
for (const l of env.split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const real = createClient(url, key, { auth: { persistSession: false } })
const writes: string[] = []
const fake = (desc: string): any => {
  const res = { data: [{ id: 'dry-' + writes.length }], error: null }
  const p: any = new Proxy(() => p, { get: (_t, k) => k === 'then' ? (r: any) => r(k === 'then' && desc.includes('single') ? { data: { id: 'dry' }, error: null } : res) : (...a: any[]) => { if (k === 'single' || k === 'maybeSingle') return Promise.resolve({ data: { id: 'dry' }, error: null }); return p } })
  return p
}
const db: any = new Proxy(real, { get: (t: any, k) => {
  if (k === 'rpc') return (fn: string, args: any) => { writes.push(`RPC ${fn} ${JSON.stringify(args).slice(0, 200)}`); return Promise.resolve({ data: null, error: null }) }
  if (k !== 'from') return t[k]
  return (table: string) => {
    const b = t.from(table)
    return new Proxy(b, { get: (bt: any, m) => {
      if (['update', 'insert', 'upsert', 'delete'].includes(String(m))) return (v: any) => { writes.push(`${String(m).toUpperCase()} ${table} ${table === 'stream_mail_auth' ? '(token da caixa — omitido)' : JSON.stringify(v ?? {}).slice(0, 400)}`); return fake(String(m)) }
      const f = bt[m]; return typeof f === 'function' ? f.bind(bt) : f
    } })
  }
} })
const horas = Number(process.argv[2] || 24)
runHomeRobot(db, horas).then(r => { console.log(JSON.stringify(r, null, 1)); console.log('--- ESCRITAS INTERCEPTADAS (' + writes.length + ')'); for (const w of writes) console.log(w) })
  .catch(e => { console.error('FALHOU', e); process.exit(1) })
