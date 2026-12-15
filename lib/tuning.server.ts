/* eslint-disable @typescript-eslint/no-explicit-any */
// TUNING CONSOLE — servidor (15/12/2026). Compila o que já existe (duties, invoices, builds, build sheets, dyno_pulls dos DOIS bancos +
// tuning_files) e guarda em `tuning_cars` só o que não tinha casa: ordem, prazo da calibração, dias agendados, mapa instalado escolhido,
// build em curso, notas do calibrador.
import { createHmac, timingSafeEqual } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseBRService } from './supabaseBR.server'
import { socialDb, accessToken, type SocialRow } from './social.server'
import { readSetting, writeSetting } from './appSettings.server'
import { dbxAccessToken, dbx, ROOTS, findFolderByCode, ensureSubfolders, sanitize } from './dropboxRides.server'
import { buildDisplayLabel, buildFolderName, isBaselineName, packTargetBhp } from './utils'
import { isDead, isStock, folderNo, revOf, matchPull, naturalOrder, SHEET_KEYS, PRIORITY_RANK, type TBoard, type TBuild, type TCar, type TDuty, type TFile, type TPull } from './tuning'

export const HERALDO = { US: '1239f0ec-3864-4db4-b78d-645d6fdb5b82', BR: '80a54e38-4091-4e93-9dad-b2fe4750f21a' }
const KGFM_TO_LBFT = 9.80665 / 1.3558179
const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: any): number | null => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
// Calibração é duty que fala de calibrar/tunar a central. «Calibração do gap das velas» não é.
const IS_TUNE = (d: string) => /calibra|tuning|\btune\b/i.test(d) && !/velas|pneu/i.test(d)

export const usDb = (): SupabaseClient => socialDb()
/** O banco onde mora a PERFORMANCE do carro: o do prefixo do código. */
export function perfDb(code: string): SupabaseClient {
  if (!code.startsWith('BR.')) return usDb()
  const br = supabaseBRService()
  if (!br) throw new Error('BR database key missing on the server')
  return br
}

// ── O LINK PESSOAL ── nada secreto guardado: o token é derivado da chave do servidor + um número que, trocado, mata o link antigo.
export async function tuningToken(): Promise<string> {
  let n = await readSetting<string>('tuning.link.nonce')
  if (!n) {
    n = '1'
    const e = await writeSetting('tuning.link.nonce', n, 'tuning-console', 'Troque o valor para matar o link pessoal do Tuning Console')
    if (e) throw new Error(e)
  }
  return createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`tuning-console:${n}`).digest('base64url').slice(0, 32)
}
export async function tokenOk(t: string | null): Promise<boolean> {
  if (!t) return false
  const a = Buffer.from(t), b = Buffer.from(await tuningToken())
  return a.length === b.length && timingSafeEqual(a, b)
}

async function all(q: (from: number, to: number) => any): Promise<any[]> {
  const out: any[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) return out
  }
}

async function dutiesOf(db: SupabaseClient, app: 'US' | 'BR'): Promise<any[]> {
  const rows = await all((a, b) => db.from('invoice_duties')
    .select('id, description, priority, staff_id, estimated_seconds, invoice_id, invoices!inner(invoice_code, is_quote, delivery_date, conclusion_date, rides!inner(id, project_code, project_name, year, brand, model, version))')
    .eq('done', false).or('description.ilike.%calibr%,description.ilike.%tuning%,description.ilike.%tune%').order('id').range(a, b))
  const { data: staff } = await db.from('staff').select('id, name')
  const names = new Map((staff || []).map((s: any) => [s.id, String(s.name || '').split(' ')[0]]))
  return rows.filter(d => IS_TUNE(String(d.description || '')) && d.invoices?.rides?.project_code && !/^(US|BR)\.QT/.test(d.invoices.rides.project_code))
    .map(d => ({ ...d, app, owner: d.staff_id ? names.get(d.staff_id) || null : null }))
}

