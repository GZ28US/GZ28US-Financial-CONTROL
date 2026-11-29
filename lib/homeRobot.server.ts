/* eslint-disable @typescript-eslint/no-explicit-any */
// ROBÔ HOME — apartamento Luma Headwaters 01-306 (28/11/2026; Márcio via GZ28 Home 2: «eu preciso automatizar isso, pra que vc possa bookar
// tudo de forma automatizada e assertiva»). Escopo: SÓ o apartamento. Roda no mail-poll (a cada 5 min), antes do inbox-zero.
//
//   LUMA_STATEMENT  «Your <Month> <Year> statement for Luma Headwaters is available at Smart Hub» (do-not-reply@venterraliving.com, caixa 1)
//                   → o ALUGUEL do mês vira «total do statement − vaga − pet rent» (as outras linhas recorrentes do mesmo mês).
//   ZEGO_RECEIPT    «Zego Receipt» (noreply@gozego.com) → as linhas recorrentes do mês (aluguel + vaga + pet) PAGAS, se a soma bate com o Total.
//   DUKE_STATEMENT  «Your Duke Energy statement is ready» (paperless.dukeenergy.com) da conta 910206421185 → a linha do mês do vencimento
//                   ganha valor e vencimento (cria se não houver); o fornecedor fica com o dia e o valor da última fatura.
//   BANK_LINK       Regions/Plaid: o débito «PL*VenterraRealt» casa o grupo pago pela Zego; o «DUKEENERGY BILL PAY …1185» adota a linha da Duke.
//   HOME_PURCHASE   (em lib/autoBookMail.server.ts) pedido entregue em 4000 Headwaters / para «Christina - ORLANDO» → inputs APARTMENT.
//
// DÚVIDA = NÃO CHUTA: qualquer conta que não fecha vira DOUBT em home_robot_events, com os números, e NADA é gravado. A GZ28 Home 2 lê as
// dúvidas e pergunta ao Márcio. Cada escrita vai inteira para data_fixes (check_key 'home-robot'). Nenhuma mensagem é enviada a ninguém.
import type { SupabaseClient } from '@supabase/supabase-js'
import { listMailAuths, freshAccessToken, mailProvider, fetchRecentGmail, type MailMsg } from './streamMail.server'
import { fetchBankLines, writeMatch, adoptScheduled, MIXED_GROUP } from './bankReconcile.server'
import { hiddenPayers } from './payerRule'

export const LUMA_SUPPLIER = 'be4a6cb4-7057-45cf-8e77-ac363919bcf6'
export const DUKE_ACCOUNTS: Record<string, string> = { '910206421185': '3df8eba5-154e-4623-918d-c9dc73177f95' }   // só o apartamento (escopo)
const TRAIL = 'home-robot'
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const r2 = (n: number) => Math.round(n * 100) / 100
const money = (s: string | undefined | null) => s == null ? null : r2(parseFloat(String(s).replace(/[$,\s]/g, '')))
const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const usd = (n: number) => 'US$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const addDays = (ymd: string, d: number) => { const t = new Date(ymd + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10) }
const todayOrlando = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
// «Nov. 25, 2026» / «Dec 16, 2026» → 2026-11-25
function usDate(s: string | undefined | null): string | null {
  const m = String(s || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/)
  if (!m) return null
  const i = MONTHS.findIndex(x => x.startsWith(m[1].toLowerCase()))
  return i < 0 ? null : `${m[3]}-${pad(i + 1)}-${pad(Number(m[2]))}`
}

export type HomeEvent = { kind: string; status: 'DONE' | 'SAME' | 'DOUBT' | 'SKIP'; summary: string; ref_table?: string; ref_ids?: string[]; detail?: Record<string, unknown> }
const msgKey = (slot: number, m: MailMsg) => `${slot}|${m.received}|${m.fromAddr}|${m.subject.slice(0, 90)}`

async function log(db: SupabaseClient, key: string, e: HomeEvent) {
  const { error } = await db.from('home_robot_events').insert({ message_key: key, kind: e.kind, status: e.status, summary: e.summary.slice(0, 500),
    ref_table: e.ref_table || null, ref_ids: e.ref_ids || null, detail: e.detail || {} })
  if (error && !/duplicate key/i.test(error.message)) throw new Error('home_robot_events: ' + error.message)
}
async function trail(db: SupabaseClient, table: string, id: string, field: string, oldV: unknown, newV: unknown, label: string) {
  await db.from('data_fixes').insert({ check_key: TRAIL, table_name: table, row_id: id, field, old_value: oldV == null ? null : String(oldV), new_value: newV == null ? null : String(newV), label: label.slice(0, 200) })
}
// update with a full trail of the fields that really change; returns the changed field names
async function patch(db: SupabaseClient, table: string, row: Record<string, any>, next: Record<string, unknown>, label: string, guard?: (q: any) => any) {
  const diff: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(next)) if (String(row[k] ?? '') !== String(v ?? '')) diff[k] = v
  if (!Object.keys(diff).length) return []
  let q: any = db.from(table).update(diff).eq('id', row.id)
  if (guard) q = guard(q)
  const { data, error } = await q.select('id')
  if (error) throw new Error(`${table}: ${error.message}`)
  if (!data?.length) throw new Error(`${table} ${row.id} mudou no meio — nada gravado`)
  for (const [k, v] of Object.entries(diff)) await trail(db, table, row.id, k, row[k], v, label)
  return Object.keys(diff)
}

