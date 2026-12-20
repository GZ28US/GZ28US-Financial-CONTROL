/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — COBRAR VIA STRIPE a partir de uma RENDA EM ABERTO (Márcio 28/11/2026, via CC Sidney: «redondíssimo» no app).
//
// • Um link por renda: /ca/pay/<attempt> → Checkout Session do Stripe (links do painel adotados seguem como Payment Link): Pix + cartão, ou só cartão,
//   com GROSS-UP para o líquido = valor em aberto («não quero receber nem 1 centavo a menos»). Taxas MEDIDAS na nossa conta:
//   Pix 2% + 1,5% internacional (amostra SEMA 25/11); cartão estrangeiro 2,9% + 0,30 + 1,5% = a PIOR taxa oferecida, e é por ela o gross-up
//   («independente da condição que ele escolher»). Afterpay/Klarna/Affirm ficam fora. Adaptive Pricing mostra em BRL ao cliente; o câmbio é dele.
// • O link vive em payment_attempts (LINK_ACTIVE). O webhook (checkout.session.completed) baixa a renda pelo valor em aberto (líquido ≥ aberto; a SOBRA do gross-up = attempt.net − attempt.expected_net; líquido menor = baixa o que entrou e o resto fica a receber)
//   (book_income_charge): bruto ≠ esperado, renda já paga ou link velho → PAYMENT_ANOMALY, nada baixado no escuro.
// • Link velho: renda mudou de valor / foi paga por outro canal / saiu → o gatilho do banco põe LINK_VOID; sweepVoidLinks() desativa no Stripe.
// • Legado (links feitos no painel): adoptLink() liga um plink_ a uma renda (aberta → link vivo; já paga no Stripe → baixa; já baixada à mão
//   → só liga o pagamento, para o repasse/conciliação achar).
// Nada aqui manda mensagem para ninguém: o app só MOSTRA o link; quem envia é o Márcio.
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripeClient, stripeMode } from './stripe.server'
import { orlandoDay } from './orlando'
import { PUBLIC_BASE } from './quoteDoc.server'
import { isQuote } from './invoiceStage'

// ANY = Pix + cartão + Link (o cliente BR vê o Pix pelo Adaptive Pricing); CARD = só cartão. Pix SÓ é impossível em USD (Stripe 28/11/2026:
// «pix only supports brl» no Payment Link; «no valid payment method types» na Session sem cartão). Os dois cobram pela PIOR taxa oferecida.
export type LinkScope = 'ANY' | 'CARD'
const cents = (n: number) => Math.round(n * 100)
const rc = (x: number) => Math.round(x)   // fee components are rounded to the cent each (measured: 275,00 → 5,50 + 4,13)
const cap = (s: string, n: number) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

// worst-case fee (cents) of a gross amount (cents) for the scope
export function feeCents(grossCents: number, scope: LinkScope): number {
  void scope   // the worst method on either link is a foreign card: 2,9% + 0,30 + 1,5% (Pix costs 3,5%: paying by Pix leaves GZ28 a little MORE)
  return rc(grossCents * 0.029) + 30 + rc(grossCents * 0.015)
}
// the smallest gross whose net after the worst-case fee is ≥ the open amount
export function grossCentsFor(netUsd: number, scope: LinkScope): number {
  const want = cents(netUsd)
  let g = Math.floor((want + 30) / 0.956)
  while (g - feeCents(g, scope) < want) g++
  return g
}

async function event(db: SupabaseClient, invoiceId: string, kind: string, actor: string, payload: Record<string, unknown>) {
  await db.rpc('doc_event', { p_invoice: invoiceId, p_revision: null, p_kind: kind, p_actor: actor, p_actor_id: null, p_payload: payload })
}

async function openIncome(db: SupabaseClient, incomeId: string) {
  const { data: inc } = await db.from('invoice_incomes').select('id, invoice_id, amount, paid_at, description, paid_to').eq('id', incomeId).maybeSingle()
  if (!inc) throw new Error('renda não encontrada')
  const { data: inv } = await db.from('invoices').select('id, invoice_code, hiring_date, ride_id').eq('id', inc.invoice_id).maybeSingle()
  if (!inv) throw new Error('invoice não encontrada')
  return { inc, inv }
}

