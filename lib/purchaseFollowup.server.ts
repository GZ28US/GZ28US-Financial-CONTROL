// SERVER-ONLY — FOLLOW-UP DIÁRIO DE COMPRAS (Márcio, 10/12/2026):
//   «quero que tudo que seja comprado tenha followup diário, até que chegue ao destino final, sempre mantendo as invoices dos itens
//    atualizadas, e consequentemente o stream. Havendo atualização de status, perguntar pra mim se manda a atualização pro cliente
//    ou não.»
//
// O que já existia e continua sendo a fonte dos FATOS (este arquivo não escreve nada na linha do item):
//   · lib/itemTracking.server.ts — 17TRACK de hora em hora, escreve shipped_at / delivered_at / eta / last_event NA LINHA (a invoice
//     e o STREAM leem dali: o badge é derivado, lib/deliverStatus.ts);
//   · lib/storeCheck.server.ts  — RASTREIO CEGO: pedido sem número de rastreio (Amazon/eBay/Temu) lido na conta da loja.
// O que este arquivo acrescenta:
//   1. a FOTO de cada item seguido (purchase_followup) — é contra ela que «mudou de status» é medido;
//   2. a MUDANÇA vira RASCUNHO pro cliente (client_update_outbox, DRAFT) e uma PERGUNTA no grupo REPORTS. Nada sai pro cliente sem
//      APPROVE & SEND de gente logada (tela /stream/updates) — lei da casa: «NUNCA ENVIE NADA PRA NINGUÉM SEM QUE EU APROVE O RASCUNHO»;
//   3. o REPORT DIÁRIO: tudo pago que ainda não chegou, um por um, até chegar.
//
// QUEM É SEGUIDO: compra PAGA, viva (sem cancel_status), que viaja (nature PART ou em branco), não pega no balcão, sem entrega — e
// recente: paga nos últimos FOLLOW_DAYS dias, ou com número de rastreio. As linhas mais velhas sem entrega registrada (707 em
// invoice_expenses em 10/12/2026, quase todas peça que chegou e ninguém marcou) ficam fora da lista diária e aparecem como UM número,
// para o report não virar um muro que ninguém lê («os alertas perdem credibilidade»).

import type { SupabaseClient } from '@supabase/supabase-js'
import { ITEM_TABLES, type ItemTable } from './itemTracking.server'
import { deriveDeliverStatus, EXPENSE_ITEM_GATE, isBlindTracking, blindStore } from './deliverStatus'
import { enviaUltra } from './waSend.server'
import { WA_REPORTS_US } from './waSelfGuard.server'
import { withSignature, normalizeTo } from './waSignature'
import { semMarcacao } from './waMentions'
import { isQuote } from './invoiceStage'

export const FOLLOW_DAYS = 60
const APP = 'US'
const SITE = 'https://www.gz28us.com/ca'

const SPEC: Record<ItemTable, { cols: string; label: string; where: string }> = {
  invoice_expenses: { cols: 'item, price, quantity, invoice_id, stock_source_type, invoices(invoice_code, hiring_date, origin, client_id, rides(project_code, project_name), clients(id, name, phone, country, preferred_message_method))', label: 'item', where: 'invoice' },
  inputs: { cols: 'description, unit_price, quantity, source_type', label: 'description', where: 'INPUTS' },
  inventory: { cols: 'description, unit_price, quantity, source_type', label: 'description', where: 'INVENTORY' },
  assets: { cols: 'description, unit_price, quantity', label: 'description', where: 'ASSETS' },
  assets_expenses: { cols: 'description, amount', label: 'description', where: 'ASSETS' },
  staff_expenses: { cols: 'description, amount, origin', label: 'description', where: 'PERSONAL' },
}
const BASE = 'id, picked_up, cancel_status, payment_date, nature, supplier, order_number, tracking_number, carrier, eta, shipped_at, delivered_at, last_event, last_event_at, store_checked_at'

export type Followed = {
  table: ItemTable; id: string; item: string; where: string; invoiceId: string | null; invoiceCode: string | null
  car: string | null; supplier: string; order: string; tracking: string; carrier: string
  status: 'BOUGHT' | 'SHIPPED' | 'DELIVERED'; eta: string | null; lastEvent: string | null; lastEventAt: string | null
  paid: string; deliveredAt: string | null; storeChecked: string | null; blind: boolean
  client: { id: string; name: string; phone: string; country: string; pref: string } | null
}

