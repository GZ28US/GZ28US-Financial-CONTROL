// ════════════════════════════════════════════════════════════════════════════
// lib/contaCorrente.server.ts · 19/12/2026 — O MOTOR ÚNICO DAS 5 CONTAS-CORRENTES (SÓ SERVIDOR, SÓ LEITURA)
//
// Márcio, 19/12/2026 (decisões da auditoria docs/AUDITORIA-5-CONTAS-CORRENTES-2026-12-19.json): o FLOW é cada membro × GZ28US —
// GZ28BR (livros GZ28BR + GZ28LEGACY, mostrados à parte), C2B, DEMA, BETO e CHEFE (Heraldo). Uma conta-corrente sagrada por membro,
// «registrada de forma impecável». Sem espelho, sem dado duplicado: a conta é uma LEITURA DERIVADA das linhas onde o dinheiro
// aconteceu (despesa, renda, empréstimo, remessa) — nunca uma tabela de movimentos copiados. Este arquivo NÃO escreve nada.
//
// SUBSTITUI (uma fórmula só, nas telas e no Balanço): partnerAccount / partnerContributions / partnerDraws (lib/financials, rodavam no
// navegador, com e sem seasons — o Chefe dava 6.876,76 numa tela e 876,76 na outra), brAccount (quarta fórmula do saldo BR) e
// computeCrossingBalance (o espelho das 006.N). GZ28BR = lib/intercompanyLedger.server.ts, o mesmo motor do GZ-FLOW.
//
// AS QUATRO NATUREZAS (cada movimento é de UMA; o Balanço tem uma linha por natureza — ninguém soma duas vezes):
//   CONTA_CORRENTE  PAID BY membro (crédito) · PAID FOR membro pago por outro (débito) · renda RECEIVED BY membro (débito) ·
//                   para a GZ28BR: o flow BR↔US inteiro (US_OWES = crédito da GZ28BR; BR_OWES = débito).
//   EMPRESTIMO      financing com partner_code = membro (NUNCA pelo nome do credor): desembolso = crédito; amortização = débito.
//   REMUNERACAO     folha MONTHLY/WEEKLY/DAILY vencida e não paga na season do sócio (lib/finCore partnerPayDue) — SEMPRE calculada.
//   CAPITAL         só capital_events com member = CÓDIGO. Patrimônio: aparece no extrato, mas NÃO entra no saldo devido.
// Pagamento de sócio nunca vira capital sozinho. A C2B Agency LLC é parte relacionada (não sócia): o que pagou e emprestou é dívida.
//
// AS MESMAS RÉGUAS DOS DOIS LADOS (crédito e débito): estorno (lib/estorno, já no dataset), quote fora (só invoice contratada),
// histórico do espelho fora (lib/intercompanyHistory), BALDE (A ATRIBUIR) dentro dos dois lados. Sócio só pelo PAID BY (paid_from):
// o SOURCE legado nunca vira sócio (as 10 linhas C2B têm source BETO).
//
// FALHA NÃO É ZERO: leitura que falha vira `error` na conta e o guardião sela «NÃO CONFIÁVEL» — nunca um saldo menor calado.

import { crossingDbs, type CrossingDbs } from '@/lib/crossingBalance.server'
import { intercompanyLedger, type Ledger } from '@/lib/intercompanyLedger.server'
import { assembleFinData, finFetchFrom, invoiceMeta, partnerPayDue, expLine, qtyLine, stockLine, whoPaid, dayNY, type FinData } from '@/lib/finCore'
import { isTradeExpense } from '@/lib/trade'
import { isIntercompanyHistory } from '@/lib/intercompanyHistory'
import { MEMBER_ACCOUNTS, MEMBER_LABEL, isPartnerCode, type MemberCode } from '@/lib/partners'
import { isBR } from '@/lib/books'
import { NATURES, type CcAccount, type CcLeftOut, type CcMove, type CcPayload, type Nature, type NatureTotal } from '@/lib/contaCorrente'
import { runGuardian } from '@/lib/contaCorrenteGuardian.server'

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: unknown) => parseFloat(String(v ?? '')) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const ymd = (v: unknown): string | null => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null }
const up = (v: unknown) => String(v ?? '').trim().toUpperCase()
const partnerCode = (v: unknown): string | null => (isPartnerCode(v) ? up(v) : null)
const hasReceipt = (v: unknown) => { const s = String(v ?? '').trim(); return !!s && s !== '[]' && s !== 'null' }