function pullOf(p: any): TPull & { raw: number | null } {
  // Régua de ONDE FOI MEDIDA (lei 14/10/2026): US = já corrigido STD; BR = roda crua × fator da folha (SAE). No app do US, sempre corrigido.
  const br = p.origin === 'BR', cf = br ? num(p.correction_factor) ?? 1 : 1, loss = num(p.loss_pct)
  const w = num(p.whp), t = num(p.wnm)
  const whp = w != null ? r2(w * cf) : null
  return {
    id: p.id, build: p.build_no, pack: p.pack, base: isBaselineName(p.pack), whp, wtq: t != null ? r2(t * cf * (br ? KGFM_TO_LBFT : 1)) : null, loss,
    bhp: br ? (whp != null && loss != null && loss < 100 ? r2(whp / (1 - loss / 100)) : null) : num(p.bhp),
    date: p.pull_date, time: p.pull_time ? String(p.pull_time).slice(0, 5) : null, dyno: p.dyno, origin: p.origin || 'US', chart: p.document_url, created: p.created_at,
    tune: p.tune_path, log: p.log_path, how: null, chartFiled: !!p.chart_path, raw: w,
  }
}

function filesOf(rows: any[]): TFile[] {
  return rows.map(f => {
    const name = String(f.path_display).split('/').pop()!
    return { path: f.path_lower, display: f.path_display, name, ext: f.ext, at: f.client_modified, build: folderNo(f.path_display), stock: f.ext === 'hpt' && isStock(f.path_display), dead: isDead(f.path_display), rev: revOf(name) }
  })
}
/** O mapa no carro: o escolhido à mão, até aparecer um mais novo que a escolha; senão o mais novo que não é de fábrica nem descartado. */
function installedOf(files: TFile[], st: any): { path: string | null; by: 'newest' | 'chosen' | null } {
  const maps = files.filter(f => f.ext === 'hpt' && !f.dead && !f.stock).sort((a, b) => b.at.localeCompare(a.at))
  const chosen = st?.installed_path ? files.find(f => f.path === st.installed_path) || files.find(f => f.name.toLowerCase() === String(st.installed_path).split('/').pop()) : null
  if (chosen && !(maps[0] && st.installed_at && Date.parse(maps[0].at) > Date.parse(st.installed_at))) return { path: chosen.path, by: 'chosen' }
  return maps[0] ? { path: maps[0].path, by: 'newest' } : { path: null, by: null }
}

type Perf = { builds: any[]; sheets: any[]; pulls: any[] }
async function perfOf(codes: string[]): Promise<Perf> {
  const out: Perf = { builds: [], sheets: [], pulls: [] }
  for (const [db, list] of [[usDb(), codes.filter(c => !c.startsWith('BR.'))], [supabaseBRService(), codes.filter(c => c.startsWith('BR.'))]] as [SupabaseClient | null, string[]][]) {
    if (!db || !list.length) continue
    const [b, s, p] = await Promise.all([
      db.from('ride_builds').select('ride_code, build_no, name, loss_pct').in('ride_code', list).order('build_no'),
      db.from('ride_build_sheets').select('*').in('ride_code', list),
      all((x, y) => db.from('dyno_pulls').select('*').in('ride_code', list).order('created_at', { ascending: false }).order('id').range(x, y)),
    ])
    if (b.error || s.error) throw new Error((b.error || s.error)!.message)
    out.builds.push(...(b.data || []))
    out.sheets.push(...(s.data || []))
    out.pulls.push(...p)
  }
  return out
}

/** A perda: a própria do build → a da BoneStock do carro → a de qualquer puxada dele. `pulls` do mais novo para o mais velho. */
function carLoss(pulls: { base: boolean; loss: number | null }[], builds: any[], buildNo: number | null): number | null {
  return num(builds.find(b => b.build_no === buildNo)?.loss_pct) ?? pulls.find(p => p.base && p.loss != null)?.loss ?? pulls.find(p => p.loss != null)?.loss ?? null
}