// ── CREATE ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// 28/11/2026: Pix só existe em BRL e o Payment Link não exclui meios — o link do cliente é do APP (/ca/pay/<attempt>): cada abertura usa
// (ou abre) UMA Checkout Session válida por 23 h: cartão + Link + Pix (BNPL e afins excluídos) ou SÓ cartão, com Adaptive Pricing (BRL na tela).
export const payUrl = (attemptId: string) => `${PUBLIC_BASE}/pay/${attemptId}`
export async function createIncomeLink(db: SupabaseClient, incomeId: string, scope: LinkScope, actor: string) {
  const mode = stripeMode(); if (!mode) throw new Error('Stripe não configurado')
  const { inc, inv } = await openIncome(db, incomeId)
  if (isQuote(inv)) throw new Error('quote: a cobrança sai do /q, não daqui')
  if (inc.paid_at) throw new Error('esta renda já está paga')
  const net = Number(inc.amount)
  if (!(net > 0)) throw new Error('renda sem valor positivo')
  const gross = grossCentsFor(net, scope)
  // a live link for the same income, scope and value is returned as is (second tap = same link)
  const { data: live } = await db.from('payment_attempts').select('*').eq('income_id', incomeId).eq('status', 'LINK_ACTIVE')
  for (const a of live || []) {
    if (a.link_scope === scope && Number(a.amount_cents) === gross && Number(a.expected_net) === net && a.url) return a
  }
  for (const a of live || []) await voidLink(db, a.id, `replaced by a new ${scope} link`, actor)
  const { data: att, error } = await db.from('payment_attempts').insert({
    invoice_id: inv.id, income_id: incomeId, provider: 'STRIPE', status: 'LINK_ACTIVE', amount_cents: gross, currency: 'usd',
    livemode: mode === 'live', created_by: actor, link_scope: scope, expected_net: net,
  }).select('*').single()
  if (error) throw new Error('attempt: ' + error.message)
  const { data: upd, error: e2 } = await db.from('payment_attempts').update({ url: payUrl(att.id) }).eq('id', att.id).select('*').single()
  if (e2) throw new Error(e2.message)
  // the session is opened right now too: a Stripe refusal shows up on Márcio's screen, never on the client's
  try { await openPaySession(db, att.id) } catch (e) {
    await db.from('payment_attempts').update({ status: 'LINK_VOID', voided_at: new Date().toISOString(), void_reason: 'stripe refused: ' + String((e as Error).message).slice(0, 200),
      link_deactivated_at: new Date().toISOString() }).eq('id', att.id)
    throw e
  }
  await event(db, inv.id, 'CHECKOUT_OPENED', 'STAFF', { attempt_id: att.id, income_id: incomeId, scope, gross_cents: gross, expected_net: net, by: actor })
  return upd
}

// methods that cost MORE than a foreign card (BNPL) or make no sense for a BR client — never offered on an income link
const EXCLUDED = ['cashapp', 'amazon_pay', 'us_bank_account', 'afterpay_clearpay', 'klarna', 'affirm', 'zip', 'paypal', 'crypto', 'boleto', 'alipay', 'wechat_pay',
  'revolut_pay', 'samsung_pay', 'kakao_pay', 'naver_pay', 'payco', 'kr_card', 'sunbit']