export type CcInput = { d: FinData; ledger: Ledger | null; ledgerError: string | null; dbs: CrossingDbs }

/** Lê tudo uma vez (dataset do US com a chave de serviço + ledger BR↔US). O dataset que falha LANÇA; o ledger que falha vira ledgerError. */
export async function loadContaCorrenteInput(dbs: CrossingDbs = crossingDbs()): Promise<CcInput> {
  const [d, led] = await Promise.all([
    assembleFinData(finFetchFrom(dbs.us)),
    intercompanyLedger(dbs).then(l => ({ l, e: null as string | null }), e => ({ l: null as Ledger | null, e: String((e as Error)?.message || e) })),
  ])
  // 19/12/2026 (verificação): só o ledger que NÃO CARREGA é ledgerError. Falha do câmbio não muda o número (o US$ só leva valor gravado;
  // o bid preenche o R$ informativo e a estimativa do leftOut) — vira YELLOW FX_INFORMATIVO_FALHOU no guardião.
  return { d, ledger: led.l, ledgerError: led.e, dbs }
}

// ── o rótulo e o endereço de uma linha do app US ──
const US_TABLE_HREF: Record<string, (r: any) => string> = {
  staff_expenses: () => '/staff', assets: r => '/goods/' + r.id, assets_expenses: r => '/goods/' + r.good_id,
  inputs: () => '/supplies', inventory: () => '/inventory', fixed_cost_expenses: r => (r.supplier_id ? '/costs/fixed/' + r.supplier_id : '/costs/fixed'),
}
function usMeta(d: FinData, table: string, r: any): { code: string | null; label: string; href: string | null } {
  if (table === 'invoice_expenses' || table === 'invoice_incomes') {
    const m = invoiceMeta(d, r.invoice_id)
    const txt = table === 'invoice_expenses' ? [r.supplier, r.item].filter(Boolean).join(' · ') : `INCOME · ${r.description || r.source || ''}`
    return { code: m.code === '—' ? null : `${m.code}${m.car ? ' · ' + m.car : ''}`, label: txt, href: m.href }
  }
  return { code: null, label: String(r.description || r.type || r.supplier || ''), href: (US_TABLE_HREF[table] || (() => null))(r) }
}

// As tabelas de gasto do US que um sócio pode pagar do bolso (a mesma varredura do DFC). O balde entra (régua dos dois lados).
function spendLists(d: FinData): [string, any[], (r: any) => number][] {
  return [
    ['invoice_expenses', [...d.invExpenses, ...d.bucket], expLine], ['assets', d.goods, qtyLine], ['assets_expenses', d.goodExpenses, r => num(r.amount)],
    ['inputs', d.inputs, qtyLine], ['inventory', d.inventory.filter((s: any) => s.source_type === 'PURCHASED'), stockLine],
    ['fixed_cost_expenses', d.fixedExpenses, r => num(r.amount)], ['staff_expenses', d.expenses, r => num(r.amount)],
  ]
}
const historyRow = (d: FinData, table: string, r: any) => (table === 'invoice_expenses' || table === 'invoice_incomes') && isIntercompanyHistory(d.invoiceById.get(r.invoice_id))

type Draft = Omit<CcMove, 'running'>
function emptyTotals(): Record<Nature, NatureTotal> { return Object.fromEntries(NATURES.map(n => [n, { credit: 0, debit: 0, net: 0, n: 0 }])) as Record<Nature, NatureTotal> }