export async function board(): Promise<TBoard> {
  const us = usDb(), br = supabaseBRService()
  if (!br) throw new Error('BR database key missing on the server')
  const [dUS, dBR, st, recent, cal] = await Promise.all([
    dutiesOf(us, 'US'), dutiesOf(br, 'BR'), us.from('tuning_cars').select('*'),
    us.from('tuning_files').select('ride_code, path_display, client_modified').eq('ext', 'hpt').not('ride_code', 'is', null)
      .gte('client_modified', new Date(Date.now() - 30 * 864e5).toISOString()).order('client_modified', { ascending: false }).limit(1000),
    calendarRow(),
  ])
  if (st.error) throw new Error(st.error.message)
  const state = new Map<string, any>((st.data || []).map((r: any) => [r.ride_code, r]))
  const groups = new Map<string, any[]>()
  for (const d of [...dUS, ...dBR]) { const c = d.invoices.rides.project_code; groups.set(c, [...(groups.get(c) || []), d]) }
  const codes = [...groups.keys()]
  const [perf, fileRows] = await Promise.all([
    perfOf(codes),
    all((a, b) => us.from('tuning_files').select('path_lower, path_display, ext, ride_code, client_modified').in('ride_code', codes).order('path_lower').range(a, b)),
  ])

  const cars: TCar[] = codes.map(code => {
    const approved = groups.get(code)!.filter(d => !d.invoices.is_quote)
    const ds = approved.length ? approved : groups.get(code)!
    const s = state.get(code), ride = ds[0].invoices.rides
    const files = filesOf(fileRows.filter(f => f.ride_code === code)).sort((a, b) => b.at.localeCompare(a.at))
    const bRows = perf.builds.filter(b => b.ride_code === code)
    const baseNo: number | null = bRows.find(b => isBaselineName(b.name))?.build_no ?? null
    const packs = bRows.filter(b => !isBaselineName(b.name))
    const active: number | null = packs.some(b => b.build_no === s?.active_build_no) ? s.active_build_no : packs[packs.length - 1]?.build_no ?? null
    // pasta «NN - …» → o build do mesmo rótulo; arquivo solto ou pasta que o app não conhece → o build em curso
    const byLabel = new Map<number, number>(bRows.map(b => [isBaselineName(b.name) ? 0 : baseNo != null && baseNo < b.build_no ? b.build_no - 1 : b.build_no, b.build_no]))
    for (const f of files) f.build = f.stock ? baseNo : (f.build ? byLabel.get(f.build) : null) ?? active
    const raw = perf.pulls.filter(p => p.ride_code === code).map(pullOf)
    const stockPath = files.find(f => f.stock)?.path ?? null
    const lossList = raw.map(p => ({ base: p.base, loss: p.loss }))
    const pulls: TPull[] = raw.map(({ raw: w, ...p }) => p.base ? { ...p, tune: stockPath, how: null } : { ...p, ...matchPull(p, files, w) })
      .sort((a, b) => `${b.date || ''}${b.time || ''}${b.created}`.localeCompare(`${a.date || ''}${a.time || ''}${a.created}`))
    const builds: TBuild[] = bRows.map(b => {
      const loss = carLoss(lossList, bRows, b.build_no), target = packTargetBhp(b.name)
      const sh = perf.sheets.find(x => x.ride_code === code && x.build_no === b.build_no)
      return {
        no: b.build_no, name: b.name || '', label: buildDisplayLabel(b.build_no, b.name, baseNo), base: isBaselineName(b.name), target, loss,
        targetWhp: target && loss != null ? r2(target * (1 - loss / 100)) : null,
        sheet: sh ? Object.fromEntries(SHEET_KEYS.map(k => [k.key, sh[k.key] ?? null])) : null,
      }
    })
    const inst = installedOf(files, s)
    const act = builds.find(b => b.no === active)
    const duties: TDuty[] = ds.map(d => ({ id: d.id, app: d.app, text: String(d.description), priority: String(d.priority || '4'), owner: d.owner, hours: Math.round((d.estimated_seconds || 0) / 360) / 10, invoice: d.invoices.invoice_code, quote: !!d.invoices.is_quote }))
    const firstDate = (rows: any[]): string | null => rows.filter(d => !d.invoices.conclusion_date && d.invoices.delivery_date).map(d => String(d.invoices.delivery_date)).sort()[0] || null
    const dones = pulls.filter(p => !p.base && p.whp != null && (active == null || p.build === active)).map(p => p.whp!)
    return {
      code, name: ride.project_name || '', rideId: ride.id, app: ds[0].app, model: [ride.year, ride.brand, ride.model, ride.version].filter(Boolean).join(' '),
      quote: !approved.length, mine: ds.some(d => !d.staff_id || d.staff_id === HERALDO.US || d.staff_id === HERALDO.BR), owners: [...new Set(ds.map(d => String(d.owner || 'Heraldo')))],
      priority: duties.map(d => d.priority).sort((a, b) => (PRIORITY_RANK[a] ?? 4) - (PRIORITY_RANK[b] ?? 4))[0], queuePos: s?.queue_pos ?? null, hours: r2(duties.reduce((t, d) => t + d.hours, 0)), duties,
      // invoice do US: a data é o PROMETIDO ao cliente. Invoice do BR: é o PRONTO — o dia em que o carro fica livre para o Heraldo.
      deadline: s?.deadline ?? null, promised: firstDate(ds.filter(d => d.app === 'US')), readyOn: firstDate(ds.filter(d => d.app === 'BR')),
      from: s?.scheduled_from ?? null, to: s?.scheduled_to ?? null, onCalendar: !!s?.calendar_event_id, notes: s?.notes || '', activeBuild: active, builds, files,
      installed: inst.path, installedBy: inst.by, pulls,
      ready: { base: baseNo != null, stock: !!stockPath, build: !!act, sheet: !!act?.sheet?.pcm_os, map: !!inst.path },
      best: dones.length ? Math.max(...dones) : null,
    }
  })
  cars.sort(naturalOrder)

  // mapa gravado nos últimos 30 dias em carro sem duty de calibração aberta: trabalho que a lista não vê
  const loose = new Map<string, { map: string; at: string; n: number }>()
  for (const f of recent.data || []) {
    if (groups.has(f.ride_code) || isStock(f.path_display)) continue
    const p = loose.get(f.ride_code)
    if (p) p.n++; else loose.set(f.ride_code, { map: f.path_display.split('/').pop()!, at: f.client_modified, n: 1 })
  }
  const lc = [...loose.keys()], nm = new Map<string, string>()
  if (lc.length) for (const db of [us, br]) {
    const { data } = await db.from('rides').select('project_code, project_name').in('project_code', lc)
    for (const r of data || []) nm.set(r.project_code, r.project_name || '')
  }
  return {
    cars, loose: lc.map(code => ({ code, name: nm.get(code) || '', ...loose.get(code)! })),
    calendar: { connected: cal?.status === 'CONNECTED', account: cal?.account ?? null, error: cal && cal.status !== 'CONNECTED' ? cal.last_error || cal.status : null },
  }
}