// the client opens /ca/pay/<id> → the session to redirect to (reused while it has > 30 min), or why there is none
export async function openPaySession(db: SupabaseClient, attemptId: string): Promise<{ url?: string; state: 'open' | 'paid' | 'void' | 'gone' }> {
  const { data: a } = await db.from('payment_attempts').select('*').eq('id', attemptId).maybeSingle()
  if (!a || !a.link_scope) return { state: 'gone' }
  if (a.status === 'SUCCEEDED' || a.status === 'SUCCEEDED_UNBOOKED') return { state: 'paid' }
  if (a.status !== 'LINK_ACTIVE') return { state: 'void' }
  if (a.payment_link_id?.startsWith('plink_') && a.url && !a.url.includes('/pay/')) return { url: a.url, state: 'open' }   // adopted Dashboard link
  const stripe = stripeClient()
  if (a.checkout_session_id && a.expires_at && new Date(a.expires_at).getTime() > Date.now() + 30 * 60e3) {
    const s = await stripe.checkout.sessions.retrieve(a.checkout_session_id)
    if (s.status === 'open' && s.url) return { url: s.url, state: 'open' }
    if (s.status === 'complete') return { state: 'paid' }
  }
  const { inc, inv } = await openIncome(db, a.income_id)
  if (inc.paid_at) return { state: 'paid' }
  const code = String(inv.invoice_code || "").startsWith("US.") ? String(inv.invoice_code) : `US.${inv.invoice_code}`
  const meta = { app: 'control-app', charge_kind: 'INCOME_CHARGE', attempt_id: a.id, invoice_id: inv.id, income_id: a.income_id }
  const exp = Math.floor(Date.now() / 1000) + 23 * 3600
  const params: Record<string, any> = {
    mode: 'payment', locale: 'pt-BR', submit_type: 'pay',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: Number(a.amount_cents),
      product_data: { name: cap(`GZ28 V8 SpeedShop — ${code}`, 120) } } }],   // the client sees only the invoice code: the income's description is internal (it carries the NET amount)
    adaptive_pricing: { enabled: true },
    metadata: meta,
    payment_intent_data: { metadata: meta, description: cap(`${code} — ${inc.description || 'pagamento'}`, 300) },
    success_url: `${payUrl(a.id)}?ok=1`, cancel_url: payUrl(a.id),
    expires_at: exp,
  }
  if (a.link_scope === 'CARD') params.payment_method_types = ['card']
  else params.excluded_payment_method_types = EXCLUDED
  const s = await stripe.checkout.sessions.create(params as Stripe.Checkout.SessionCreateParams, { idempotencyKey: `pay:${a.id}:${Math.floor(Date.now() / 600e3)}` })
  // the previous session (if any) is closed so only ONE can ever be paid
  if (a.checkout_session_id && a.checkout_session_id !== s.id) { try { await stripe.checkout.sessions.expire(a.checkout_session_id) } catch { /* already closed */ } }
  await db.from('payment_attempts').update({ checkout_session_id: s.id, expires_at: new Date(exp * 1000).toISOString() }).eq('id', a.id).eq('status', 'LINK_ACTIVE')
  return { url: s.url!, state: 'open' }
}

// ── VOID / SWEEP ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function deactivate(db: SupabaseClient, a: { id: string; payment_link_id: string | null; checkout_session_id?: string | null }) {
  if (a.payment_link_id?.startsWith('plink_')) await stripeClient().paymentLinks.update(a.payment_link_id, { active: false })
  if (a.checkout_session_id?.startsWith('cs_')) {
    try { const s = await stripeClient().checkout.sessions.retrieve(a.checkout_session_id); if (s.status === 'open') await stripeClient().checkout.sessions.expire(a.checkout_session_id) }
    catch (e) { console.error('[income link expire]', a.id, (e as Error).message) }
  }
  await db.from('payment_attempts').update({ link_deactivated_at: new Date().toISOString() }).eq('id', a.id)
}

export async function voidLink(db: SupabaseClient, attemptId: string, reason: string, actor: string) {
  const { data: a } = await db.from('payment_attempts').update({ status: 'LINK_VOID', voided_at: new Date().toISOString(), void_reason: cap(reason, 200) })
    .eq('id', attemptId).eq('status', 'LINK_ACTIVE').select('id, invoice_id, payment_link_id, checkout_session_id').maybeSingle()
  if (!a) return false
  await deactivate(db, a)
  await event(db, a.invoice_id, 'VOIDED', 'STAFF', { attempt_id: a.id, payment_link: a.payment_link_id, reason, by: actor })
  return true
}

