/* eslint-disable @typescript-eslint/no-explicit-any */
// ROBÔ HP TUNERS — de que carro é cada pedido de créditos (28/11/2026, Márcio via Email ROUND: «for the HP Tuners credit, always check the cars
// folders and you'll find the carrier, that should be automatic»).
//
// GATILHO: «Your HP Tuners order is now complete» (updates@hptuners.com) — Universal Credits, quantidade, serial da MPVI, pedido, total.
// DUAS FONTES, nunca chute:
//   1. A PASTA DO CARRO: o .hpt (a afinação gravada — .hpl é log e não gasta crédito) escrito de 12 h ANTES a 6 h DEPOIS do pedido, nas raízes
//      US e BR. O índice tuning_files vem do feed do Dropbox (syncTuningFiles, a cada 5 min). Carro que JÁ tem crédito HP Tuners lançado fica
//      fora: regravar a afinação de um carro licenciado não gasta crédito (o HellMonster é salvo o dia inteiro).
//      Caso real: pedido 2055635 (6 créditos, 27/11 16:35 Orlando) ↔ «US.005 - Swinger 1/HB Tuning/… HBT01.hpt» de 27/11 09:36.
//   2. O CHAT do Heraldo («HB GZ28US», 120363431668621044@g.us): «preciso de 6 créditos para o Swinger» nas 24 h antes do pedido.
// DECIDE: uma pasta só (e o chat, se falou, concorda) → esse carro. Sem pasta, o chat com UM carro e a MESMA quantidade → esse carro. Qualquer
// outra coisa → «HP Tuners — carro desconhecido» na fila da AutoBook, com os candidatos das duas fontes. Nada é lançado em silêncio.
// LANÇA (carro US): invoice_expenses na invoice mais recente do carro (não quote), como a linha da 033.1 de 24/11: SERVICE, preço por crédito
// × quantidade, pedido, pago, PAID FROM GZ28US. CARRO BR: a empresa segue o carro (despesa do BR paga com dinheiro do US → travessia 006.N);
// o robô identifica o carro e deixa o lançamento no BR para a AutoBook BR (fila com o carro já dito).
import type { SupabaseClient } from '@supabase/supabase-js'
import { dbxAccessToken, dbx, ROOTS } from './dropboxRides.server'
import { isStock } from './tuning'
// OS MAPAS DO HERALDO NÃO SÃO DO APP (Márcio, 17/12/2026: «Heraldo will always keep the maps for himself, as a private intellectual property, ignore it, erase it from the app»). O índice guarda só o BoneStock (fábrica) e os logs.
import { readSetting, writeSetting } from './appSettings.server'
import { supabaseBRService } from './supabaseBR.server'
import { hiddenPayers } from './payerRule'

export const HB_GROUP = '120363431668621044@g.us'
const BEFORE_H = 12, AFTER_H = 6, CHAT_H = 24
const r2 = (n: number) => Math.round(n * 100) / 100
const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const L = (s: string) => fmt.format(new Date(s)).replace(',', '')