// ── ESCRITAS ──
export async function saveState(code: string, patch: Record<string, unknown>, by: string) {
  const { error } = await usDb().from('tuning_cars').upsert({ ride_code: code, ...patch, updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'ride_code' })
  if (error) throw new Error(error.message)
}

/** BoneStock é sempre o build 1: empurra os outros uma casa (builds, puxadas, fichas), do maior para o menor. */
export async function ensureBaseline(code: string): Promise<'exists' | 'created'> {
  const db = perfDb(code)
  const { data, error } = await db.from('ride_builds').select('build_no, name').eq('ride_code', code).order('build_no', { ascending: false })
  if (error) throw new Error(error.message)
  const list = data || []
  if (list.some(b => isBaselineName(b.name))) return 'exists'
  if (list.some(b => b.build_no === 1)) {
    for (const b of list) for (const t of ['ride_builds', 'dyno_pulls', 'ride_build_sheets']) {
      const { error: e } = await db.from(t).update({ build_no: b.build_no + 1 }).eq('ride_code', code).eq('build_no', b.build_no)
      if (e) throw new Error(`${t}: ${e.message}`)
    }
    const { data: s } = await usDb().from('tuning_cars').select('active_build_no').eq('ride_code', code).maybeSingle()
    if (s?.active_build_no) await saveState(code, { active_build_no: s.active_build_no + 1 }, 'ensure-baseline')
  }
  const { error: e } = await db.from('ride_builds').insert({ ride_code: code, build_no: 1, name: 'BoneStock' })
  if (e) throw new Error(e.message)
  return 'created'
}
export async function addBuild(code: string, name: string): Promise<number> {
  if (isBaselineName(name)) { await ensureBaseline(code); return 1 }
  const db = perfDb(code)
  const { data } = await db.from('ride_builds').select('build_no').eq('ride_code', code).order('build_no', { ascending: false }).limit(1)
  const no = (data?.[0]?.build_no || 0) + 1
  const { error } = await db.from('ride_builds').insert({ ride_code: code, build_no: no, name })
  if (error) throw new Error(error.message)
  return no
}