function finish(member: MemberCode, drafts: Draft[], leftOut: CcLeftOut[], extra: Partial<CcAccount> = {}): CcAccount {
  const moves = drafts.slice().sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') || a.key.localeCompare(b.key))
  const totals = emptyTotals()
  let running = 0
  const out: CcMove[] = moves.map(m => {
    const t = totals[m.nature]
    if (m.side !== 'INFO') { t.n++; if (m.side === 'CREDIT') t.credit += m.usd; else t.debit += m.usd }
    const walks = m.side !== 'INFO' && m.nature !== 'CAPITAL'
    if (walks) running = r2(running + (m.side === 'CREDIT' ? m.usd : -m.usd))
    return { ...m, usd: r2(m.usd), running: walks ? running : null }
  })
  for (const n of NATURES) { const t = totals[n]; t.credit = r2(t.credit); t.debit = r2(t.debit); t.net = r2(t.credit - t.debit) }
  const balance = r2(totals.CONTA_CORRENTE.net + totals.EMPRESTIMO.net + totals.REMUNERACAO.net)
  const L = MEMBER_LABEL[member]
  return { member, title: L.title, who: L.who, relation: L.relation, moves: out, totals, balance, capital: totals.CAPITAL.net, byBook: null, leftOut, error: null, seal: 'TRUSTED', guardian: [], ...extra }
}

// ── GZ28BR: o ledger BR↔US, inteiro, como conta-corrente da GZ28BR (crédito = a GZ28US deve ao Brasil) ──
function accountGZ28BR(input: CcInput): CcAccount {
  const L = input.ledger
  if (!L) return finish('GZ28BR', [], [], { error: input.ledgerError || 'ledger BR↔US não carregou', balance: NaN })
  const drafts: Draft[] = L.entries.map(e => ({
    key: e.key, origin: { app: e.app, table: e.table, id: e.id }, date: e.date, usd: e.usd, brl: e.brl, nature: 'CONTA_CORRENTE' as Nature,
    side: e.side === 'US_OWES' ? 'CREDIT' : 'DEBIT', description: `${e.kind} · ${e.label}`, invoiceCode: e.code,
    counterparty: e.side === 'US_OWES' ? (e.payer || e.book) : (e.receiver || e.payer || 'GZ28US'), book: e.book,
    href: e.href, external: e.external, receipt: e.receipts.length > 0, flags: e.flags,
  }))
  const partnerKeys = new Set(L.partnerRows.map(p => `BR:${p.table}:${p.id}`))
  const leftOut: CcLeftOut[] = L.leftOut.filter(l => !partnerKeys.has(l.key)).map(l => ({ key: l.key, app: l.app, table: l.table, id: l.id, label: `${l.code ? l.code + ' · ' : ''}${l.label}`, usd: l.usd, brl: l.brl, reason: l.reason, href: l.href, external: l.external }))
  const byBook: CcAccount['byBook'] = {}
  for (const [b, t] of Object.entries(L.totals.byBook)) byBook[b] = { ...t, balance: r2(t.usOwes - t.brOwes) }
  const acc = finish('GZ28BR', drafts, leftOut, { byBook })
  // O número do ledger é a verdade da GZ28BR: a soma dos movimentos tem de ser −brOwesUs (o guardião confere; aqui só garantimos o sinal).
  return { ...acc, error: input.ledgerError }
}

