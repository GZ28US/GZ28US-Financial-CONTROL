/* eslint-disable @typescript-eslint/no-explicit-any */
// TUNING CONSOLE — servidor (15/12/2026). NÃO TEM BANCO PRÓPRIO (Márcio: «isso é só leitura de um banco que já existe»): lê as duties,
// invoices, builds, build sheets e dyno_pulls do app US + tuning_files. Prioridade e fila = na duty; prazo = na invoice.
import { createHmac, timingSafeEqual } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseBRService } from './supabaseBR.server'
import { socialDb } from './social.server'
import { readSetting, writeSetting } from './appSettings.server'
import { dbxAccessToken, dbx, ROOTS, findFolderByCode, ensureSubfolders, sanitize } from './dropboxRides.server'
import { buildDisplayLabel, buildFolderName, isBaselineName, packTargetBhp } from './utils'
import { crankForecast, isMechanical, type FDuty, type FStaff } from './crankForecast'
import { syncTuningFiles } from './hpTuners.server'
import { isHeraldoDuty, logOf, statusOf, sortLog, tuningToday } from './tuningStatus'
import { isDead, isStock, folderNo, revOf, matchPull, naturalOrder, queueIn, notesOf, SHEET_KEYS, PRIORITY_RANK, type TBoard, type TBuild, type TCar, type TDuty, type TFile, type TPull } from './tuning'

export const HERALDO = { US: '1239f0ec-3864-4db4-b78d-645d6fdb5b82', BR: '80a54e38-4091-4e93-9dad-b2fe4750f21a' }
const KGFM_TO_LBFT = 9.80665 / 1.3558179
const SAE_TO_STD = 1.04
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

// QUEM ENTRA NA LISTA (Márcio, 15/12/2026: «SOMENTE os que tem Duty do Heraldo, MAIS ABSOLUTAMENTE NADA! … SOMENTE CARROS US»): carro US.NNN —
// com invoice no APP DO US (a do app BR não entra) e duty de calibração aberta DELE: responsável = Heraldo, ou o nome dele no texto da duty
// («Calibrar (Heraldo)», como o app BR escreve). Duty sem responsável não é dele. BR.NNN, SC.NNN e quote avulsa (US.QT) nunca entram.
const US_CAR = /^US\.\d+$/
const isHeraldo = (d: any) => d.staff_id ? d.staff_id === HERALDO.US || d.staff_id === HERALDO.BR : /heraldo/i.test(String(d.description || ''))

async function dutiesOf(db: SupabaseClient, app: 'US' | 'BR'): Promise<any[]> {
  const rows = await all((a, b) => db.from('invoice_duties')
    .select('id, description, priority, staff_id, estimated_seconds, done, tuning_log, tuning_promised, tuning_notes, invoice_id, invoices!inner(invoice_code, is_quote, delivery_date, expected_conclusion_date, conclusion_date, rides!inner(id, project_code, project_name, year, brand, model, version))')
    .or('done.eq.false,tuning_log.not.is.null').or('description.ilike.%calibr%,description.ilike.%tuning%,description.ilike.%tune%').order('id').range(a, b))
  const { data: staff } = await db.from('staff').select('id, name')
  const names = new Map((staff || []).map((s: any) => [s.id, String(s.name || '').split(' ')[0]]))
  // concluída só entra com a história do status: é dela que sai o relatório de prazo
  return rows.filter(d => (!d.done || statusOf(logOf(d.tuning_log))?.s === 'DONE') && IS_TUNE(String(d.description || '')) && US_CAR.test(String(d.invoices?.rides?.project_code || '')) && isHeraldo(d))
    .map(d => ({ ...d, app, owner: d.staff_id ? names.get(d.staff_id) || null : null }))
}