async function rideOf(code: string): Promise<any> {
  const { data } = await perfDb(code).from('rides').select('id, project_name, manufacturer, year, brand, model, version, transmission').eq('project_code', code).maybeSingle()
  if (!data) throw new Error(`${code}: car not found`)
  return data
}
/** A pasta de trabalho do build no Dropbox («HB Tuning/NN - Pack»), criada se faltar. `null` = a da BoneStock. */
async function buildDir(tok: string, code: string, buildNo: number | null): Promise<string> {
  const ride = await rideOf(code), root = ROOTS[code.startsWith('BR.') ? 'BR' : 'US']
  const folder = await findFolderByCode(tok, root, code, ride.project_name || '')
  if (!folder) throw new Error(`No Dropbox folder found for ${code} - ${ride.project_name}`)
  await ensureSubfolders(tok, `${root}/${folder}`)
  const { data: builds } = await perfDb(code).from('ride_builds').select('build_no, name').eq('ride_code', code)
  const baseNo = builds?.find(b => isBaselineName(b.name))?.build_no ?? null
  const b = builds?.find(x => x.build_no === buildNo)
  const dir = `${root}/${folder}/HB Tuning/${b ? buildFolderName(b.build_no, b.name, baseNo) : '00 - BoneStock'}`
  await dbx(tok, 'files/create_folder_v2', { path: dir, autorename: false })   // conflito = já existe
  return dir
}