// Cliente que é a própria casa (carro nosso, estoque) não recebe atualização — não é cliente.
const CASA = /gz\s?28|galp[aã]o|m[aá]rcio\s+de\s+maria|^dema\b|stock|estoque/i

const fmtDia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit' })
const dd = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const s = String(iso)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : fmtDia.format(new Date(s))
}
const hojeOrl = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const diasDesde = (dia: string) => Math.max(0, Math.round((new Date(hojeOrl() + 'T12:00:00Z').getTime() - new Date(String(dia).slice(0, 10) + 'T12:00:00Z').getTime()) / 86400e3))
const corta = (t: unknown, n: number) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n), sp = c.lastIndexOf(' '); return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,;:—–(-]+$/, '') + '…' }

// ── A LISTA: tudo que está sendo seguido agora (+ o que chegou nas últimas 48h, para a mudança ser vista) ────────────────────────
export async function listFollowed(db: SupabaseClient): Promise<{ items: Followed[]; backlog: number; semPedido: number; error?: string }> {
  const cutoff = new Date(Date.now() - FOLLOW_DAYS * 86400e3).toISOString().slice(0, 10)
  const recent = new Date(Date.now() - 48 * 3600e3).toISOString()
  const items: Followed[] = []
  let backlog = 0, semPedido = 0
  for (const table of ITEM_TABLES) {
    const spec = SPEC[table]
    let q: any = db.from(table).select(`${BASE}, ${spec.cols}`)
      .not('payment_date', 'is', null).eq('picked_up', false).is('cancel_status', null)
      .or('nature.is.null,nature.eq.PART')
      .or(`delivered_at.is.null,delivered_at.gte.${recent}`)
    if (table === 'staff_expenses') q = q.eq('origin', 'PERSONAL').or(EXPENSE_ITEM_GATE)
    const { data, error } = await q.range(0, 4999)
    if (error) return { items: [], backlog: 0, semPedido: 0, error: `${table}: ${error.message}` }
    for (const r of (data || []) as any[]) {
      const inv = r.invoices || null
      if (isQuote(inv) || inv?.origin === 'BUCKET') continue   // orçamento / balde A ATRIBUIR do Bank Link
      const st = deriveDeliverStatus(r)
      if (st !== 'BOUGHT' && st !== 'SHIPPED' && st !== 'DELIVERED') continue
      const trk = String(r.tracking_number || '').trim()
      // linha de ESTORNO (valor negativo) é dinheiro voltando, não caixa a caminho
      const amt = r.price != null ? Number(r.price) : r.unit_price != null ? Number(r.unit_price) : r.amount != null ? Number(r.amount) : null
      if (amt != null && amt < 0) continue
      // inputs/inventory/assets sem pedido nem rastreio = compra de balcão que ninguém marcou PICKUP: não viaja
      if (table !== 'invoice_expenses' && !trk && !String(r.order_number || '').trim()) continue
      // velha e sem rastreio: fora — também quando alguém marca a entrega depois (a limpeza do acervo não pode virar 700 rascunhos)
      if (!trk && String(r.payment_date) < cutoff) { if (st !== 'DELIVERED') backlog++; continue }
      const blind = isBlindTracking({ ...r, amount: amt })
      // COMPRADO sem rastreio só entra se tiver PEDIDO em loja que entrega (o mesmo critério do rastreio cego): compra de balcão
      // (Publix, BP, AutoZone com nota), chave do Bank Link («bank:…») e linha sem nº de pedido não viajam — vira um número só.
      if (st === 'BOUGHT' && !blind) { semPedido++; continue }
      const cli = inv?.clients || null
      const car = inv?.rides ? `${inv.rides.project_code || ''} ${inv.rides.project_name || ''}`.trim() : null
      items.push({
        table, id: r.id, item: String(r[spec.label] || '—'), where: inv?.invoice_code || spec.where,
        invoiceId: r.invoice_id || null, invoiceCode: inv?.invoice_code || null, car,
        supplier: String(r.supplier || ''), order: String(r.order_number || '').trim(), tracking: trk, carrier: String(r.carrier || '').trim(),
        status: st, eta: r.eta || null, lastEvent: r.last_event || null, lastEventAt: r.last_event_at || null,
        paid: String(r.payment_date).slice(0, 10), deliveredAt: r.delivered_at || null, storeChecked: r.store_checked_at || null,
        blind,
        client: cli && !CASA.test(String(cli.name || '')) ? { id: cli.id, name: String(cli.name || '').trim(), phone: String(cli.phone || ''), country: String(cli.country || ''), pref: String(cli.preferred_message_method || '') } : null,
      })
    }
  }
  return { items, backlog, semPedido }
}