// links the DB already voided (trigger) but Stripe still has active → deactivate. Idempotent, cheap; runs on every read and in the hourly cron.
export async function sweepVoidLinks(db: SupabaseClient) {
  if (!stripeMode()) return 0
  const { data } = await db.from('payment_attempts').select('id, payment_link_id, checkout_session_id').eq('status', 'LINK_VOID').is('link_deactivated_at', null).limit(20)
  let n = 0
  for (const a of data || []) { try { await deactivate(db, a); n++ } catch (e) { console.error('[income link sweep]', a.id, (e as Error).message) } }
  return n
}

// ── FULFIL (webhook / replay / adoption) ─────────────────────────────────────────────────────────────────────────────────
export async function attemptForSession(db: SupabaseClient, s: Stripe.Checkout.Session) {
  if (s.metadata?.charge_kind === 'INCOME_CHARGE' && s.metadata?.attempt_id) {
    const { data } = await db.from('payment_attempts').select('*').eq('id', s.metadata.attempt_id).maybeSingle()
    if (data) return data
  }
  const pl = typeof s.payment_link === 'string' ? s.payment_link : s.payment_link?.id
  if (!pl) return null
  const { data } = await db.from('payment_attempts').select('*').eq('payment_link_id', pl).in('status', ['LINK_ACTIVE', 'LINK_VOID', 'SUCCEEDED', 'SUCCEEDED_UNBOOKED'])
    .order('created_at', { ascending: false }).limit(1)
  return data?.[0] || null
}

export function moneyOf(s: Stripe.Checkout.Session): Record<string, any> | null {
  const pi = (typeof s.payment_intent === 'object' ? s.payment_intent : null) as Stripe.PaymentIntent | null
  const charge = (pi && typeof pi.latest_charge === 'object' ? pi.latest_charge : null) as Stripe.Charge | null
  const txn = (charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null) as Stripe.BalanceTransaction | null
  if (!pi || !charge || !txn) return null
  const pmd: any = charge.payment_method_details || {}
  return {
    amount_cents: s.amount_total, currency: s.currency, livemode: s.livemode, fee: txn.fee / 100, net: txn.net / 100,
    balance_transaction_id: txn.id, charge_id: charge.id, payment_intent_id: pi.id, checkout_session_id: s.id,
    method_type: pmd.type || null, method_last4: pmd.card?.last4 || null,
    paid_at: new Date(charge.created * 1000).toISOString(), paid_on: orlandoDay(charge.created * 1000),
    available_on: orlandoDay(txn.available_on * 1000), payment_reference: `stripe:${charge.id}`,
    payment_link_id: typeof s.payment_link === 'string' ? s.payment_link : s.payment_link?.id || null,
  }
}

const EXPAND = ['payment_intent.latest_charge.balance_transaction']

export async function fulfilIncomeCharge(db: SupabaseClient, sessionId: string, actor: string) {
  const s = await stripeClient().checkout.sessions.retrieve(sessionId, { expand: EXPAND })
  if (s.livemode !== (stripeMode() === 'live')) return { state: 'noop' as const, detail: { reason: 'livemode mismatch' } }
  const att = await attemptForSession(db, s)
  if (!att) return { state: 'noop' as const, detail: { reason: 'no income link for this session' } }
  if (s.payment_status !== 'paid') return { state: 'noop' as const, detail: { payment_status: s.payment_status } }
  const money = moneyOf(s)
  if (!money) throw new Error('charge / balance transaction not available yet')   // throw → the webhook answers 500 and Stripe retries
  const { data, error } = await db.rpc('book_income_charge', { p_attempt: att.id, p_money: money, p_actor: `stripe:${actor}` })
  if (error) throw new Error('book_income_charge: ' + error.message)
  const r = data as Record<string, any>
  if (!r?.repeat && att.payment_link_id?.startsWith('plink_')) {
    try { await deactivate(db, { id: att.id, payment_link_id: att.payment_link_id }) } catch (e) { console.error('[income link deactivate]', att.id, (e as Error).message) }
  }
  return { state: (r?.repeat ? 'repeat' : r?.unbooked ? 'anomaly' : 'booked') as 'repeat' | 'anomaly' | 'booked', detail: r }
}