// ── 1. THE INDEX: Dropbox feed → tuning_files ────────────────────────────────────────────────────────────────────────────────
export async function syncTuningFiles(db: SupabaseClient, maxPages = 6) {
  const tok = await dbxAccessToken()
  const out: Record<string, { pages: number; files: number; done: boolean; error?: string }> = {}
  for (const [root, path] of Object.entries(ROOTS)) {
    const key = `tuning.cursor.${root}`
    let cursor = await readSetting<string>(key)
    const st = { pages: 0, files: 0, done: false } as { pages: number; files: number; done: boolean; error?: string }
    for (; st.pages < maxPages; st.pages++) {
      const r = cursor ? await dbx(tok, 'files/list_folder/continue', { cursor })
        : await dbx(tok, 'files/list_folder', { path, recursive: true, include_deleted: false, limit: 2000 })
      if (!r.ok) {
        if (/reset/.test(r.text)) { await writeSetting(key, null, 'hp-tuners-robot', 'cursor reset pelo Dropbox — relista'); cursor = undefined; continue }
        st.error = `${r.status} ${String(r.text).slice(0, 120)}`; break
      }
      // só o BoneStock (de fábrica) entra no índice: mapas, logs e a sequência de evolução ficam na pasta (Márcio, 17/12/2026)
      const rows = (r.data.entries || []).filter((e: any) => e['.tag'] === 'file' && /\.hpt$/i.test(e.name) && isStock(e.path_display)).map((e: any) => ({
        path_lower: e.path_lower, path_display: e.path_display, root, ext: e.name.toLowerCase().endsWith('.hpt') ? 'hpt' : 'hpl',
        ride_code: (String(e.path_display).match(/\/((?:US|BR)\.\d{3})\s*-/) || [])[1] || null,
        client_modified: e.client_modified, server_modified: e.server_modified, size: e.size ?? null, seen_at: new Date().toISOString() }))
      // APAGADO OU RENOMEADO (15/12/2026): sai do índice — o console de calibração mostra o mapa que está na pasta, não o que já esteve.
      for (const e of (r.data.entries || []).filter((x: any) => x['.tag'] === 'deleted')) {
        const isFile = /\.(hpt|hpl)$/i.test(e.path_lower)
        if (!isFile && /\.[a-z0-9]{2,5}$/i.test(e.path_lower)) continue
        const del = db.from('tuning_files').delete()
        const { error } = await (isFile ? del.eq('path_lower', e.path_lower) : del.gte('path_lower', e.path_lower + '/').lt('path_lower', e.path_lower + '0'))
        if (error) { st.error = error.message; break }
      }
      if (st.error) break
      if (rows.length) { const { error } = await db.from('tuning_files').upsert(rows, { onConflict: 'path_lower' }); if (error) { st.error = error.message; break } }
      st.files += rows.length
      cursor = r.data.cursor
      await writeSetting(key, cursor, 'hp-tuners-robot')
      if (!r.data.has_more) { st.done = true; break }
    }
    out[root] = st
  }
  return out
}