/** Link direto navegador → Dropbox (sem o teto de 4,5 MB da Vercel — log de estrada passa disso). */
export async function uploadLink(code: string, buildNo: number | null, filename: string, stock: boolean, savedAt: number | null): Promise<{ url: string; path: string }> {
  const ext = (filename.split('.').pop() || '').toLowerCase()
  if (!['hpt', 'hpl'].includes(ext) || (stock && ext !== 'hpt')) throw new Error(stock ? 'The BoneStock file must be a .hpt' : 'Only .hpt (map) or .hpl (log)')
  if (!stock && buildNo == null) throw new Error('Create the new build first')
  const tok = await dbxAccessToken()
  const dir = await buildDir(tok, code, stock ? null : buildNo)
  let name = sanitize(filename)
  if (stock) { const r = await rideOf(code); name = `${sanitize(`${[r.manufacturer, r.year, r.brand, r.model, r.version, r.transmission].filter(Boolean).join(' ')} ${code} - ${r.project_name} BoneStock Tune`)}.${ext}` }
  const path = `${dir}/${name}`
  const l = await dbx(tok, 'files/get_temporary_upload_link', { commit_info: { path, mode: 'add', autorename: true, mute: false, client_modified: new Date(savedAt && savedAt < Date.now() ? savedAt : Date.now()).toISOString().slice(0, 19) + 'Z' }, duration: 3600 })
  if (!l.ok) throw new Error('Dropbox: ' + l.text.slice(0, 200))
  return { url: l.data.link, path }
}
/** O BoneStock também mora no acervo da casa, nas duas zonas (Márcio, 06/09/2026). */
export async function copyStockToRepo(code: string) {
  const { data } = await usDb().from('tuning_files').select('path_display').eq('ride_code', code).eq('ext', 'hpt').ilike('path_display', '%/00 - BoneStock/%BoneStock Tune%').order('seen_at', { ascending: false }).limit(1)
  const from = data?.[0]?.path_display
  if (!from) return
  const tok = await dbxAccessToken()
  for (const root of Object.values(ROOTS)) {
    await dbx(tok, 'files/create_folder_v2', { path: `${root}/BoneStock TuneRepository`, autorename: false })
    await dbx(tok, 'files/copy_v2', { from_path: from, to_path: `${root}/BoneStock TuneRepository/${from.split('/').pop()}`, autorename: false })
  }
}
export async function fileLink(path: string): Promise<string> {
  const { data } = await usDb().from('tuning_files').select('path_lower').eq('path_lower', path).maybeSingle()
  if (!data) throw new Error('File not in the tuning index')
  const l = await dbx(await dbxAccessToken(), 'files/get_temporary_link', { path })
  if (!l.ok) throw new Error('Dropbox: ' + l.text.slice(0, 200))
  return l.data.link
}