// ── O RASCUNHO PRO CLIENTE ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Na voz do Dema (memória apresentar-como-dema), curto, com o nome da peça como está na linha. Inglês por padrão; português para
// cliente do Brasil. É RASCUNHO: a tela deixa editar antes de aprovar.
export function draftForClient(f: Followed, change: { to: string; etaChanged: boolean }): string {
  const pt = /brazil|brasil/i.test(f.client?.country || '')
  const first = (f.client?.name || '').split(/\s+/)[0] || ''
  const peca = corta(f.item, 90)
  const carro = f.car ? f.car.replace(/^\S+\s+/, '') : ''
  const rastreio = f.tracking ? `${f.carrier ? f.carrier + ' ' : ''}${f.tracking}` : ''
  if (pt) {
    const para = carro ? ` do ${carro}` : ''
    if (change.to === 'DELIVERED') return `Oi ${first}, atualização${para}: ${peca} chegou aqui na oficina (${dd(f.deliveredAt)}). — Dema`
    if (change.to === 'SHIPPED') return `Oi ${first}, atualização${para}: ${peca} foi despachado${rastreio ? ` (rastreio ${rastreio})` : ''}${f.eta ? `, previsão de chegada ${dd(f.eta)}` : ''}. — Dema`
    return `Oi ${first}, atualização${para}: a previsão de chegada de ${peca} mudou para ${dd(f.eta)}. — Dema`
  }
  const para = carro ? ` on your ${carro}` : ''
  if (change.to === 'DELIVERED') return `Hi ${first}, quick update${para}: ${peca} arrived at our shop (${dd(f.deliveredAt)}). — Dema`
  if (change.to === 'SHIPPED') return `Hi ${first}, quick update${para}: ${peca} has shipped${rastreio ? ` (tracking ${rastreio})` : ''}${f.eta ? `, ETA ${dd(f.eta)}` : ''}. — Dema`
  return `Hi ${first}, quick update${para}: the ETA for ${peca} moved to ${dd(f.eta)}. — Dema`
}

const ROTULO: Record<string, string> = { BOUGHT: 'COMPRADO', SHIPPED: 'A CAMINHO', DELIVERED: 'CHEGOU' }
const label = (f: Followed) => `${f.invoiceCode || f.where}${f.car ? ` ${f.car.replace(/^\S+\s+/, '')}` : ''} — ${semMarcacao(corta(f.item, 70))}`