// ── 2. THE ORDER ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type HptOrder = { order: string; qty: number; total: number; serial: string | null; payment: string | null }
export function parseHptOrder(subject: string, text: string): HptOrder | null {
  if (!/HP Tuners order is now complete/i.test(subject)) return null
  const order = text.match(/Order\s*#\s*(\d{6,8})/i)?.[1]
  const m = text.match(/Universal Credits[\s\S]{0,120}?Serial Number\s*:\s*(\d+)\s+(\d+)\s+\$\s*([\d,]+\.\d{2})/i)
  const total = text.match(/\bTotal:\s*\$\s*([\d,]+\.\d{2})/i)?.[1]
  if (!order || !m) return null
  return { order, qty: Number(m[2]), total: r2(parseFloat((total || m[3]).replace(/,/g, ''))), serial: m[1], payment: text.match(/Payment method:\s*([^\n]+?)\s+Total:/i)?.[1]?.trim() || null }
}

// ── 3. WHICH CAR ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Ride = { id: string; code: string; name: string; app: 'US' | 'BR' }
export type HptVerdict = { ride?: Ride; why: string; fileCands: string[]; chatCands: string[]; chatQty: number | null; chatText: string | null; nearCands: string[] }

// OS CHATS DO HERALDO (Email ROUND 28/11): grupos «HB GZ28US» (US) e «GZ28BR Tcal HBT» (BR) — só as mensagens DELE (autor); privados US
// 13213153157, BR 5511934893535 e HB Tuning BR 5511911311980 — o que ele manda (from_me = false).
const NEAR_MIN = 60
const HERALDO_IDS = ['13213153157@c.us', '5511934893535@c.us', '5511911311980@c.us']
const HERALDO_GROUPS: Record<string, string> = { [HB_GROUP]: 'HB GZ28US', '5511981215678-1634250713@g.us': 'GZ28BR Tcal HBT' }
type HMsg = { body: string; sent_at: string; chat: string }
async function heraldoMsgs(db: SupabaseClient, fromMs: number, toMs: number): Promise<HMsg[]> {
  const span = (q: any) => q.gte('sent_at', new Date(fromMs).toISOString()).lte('sent_at', new Date(toMs).toISOString())
  const [g, p] = await Promise.all([
    span(db.from('whatsapp_messages').select('chat_id, body, sent_at').in('chat_id', Object.keys(HERALDO_GROUPS)).in('author', HERALDO_IDS)),
    span(db.from('whatsapp_messages').select('chat_id, body, sent_at').in('chat_id', HERALDO_IDS).eq('from_me', false)),
  ])
  return [...(g.data || []), ...(p.data || [])].filter((m: any) => m.body)
    .map((m: any) => ({ body: String(m.body), sent_at: m.sent_at, chat: HERALDO_GROUPS[m.chat_id] || `privado ${String(m.chat_id).replace('@c.us', '')}` }))
    .sort((a, b) => a.sent_at.localeCompare(b.sent_at))
}

async function ridesOf(db: SupabaseClient): Promise<Ride[]> {
  const us = await db.from('rides').select('id, project_code, project_name')
  const br = supabaseBRService() ? await supabaseBRService()!.from('rides').select('id, project_code, project_name') : { data: [] as any[] }
  // the car lives in BOTH apps (cars-always-both-apps): one entry per code, the app of the code's own prefix wins
  const all = [...(us.data || []).map((r: any) => ({ id: r.id, code: r.project_code, name: r.project_name || '', app: 'US' as const })),
    ...(br.data || []).map((r: any) => ({ id: r.id, code: r.project_code, name: r.project_name || '', app: 'BR' as const }))].filter(r => r.code)
  const byCode = new Map<string, Ride>()
  for (const r of all) { const home = String(r.code).startsWith('BR.') ? 'BR' : 'US'; const prev = byCode.get(r.code); if (!prev || (prev.app !== home && r.app === home)) byCode.set(r.code, r) }
  return [...byCode.values()]
}
async function alreadyCredited(db: SupabaseClient, ride: Ride, order?: string): Promise<boolean> {
  if (ride.app !== 'US') return false   // the BR side is not read here: a BR car is never excluded by this rule
  const { data: invs } = await db.from('invoices').select('id').eq('ride_id', ride.id).not('hiring_date', 'is', null)
  if (!invs?.length) return false
  const { data } = await db.from('invoice_expenses').select('id').in('invoice_id', invs.map(i => i.id)).ilike('supplier', 'HP Tuners%').ilike('item', '%credit%').not('order_number', 'is', null).neq('order_number', order || '-').limit(1)
  return !!data?.length
}

export async function whichCar(db: SupabaseClient, atIso: string, qty: number, order?: string): Promise<HptVerdict> {
  const at = new Date(atIso).getTime()
  const rides = await ridesOf(db)
  // folder
  const { data: files } = await db.from('tuning_files').select('ride_code, path_display, client_modified').eq('ext', 'hpt')
    .gte('client_modified', new Date(at - BEFORE_H * 3600e3).toISOString()).lte('client_modified', new Date(at + AFTER_H * 3600e3).toISOString())
  const byCode = new Map<string, string>()
  for (const f of files || []) if (f.ride_code) byCode.set(f.ride_code, `${f.ride_code} (${L(f.client_modified)} Orlando · ${String(f.path_display).split('/').pop()})`)
  const fileRides: Ride[] = []
  for (const code of byCode.keys()) {
    const ride = rides.find(r => r.code === code)
    if (ride && !(await alreadyCredited(db, ride, order))) fileRides.push(ride)
  }
  const fileCands = fileRides.map(r => byCode.get(r.code)!)
  // chat — TODOS os chats do Heraldo nos dois espelhos (Email ROUND 28/11: no pedido 2054828 ele estava no grupo BR, não no HB GZ28US)
  const heraldo = await heraldoMsgs(db, at - CHAT_H * 3600e3, at + 3600e3)
  const asks = heraldo.filter(m => /\d+\s*cr[eé]ditos?/i.test(String(m.body)))
  const ask = asks[asks.length - 1] || null
  const chatQty = ask ? Number(String(ask.body).match(/(\d+)\s*cr[eé]ditos?/i)![1]) : null
  const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 4 || /\d/.test(w) && w.length >= 3)
  const named = (body: string) => { const msgW = new Set(words(body)); return rides.filter(r => { const first = words(r.name)[0]; return !!first && msgW.has(first) }) }
  const chatRides = ask ? named(String(ask.body)) : []
  const chatCands = chatRides.map(r => `${r.code} ${r.name}`)
  // CARRO CITADO perto do pedido (60 min antes a 15 depois), sem falar em crédito: só CANDIDATO, do mais perto ao mais longe — nunca lança sozinho
  const near = heraldo.filter(m => { const t = new Date(m.sent_at).getTime(); return t >= at - NEAR_MIN * 60e3 && t <= at + 15 * 60e3 })
  const nearSeen = new Map<string, { ride: Ride; dt: number; text: string }>()
  for (const m of near) for (const r of named(String(m.body))) {
    const dt = Math.abs(new Date(m.sent_at).getTime() - at) / 60e3
    const prev = nearSeen.get(r.code)
    if (!prev || dt < prev.dt) nearSeen.set(r.code, { ride: r, dt, text: `${L(m.sent_at)} (${m.chat}) «${String(m.body).slice(0, 100)}»` })
  }
  const nearCands = [...nearSeen.values()].sort((a, b) => a.dt - b.dt).map(c => `${c.ride.code} ${c.ride.name} — ${Math.round(c.dt)} min do pedido: ${c.text}`)
  const base = { fileCands, chatCands, chatQty, chatText: ask ? `${L(ask.sent_at)} (${ask.chat}) «${String(ask.body).slice(0, 120)}»` : null, nearCands }
  // decide
  if (fileRides.length === 1 && (!chatRides.length || chatRides.some(r => r.code === fileRides[0].code)) && (chatQty == null || chatQty === qty))
    return { ...base, ride: fileRides[0], why: `pasta${chatRides.length ? ' + chat' : ''}` }
  if (fileRides.length > 1) {
    const both = fileRides.filter(r => chatRides.some(c => c.code === r.code))
    if (both.length === 1 && (chatQty == null || chatQty === qty)) return { ...base, ride: both[0], why: 'pasta ∩ chat' }
  }
  if (!fileRides.length && chatRides.length === 1 && chatQty === qty) return { ...base, ride: chatRides[0], why: 'chat (sem arquivo na pasta)' }
  return { ...base, why: !fileRides.length && !chatRides.length ? (nearCands.length ? 'nenhum .hpt na janela e nenhum pedido de crédito; só carro citado perto do pedido (candidato, não lançado)' : 'nenhum .hpt na janela e nada no chat')
    : chatQty != null && chatQty !== qty ? `o chat pediu ${chatQty} créditos e o pedido tem ${qty}` : 'mais de um carro possível' }
}