export type NewPull = { code: string; buildNo: number; dyno: string; whp: number; wtq: number | null; cf: number | null; date: string; time: string | null; loss: number | null; bytes: Buffer | null; ext: string; mime: string }
/** Grava a puxada no dialeto do dinamômetro: DynoJet = corrigido STD, lb·ft · ServiTec/Absoluto = cru + fator SAE, kgf·m. */
export async function addPull(p: NewPull): Promise<string> {
  const db = perfDb(p.code), origin = /dynojet/i.test(p.dyno) ? 'US' : 'BR'
  const [{ data: rows }, { data: builds }] = await Promise.all([
    db.from('dyno_pulls').select('pack, loss_pct').eq('ride_code', p.code).order('created_at', { ascending: false }),
    db.from('ride_builds').select('build_no, name, loss_pct').eq('ride_code', p.code),
  ])
  if (!builds?.some(b => b.build_no === p.buildNo)) throw new Error('This build does not exist')
  const loss = carLoss((rows || []).map((r: any) => ({ base: isBaselineName(r.pack), loss: num(r.loss_pct) })), builds, p.buildNo) ?? p.loss
  if (loss == null || loss <= 0 || loss >= 60) throw new Error('LOSS: this car has no crank-to-wheel loss on file — type it.')
  let url: string | null = null
  if (p.bytes) {
    const ride = await rideOf(p.code), key = `dyno/${ride.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${p.ext}`
    const { error } = await db.storage.from('dyno-charts').upload(key, p.bytes, { contentType: p.mime })
    if (error) throw new Error('Chart upload: ' + error.message)
    url = db.storage.from('dyno-charts').getPublicUrl(key).data.publicUrl
  }
  const k = (origin === 'BR' ? p.cf ?? 1 : 1) / (1 - loss / 100)
  const { data, error } = await db.from('dyno_pulls').insert({
    ride_code: p.code, build_no: p.buildNo, origin, pack: builds.find(b => b.build_no === p.buildNo)!.name || null, whp: p.whp, wnm: p.wtq, loss_pct: loss, correction_factor: p.cf,
    bhp: r2(p.whp * k), bnm: p.wtq != null ? r2(p.wtq * k) : null, pull_date: p.date, pull_time: p.time, dyno: p.dyno, document_url: url,
  }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id as string
}

// ── GOOGLE CALENDAR DO HERALDO ── conexão própria (kind TUNING_CALENDAR), separada da conta da casa.
export async function calendarRow(): Promise<SocialRow | null> {
  const { data } = await usDb().from('social_auth').select('*').eq('platform', 'GOOGLE').eq('kind', 'TUNING_CALENDAR').order('updated_at', { ascending: false }).limit(1)
  return (data?.[0] as SocialRow) || null
}
const GCAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
async function gcal(method: string, id: string | null, body?: unknown): Promise<{ status: number; data: any } | null> {
  const row = await calendarRow()
  if (!row || row.status !== 'CONNECTED') return null
  const t = await accessToken(usDb(), row)
  const r = await fetch(`${GCAL}${id ? '/' + encodeURIComponent(id) : ''}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: await r.json().catch(() => ({})) }
}
/** A agenda espelha o console: cria, move ou apaga o evento do carro. false = Google não está ligado. */
export async function syncEvent(code: string): Promise<boolean> {
  const { data: s } = await usDb().from('tuning_cars').select('*').eq('ride_code', code).maybeSingle()
  if (!s) return false
  if (!s.scheduled_from) {
    if (!s.calendar_event_id) return true
    const r = await gcal('DELETE', s.calendar_event_id)
    if (!r) return false
    if (r.status >= 300 && r.status !== 404 && r.status !== 410) throw new Error('Google Calendar: ' + (r.data?.error?.message || r.status))
    await saveState(code, { calendar_event_id: null }, 'google-calendar')
    return true
  }
  const ride = await rideOf(code)
  const body = {
    summary: `🏁 ${ride.project_name} (${code}) — calibration`, start: { date: s.scheduled_from }, end: { date: addDays(s.scheduled_to || s.scheduled_from, 1) },
    description: [[ride.year, ride.brand, ride.model, ride.version].filter(Boolean).join(' '), s.deadline ? `Deadline: ${s.deadline}` : '', s.notes || '', 'Scheduled in the GZ28US Tuning Console'].filter(Boolean).join('\n'),
  }
  let r = await gcal(s.calendar_event_id ? 'PATCH' : 'POST', s.calendar_event_id, s.calendar_event_id ? { ...body, status: 'confirmed' } : body)
  if (r && (r.status === 404 || r.status === 410)) r = await gcal('POST', null, body)
  if (!r) return false
  if (r.status >= 300 || !r.data?.id) throw new Error('Google Calendar: ' + (r.data?.error?.message || r.status))
  if (r.data.id !== s.calendar_event_id) await saveState(code, { calendar_event_id: r.data.id }, 'google-calendar')
  return true
}
/** Todos os carros agendados que ainda não estão no Google (depois de ligar a conta). */
export async function syncAllEvents(): Promise<number> {
  const { data } = await usDb().from('tuning_cars').select('ride_code').not('scheduled_from', 'is', null).is('calendar_event_id', null)
  for (const s of data || []) await syncEvent(s.ride_code)
  return (data || []).length
}
/** Mexeu no Google, o console acompanha: evento movido muda os dias; evento apagado tira o agendamento. */
async function pullCalendar(): Promise<number> {
  const { data } = await usDb().from('tuning_cars').select('ride_code, scheduled_from, scheduled_to, calendar_event_id').not('calendar_event_id', 'is', null)
  let n = 0
  for (const s of data || []) {
    const r = await gcal('GET', s.calendar_event_id)
    if (!r) return n
    if (r.status === 404 || r.status === 410 || r.data?.status === 'cancelled') { await saveState(s.ride_code, { scheduled_from: null, scheduled_to: null, calendar_event_id: null }, 'google-calendar'); n++; continue }
    if (r.status >= 300) continue
    const a = r.data.start?.date || String(r.data.start?.dateTime || '').slice(0, 10)
    const b = r.data.end?.date ? addDays(r.data.end.date, -1) : String(r.data.end?.dateTime || '').slice(0, 10)
    if (a && b && (a !== s.scheduled_from || b !== (s.scheduled_to || s.scheduled_from))) { await saveState(s.ride_code, { scheduled_from: a, scheduled_to: b < a ? a : b }, 'google-calendar'); n++ }
  }
  return n
}

// ── O ROBÔ (a cada 5 min, junto do índice do Dropbox) ──
// 1. congela mapa e log de cada puxada assim que há prova (WHP no nome do log, ou hora da folha): regravar um arquivo depois não reescreve a história;
// 2. põe o gráfico na pasta de trabalho, ao lado do mapa, com o mesmo nome dele;
// 3. traz de volta o que o Heraldo moveu no Google.
const CHARTS_SINCE = '2026-12-15T00:00:00Z'
export async function runTuningRobot(): Promise<{ linked: number; filed: number; moved: number }> {
  const us = usDb(), out = { linked: 0, filed: 0, moved: 0 }
  let tok = ''
  for (const db of [us, supabaseBRService()]) {
    if (!db) continue
    const { data, error: eP } = await db.from('dyno_pulls').select('*').gte('created_at', new Date(Math.max(Date.now() - 5 * 864e5, Date.parse(CHARTS_SINCE))).toISOString()).is('imported_from', null).limit(200)
    if (eP) { console.error('[tuning] pulls', eP.message); continue }
    for (const p of data || []) {
      if (isBaselineName(p.pack) || !p.ride_code || (p.tune_path && p.log_path && (p.chart_path || !p.document_url))) continue
      const files = filesOf(await all((a, b) => us.from('tuning_files').select('path_lower, path_display, ext, client_modified').eq('ride_code', p.ride_code).order('path_lower').range(a, b)))
      const { raw, ...tp } = pullOf(p)
      const m = matchPull(tp, files, raw)
      const patch: Record<string, unknown> = {}
      if (m.how && m.how !== 'guess') {
        if (!p.tune_path && m.tune) patch.tune_path = m.tune
        if (!p.log_path && m.log) patch.log_path = m.log
      }
      const tune = files.find(f => f.path === (p.tune_path || patch.tune_path))
      if (tune && p.document_url && !p.chart_path) {
        tok = tok || await dbxAccessToken()
        const when = `${p.pull_date || ''}${p.pull_time ? ' ' + String(p.pull_time).slice(0, 5).replace(':', 'h') : ''}`
        const ext = (String(p.document_url).split('?')[0].split('.').pop() || 'pdf').toLowerCase()
        const path = `${tune.display.slice(0, tune.display.lastIndexOf('/'))}/${sanitize(`${tune.name.replace(/\.hpt$/i, '')} DYNO ${Math.round(tp.whp || 0)}WHP ${when}`)}.${ext}`
        const r = await dbx(tok, 'files/save_url', { path, url: p.document_url })
        if (r.ok) { patch.chart_path = path; out.filed++ } else console.error('[tuning] chart', p.id, String(r.text).slice(0, 200))
      }
      if (patch.tune_path || patch.log_path) out.linked++
      if (Object.keys(patch).length) { const { error } = await db.from('dyno_pulls').update(patch).eq('id', p.id); if (error) console.error('[tuning] link', p.id, error.message) }
    }
  }
  try { out.moved = await pullCalendar() } catch (e) { console.error('[tuning] calendar', e) }
  return out
}