// ── um sócio (DEMA, CHEFE, BETO) ou a parte relacionada (C2B) ──
function accountPartner(input: CcInput, code: string): CcAccount {
  const { d, ledger } = input
  const drafts: Draft[] = []
  const leftOut: CcLeftOut[] = []
  const lo = (app: 'US' | 'BR', table: string, r: any, label: string, usd: number | null, brl: number | null, reason: string, href: string | null, external = false) =>
    leftOut.push({ key: `${app}:${table}:${r.id}`, app, table, id: r.id, label, usd, brl, reason, href, external })
  const usMove = (table: string, r: any, side: Draft['side'], nature: Nature, usd: number, date: string | null, counterparty: string | null, opts: { description?: string; flags?: string[]; brl?: number | null } = {}) => {
    const m = usMeta(d, table, r)
    drafts.push({ key: `US:${table}:${r.id}:${side}`, origin: { app: 'US', table, id: r.id }, date, usd, brl: opts.brl ?? null, nature, side, description: opts.description || m.label || '—', invoiceCode: m.code, counterparty, book: null, href: m.href, external: false, receipt: hasReceipt(r.receipt_url), flags: opts.flags || [] })
  }

  // 1. PAID BY membro em conta que não é dele → CRÉDITO (CONTA_CORRENTE). Só pelo paid_from; só linha PAGA; fora o histórico 006.
  for (const [table, rows, amt] of spendLists(d)) for (const r of rows) {
    if (partnerCode(r.paid_from) !== code) continue
    if (historyRow(d, table, r)) { lo('US', table, r, usMeta(d, table, r).label, amt(r), null, 'shopping invoice 006.N (histórico do espelho)', usMeta(d, table, r).href); continue }
    // TROCA NÃO É CAIXA (lib/trade.ts): a mesma régua do DFC (buildCashEvents pula isTradeExpense) — fora, e dito.
    if (table === 'invoice_expenses' && isTradeExpense(r)) { lo('US', table, r, usMeta(d, table, r).label, amt(r), null, 'troca (paga com carro, lib/trade.ts) — não é dinheiro', usMeta(d, table, r).href); continue }
    if (!ymd(r.payment_date)) { lo('US', table, r, usMeta(d, table, r).label, amt(r), null, `PAID BY ${code} sem payment_date — ainda não é dinheiro`, usMeta(d, table, r).href); continue }
    usMove(table, r, 'CREDIT', 'CONTA_CORRENTE', amt(r), ymd(r.payment_date), r.paid_to ? up(r.paid_to) : 'GZ28US', { flags: up(r.source) && up(r.source) !== code && isPartnerCode(r.source) ? ['SOURCE_' + up(r.source)] : [] })
  }
  // 2. Conta PESSOAL (PAID FOR) — do membro: débito se outro pagou, INFO se ele mesmo; de OUTRO membro pago por este: crédito dele.
  for (const c of d.partnerCharges) {
    const r = c.linha, payer = partnerCode(r.paid_from) || whoPaid(r)
    if (c.partner !== code && partnerCode(r.paid_from) !== code) continue
    if (c.tabela === 'invoice_expenses' && historyRow(d, c.tabela, r)) { lo('US', c.tabela, r, usMeta(d, c.tabela, r).label, c.valor, null, 'shopping invoice 006.N (histórico do espelho)', usMeta(d, c.tabela, r).href); continue }
    const date = ymd(r.payment_date)
    if (c.partner === code) {
      if (payer === code) { usMove(c.tabela, r, 'INFO', 'CONTA_CORRENTE', c.valor, date || ymd(r.expense_date) || ymd(r.purchase_date), code, { flags: ['DELE_COM_DELE'] }); continue }
      if (!date) { lo('US', c.tabela, r, usMeta(d, c.tabela, r).label, c.valor, null, `PAID FOR ${code} ainda não pago — não é débito até sair o dinheiro`, usMeta(d, c.tabela, r).href); continue }
      usMove(c.tabela, r, 'DEBIT', 'CONTA_CORRENTE', c.valor, date, payer || null, { flags: payer ? [] : ['PAGADOR_DESCONHECIDO'] })
    } else if (date) {
      // este membro (paid_from) pagou a conta pessoal de OUTRO membro: crédito deste (o débito mora na conta do outro)
      usMove(c.tabela, r, 'CREDIT', 'CONTA_CORRENTE', c.valor, date, c.partner, { description: `paid ${c.partner}'s personal bill — ${usMeta(d, c.tabela, r).label}` })
    } else lo('US', c.tabela, r, usMeta(d, c.tabela, r).label, c.valor, null, `${code} paid ${c.partner}'s bill — no payment_date yet`, usMeta(d, c.tabela, r).href)
  }
  // 3. Renda RECEIVED BY membro → DÉBITO (o dinheiro da empresa ficou com ele).
  for (const p of d.payments) {
    if (partnerCode(p.paid_to) !== code) continue
    if (historyRow(d, 'invoice_incomes', p)) { lo('US', 'invoice_incomes', p, usMeta(d, 'invoice_incomes', p).label, num(p.amount), null, 'shopping invoice 006.N (histórico do espelho)', usMeta(d, 'invoice_incomes', p).href); continue }
    if (!p.paid_at) { lo('US', 'invoice_incomes', p, usMeta(d, 'invoice_incomes', p).label, num(p.amount), null, 'renda ainda não recebida', usMeta(d, 'invoice_incomes', p).href); continue }
    usMove('invoice_incomes', p, 'DEBIT', 'CONTA_CORRENTE', num(p.amount), dayNY(p.paid_at), 'client → ' + code)
  }
  // 4. Linhas do app BR com o membro (ledger.partnerRows, já depois de estorno/quote/085).
  for (const b of ledger?.partnerRows || []) {
    if (b.partner !== code) continue
    const key = `BR:${b.table}:${b.id}`
    const lab = `${b.label}`
    const br = (side: Draft['side']) => drafts.push({ key: `${key}:${b.rel}`, origin: { app: 'BR', table: b.table, id: b.id }, date: b.date, usd: b.usd || 0, brl: b.brl, nature: 'CONTA_CORRENTE', side, description: `${b.rel === 'RECEIVED' ? 'INCOME' : 'EXPENSE'} (BR app) · ${lab}`, invoiceCode: b.code, counterparty: b.rel === 'BY' ? 'paid by ' + code : b.payer, book: null, href: b.href, external: true, receipt: b.receipts.length > 0, flags: b.flags })
    const out = (reason: string) => leftOut.push({ key, app: 'BR', table: b.table, id: b.id, label: `${b.code ? b.code + ' · ' : ''}${lab}`, usd: b.usd, brl: b.brl, reason, href: b.href, external: true })
    if (!b.paid || !b.date) { out(`linha do app BR (${b.rel} ${code}) sem payment_date — não conta até ser paga`); continue }
    if (b.usd == null) { out('SEM_CAMBIO — linha do app BR sem amount_usd: fora do saldo até o US$ ser gravado'); continue }
    if (b.rel === 'BY') { br('CREDIT'); continue }
    if (b.rel === 'RECEIVED') { br('DEBIT'); continue }
    const payer = up(b.payer)
    if (payer === code) { br('INFO'); continue }
    if (isBR(payer)) { out(`PAID FOR ${code} pago pelo ${payer} — dívida do sócio com o Brasil, não com a GZ28US (decisão pendente)`); continue }
    br('DEBIT')
  }
  if (ledger == null) leftOut.push({ key: 'BR:*', app: 'BR', table: '*', id: '*', label: 'linhas do app BR', usd: null, brl: null, reason: 'ledger BR↔US não carregou — as linhas do app BR deste membro NÃO estão no saldo', href: '/gz-flow', external: false })
  // 5. EMPRÉSTIMO — financing.partner_code (nunca o nome do credor). Juros não entram: são custo da empresa (DRE), não principal.
  const fins = (d.financing || []).filter((f: any) => up(f.partner_code) === code)
  const finIds = new Set(fins.map((f: any) => f.id))
  const finById = new Map(fins.map((f: any) => [f.id, f]))
  for (const e of d.financingEvents || []) {
    if (!finIds.has(e.financing_id) || (e.kind !== 'DISBURSEMENT' && e.kind !== 'PAYMENT')) continue
    const f: any = finById.get(e.financing_id)
    drafts.push({ key: `US:financing_events:${e.id}`, origin: { app: 'US', table: 'financing_events', id: e.id }, date: ymd(e.event_date), usd: num(e.amount), brl: null, nature: 'EMPRESTIMO', side: e.kind === 'DISBURSEMENT' ? 'CREDIT' : 'DEBIT', description: `LOAN ${e.kind === 'DISBURSEMENT' ? 'disbursement received' : 'principal repaid'} · ${e.description || f?.description || ''}`.trim(), invoiceCode: null, counterparty: f?.lender || code, book: null, href: '/adm/financials/ledgers', external: false, receipt: hasReceipt(e.receipt_url), flags: f?.rate_apr == null ? ['SEM_JUROS_DEFINIDOS'] : [] })
  }
  // 6. REMUNERAÇÃO vencida e não paga — SEMPRE (antes dependia de a tela passar as seasons).
  for (const p of partnerPayDue(d)) {
    if (p.partner !== code) continue
    drafts.push({ key: `US:staff_expenses:${p.row.id}:PAY`, origin: { app: 'US', table: 'staff_expenses', id: p.row.id }, date: p.date, usd: p.amount, brl: null, nature: 'REMUNERACAO', side: 'CREDIT', description: `${String(p.row.type || '').toUpperCase()} pay due ${p.date} — not paid`, invoiceCode: null, counterparty: 'GZ28US payroll', book: null, href: '/staff', external: false, receipt: false, flags: [] })
  }
  // 7. CAPITAL — capital_events.member = CÓDIGO exato.
  for (const e of d.capitalEvents || []) {
    if (up(e.member) !== code) continue
    drafts.push({ key: `US:capital_events:${e.id}`, origin: { app: 'US', table: 'capital_events', id: e.id }, date: ymd(e.event_date), usd: num(e.amount), brl: null, nature: 'CAPITAL', side: e.kind === 'CONTRIBUTION' ? 'CREDIT' : 'DEBIT', description: `${e.kind === 'CONTRIBUTION' ? 'Capital contribution' : 'Capital draw'}${e.description ? ' · ' + e.description : ''}`, invoiceCode: null, counterparty: e.method || null, book: null, href: '/adm/financials/ledgers', external: false, receipt: hasReceipt(e.receipt_url), flags: [] })
  }
  return finish(code as MemberCode, drafts, leftOut, { error: ledger == null ? (input.ledgerError || 'ledger BR↔US não carregou') : null })
}

