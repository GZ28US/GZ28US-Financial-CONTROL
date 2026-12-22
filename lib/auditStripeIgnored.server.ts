import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuditItem } from './auditWires.server'
import { supabaseBRService } from './supabaseBR.server'

// STRIPE: PAGO E IGNORADO (DC 1.60.0 — 21/12/2026, verificação da prontidão do valuation). SÓ LEITURA.
// O webhook (app/api/stripe/webhook → lib/stripeEvents.server.ts handleStripeEvent) grava todo evento em stripe_events e decide:
// DONE · IGNORED · ERROR. Uma checkout session que chega PAGA (payment_status paid, livemode) e termina IGNORED não lançava nada e
// não avisava ninguém: o dinheiro entrou na Stripe e o app não sabe de qual invoice é. O motivo mais comum é «session not from the
// Control App» — Payment Link criado direto no painel da Stripe (sem metadata app=control-app e sem tentativa do app para casar).
// Este módulo NÃO muda como pagamento é lançado: só lê stripe_events e lista o que foi pago e ignorado, com valor, data e motivo,
// para gente lançar a renda na invoice certa (ou dar VISTO quando já está lançada por outro caminho).
/* eslint-disable @typescript-eslint/no-explicit-any */
const PAID_TYPES = ['checkout.session.completed', 'checkout.session.async_payment_succeeded']
const r2 = (v: number) => Math.round(v * 100) / 100
const dayOrlando = (iso: string | number) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const shiftDay = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const usd = (v: number) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const REASON: Record<string, string> = {
  'session not from the Control App': 'a sessão não nasceu no Control App: sem metadata app=control-app e sem tentativa de cobrança do app para casar (Payment Link criado direto no painel da Stripe)',
  'livemode mismatch': 'o evento veio de um modo (live/test) diferente do modo em que o app está configurado',
}

// ONDE A RENDA PODE MORAR (verificação de 21/12/2026): o lançamento manual de um Payment Link nasce em três lugares — renda de invoice
// do US (invoice_incomes), venda de estoque (inventory_sales INCOME) e renda de invoice do BR com PAID TO GZ28US (invoice_payments do
// banco BR). E nasce pelo LÍQUIDO (ou pelo total da invoice), nunca pelo bruto cobrado — por isso «mesmo valor» sozinho errava 4 em 7.
// A PROVA é o id da Stripe (pi_/cs_/plink_) escrito na referência ou na descrição de uma linha JÁ PAGA: aí o item vira JÁ LANÇADA e
// não soma. Linha que cita o id mas segue A RECEBER é a renda esperando a baixa. Valor bruto citado na descrição e valor igual são pista.
type Booked = { where: string; table: string; id: string; code: string; amount: number; day: string; paid: boolean; text: string; href: string | null }
const grossTexts = (v: number) => [v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), v.toFixed(2)]