// ── A MUDANÇA: compara com a foto, grava a foto nova, cria o rascunho e pergunta ───────────────────────────────────────────────
export async function detectChanges(db: SupabaseClient, items?: Followed[]): Promise<{ changes: number; drafts: number; asked: boolean; seeded: number; error?: string }> {
  const out = { changes: 0, drafts: 0, asked: false, seeded: 0 }
  if (!items) { const l = await listFollowed(db); if (l.error) return { ...out, error: l.error }; items = l.items }
  const { data: snaps, error } = await db.from('purchase_followup').select('item_table, item_id, status, eta, last_event').eq('app', APP)
  if (error) return { ...out, error: error.message }
  const foto = new Map(((snaps || []) as any[]).map(s => [`${s.item_table}/${s.item_id}`, s]))
  const primeiraVez = foto.size === 0
  const perguntas: string[] = []
  const now = new Date().toISOString()
  for (const f of items) {
    const k = `${f.table}/${f.id}`
    const s = foto.get(k)
    const row = { app: APP, item_table: f.table, item_id: f.id, status: f.status, eta: f.eta, last_event: f.lastEvent, checked_at: now }
    if (!s) {
      // item novo na lista: só a foto. Na primeira rodada de todas, a foto de tudo (sem 100 rascunhos de uma vez).
      await db.from('purchase_followup').upsert({ ...row, first_seen: now })
      out.seeded++
      if (primeiraVez || f.status === 'BOUGHT') continue
    }
    const de = s?.status || 'BOUGHT'
    const statusMudou = de !== f.status
    const etaMudou = !!s && f.status !== 'DELIVERED' && !!s.eta && !!f.eta && String(s.eta).slice(0, 10) !== String(f.eta).slice(0, 10)
    if (s) await db.from('purchase_followup').update({ status: f.status, eta: f.eta, last_event: f.lastEvent, checked_at: now }).eq('app', APP).eq('item_table', f.table).eq('item_id', f.id)
    if (!statusMudou && !etaMudou) continue
    out.changes++
    const mudanca = statusMudou ? `${ROTULO[de] || de} → ${ROTULO[f.status]}` : `previsão ${dd(s?.eta)} → ${dd(f.eta)}`
    let linha = `• ${label(f)}\n   ${mudanca}${f.status === 'DELIVERED' ? ` (${dd(f.deliveredAt)})` : f.eta ? ` · previsão ${dd(f.eta)}` : ''}${f.lastEvent ? ` · «${semMarcacao(corta(f.lastEvent, 80))}»` : ''}`
    if (f.client && f.table === 'invoice_expenses') {
      const { data: ja } = await db.from('client_update_outbox').select('id').eq('item_id', f.id).eq('to_status', statusMudou ? f.status : `ETA ${f.eta}`).limit(1)
      if (!ja?.length) {
        const body = draftForClient(f, { to: statusMudou ? f.status : 'ETA', etaChanged: etaMudou })
        const fone = f.client.phone.replace(/\D/g, '')
        await db.from('client_update_outbox').insert({
          app: APP, item_table: f.table, item_id: f.id, invoice_id: f.invoiceId, client_id: f.client.id, invoice_code: f.invoiceCode,
          item_label: corta(f.item, 160), from_status: de, to_status: statusMudou ? f.status : `ETA ${f.eta}`, change: mudanca,
          client_name: f.client.name, to_channel: fone.length >= 10 ? 'WHATSAPP' : 'NONE', to_address: fone.length >= 10 ? fone : null, body,
        })
        out.drafts++
        linha += `\n   Rascunho pro cliente ${f.client.name}: «${semMarcacao(body)}»`
      }
    }
    perguntas.push(linha)
  }
  if (perguntas.length) {
    const temRascunho = out.drafts > 0
    const msg = `🚚 *STATUS DE COMPRA MUDOU${temRascunho ? ' — mando pro cliente?' : ''}*\n\n${perguntas.join('\n')}` +
      (temRascunho ? `\n\nAprovar, editar ou descartar: ${SITE}/stream/updates\nNada sai pro cliente sem você aprovar.` : '')
    const r = await enviaUltra(WA_REPORTS_US, withSignature(msg))
    out.asked = r.ok
  }
  return out
}