/** As 5 contas a partir de uma leitura já feita (o guardião e a rota usam a mesma). */
export function buildAccounts(input: CcInput): CcAccount[] {
  return MEMBER_ACCOUNTS.map(m => (m === 'GZ28BR' ? accountGZ28BR(input) : accountPartner(input, m)))
}

/** O MOTOR: as 5 contas-correntes, com o selo do guardião e a amarração do Balanço. */
export async function contasCorrentes(dbs: CrossingDbs = crossingDbs()): Promise<CcPayload> {
  const input = await loadContaCorrenteInput(dbs)
  const accounts = buildAccounts(input)
  const { global, ties } = await runGuardian(input, accounts)
  const L = input.ledger
  const looseEnds: Record<string, number> = {}
  for (const p of L?.looseEnds || []) looseEnds[p.kind] = (looseEnds[p.kind] || 0) + 1
  return {
    ok: true, generatedAt: new Date().toISOString(), accounts, global, ties,
    ledger: L ? { brOwesUs: L.brOwesUs, byBook: L.totals.byBook, byKind: L.totals.byKind, looseEnds, leftOut: L.leftOut.length, fx: L.fx } : null,
  }
}

/** Uma conta só (mesmo motor, mesma leitura). */
export async function contaCorrente(member: MemberCode, dbs: CrossingDbs = crossingDbs()): Promise<CcAccount> {
  const all = await contasCorrentes(dbs)
  return all.accounts.find(a => a.member === member)!
}