async function bookedCandidates(db: SupabaseClient): Promise<{ rows: Booked[]; unread: string[] }> {
  const rows: Booked[] = [], unread: string[] = []
  const day = (...v: unknown[]) => { for (const x of v) if (x) return String(x).slice(0, 10); return '' }
  const { data: inc, error: ie } = await db.from('invoice_incomes').select('id, invoice_id, amount, payment_date, paid_at, payment_reference, description').limit(5000)
  if (ie) unread.push('rendas de invoice do US')
  const codes = new Map<string, string>()
  const invIds = [...new Set((inc || []).map((i: any) => String(i.invoice_id)))]
  for (let i = 0; i < invIds.length; i += 200) {
    const { data: inv } = await db.from('invoices').select('id, invoice_code').in('id', invIds.slice(i, i + 200))
    for (const v of inv || []) codes.set(String(v.id), String(v.invoice_code || ''))
  }
  for (const i of inc || []) rows.push({ where: 'US', table: 'invoice_incomes', id: String(i.id), code: codes.get(String(i.invoice_id)) || 'invoice', amount: Number(i.amount) || 0, day: day(i.payment_date, i.paid_at), paid: !!(i.payment_date || i.paid_at), text: String(i.payment_reference || '') + ' ' + String(i.description || ''), href: null })
  const { data: sales, error: se } = await db.from('inventory_sales').select('id, kind, amount, entry_date, payment_reference, description').eq('kind', 'INCOME').limit(5000)
  if (se) unread.push('vendas de estoque')
  for (const x of sales || []) rows.push({ where: 'US', table: 'inventory_sales', id: String(x.id), code: 'venda de estoque', amount: Number(x.amount) || 0, day: day(x.entry_date), paid: !!x.entry_date, text: String(x.payment_reference || '') + ' ' + String(x.description || ''), href: '/inventory' })
  const br = supabaseBRService()
  if (!br) unread.push('rendas do app BR (sem chave de serviço do BR neste ambiente)')
  else {
    const { data: bp, error: be } = await br.from('invoice_payments').select('id, invoice_id, amount_usd, payment_date, paid_at, paid_to, description').ilike('description', '%stripe%').limit(5000)
    if (be) unread.push('rendas do app BR')
    const bIds = [...new Set((bp || []).map((p: any) => String(p.invoice_id)))]
    const bCodes = new Map<string, string>()
    for (let i = 0; i < bIds.length; i += 200) {
      const { data: inv } = await br.from('invoices').select('id, invoice_code').in('id', bIds.slice(i, i + 200))
      for (const v of inv || []) bCodes.set(String(v.id), String(v.invoice_code || ''))
    }
    for (const p of bp || []) rows.push({ where: 'BR', table: 'br_invoice_payments', id: String(p.id), code: (bCodes.get(String(p.invoice_id)) || 'invoice') + ' (app BR)', amount: Number(p.amount_usd) || 0, day: day(p.payment_date, p.paid_at), paid: !!(p.payment_date || p.paid_at), text: String(p.description || ''), href: null })
  }
  return { rows, unread }
}