// ── O REPORT DIÁRIO ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function dailyFollowupText(db: SupabaseClient): Promise<{ text: string; error?: string }> {
  const { items, backlog, semPedido, error } = await listFollowed(db)
  if (error) return { text: '', error }
  const hoje = hojeOrl()
  const ontem = new Date(Date.now() - 24 * 3600e3).toISOString()
  const caminho = items.filter(f => f.status === 'SHIPPED').sort((a, b) => String(a.eta || '9').localeCompare(String(b.eta || '9')))
  const cegos = items.filter(f => f.status === 'BOUGHT').sort((a, b) => a.paid.localeCompare(b.paid))
  const chegou = items.filter(f => f.status === 'DELIVERED' && f.deliveredAt && f.deliveredAt >= ontem)
  const { count: pend } = await db.from('client_update_outbox').select('id', { count: 'exact', head: true }).eq('status', 'DRAFT').eq('app', APP)
  const MAX = 25
  const L: string[] = []
  const titulo = new Date(hoje + 'T15:00:00Z').toLocaleDateString('pt-BR', { timeZone: 'America/New_York', weekday: 'short', day: '2-digit', month: '2-digit' })
  L.push(`📦 *FOLLOW-UP DIÁRIO DE COMPRAS — ${titulo}*`)
  L.push(`${caminho.length} a caminho · ${cegos.length} comprados sem rastreio · ${chegou.length} chegaram desde ontem`)
  if (caminho.length) {
    L.push('', `🚚 *A CAMINHO (${caminho.length})*`)
    for (const f of caminho.slice(0, MAX)) {
      const atrasado = f.eta && f.eta.slice(0, 10) < hoje
      L.push(`• ${label(f)}\n   ${f.carrier || 'rastreio'} ${f.tracking}${f.eta ? ` · ${atrasado ? '⚠ ATRASADO, previsão era' : 'previsão'} ${dd(f.eta)}` : ' · sem previsão'}${f.lastEvent ? ` · «${semMarcacao(corta(f.lastEvent, 70))}»` : ''}`)
    }
    if (caminho.length > MAX) L.push(`• …e mais ${caminho.length - MAX}`)
  }
  if (cegos.length) {
    L.push('', `🙈 *COMPRADOS, SEM RASTREIO (${cegos.length})* — precisa ler o pedido na loja`)
    for (const f of cegos.slice(0, MAX)) {
      const loja = blindStore(f.supplier, f.order) || corta(f.supplier, 25) || 'loja?'
      L.push(`• ${label(f)}\n   ${loja}${f.order ? ` ${f.order}` : ' (sem nº de pedido)'} · pago ${dd(f.paid)} (${diasDesde(f.paid)} dias) · ${f.storeChecked ? `lido ${dd(f.storeChecked)}` : 'nunca lido'}${f.lastEvent ? ` · «${semMarcacao(corta(f.lastEvent, 60))}»` : ''}`)
    }
    if (cegos.length > MAX) L.push(`• …e mais ${cegos.length - MAX}`)
  }
  if (chegou.length) {
    L.push('', `✅ *CHEGARAM DESDE ONTEM (${chegou.length})*`)
    for (const f of chegou.slice(0, MAX)) L.push(`• ${label(f)} · ${dd(f.deliveredAt)}`)
  }
  if (pend) L.push('', `✉️ *${pend} ${pend === 1 ? 'atualização espera' : 'atualizações esperam'} sua aprovação pro cliente:* ${SITE}/stream/updates`)
  if (semPedido) L.push('', `🧾 ${semPedido} ${semPedido === 1 ? 'compra recente sem' : 'compras recentes sem'} nº de pedido nem rastreio (balcão / Bank Link) não ${semPedido === 1 ? 'entra' : 'entram'} na lista.`)
  if (backlog) L.push(`🕰 Fora do follow-up: ${backlog} ${backlog === 1 ? 'linha paga' : 'linhas pagas'} há mais de ${FOLLOW_DAYS} dias sem entrega registrada e sem rastreio.`)
  return { text: L.join('\n') }
}

// ── O ENVIO, SÓ DEPOIS DO SIM ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function sendApproved(db: SupabaseClient, id: string, who: string, body?: string): Promise<{ ok: boolean; error?: string }> {
  const { data: d, error } = await db.from('client_update_outbox').select('*').eq('id', id).maybeSingle()
  if (error || !d) return { ok: false, error: error?.message || 'not found' }
  if (d.status !== 'DRAFT') return { ok: false, error: `already ${d.status}` }
  const texto = String(body ?? d.body).trim()
  if (!texto) return { ok: false, error: 'empty text' }
  if (d.to_channel !== 'WHATSAPP' || !d.to_address) return { ok: false, error: 'client has no WhatsApp number on file — copy the text and send it by hand' }
  // trava contra envio duplo: só quem vira o DRAFT em SENT manda
  const { data: claim } = await db.from('client_update_outbox').update({ status: 'SENT', body: texto, decided_at: new Date().toISOString(), decided_by: who })
    .eq('id', id).eq('status', 'DRAFT').select('id')
  if (!claim?.length) return { ok: false, error: 'someone else decided this draft first' }
  const r = await enviaUltra(normalizeTo(d.to_address), withSignature(texto))
  if (!r.ok) {
    await db.from('client_update_outbox').update({ status: 'FAILED', error: r.error || `ultramsg ${r.status}` }).eq('id', id)
    return { ok: false, error: r.error || 'send failed' }
  }
  return { ok: true }
}