function pullOf(p: any): TPull & { raw: number | null } {
  // O CONSOLE É DO APP DO US: tudo em STD (Márcio, 17/12/2026: «always in the us app, so always in the us standards, STDwhp/STDbhp, even if
  // it was tested in a brazilian dyno with no correction, and showing the correction in SAE, you must convert it»). US = já corrigido STD;
  // BR = roda crua × fator da folha (SAE) × 1,04 (SAE → STD). O banco continua guardando a puxada como foi medida.
  const br = p.origin === 'BR', cf = br ? (num(p.correction_factor) ?? 1) * SAE_TO_STD : 1, loss = num(p.loss_pct)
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
// o mapa no carro = o mais novo da pasta
const installedOf = (files: TFile[]): string | null => files.filter(f => f.ext === 'hpt' && !f.dead && !f.stock).sort((a, b) => b.at.localeCompare(a.at))[0]?.path ?? null

type Perf = { builds: any[]; sheets: any[]; pulls: any[] }
async function perfOf(codes: string[]): Promise<Perf> {
  const out: Perf = { builds: [], sheets: [], pulls: [] }
  for (const [db, list] of [[usDb(), codes.filter(c => !c.startsWith('BR.'))], [supabaseBRService(), codes.filter(c => c.startsWith('BR.'))]] as [SupabaseClient | null, string[]][]) {
    if (!db || !list.length) continue
    const [b, s, p] = await Promise.all([
      db.from('ride_builds').select('ride_code, build_no, name, loss_pct, created_at').in('ride_code', list).order('build_no'),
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

/** Todas as duties abertas da oficina US + quem está aqui agora → a previsão do 1º crank de cada carro. */
async function shop(us: SupabaseClient) {
  const today = tuningToday()
  const [rows, staffR, seasonR] = await Promise.all([
    all((a, b) => us.from('invoice_duties').select('id, description, staff_id, priority, estimated_seconds, time_seconds, invoices!inner(is_quote, rides!inner(project_code))').eq('done', false).order('id').range(a, b)),
    us.from('staff').select('id, name'),
    us.from('seasons').select('staff_id, date_entry, date_conclusion, hours_per_day, days_per_week').lte('date_entry', today),
  ])
  if (staffR.error || seasonR.error) throw new Error((staffR.error || seasonR.error)!.message)
  const staff = new Map<string, FStaff>((staffR.data || []).map((s: any) => {
    const now = (seasonR.data || []).find((x: any) => x.staff_id === s.id && (!x.date_conclusion || x.date_conclusion >= today))
    return [s.id, { name: String(s.name || '').split(' ')[0], active: !!now, hoursPerDay: num(now?.hours_per_day) || 8, daysPerWeek: num(now?.days_per_week) || 5 }]
  }))
  const duties: FDuty[] = rows.filter(d => !d.invoices.is_quote).map(d => ({
    id: d.id, car: d.invoices.rides.project_code, text: String(d.description || ''), staff: d.staff_id, priority: String(d.priority || '4'),
    est: num(d.estimated_seconds) ? Number(d.estimated_seconds) / 3600 : null, worked: (num(d.time_seconds) || 0) / 3600, heraldo: isHeraldoDuty(d.staff_id, d.description),
  }))
  return { duties, crank: crankForecast(duties, staff, today) }
}

export async function board(): Promise<TBoard> {
  const us = usDb()
  // SÓ O APP DO US (Márcio, 15/12/2026: «somente carros do app do US no TUNING CONSOLE»): duty no banco do BR não entra.
  const dUS = await dutiesOf(us, 'US')
  const groups = new Map<string, any[]>()
  for (const d of dUS) { const c = d.invoices.rides.project_code; groups.set(c, [...(groups.get(c) || []), d]) }
  const codes = [...groups.keys()]
  const [{ crank }, perf, fileRows] = await Promise.all([
    shop(us),
    perfOf(codes),
    all((a, b) => us.from('tuning_files').select('path_lower, path_display, ext, ride_code, client_modified').in('ride_code', codes).order('path_lower').range(a, b)),
  ])

  const cars: TCar[] = codes.map(code => {
    const approved = groups.get(code)!.filter(d => !d.invoices.is_quote)
    const pool = approved.length ? approved : groups.get(code)!
    const openOnes = pool.filter(d => !d.done)
    // calibração concluída só aparece se o carro não tem outra aberta: a mais recente
    const ds = openOnes.length ? openOnes : [...pool].sort((a, b) => statusOf(logOf(b.tuning_log))!.at.localeCompare(statusOf(logOf(a.tuning_log))!.at)).slice(0, 1)
    const lead = ds.find(d => logOf(d.tuning_log).length) || ds[0]
    const ride = ds[0].invoices.rides
    const files = filesOf(fileRows.filter(f => f.ride_code === code)).sort((a, b) => b.at.localeCompare(a.at))
    const bRows = perf.builds.filter(b => b.ride_code === code)
    const baseNo: number | null = bRows.find(b => isBaselineName(b.name))?.build_no ?? null
    const packs = bRows.filter(b => !isBaselineName(b.name))
    // O BUILD EM CURSO = o de puxada mais recente (data da puxada); build sem puxada vale pela data em que nasceu. O maior número
    // não serve: o Poltergeist ganhou os builds 2–5 (Z900…Z1150, puxadas de 05/06) num import de 12/12, e o atual é o 1 (Z1200sc, 06/08).
    const carPulls = perf.pulls.filter(p => p.ride_code === code && !isBaselineName(p.pack))
    const whenOf = (b: any) => carPulls.filter(p => p.build_no === b.build_no).map(p => String(p.pull_date || p.created_at || '').slice(0, 10)).sort().pop() || String(b.created_at || '').slice(0, 10)
    const active: number | null = [...packs].sort((a, b) => whenOf(a).localeCompare(whenOf(b)) || a.build_no - b.build_no).pop()?.build_no ?? null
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
    const installed = installedOf(files)
    const act = builds.find(b => b.no === active)
    const duties: TDuty[] = ds.map(d => ({ id: d.id, app: d.app, text: String(d.description), priority: String(d.priority || '4'), owner: d.owner, hours: Math.round((d.estimated_seconds || 0) / 360) / 10, invoice: d.invoices.invoice_code, quote: !!d.invoices.is_quote }))
    // O PROMETIDO ao cliente: EXPECTED CONCLUSION da invoice (senão a DELIVERY DATE); a duty só carrega data quando a calibração tem outra.
    const ownPromised: string | null = lead.tuning_promised || null, invoicePromised: string | null = lead.invoices.expected_conclusion_date || lead.invoices.delivery_date || null
    // REACHED = a ÚLTIMA puxada do build em curso pela DATA DA PUXADA (o mapa entregue), não a última digitada nem a melhor de todas:
    // o Swinger 1 fez 764 whp em 30/11 com falta de combustível e foi entregue limitado, 684 em 02/12. Mesma data = a gravada por último.
    const last = pulls.filter(p => !p.base && p.whp != null && (active == null || p.build === active)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null
    const mapAt = files.find(f => f.path === installed)?.at, done = !openOnes.length
    return {
      code, name: ride.project_name || '', rideId: ride.id, app: ds[0].app, model: [ride.year, ride.brand, ride.model, ride.version].filter(Boolean).join(' '),
      quote: !approved.length,
      priority: duties.map(d => d.priority).sort((a, b) => (PRIORITY_RANK[a] ?? 4) - (PRIORITY_RANK[b] ?? 4))[0], queuePos: duties.map(d => queueIn(d.text)).find(n => n != null) ?? null, hours: r2(duties.reduce((t, d) => t + d.hours, 0)), duties,
      notes: notesOf(lead.tuning_notes),
      dutyId: lead.id, log: logOf(lead.tuning_log), promised: ownPromised || invoicePromised, ownPromised, invoicePromised, crank: crank(code), done,
      activeBuild: active, builds, files, installed, pulls,
      ready: { base: baseNo != null, stock: !!stockPath, build: !!act, sheet: !!act?.sheet?.pcm_os, map: !!installed },
      last: last?.whp ?? null,
      // terminou, e o mapa mais novo da pasta é de antes do dia da última puxada: o mapa final não foi salvo
      finalMapMissing: done && !!last?.date && (!mapAt || mapAt.slice(0, 10) < last.date),
    }
  })
  cars.sort(naturalOrder)

  return { cars }
}

// ── ESCRITAS ──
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

/** RENOMEAR O BUILD (Márcio, 17/12/2026: «se eu clicar aqui, tenho que poder editar o nome do build»). O nome é o pack — dele sai a
 *  meta em bhp. Leva junto a subpasta «HB Tuning/NN - Pack» no Dropbox e o pack das puxadas desse build que tinham o nome antigo. */
export async function renameBuild(code: string, no: number, name: string): Promise<void> {
  const db = perfDb(code)
  const { data: builds, error: e0 } = await db.from('ride_builds').select('build_no, name').eq('ride_code', code)
  if (e0) throw new Error(e0.message)
  const b = builds?.find(x => x.build_no === no)
  if (!b) throw new Error('Build not found')
  if (isBaselineName(b.name) || isBaselineName(name)) throw new Error('The BoneStock build keeps its name')
  if (b.name === name) return
  const baseNo = builds?.find(x => isBaselineName(x.name))?.build_no ?? null
  const { error } = await db.from('ride_builds').update({ name }).eq('ride_code', code).eq('build_no', no)
  if (error) throw new Error(error.message)
  await db.from('dyno_pulls').update({ pack: name }).eq('ride_code', code).eq('build_no', no).eq('pack', b.name)
  // a pasta: se existir com o nome velho, passa a ter o novo (os mapas e logs vão junto)
  const tok = await dbxAccessToken(), ride = await rideOf(code), root = ROOTS[code.startsWith('BR.') ? 'BR' : 'US']
  const folder = await findFolderByCode(tok, root, code, ride.project_name || '')
  if (folder) {
    const from = `${root}/${folder}/HB Tuning/${buildFolderName(no, b.name, baseNo)}`, to = `${root}/${folder}/HB Tuning/${buildFolderName(no, name, baseNo)}`
    if (from !== to) await dbx(tok, 'files/move_v2', { from_path: from, to_path: to, autorename: false })   // sem pasta velha = nada a mover
    await syncTuningFiles(usDb())
  }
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

// ── O ROBÔ (a cada 5 min, junto do índice do Dropbox) ──
// 1. congela mapa e log de cada puxada assim que há prova (WHP no nome do log, ou hora da folha): regravar um arquivo depois não reescreve a história;
// 2. põe o gráfico na pasta de trabalho, ao lado do mapa, com o mesmo nome dele.
const CHARTS_SINCE = '2026-12-15T00:00:00Z'
export async function runTuningRobot(): Promise<{ linked: number; filed: number }> {
  const us = usDb(), out = { linked: 0, filed: 0 }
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
  return out
}

/** STATUS QUE O APP SABE SOZINHO (Márcio, 15/12/2026: «isso o app também tem condições de saber pelas duties dos outros»). Roda a cada 5 min e só ACRESCENTA:
 *  sem status + BoneStock e Build Sheet prontos (e nenhum mapa ainda) → Ready for Base-Tune; base feita + mecânica toda concluída → Ready-To-Tune;
 *  em reparo + duty concluída depois da parada e nada aberto → Back from Repair. */
export async function autoTuningStatus(): Promise<string[]> {
  const us = usDb(), out: string[] = []
  const cars = (await board()).cars.filter(c => !c.done && !c.quote)
  if (!cars.length) return out
  const { duties } = await shop(us)
  const etDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso))
  const lastFinished = async (rideId: string): Promise<string | null> => {
    const { data, error } = await us.from('invoice_duties').select('description, staff_id, work_ended_at, invoices!inner(ride_id, is_quote)').eq('done', true).eq('invoices.ride_id', rideId).not('work_ended_at', 'is', null).order('work_ended_at', { ascending: false }).limit(50)
    if (error) throw new Error(error.message)
    const d = (data || []).find((x: any) => !x.invoices.is_quote && isMechanical({ text: String(x.description || ''), heraldo: isHeraldoDuty(x.staff_id, x.description) }))
    return d ? etDay(d.work_ended_at as string) : null
  }
  for (const c of cars) {
    const now = statusOf(c.log)
    const openWork = duties.some(d => d.car === c.code && !d.heraldo && isMechanical(d))
    let add: { s: string; at: string } | null = null
    if (!now) {
      if (c.ready.stock && c.ready.sheet && !c.ready.map) {
        const { data: sh } = await us.from('ride_build_sheets').select('created_at').eq('ride_code', c.code).eq('build_no', c.activeBuild!).maybeSingle()
        const { data: f } = await us.from('tuning_files').select('server_modified').eq('path_lower', c.files.find(x => x.stock)!.path).maybeSingle()
        const days = [sh?.created_at, f?.server_modified].filter(Boolean).map(x => etDay(String(x))).sort()
        if (days.length === 2) add = { s: 'READY_FOR_BASE_TUNE', at: days[1] }
      }
    } else if (!openWork && (now.s === 'BASE_TUNE_DONE' || now.s === 'IN_REPAIR')) {
      const end = await lastFinished(c.rideId)
      if (end && now.s === 'BASE_TUNE_DONE') add = { s: 'READY_TO_TUNE', at: end > now.at ? end : now.at }
      if (end && now.s === 'IN_REPAIR' && end >= now.at) add = { s: 'BACK_FROM_REPAIR', at: end }
    }
    if (!add) continue
    const { error } = await us.from('invoice_duties').update({ tuning_log: sortLog([...c.log, add]) }).eq('id', c.dutyId).eq('done', false)
    if (error) console.error('[tuning] status', c.code, error.message); else out.push(`${c.code} ${add.s} ${add.at}`)
  }
  return out
}