// ── LUMA: the month's recurring lines (rent + parking + pet rent). Purchases misfiled under the supplier («GZ28 HOME — …») are never counted.
async function lumaMonth(db: SupabaseClient, y: number, m: number) {
  const { data, error } = await db.from('fixed_cost_expenses').select('*').eq('supplier_id', LUMA_SUPPLIER)
    .gte('expense_date', `${y}-${pad(m)}-01`).lte('expense_date', `${y}-${pad(m)}-${pad(lastDay(y, m))}`)
  if (error) throw new Error(error.message)
  // what the line IS comes right after «Luma 01-306 —» (the parking line's description also says «= aluguel … + vaga …» further on)
  const what = (d: string) => (String(d || '').match(/^\s*Luma[^0-9]*01-306\s*[—–-]\s*(aluguel|vaga|pet rent)/i)?.[1] || '').toLowerCase()
  const rec = (data || []).filter(r => what(r.description))
  return { rent: rec.filter(r => what(r.description) === 'aluguel'), others: rec.filter(r => what(r.description) !== 'aluguel'), all: rec }
}

async function lumaStatement(db: SupabaseClient, m: MailMsg): Promise<HomeEvent> {
  const sm = m.subject.match(/Your\s+([A-Za-z]+)\s+(\d{4})\s+statement for Luma Headwaters/i)
  const total = money(m.text.match(/total due[^$]*\(Unit\s*#\s*01-306\)\s*is\s*\$?\s*([\d,]+\.\d{2})/i)?.[1])
  const autopay = m.text.match(/set to process on\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i)
  const mi = sm ? MONTHS.indexOf(sm[1].toLowerCase()) : -1
  if (!sm || mi < 0 || total == null) return { kind: 'LUMA_STATEMENT', status: 'DOUBT', summary: `statement da Luma sem mês ou total legível — «${m.subject}»`, detail: { subject: m.subject } }
  if (total < 0.005) return { kind: 'LUMA_STATEMENT', status: 'SKIP', summary: `statement ${MESES[mi]}/${sm[2]} com total US$ 0,00 (o mês já foi pago)` }
  const y = Number(sm[2]), mo = mi + 1
  const label = `Luma 01-306 · statement ${MESES[mi]}/${y} US$ ${total.toFixed(2)} (robô HOME)`
  const { rent, others } = await lumaMonth(db, y, mo)
  if (rent.length !== 1) return { kind: 'LUMA_STATEMENT', status: 'DOUBT', summary: `statement ${MESES[mi]}/${y} ${usd(total)}: achei ${rent.length} linhas de aluguel no mês (esperava 1) — nada gravado`, detail: { total, rent: rent.map(r => r.id) } }
  const r = rent[0]
  const othersSum = r2(others.reduce((s, o) => s + Number(o.amount || 0), 0))
  const want = r2(total - othersSum)
  const parts = others.map(o => `${/vaga/i.test(o.description) ? 'vaga' : 'pet rent'} ${Number(o.amount).toFixed(2)}`).join(' + ')
  if (want <= 0) return { kind: 'LUMA_STATEMENT', status: 'DOUBT', summary: `statement ${MESES[mi]}/${y} ${usd(total)} menor que vaga+pet (${othersSum}) — nada gravado`, detail: { total, othersSum } }
  if (Math.abs(Number(r.amount) - want) < 0.005) return { kind: 'LUMA_STATEMENT', status: 'SAME', summary: `statement ${MESES[mi]}/${y} ${usd(total)}: aluguel já estava ${want.toFixed(2)}`, ref_table: 'fixed_cost_expenses', ref_ids: [r.id] }
  if (r.payment_date) return { kind: 'LUMA_STATEMENT', status: 'DOUBT', summary: `statement ${MESES[mi]}/${y} ${usd(total)} pede aluguel ${want.toFixed(2)}, mas a linha já está PAGA com ${Number(r.amount).toFixed(2)} — nada gravado`, ref_table: 'fixed_cost_expenses', ref_ids: [r.id], detail: { total, want, have: r.amount } }
  const ap = autopay ? `${autopay[3]}-${pad(Number(autopay[1]))}-${pad(Number(autopay[2]))}` : null
  const desc = `Luma 01-306 — aluguel ${MESES[mi]}/${y} · statement Smart Hub total ${usd(total)} = aluguel ${want.toFixed(2)}${parts ? ' + ' + parts : ''}${ap ? ` · AutoPay agendado ${dm(ap)} (Regions 9336)` : ''} (robô HOME)`
  await patch(db, 'fixed_cost_expenses', r, { amount: want, description: desc }, label, q => q.is('payment_date', null))
  return { kind: 'LUMA_STATEMENT', status: 'DONE', summary: `aluguel ${MESES[mi]}/${y}: ${Number(r.amount).toFixed(2)} → ${want.toFixed(2)} (statement ${usd(total)}${parts ? ' − ' + parts : ''})`, ref_table: 'fixed_cost_expenses', ref_ids: [r.id], detail: { total, want, was: r.amount } }
}

async function zegoReceipt(db: SupabaseClient, m: MailMsg): Promise<HomeEvent> {
  const tx = m.text.match(/Transaction\s*#:\s*(\d+)/i)?.[1]
  const d = m.text.match(/Transaction Date:\s*(\d{1,2})-(\d{1,2})-(\d{2,4})/i)
  const total = money(m.text.match(/\bTotal:\s*\$?\s*([\d,]+\.\d{2})/i)?.[1])
  if (!/Luma Headwaters/i.test(m.text)) return { kind: 'ZEGO_RECEIPT', status: 'SKIP', summary: 'recibo Zego que não é da Luma Headwaters' }
  if (!tx || !d || total == null) return { kind: 'ZEGO_RECEIPT', status: 'DOUBT', summary: `recibo Zego sem transação, data ou total legível — «${m.subject}»` }
  const yy = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3])
  const day = `${yy}-${pad(Number(d[1]))}-${pad(Number(d[2]))}`
  const target = addDays(day, 5)   // o AutoPay do dia 30 paga o mês seguinte
  const y = Number(target.slice(0, 4)), mo = Number(target.slice(5, 7))
  const order = `ZEGO-${tx}`
  const { all } = await lumaMonth(db, y, mo)
  if (all.length && all.every(r => r.order_number === order)) return { kind: 'ZEGO_RECEIPT', status: 'SAME', summary: `Zego tx ${tx} já baixada em ${MESES[mo - 1]}/${y}`, ref_table: 'fixed_cost_expenses', ref_ids: all.map(r => r.id) }
  const open = all.filter(r => !r.payment_date)
  const sum = r2(open.reduce((s, r) => s + Number(r.amount || 0), 0))
  const paidSum = r2(all.filter(r => r.payment_date).reduce((s, r) => s + Number(r.amount || 0), 0))
  if (all.length && !open.length && Math.abs(paidSum - total) < 0.005) return { kind: 'ZEGO_RECEIPT', status: 'SAME', summary: `Zego tx ${tx} ${usd(total)}: ${MESES[mo - 1]}/${y} já estava pago (baixa anterior)`, ref_table: 'fixed_cost_expenses', ref_ids: all.map(r => r.id) }
  if (!open.length || open.length !== all.length || Math.abs(sum - total) > 0.005)
    return { kind: 'ZEGO_RECEIPT', status: 'DOUBT', summary: `Zego tx ${tx} ${usd(total)} em ${dm(day)}: as linhas de ${MESES[mo - 1]}/${y} somam ${usd(sum)} (${open.length} em aberto de ${all.length}) — nada gravado`, ref_table: 'fixed_cost_expenses', ref_ids: all.map(r => r.id), detail: { tx, total, sum, day } }
  const label = `Luma 01-306 · PAGO ${dm(day)} por Zego AutoPay tx ${tx} (robô HOME)`
  for (const r of open) {
    await patch(db, 'fixed_cost_expenses', r, { payment_date: day, paid_from: 'GZ28US', payment_method: 'Zego AutoPay (Regions 9336)', order_number: order,
      description: `${String(r.description || '').replace(/\s*\(robô HOME\)\s*$/, '')} · PAGO ${dm(day)} por Zego AutoPay tx ${tx}, total ${usd(total)} (robô HOME)`.slice(0, 1000) }, label, q => q.is('payment_date', null))
  }
  return { kind: 'ZEGO_RECEIPT', status: 'DONE', summary: `${MESES[mo - 1]}/${y} PAGO ${dm(day)} — Zego tx ${tx} ${usd(total)} (${open.length} linhas)`, ref_table: 'fixed_cost_expenses', ref_ids: open.map(r => r.id), detail: { tx, total, day } }
}

async function dukeStatement(db: SupabaseClient, m: MailMsg): Promise<HomeEvent> {
  const acct = m.text.match(/Account Number:\s*(\d{9,14})/i)?.[1]
  const supplierId = acct ? DUKE_ACCOUNTS[acct] : undefined
  if (!supplierId) return { kind: 'DUKE_STATEMENT', status: 'SKIP', summary: `statement Duke da conta ${acct || '?'} — fora do escopo (só o apartamento)` }
  const amount = money(m.text.match(/Amount Due:\s*\$?\s*([\d,]+\.\d{2})/i)?.[1])
  const billed = usDate(m.text.match(/Billing Date:\s*([A-Za-z]{3,9}\.?\s+\d{1,2},\s*\d{4})/i)?.[1])
  const due = usDate(m.text.match(/Due Date:\s*([A-Za-z]{3,9}\.?\s+\d{1,2},\s*\d{4})/i)?.[1])
  const prior = money(m.text.match(/Prior Balance:\s*\$?\s*([\d,]+\.\d{2})/i)?.[1]) || 0
  if (amount == null || !due || !billed) return { kind: 'DUKE_STATEMENT', status: 'DOUBT', summary: `statement Duke ${acct} sem valor, emissão ou vencimento legível` }
  if (prior > 0.005) return { kind: 'DUKE_STATEMENT', status: 'DOUBT', summary: `Duke ${acct}: fatura ${usd(amount)} vence ${dm(due)} com SALDO ANTERIOR ${usd(prior)} — conta atrasada? nada gravado`, detail: { amount, due, prior } }
  const y = Number(due.slice(0, 4)), mo = Number(due.slice(5, 7))
  const { data: rows, error } = await db.from('fixed_cost_expenses').select('*').eq('supplier_id', supplierId)
    .gte('expense_date', `${y}-${pad(mo)}-01`).lte('expense_date', `${y}-${pad(mo)}-${pad(lastDay(y, mo))}`)
  if (error) throw new Error(error.message)
  const desc = `Duke Energy — Apartamento Luma 01-306 (conta ${acct}): fatura de ${MESES[mo - 1]} ${usd(amount)}, emitida ${dm(billed)}, vence ${dm(due)} · AutoPay (robô HOME)`
  const label = `Duke ${acct} · fatura ${usd(amount)} vence ${dm(due)} (robô HOME)`
  const paid = (rows || []).filter(r => r.payment_date)
  const open = (rows || []).filter(r => !r.payment_date)
  let ev: HomeEvent
  if (paid.some(r => Math.abs(Number(r.amount) - amount) < 0.005)) ev = { kind: 'DUKE_STATEMENT', status: 'SAME', summary: `Duke ${MESES[mo - 1]}/${y} ${usd(amount)} já está paga`, ref_table: 'fixed_cost_expenses', ref_ids: paid.map(r => r.id) }
  else if (open.length > 1) return { kind: 'DUKE_STATEMENT', status: 'DOUBT', summary: `Duke ${MESES[mo - 1]}/${y}: ${open.length} linhas em aberto no mês — qual é a da fatura ${usd(amount)}? nada gravado`, ref_table: 'fixed_cost_expenses', ref_ids: open.map(r => r.id) }
  else if (open.length === 1) {
    const r = open[0]
    // value and due date already right → leave the row (and its human description) alone
    const ch = Math.abs(Number(r.amount) - amount) < 0.005 && String(r.expense_date) === due ? [] : await patch(db, 'fixed_cost_expenses', r, { amount, expense_date: due, description: desc }, label, q => q.is('payment_date', null))
    ev = ch.length ? { kind: 'DUKE_STATEMENT', status: 'DONE', summary: `Duke ${MESES[mo - 1]}/${y}: ${Number(r.amount).toFixed(2)} → ${amount.toFixed(2)}, vence ${dm(due)}`, ref_table: 'fixed_cost_expenses', ref_ids: [r.id] }
      : { kind: 'DUKE_STATEMENT', status: 'SAME', summary: `Duke ${MESES[mo - 1]}/${y} ${usd(amount)} já estava certa`, ref_table: 'fixed_cost_expenses', ref_ids: [r.id] }
  } else {
    const { data: ins, error: e2 } = await db.from('fixed_cost_expenses').insert({ supplier_id: supplierId, type: 'SINGLE', description: desc, amount, source: 'GZ28US',
      expense_date: due, ...hiddenPayers('fixed_cost_expenses', null, false) }).select('id').single()
    if (e2) throw new Error(e2.message)
    await trail(db, 'fixed_cost_expenses', ins.id, '(row created)', null, JSON.stringify({ amount, expense_date: due }), label)
    ev = { kind: 'DUKE_STATEMENT', status: 'DONE', summary: `Duke ${MESES[mo - 1]}/${y}: linha criada ${usd(amount)}, vence ${dm(due)}`, ref_table: 'fixed_cost_expenses', ref_ids: [ins.id] }
  }
  // the supplier follows the LAST bill: due day, amount and a description that no longer says «1ª fatura ainda não chegou»
  // only the NEWEST bill speaks for the supplier (an old e-mail read late never rolls it back)
  const { data: sup } = await db.from('fixed_cost_suppliers').select('*').eq('id', supplierId).maybeSingle()
  const { data: newer } = await db.from('fixed_cost_expenses').select('id').eq('supplier_id', supplierId).gt('amount', 0).gt('expense_date', due).limit(1)
  if (sup && !newer?.length) {
    await patch(db, 'fixed_cost_suppliers', sup, { payment_day_1: Number(due.slice(8, 10)), amount_1: amount,
      description: `Duke Energy — Apartamento Luma 01-306 (conta ${acct} · AutoPay · última fatura ${usd(amount)}, emitida ${dm(billed)}, vence dia ${Number(due.slice(8, 10))})` }, label)
  }
  return ev
}

// ── BANK: the Regions debits (Plaid) ─────────────────────────────────────────────────────────────────────────────────────────
async function linkedAlready(db: SupabaseClient, ids: string[]) {
  for (const id of ids) {
    const { data: a } = await db.from('bank_transactions').select('id').eq('matched_table', 'fixed_cost_expenses').eq('matched_id', id).neq('match_status', 'REMOVED').limit(1)
    if (a?.length) return true
    const { data: b } = await db.from('bank_transactions').select('id').eq('matched_table', MIXED_GROUP).neq('match_status', 'REMOVED').contains('matched_members', JSON.stringify([{ table: 'fixed_cost_expenses', id }])).limit(1)
    if (b?.length) return true
  }
  return false
}
async function bankLinks(db: SupabaseClient): Promise<HomeEvent[]> {
  const out: HomeEvent[] = []
  const since = addDays(todayOrlando(), -60)
  // 1. Luma: each group paid by one Zego tx ↔ one «PL*VenterraRealt» debit of the same total, 0–7 days after the payment
  const { data: paid } = await db.from('fixed_cost_expenses').select('id, amount, payment_date, order_number').eq('supplier_id', LUMA_SUPPLIER).like('order_number', 'ZEGO-%').gte('payment_date', since)
  const groups = new Map<string, any[]>()
  for (const r of paid || []) groups.set(r.order_number, [...(groups.get(r.order_number) || []), r])
  for (const [order, rows] of groups) {
    const ids = rows.map(r => r.id)
    if (await linkedAlready(db, ids)) continue
    const total = r2(rows.reduce((s, r) => s + Number(r.amount), 0)), day = rows[0].payment_date
    const lines = await fetchBankLines(db, '*', (q: any) => q.ilike('name', '%VenterraRealt%').eq('amount', total).gte('date', day).lte('date', addDays(day, 7)).in('match_status', ['NEW', 'QUEUED']))
    const key = `bank|${order}`
    if (lines.length !== 1) { if (lines.length > 1) out.push({ kind: 'BANK_LINK', status: 'DOUBT', summary: `${order} ${usd(total)}: ${lines.length} débitos Venterra iguais na Regions — nada casado`, detail: { key } }); continue }
    const l = lines[0]
    await writeMatch(db, l, rows.length === 1 ? { table: 'fixed_cost_expenses', id: ids[0] } : { table: MIXED_GROUP, id: l.id, members: ids.map(id => ({ table: 'fixed_cost_expenses', id })) },
      { matched_note: `AUTO · HOME · Luma ${order} (${rows.length} linhas)`.slice(0, 150), match_engine: 'NAME', match_batch: null, reviewed_at: new Date().toISOString() })
    out.push({ kind: 'BANK_LINK', status: 'DONE', summary: `Regions ${l.date} ${usd(total)} «${String(l.name).slice(0, 40)}» ↔ Luma ${order}`, ref_table: 'bank_transactions', ref_ids: [l.id], detail: { key } })
  }
  // 2. Duke (apartment): the open line of the month adopts the «DUKEENERGY BILL PAY … 1185» debit of the same amount (AutoPay)
  for (const [acct, supplierId] of Object.entries(DUKE_ACCOUNTS)) {
    const { data: open } = await db.from('fixed_cost_expenses').select('*').eq('supplier_id', supplierId).is('payment_date', null).is('bank_transaction_id', null).gt('amount', 0).gte('expense_date', since)
    for (const a of open || []) {
      const lines = await fetchBankLines(db, '*', (q: any) => q.ilike('name', `%DUKEENERGY%${acct.slice(-4)}%`).eq('amount', Number(a.amount))
        .gte('date', addDays(a.expense_date, -25)).lte('date', addDays(a.expense_date, 10)).in('match_status', ['NEW', 'QUEUED']))
      if (lines.length !== 1) continue
      await adoptScheduled(db, lines[0], a, { engine: 'AUTO', via: `robô HOME · Duke ${acct}` })
      out.push({ kind: 'BANK_LINK', status: 'DONE', summary: `Regions ${lines[0].date} ${usd(Number(a.amount))} Duke ${acct} ↔ fatura que vencia ${dm(a.expense_date)} (paga)`, ref_table: 'fixed_cost_expenses', ref_ids: [a.id], detail: { key: `bank|${lines[0].id}` } })
    }
  }
  return out
}

// Graph, filtered by SENDER on the server: the generic reader (top 50 of the whole box) misses these letters on a busy day — measured 28/11:
// 200 h of the Hotmail box held the Luma and Duke statements, and the top 50 had neither.
export const HOME_SENDERS = ['do-not-reply@venterraliving.com', 'noreply@gozego.com', 'dukeenergypaperlessbilling@paperless.dukeenergy.com']
async function fetchHomeMail(token: string, sinceIso: string): Promise<MailMsg[]> {
  const who = HOME_SENDERS.map(a => `from/emailAddress/address eq '${a}'`).join(' or ')
  const q = new URLSearchParams({ $top: '50', $select: 'id,parentFolderId,subject,from,receivedDateTime,body', $filter: `receivedDateTime ge ${sinceIso} and (${who})` })
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages?${q}`, { headers: { Authorization: `Bearer ${token}` } })
  const data: any = await res.json().catch(() => null)
  if (!res.ok || !Array.isArray(data?.value)) throw new Error(`graph ${res.status}: ${String(data?.error?.message || '').slice(0, 120)}`)
  return data.value.map((m: any) => ({ id: String(m.id || ''), folderId: String(m.parentFolderId || ''), subject: String(m.subject || ''),
    from: String(m.from?.emailAddress?.name || ''), fromAddr: String(m.from?.emailAddress?.address || '').toLowerCase(), received: String(m.receivedDateTime || ''),
    text: String(m.body?.content || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ') }))
}

// ── THE RUN ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function runHomeRobot(db: SupabaseClient, horas = 72) {
  const res: { done: string[]; same: number; doubts: string[]; errors: string[] } = { done: [], same: 0, doubts: [], errors: [] }
  const since = new Date(Date.now() - horas * 3600e3).toISOString().replace(/\.\d{3}Z$/, 'Z')
  for (const auth of await listMailAuths(db)) {
    if (mailProvider(auth) !== 'graph') continue   // Luma, Zego and Duke land in the Hotmail box (slot 1)
    let msgs: MailMsg[] = []
    try { const tok = await freshAccessToken(db, auth); if (!tok) continue; msgs = await fetchHomeMail(tok, since) } catch (e) { res.errors.push(`caixa ${auth.id}: ${(e as Error).message}`); continue }
    for (const m of msgs) {
      const from = (m.fromAddr || '').toLowerCase()
      const kind = /venterraliving\.com$/.test(from) && /statement for Luma Headwaters/i.test(m.subject) ? 'LUMA_STATEMENT'
        : /gozego\.com$/.test(from) && /Zego Receipt/i.test(m.subject) ? 'ZEGO_RECEIPT'
        : /dukeenergy\.com$/.test(from) && /statement is ready/i.test(m.subject) ? 'DUKE_STATEMENT' : null
      if (!kind) continue
      const key = msgKey(Number(auth.id), m)
      const { data: seen } = await db.from('home_robot_events').select('id').eq('message_key', key).eq('kind', kind).limit(1)
      if (seen?.length) continue
      try {
        const ev = kind === 'LUMA_STATEMENT' ? await lumaStatement(db, m) : kind === 'ZEGO_RECEIPT' ? await zegoReceipt(db, m) : await dukeStatement(db, m)
        await log(db, key, { ...ev, detail: { ...(ev.detail || {}), subject: m.subject, received: m.received, from } })
        if (ev.status === 'DONE') res.done.push(ev.summary); else if (ev.status === 'DOUBT') res.doubts.push(ev.summary); else res.same++
      } catch (e) { res.errors.push(`${kind} «${m.subject.slice(0, 60)}»: ${(e as Error).message}`) }   // no event logged → the next run tries again
    }
  }
  try { for (const ev of await resolveMixedOrders(db)) { if (ev.status === 'DONE') res.done.push(ev.summary); else res.doubts.push(ev.summary) } }
  catch (e) { res.errors.push('split: ' + (e as Error).message) }
  try {
    for (const ev of await bankLinks(db)) {
      const key = String((ev.detail as any)?.key || ev.summary)
      await log(db, key, ev)
      if (ev.status === 'DONE') res.done.push(ev.summary); else if (ev.status === 'DOUBT') res.doubts.push(ev.summary)
    }
  } catch (e) { res.errors.push('bank: ' + (e as Error).message) }
  return res
}

// ── HOME PURCHASE (used by lib/autoBookMail.server.ts): is this order going to the apartment? ─────────────────────────────────
// Walmart writes the street («4000 Headwaters Way, Apt. 306»); Amazon writes only «Christina - ORLANDO, FL» (Christina lives there).
export function homeShipTo(text: string): string | null {
  if (/4000\s+Headwaters\s+Way/i.test(text) || /Headwaters\s+Way[^\n]{0,40}(Apt\.?|#)\s*306/i.test(text)) return '4000 Headwaters Way Apt 306'
  if (/\bChristina\s*-\s*ORLANDO,\s*FL\b/i.test(text)) return 'Christina - Orlando (Luma 01-306)'
  return null
}
export const HOME_TARGET = { table: 'inputs', category: 'APARTMENT', paid_from: 'GZ28US' }
// PET vai pra CATS (Márcio 28/11/2026 via GZ28 Home 2: «pet vai pra CATS»). Pedido MISTO (pet + casa) seria dividido por item com o preço e a
// parte do imposto de cada um — mas as confirmações da Amazon («Grand Total» só) e do Walmart («See item») não trazem preço por item, e sem
// preço por item é DÚVIDA, nunca chute. Sem saber o que é o item, também dúvida.
const PET_RX = /\bpet\b|pet supplies|\bcats?\b|kitten|feline|cat ?litter|\blitter\b|catnip|scratch(er|ing post)|cat (food|tree|toy|bed)|ração|areia (de|para) gato/i
export function homeCategory(subject: string, itemName: string | null | undefined): { category: 'CATS' | 'APARTMENT' } | { doubt: string; mixed?: boolean } {
  const amz = subject.match(/Ordered\s+\d+\s+items?:\s*(.+)$/i)
  if (amz) {
    const cats = amz[1].split(/,|\band\b/i).map(s => s.trim()).filter(Boolean)
    const pet = cats.filter(c => PET_RX.test(c))
    if (pet.length === cats.length) return { category: 'CATS' }
    if (!pet.length) return { category: 'APARTMENT' }
    return { mixed: true, doubt: `pedido misto (pet + casa: ${cats.join(', ')}) — aguardando os e-mails de envio para dividir (pet → CATS, casa → APARTMENT) pelo total de cada pacote` }
  }
  if (itemName) return { category: PET_RX.test(itemName) ? 'CATS' : 'APARTMENT' }
  return { doubt: 'o e-mail não diz qual é o item — não dá para saber se é pet (CATS) ou casa (APARTMENT)' }
}
export async function logHomePurchase(db: SupabaseClient, key: string, e: Omit<HomeEvent, 'kind'>) { await log(db, key, { ...e, kind: 'HOME_PURCHASE' }) }
// FALTAM OS NOMES DOS ITENS (29/11/2026, Márcio via GZ28 Home 2): o e-mail da Amazon só diz «3 items: Electronics, Pet Supplies». O lançamento
// entra como sempre; este evento (NEEDS_ITEM_NAMES, DOUBT) pede a leitura da página do pedido. Quem lê (a Home 2, no Chrome logado) grava o nome
// real em inputs.description (é o que o STREAM, o aviso do locker e os reports mostram) e fecha o evento com answered_at.
export async function logNeedsItemNames(db: SupabaseClient, key: string, o: { vendor: string; order: string; ids: string[]; slot: number | null; now: string }) {
  if (!/amazon/i.test(o.vendor)) return
  await log(db, key, { kind: 'NEEDS_ITEM_NAMES', status: 'DOUBT', ref_table: 'inputs', ref_ids: o.ids,
    summary: `${o.vendor} ${o.order}: o e-mail não diz os itens («${o.now.slice(0, 80)}») — ler a página do pedido e gravar o nome em inputs.description`,
    detail: { order: o.order, slot: o.slot, inputs_ids: o.ids, url: `https://www.amazon.com/gp/your-account/order-details?orderID=${o.order}` } })
}

// ── PEDIDO MISTO pelos ENVIOS (28/11/2026, Márcio via GZ28 Home 2: «manda pra App Dev 2»; prova: a AutoBook US dividiu a Amazon
// 111-5471956-6590615 assim). A confirmação mista não é lançada: espera os e-mails de envio do MESMO pedido. Cada envio da Amazon diz a
// categoria no assunto («Shipped 1 item: Pet Supplies») e o total do pacote COM imposto («Total 6.3 USD»). Pet → CATS, o resto → APARTMENT,
// cada um com o total do seu envio. Fecha só se a soma dos envios = Grand Total do pedido. Envio misto, soma que passa do total, ou envio
// que não chega em 7 dias → DÚVIDA e nada lançado. Walmart: o e-mail de envio não traz total por pacote → pedido misto do Walmart segue dúvida.
const SPLIT_WAIT_DAYS = 7
type Ship = { id: string; cats: string[]; total: number; received: string; subject: string }
function amazonShipment(m: MailMsg, order: string): Ship | null {
  if (!/shipment-tracking@amazon\.com$/i.test(m.fromAddr) || !m.text.includes(order)) return null
  const sm = m.subject.match(/Shipped\s+\d+\s+items?:\s*(.+)$/i)
  const total = money(m.text.match(/\bTotal\s+\$?\s*([\d,]+(?:\.\d{1,2})?)\s*USD/i)?.[1])
  const id = m.text.match(/shipmentId=([A-Za-z0-9]+)/)?.[1] || `${m.received}|${m.subject}`
  if (!sm || total == null) return null
  return { id, cats: sm[1].split(/,|\band\b/i).map(s => s.trim()).filter(Boolean), total, received: m.received, subject: m.subject }
}
export async function resolveMixedOrders(db: SupabaseClient): Promise<HomeEvent[]> {
  const out: HomeEvent[] = []
  const { data: pend } = await db.from('home_robot_events').select('*').eq('kind', 'HOME_PURCHASE').eq('status', 'DOUBT').is('answered_at', null).contains('detail', { mixed: true })
  if (!pend?.length) return out
  const auths = await listMailAuths(db)
  const { lancar } = await import('./autoBookMail.server')
  for (const ev of pend) {
    const d = ev.detail as any
    const order = String(d.order || ''), grand = Number(d.grand), slot = Number(d.slot)
    const auth = auths.find(a => Number(a.id) === slot)
    if (!order || !(grand > 0) || !auth) continue
    const finalKey = `split|${order}`
    const closeDoubt = async (summary: string, detail: Record<string, unknown>) => {
      await log(db, finalKey, { kind: 'HOME_PURCHASE', status: 'DOUBT', summary, detail: { ...detail, order } })
      await db.from('home_robot_events').update({ answered_at: new Date().toISOString() }).eq('id', ev.id)   // the original waits no more; the new doubt speaks
      out.push({ kind: 'HOME_PURCHASE', status: 'DOUBT', summary })
    }
    let msgs: MailMsg[] = []
    try {
      const tok = await freshAccessToken(db, auth); if (!tok) continue
      const since = new Date(new Date(String(d.received)).getTime() - 3600e3).toISOString()
      msgs = mailProvider(auth) === 'gmail' ? await fetchRecentGmail(tok, since, { q: `from:shipment-tracking@amazon.com "${order}"`, max: 20 })
        : (await fetchGraphFiltered(tok, since, `from/emailAddress/address eq 'shipment-tracking@amazon.com'`)).filter(m => m.text.includes(order))
    } catch { continue }
    const ships = new Map<string, Ship>()
    for (const m of msgs) { const s = amazonShipment(m, order); if (s) ships.set(s.id, s) }
    const list = [...ships.values()]
    const sum = r2(list.reduce((s, x) => s + x.total, 0))
    const age = (Date.now() - new Date(String(d.received)).getTime()) / 864e5
    const mixedShip = list.find(s => { const p = s.cats.filter(c => PET_RX.test(c)).length; return p > 0 && p < s.cats.length })
    if (mixedShip) { await closeDoubt(`${d.vendor} ${order}: o envio «${mixedShip.subject}» mistura pet e casa (${usd(mixedShip.total)}) — sem preço por item; nada lançado`, { ships: list }); continue }
    if (sum > grand + 0.005) { await closeDoubt(`${d.vendor} ${order}: os envios somam ${usd(sum)}, mais que o pedido (${usd(grand)}) — nada lançado`, { ships: list, grand }); continue }
    if (Math.abs(sum - grand) > 0.005) {
      if (age > SPLIT_WAIT_DAYS) await closeDoubt(`${d.vendor} ${order}: ${SPLIT_WAIT_DAYS} dias e os envios somam ${usd(sum)} de ${usd(grand)} (${list.length} envio(s)) — nada lançado`, { ships: list, grand })
      continue   // still waiting for shipments
    }
    // closes: one inputs row per shipment, with that shipment's total (tax included)
    const ids: string[] = []
    const parts: string[] = []
    const sorted = list.sort((a, b) => a.received.localeCompare(b.received))
    for (let i = 0; i < sorted.length; i++) {
      const s = sorted[i]
      const category = s.cats.every(c => PET_RX.test(c)) ? 'CATS' : 'APARTMENT'
      const r = await lancar(db, { ...HOME_TARGET, category }, { vendor: String(d.vendor || 'Amazon'), order, amount: s.total, date: String(d.date || String(d.received).slice(0, 10)),
        desc: `${s.cats.join(', ')} — envio ${i + 1}/${sorted.length} do pedido ${order} (total do pacote com imposto; pedido ${usd(grand)}) — entrega: ${d.home || 'Luma 01-306'}`.slice(0, 300), pago: true, metodo: d.card || null })
      if ('erro' in r) throw new Error(`split ${order}: ${r.erro}`)
      ids.push(r.id); parts.push(`${category} ${s.total.toFixed(2)}`)
    }
    await log(db, finalKey, { kind: 'HOME_PURCHASE', status: 'DONE', summary: `${d.vendor} ${order} ${usd(grand)} dividido pelos envios: ${parts.join(' + ')}`, ref_table: 'inputs', ref_ids: ids, detail: { order, ships: list } })
    await db.from('home_robot_events').update({ answered_at: new Date().toISOString() }).eq('id', ev.id)
    try { await logNeedsItemNames(db, finalKey, { vendor: String(d.vendor || 'Amazon'), order, ids, slot, now: sorted.map(x => x.cats.join(', ')).join(' + ') }) } catch { /* never blocks the booking */ }
    // the AutoBook queue's doubt for this order is answered by the split
    await db.from('auto_book_mail').update({ status: 'BOOKED', booked_table: 'inputs', booked_id: ids[0], answered_at: new Date().toISOString(),
      question: `DIVIDIDO PELO ROBO HOME pelos envios: ${parts.join(' + ')} (inputs ${ids.map(x => x.slice(0, 8)).join(', ')})` }).eq('order_number', order).eq('status', 'DOUBT')
    out.push({ kind: 'HOME_PURCHASE', status: 'DONE', summary: `${order} dividido: ${parts.join(' + ')}` })
  }
  return out
}
async function fetchGraphFiltered(token: string, sinceIso: string, who: string): Promise<MailMsg[]> {
  const q = new URLSearchParams({ $top: '50', $select: 'id,parentFolderId,subject,from,receivedDateTime,body', $filter: `receivedDateTime ge ${sinceIso} and (${who})` })
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages?${q}`, { headers: { Authorization: `Bearer ${token}` } })
  const data: any = await res.json().catch(() => null)
  if (!res.ok || !Array.isArray(data?.value)) throw new Error(`graph ${res.status}`)
  return data.value.map((m: any) => ({ id: String(m.id || ''), folderId: String(m.parentFolderId || ''), subject: String(m.subject || ''), from: String(m.from?.emailAddress?.name || ''),
    fromAddr: String(m.from?.emailAddress?.address || '').toLowerCase(), received: String(m.receivedDateTime || ''),
    text: String(m.body?.content || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ') }))
}