export async function auditStripeIgnored(db: SupabaseClient): Promise<{ items: AuditItem[]; summary: Record<string, number | string> }> {
  const { data, error } = await db.from('stripe_events').select('id, type, livemode, error, received_at, payload')
    .eq('status', 'IGNORED').eq('livemode', true).in('type', PAID_TYPES).order('received_at', { ascending: false }).limit(500)
  if (error) throw new Error('stripe_events: ' + error.message)
  const paid = (data || []).filter((e: any) => e.payload?.data?.object?.payment_status === 'paid')
  // Uma sessão pode chegar em mais de um evento (completed + async_payment_succeeded): conta uma vez, pelo id da sessão.
  const bySession = new Map<string, any>()
  for (const e of paid) { const sid = String(e.payload.data.object.id || e.id); if (!bySession.has(sid)) bySession.set(sid, e) }
  const rows = [...bySession.values()]
  const cand = rows.length ? await bookedCandidates(db) : { rows: [] as Booked[], unread: [] as string[] }
  const show = (b: Booked) => `${b.code} · ${usd(b.amount)}${b.day ? ' · ' + b.day : ''}`
  const items: AuditItem[] = rows.map((e: any) => {
    const s = e.payload.data.object
    const gross = r2((Number(s.amount_total) || 0) / 100)
    const cur = String(s.currency || 'usd').toUpperCase()
    const date = dayOrlando(s.created ? Number(s.created) * 1000 : e.received_at)   // dia de Orlando (thread US)
    const who = String(s.customer_details?.name || s.customer_details?.email || s.customer_email || '').trim()
    const ids = [s.id, s.payment_intent, s.payment_link].filter(Boolean).map(String)
    const near = (b: Booked, n: number) => !!b.day && b.day >= shiftDay(date, -n) && b.day <= shiftDay(date, n)
    const byId = cand.rows.filter(b => ids.some(x => b.text.includes(x)))
    const proof = byId.filter(b => b.paid)                       // id da Stripe numa linha PAGA = lançada
    const waiting = byId.filter(b => !b.paid)                    // id da Stripe numa linha A RECEBER = falta a baixa
    const texts = grossTexts(gross)
    const cited = proof.length ? [] : cand.rows.filter(b => b.paid && near(b, 15) && !byId.includes(b) && texts.some(t => b.text.includes(t)))
    const same = proof.length ? [] : cand.rows.filter(b => near(b, 10) && Math.abs(b.amount - gross) < 0.005 && !byId.includes(b) && !cited.includes(b))
    // A RECEBER que fala em Stripe e cabe no líquido deste pagamento (90% a 100% do bruto): pista fraca, serve para achar onde dar a baixa.
    const maybe = proof.length || waiting.length ? [] : cand.rows.filter(b => !b.paid && /stripe/i.test(b.text) && b.amount >= gross * 0.9 - 0.005 && b.amount <= gross + 0.005)
    const booked = proof.length > 0
    const hits = booked ? proof : [...waiting, ...cited, ...same, ...maybe]
    const faltou = cand.unread.length ? ` NÃO LI: ${cand.unread.join('; ')} — «não achei» aqui não cobre esses lugares.` : ''
    const pista = booked ? 'JÁ LANÇADA — o id da Stripe está escrito em: ' + proof.slice(0, 3).map(show).join(' · ') + ' (o lançamento é pelo líquido ou pelo total da invoice, não pelo bruto cobrado). Confira e dê VISTO'
      : [waiting.length ? 'RENDA A RECEBER com o id deste link, esperando a baixa: ' + waiting.slice(0, 3).map(show).join(' · ') : '',
        cited.length ? 'renda paga que CITA o valor bruto na descrição (provável lançamento pelo líquido): ' + cited.slice(0, 3).map(show).join(' · ') : '',
        same.length ? 'renda de mesmo valor a até 10 dias: ' + same.slice(0, 3).map(show).join(' · ') : '',
        maybe.length ? 'renda A RECEBER que cita Stripe e cabe no líquido deste pagamento (pista fraca — confira pelo cliente antes de dar a baixa): ' + maybe.slice(0, 3).map(show).join(' · ') : '',
      ].filter(Boolean).join(' · ') || 'nenhuma renda com o id da Stripe, com o valor bruto citado, com o mesmo valor ou a receber no valor do líquido, no que deu para ler — confira pelo cliente'
    const reason = REASON[String(e.error || '')] || String(e.error || 'o handler não reconheceu o evento (sem motivo gravado)')
    return {
      key: 'stripe_ignored_paid|' + s.id, kind: booked ? 'IGNORED_BOOKED' : 'IGNORED_PAID',
      title: `Stripe recebeu ${usd(gross)}${cur !== 'USD' ? ' ' + cur : ''} em ${date}${who ? ' de ' + who.slice(0, 60) : ''} — e o app IGNOROU o evento${booked ? ' (a renda está lançada à mão)' : ''}`,
      amount: booked ? 0 : gross, date,   // lançada com prova não soma no card
      refs: hits.slice(0, 3).map(b => ({ table: b.table, id: b.id, label: show(b), href: b.href })),
      evidence: `MOTIVO: ${reason}. ${s.payment_link ? 'Payment Link ' + String(s.payment_link).slice(0, 12) + '… · ' : ''}sessão …${String(s.id).slice(-8)} · evento ${e.type} recebido em ${dayOrlando(e.received_at)} (Orlando). ${pista}.${faltou}`,
    }
  })
  const open = items.filter(i => i.kind === 'IGNORED_PAID')
  return { items, summary: { n: items.length, usd: r2(rows.reduce((a, e: any) => a + (Number(e.payload.data.object.amount_total) || 0) / 100, 0)), sem_prova_n: open.length, sem_prova_usd: r2(open.reduce((a, i) => a + i.amount, 0)), ja_lancadas_n: items.length - open.length, eventos_lidos: (data || []).length } }
}
