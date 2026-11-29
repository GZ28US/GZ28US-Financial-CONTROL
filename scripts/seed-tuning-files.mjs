// SEMENTE do índice tuning_files a partir do Dropbox SINCRONIZADO deste PC (28/11/2026). O feed do Dropbox (syncTuningFiles) grava os
// MESMOS caminhos (path_lower) e sobrescreve com o client_modified do servidor — a semente só adianta o índice enquanto o feed faz a
// carga inicial. node scripts/seed-tuning-files.mjs <dias>
import fs from 'fs'
import path from 'path'
const DROP = 'C:/Users/gz28u/Dropbox'
const ROOTS = { US: '/001 - GZ28US/GZ28US Rides', BR: '/000 - GZ28BR/GZ28BR Rides' }
const days = Number(process.argv[2] || 45)
const since = Date.now() - days * 864e5
const env = fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
const url = env.match(/^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '')
const key = fs.readFileSync('C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/us-service-key.txt', 'utf8').trim()
const rows = []
function walk(dir, root) {
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) { walk(full, root); continue }
    if (!/\.(hpt|hpl)$/i.test(e.name)) continue
    const st = fs.statSync(full)
    if (st.mtimeMs < since) continue
    const disp = '/' + path.relative(DROP, full).split(path.sep).join('/')
    rows.push({ path_lower: disp.toLowerCase(), path_display: disp, root, ext: e.name.toLowerCase().endsWith('.hpt') ? 'hpt' : 'hpl',
      ride_code: (disp.match(/\/((?:US|BR)\.\d{3})\s*-/) || [])[1] || null, client_modified: new Date(Math.floor(st.mtimeMs / 1000) * 1000).toISOString(), size: st.size })
  }
}
for (const [root, p] of Object.entries(ROOTS)) walk(DROP + p, root)
for (let i = 0; i < rows.length; i += 500) {
  const r = await fetch(`${url}/rest/v1/tuning_files?on_conflict=path_lower`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify(rows.slice(i, i + 500)) })
  if (!r.ok) { console.error(r.status, await r.text()); process.exit(1) }
}
console.log('semeados', rows.length, 'arquivos (.hpt/.hpl) dos últimos', days, 'dias')