// ── 4. BOOK (US car) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function bookHptCredits(db: SupabaseClient, ride: Ride, o: HptOrder, date: string, why: string): Promise<{ table: string; id: string; invoice: string } | { erro: string }> {
  const { data: inv } = await db.from('invoices').select('id, invoice_code').eq('ride_id', ride.id).not('hiring_date', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!inv) return { erro: `${ride.code} não tem invoice (não quote) para receber a despesa` }
  const unit = r2(o.total / o.qty)
  const row = {
    invoice_id: inv.id, supplier: 'HP Tuners', nature: 'SERVICE', price: unit, quantity: o.qty, order_number: o.order, source: 'GZ28US',
    item: `HP Tuners Universal Credits — ${o.qty} crédito(s) (licença da calibração do ${ride.name}). Pedido #${o.order}, US$ ${o.total.toFixed(2)}${o.serial ? `, MPVI serial ${o.serial}` : ''}${o.payment ? `, ${o.payment}` : ''} · carro achado pelo robô HP TUNERS (${why})`,
    payment_date: date, expense_date: date, payment_method: o.payment ? `${o.payment}` : null, ...hiddenPayers('invoice_expenses', null, true), paid_from: 'GZ28US',
  }
  const { data, error } = await db.from('invoice_expenses').insert(row).select('id').single()
  if (error) return { erro: error.message }
  return { table: 'invoice_expenses', id: data.id, invoice: inv.invoice_code }
}