// ── LEGACY: adopt a link made in the Dashboard ───────────────────────────────────────────────────────────────────────────
export async function adoptLink(db: SupabaseClient, incomeId: string, ref: string, actor: string) {
  const mode = stripeMode(); if (!mode) throw new Error('Stripe não configurado')
  const stripe = stripeClient()
  const want = String(ref || '').trim()
  let link: Stripe.PaymentLink | null = null
  if (/^plink_/.test(want)) link = await stripe.paymentLinks.retrieve(want)
  else if (/^https:\/\/buy\.stripe\.com\//.test(want)) {
    for await (const l of stripe.paymentLinks.list({ limit: 100 })) { if (l.url === want) { link = l; break } }
  }
  if (!link) throw new Error('link não encontrado (cole o plink_… ou a URL buy.stripe.com)')
  const { inc, inv } = await openIncome(db, incomeId)
  if (isQuote(inv)) throw new Error('quote: não')
  const { data: taken } = await db.from('payment_attempts').select('id, income_id').eq('payment_link_id', link.id).limit(1)
  if (taken?.length) throw new Error('este link já está ligado a uma renda no app')
  // paid already?
  let paid: Stripe.Checkout.Session | null = null
  for await (const s of stripe.checkout.sessions.list({ payment_link: link.id, limit: 100 })) { if (s.payment_status === 'paid') { paid = s; break } }
  if (inc.paid_at) {
    if (!paid) throw new Error('renda já baixada e o link não tem pagamento: nada a ligar')
    const full = await stripe.checkout.sessions.retrieve(paid.id, { expand: EXPAND })
    const money = moneyOf(full); if (!money) throw new Error('pagamento sem balance transaction ainda')
    const { data, error } = await db.rpc('attach_paid_income_charge', { p_income: incomeId, p_money: { ...money, url: link.url }, p_actor: actor })
    if (error) throw new Error(error.message)
    return { state: 'attached', ...(data as object) }
  }
  const items = await stripe.paymentLinks.listLineItems(link.id, { limit: 10 })
  const gross = items.data.reduce((t, li) => t + Number(li.amount_total || 0), 0)
  const scope = (link.payment_method_types?.length === 1 ? (link.payment_method_types[0] === 'pix' ? 'PIX' : link.payment_method_types[0] === 'card' ? 'CARD' : 'ANY') : 'ANY')
  const { data: att, error } = await db.from('payment_attempts').insert({
    invoice_id: inv.id, income_id: incomeId, provider: 'STRIPE', status: 'LINK_ACTIVE', amount_cents: paid?.amount_total ?? gross, currency: 'usd',
    livemode: mode === 'live', created_by: actor, link_scope: scope, expected_net: Number(inc.amount), payment_link_id: link.id, url: link.url,
  }).select('*').single()
  if (error) throw new Error(error.message)
  await event(db, inv.id, 'SIDE_EFFECT', 'STAFF', { step: 'adopt-legacy-stripe-link', attempt_id: att.id, income_id: incomeId, payment_link: link.id, by: actor })
  if (paid) return { state: 'paid', attempt: att, result: await fulfilIncomeCharge(db, paid.id, 'adopt') }
  return { state: 'linked', attempt: att }
}

// ── READ for the screen ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function incomeChargeState(db: SupabaseClient, invoiceId: string) {
  try { await sweepVoidLinks(db) } catch { /* never blocks the read */ }
  const { data: atts } = await db.from('payment_attempts')
    .select('id, income_id, status, link_scope, amount_cents, expected_net, fee, net, method_type, url, payment_link_id, available_on, payout_id, succeeded_at, voided_at, void_reason, created_at')
    .eq('invoice_id', invoiceId).not('link_scope', 'is', null).order('created_at', { ascending: false })
  const pos = [...new Set((atts || []).map(a => a.payout_id).filter(Boolean))]
  const { data: payouts } = pos.length ? await db.from('stripe_payouts').select('id, arrival_date, status, bank_transaction_id').in('id', pos) : { data: [] as any[] }
  return { attempts: atts || [], payouts: payouts || [], mode: stripeMode() }
}
