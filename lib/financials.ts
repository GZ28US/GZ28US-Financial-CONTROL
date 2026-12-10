'use client'

// FINANCIAL STATEMENTS — carregador de dados compartilhado (DRE / DFC / Balanço).
// Uma busca só, client-side, paginada (invoice_expenses passa de 1.000 linhas e o
// PostgREST corta em 1.000 por request). As três telas leem o MESMO dataset para
// os números baterem entre si — a regra de cada linha mora aqui, não nas telas.
//
// Fonte de custo é SEMPRE invoice_expenses — invoice_items.base_cost é campo de
// exibição (espelha o preço de venda nos car deals) e não entra em conta nenhuma.
import { isTradeIncome, isTradeExpense } from './trade'
import { supabase } from '@/lib/supabase'
import { docMoneyFor, primeApproved } from '@/lib/money'
import { foraDoDinheiro } from '@/lib/estorno'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { BASE_PATH } from '@/lib/utils'
import { US_CLIENT_GZ28BR } from '@/lib/crossingBalance'
import { isBR } from '@/lib/books'
import { PARTNERS, PARTNER_CODES, isOwnerPosition, isPartnerCode, partnerOf, partnerFromMember } from '@/lib/partners'

const num = (v: unknown) => parseFloat(String(v)) || 0
const okDate = (d: string | null | undefined) => !!d && /^\d{4}-\d{2}-\d{2}/.test(d)

// Uma linha de invoice_expenses: preço × qtd + tax + extra (mesma conta do app inteiro).
export const expLine = (e: { price?: unknown; quantity?: unknown; tax?: unknown; extra?: unknown }) =>
  num(e.price) * (num(e.quantity) || 1) + num(e.tax) + num(e.extra)
// PAGO PELO CLIENTE SAIU DO APP US (Márcio, 11/set/2026: «isto é só no app do BR,
// no app do US não é pra ter a opção do CLIENT, tire»). O que morava aqui —
// CLIENT_PAID e clientPaid() — decidia três coisas: o item do cliente saía da base
// do imposto, a despesa dele não virava caixa no DFC e não entrava em Fornecedores
// a Pagar. Nenhuma linha do banco de dados usava: ZERO em paid_from de todas as
// tabelas de dinheiro e ZERO nos 804 invoice_items (medido em 11/set). No app do BR
// a regra continua viva — lá o cliente paga o fornecedor direto de verdade.

export const qtyLine = (r: { unit_price?: unknown; quantity?: unknown }) =>
  num(r.unit_price) * (num(r.quantity) || 1)

// ESTOQUE É O QUE ESTÁ NA PRATELEIRA (10/11/2026, achado da AutoBook GZ28US; Márcio: «check if it's not already fixed, if not, fix it»).
// O inventory BAIXA a quantidade quando a peça vai para um carro, e a linha da invoice (fornecedor STOCK, ou o próprio fornecedor
// da compra) passa a carregar o custo como JOB_COST. Com qtyLine (quantity 0 → 1) a peça baixada continuava valendo unit_price no
// STOCK e contava DUAS VEZES no DRE/DFC/Balanço (ex. correia Gates Titan #23173: inventory e93a7713 qty 0 + linha da US.022.2).
// Aqui quantity 0 = 0; vazio/nulo continua 1 (linha antiga sem quantidade). Só os RELATÓRIOS: as auditorias contra o banco
// (auditPayer/auditWires/auditBucketOrders) seguem com o valor da compra.
export const stockLine = (r: { unit_price?: unknown; quantity?: unknown }) => {
  const q = r.quantity == null || r.quantity === '' ? 1 : num(r.quantity)
  return num(r.unit_price) * q
}

// COMPRAS A ATRIBUIR (AUTO-BOOK fase B, 4/set/2026): conta de suspensão. O banco
// pagou, o dono ainda não foi dito. Mora numa pseudo-invoice origin BUCKET; aqui
// ela sai de `invoices` e as linhas dela vão pra `bucket`: fora de TODA margem por
// job, WIP, A/R e cliente por construção; linha própria no DRE (CPV) e no DFC.
export const isBucketInvoice = (inv: { origin?: string | null } | null | undefined) => inv?.origin === 'BUCKET'
export const bucketTotal = (d: FinData) => d.bucket.reduce((s, e) => s + expLine(e), 0)

// Piso de capitalização (D8, provisório até o Márcio bater o martelo):
// GOODS >= piso é imobilizado; abaixo é ferramental/consumo do ano.
export const CAP_FLOOR = 2500

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FinData = {
  invoices: any[]           // só reais (is_quote = false)
  payments: any[]
  invExpenses: any[]
  bucket: any[]             // linhas da pseudo-invoice A ATRIBUIR (origin BUCKET) — fora de invExpenses
  bucketInvoice: any | null // a pseudo-invoice crua (pro card de invariantes do Data Checker)
  invParts: any[]
  invServices: any[]
  expenses: any[]           // staff / variáveis (payroll)
  fixedExpenses: any[]      // fixed_cost_expenses
  fixedSuppliers: Map<string, any>
  goods: any[]
  goodExpenses: any[]
  inputs: any[]
  inventory: any[]
  rides: Map<string, any>
  clients: Map<string, any>
  invoiceById: Map<string, any>
  // ESTORNO (FIN 0.17.0 — Márcio, 14/09: «deixe nas invoices como estornado, e faça os controles financeiros»): as linhas
  // com cancel_status que NÃO contam dinheiro pela régua de lib/estorno.ts. Saem de TODAS as listas acima já no
  // carregamento — DRE, DFC, Balanço e os cards do Data Checker leem o mesmo dataset e nenhum precisa lembrar da regra.
  // Ficam aqui, à parte, para quem quiser mostrar o que saiu (a linha continua na invoice, riscada).
  estornadas: { tabela: string; linha: any; valor: number }[]
  // CONTA PESSOAL DE SÓCIO (03/12/2026 — lib/partners.ts): linha de gasto com PAID FOR sócio NÃO é despesa da empresa.
  // Sai de TODAS as listas acima no carregamento (DRE, custo de invoice, Data Checker nunca a veem) e mora aqui:
  // o DFC a lança como retirada do sócio (quando outro pagou), o Balanço idem, e a conta-corrente lê daqui.
  partnerCharges: { tabela: string; linha: any; valor: number; partner: string }[]
  dataFixes: any[] | null       // trilha do DATA CHECK (null até MIGRATION_data_fixes.sql)
  // Fase 2 — os três livros (null até MIGRATION_financial_ledgers.sql rodar)
  capitalEvents: any[] | null
  financing: any[] | null
  financingEvents: any[] | null
  cashBalances: any[] | null
  ledgersReady: boolean
  // A CONTA CORRENTE BR↔US CALCULADA (23/10/2026, rota /api/intercompany/ledger): os lançamentos do app BR (despesa PAID BY GZ28US,
  // renda RECEIVED BY GZ28US) e as transferências — o DFC lê daqui a linha FUND_BR que não nasce em tabela do US. null = rota fora.
  intercompany: { entries: any[]; transfers: any[]; partnerRows?: any[] } | null
}

// Igual ao fetchAll, mas devolve null se a tabela ainda não existe (os livros
// da Fase 2 só nascem quando o Márcio rodar MIGRATION_financial_ledgers.sql).
async function fetchOpt(table: string, select: string): Promise<any[] | null> {
  try { return await fetchAll(table, select) } catch { return null }
}

async function fetchAll(table: string, select: string): Promise<any[]> {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    // ORDER BY estável é obrigatório: sem ele o Postgres pode reordenar entre
    // as duas requests e uma linha na fronteira dos 1.000 some ou duplica.
    const { data, error } = await supabase.from(table).select(select).order('id').range(from, from + 999)
    if (error) throw new Error(table + ': ' + error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

// withFixes: a trilha data_fixes (38 mil linhas em 04/12/2026, ~40 páginas de 1.000) só serve ao histórico do DATA CHECK; as
// outras telas (DRE, DFC, Balanço, CONTA-CORRENTE do sócio) ficavam em «Loading...» baixando tudo isso.
export async function loadFinancials(opts: { withFixes?: boolean } = {}): Promise<FinData> {
  await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
  const [invoices, payments, invExpensesAll, invPartsAll, invServices, expensesAll,
    fixedExpenses, fixedSuppliers, goodsAll, goodExpensesAll, inputsAll, inventoryAll, rides, clients] = await Promise.all([
    fetchAll('invoices', 'id, invoice_code, ride_id, client_id, is_quote, live_status, origin, florida_taxes, global_discount, fl_tax_override, fl_tax_expense_date, entry_date, hiring_date, conclusion_date, delivery_date, expected_conclusion_date, mileage'),
    // mirror_expense_id é a cicatriz do espelho do cliente, que saiu do app US em
    // 11/set: a máquina que criava essas linhas morreu, a COLUNA fica até a onda que
    // a derruba no banco. Está preenchida em 0 de 220 linhas (medido) — o corte
    // abaixo continua de pé só pra nenhuma linha teimosa virar caixa.
    fetchAll('invoice_incomes', 'id, invoice_id, amount, payment_date, paid_at, source, paid_to, description, mirror_expense_id'),
    fetchAll('invoice_expenses', 'id, invoice_id, item, supplier, price, quantity, tax, extra, expense_date, payment_date, paid_from, paid_to, source, purchase_group, created_at, receipt_url, order_number, cancel_status, trade_income_id'),
    // base_tributavel é a base do imposto e do desconto (coluna GERADA, o Postgres
    // calcula). O paid_from do ITEM sai do select: ele só existia pra zerar a linha
    // do cliente, e sem CLIENT no app US a coluna é vazia nas 804 linhas (medido) —
    // com isso base_tributavel = unit_price × quantity em todas elas. Quem derruba a
    // coluna é a onda 9 (MIGRATION_pacote_onda9_regra_dos_campos.sql), e na ordem
    // certa: recria a GERADA sem a perna do CLIENT ANTES do drop, nunca por CASCADE —
    // o cascade levaria a GERADA junto (e a view-ponte), e este select, que pede
    // base_tributavel pelo nome, faria o fetchAll estourar: Balanço, DFC, DRE e Data
    // Checker fora do ar.
    // cancel_status do ITEM nasce na MIGRATION_invoice_items_cancel_status.sql (14/set) — roda ANTES deste deploy.
    fetchAll('invoice_items', 'id, invoice_id, description, unit_price, quantity, base_tributavel, mirror_expense_id, cancel_status'),
    fetchAll('invoice_services', 'id, invoice_id, description, price'),
    fetchAll('staff_expenses', 'id, type, description, amount, expense_date, payment_date, origin, paid_from, paid_to, source, season_id, order_number, cancel_status'),
    fetchAll('fixed_cost_expenses', 'id, supplier_id, description, amount, expense_date, payment_date, paid_from, paid_to, source, bank_transaction_id'),
    fetchAll('fixed_cost_suppliers', 'id, company, description, cost_type, date_conclusion, periodicity, payment_day_1, payment_day_2'),
    fetchAll('assets', 'id, description, supplier, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status'),
    fetchAll('assets_expenses', 'id, good_id, description, amount, expense_date, payment_date, paid_from, paid_to, source, order_number, cancel_status'),
    // order_number entra no select (29/ago/2026): o MOVE pra estoque do Data
    // Checker leva o pedido junto — ORDER NUMBER é sagrado e não se perde.
    fetchAll('inputs', 'id, description, supplier, category, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status'),
    fetchAll('inventory', 'id, description, source_type, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status'),
    // rides via '*': tabela pequena e é a que mais ganha coluna nova — select
    // explícito derrubava o dataset inteiro quando o deploy chegava antes da
    // migration (caso rides.exported). Com '*', coluna ausente vira undefined.
    fetchAll('rides', '*'),
    fetchAll('clients', 'id, name, country, state'),
  ])
  const [capitalEvents, financingRows, financingEvents, cashBalances, dataFixes, intercompany, seasonsOwn, staffOwn] = await Promise.all([
    fetchOpt('capital_events', '*'), fetchOpt('financing', '*'),
    fetchOpt('financing_events', '*'), fetchOpt('cash_balances', '*'),
    opts.withFixes ? fetchOpt('data_fixes', '*') : Promise.resolve(null),
    (async () => { try { const r = await fetch(BASE_PATH + '/api/intercompany/ledger', { headers: await sessionHeaders(), cache: 'no-store' }); const j = await r.json(); return r.ok && j.ok ? { entries: j.entries || [], transfers: j.transfers || [], partnerRows: j.partnerRows || [] } : null } catch { return null } })(),
    // De quem é a despesa de STAFF: season → staff. Sócio = POSITION «Owner» + apelido (lib/partners).
    fetchOpt('seasons', 'id, staff_id'), fetchOpt('staff', 'id, position, nickname'),
  ])
  // ── ESTORNO: a linha que não conta dinheiro sai AQUI, uma vez, para todo mundo (régua em lib/estorno.ts) ──
  // Despesa e item casam a negativa sem pedido DENTRO da invoice; as tabelas soltas só pelo pedido. Custo fixo não tem
  // cancel_status (não é item comprado) e renda não se estorna por carimbo — dinheiro devolvido ao cliente é renda negativa.
  const estornadas: FinData['estornadas'] = []
  const tira = (tabela: string, rows: any[], valor: (r: any) => number, grupo?: (r: any) => unknown) => {
    const fora = foraDoDinheiro(rows, valor, grupo)
    if (!fora.size) return rows
    for (const r of fora) estornadas.push({ tabela, linha: r, valor: valor(r) })
    return rows.filter(r => !fora.has(r))
  }
  // PAID FOR sócio: a conta é pessoal dele — sai da empresa aqui, uma vez, para todo mundo (depois do estorno: estornada não conta nem lá).
  const partnerCharges: FinData['partnerCharges'] = []
  const pessoal = (tabela: string, rows: any[], valor: (r: any) => number, quem: (r: any) => string | null = r => isPartnerCode(r.paid_to) ? String(r.paid_to).trim().toUpperCase() : null) => {
    const out: any[] = []
    for (const r of rows) {
      const partner = quem(r)
      if (partner) partnerCharges.push({ tabela, linha: r, valor: valor(r), partner })
      else out.push(r)
    }
    return out
  }
  // staff_expenses NÃO tem PAID FOR (seria campo duplicado — Márcio 04/12/2026): conta pessoal de sócio = origin PERSONAL
  // numa season cujo staff é sócio. A season já diz de quem é; o origin já diz que é pessoal.
  const staffPartner = new Map<string, string>()
  for (const st of (staffOwn || []) as any[]) { const p = isOwnerPosition(st.position) ? partnerOf(st.nickname) : null; if (p) staffPartner.set(st.id, p.code) }
  const seasonPartner = new Map<string, string>()
  for (const se of (seasonsOwn || []) as any[]) { const c = staffPartner.get(se.staff_id); if (c) seasonPartner.set(se.id, c) }
  const staffPessoalDeSocio = (r: any) => String(r.origin || '').toUpperCase() === 'PERSONAL' ? seasonPartner.get(r.season_id) || null : null
  const porInvoice = (r: any) => r.invoice_id
  const invExpenses = pessoal('invoice_expenses', tira('invoice_expenses', invExpensesAll, expLine, porInvoice), expLine)
  const invParts = tira('invoice_items', invPartsAll, qtyLine, porInvoice)
  const expenses = pessoal('staff_expenses', tira('staff_expenses', expensesAll, (r: any) => num(r.amount)), (r: any) => num(r.amount), staffPessoalDeSocio)
  const goods = pessoal('assets', tira('assets', goodsAll, qtyLine), qtyLine)
  const goodExpenses = pessoal('assets_expenses', tira('assets_expenses', goodExpensesAll, (r: any) => num(r.amount)), (r: any) => num(r.amount))
  const inputs = pessoal('inputs', tira('inputs', inputsAll, qtyLine), qtyLine)
  const inventory = pessoal('inventory', tira('inventory', inventoryAll, stockLine), stockLine)
  const fixedExpensesOwn = pessoal('fixed_cost_expenses', fixedExpenses, (r: any) => num(r.amount))

  // A pseudo-invoice A ATRIBUIR (origin BUCKET) sai do dataset: as linhas dela
  // viram `bucket` e nunca entram em invExpenses (realIds não a contém).
  const bucketInvs = invoices.filter(isBucketInvoice)
  const bucketIds = new Set(bucketInvs.map((i: any) => i.id))
  const real = invoices.filter((i: any) => !i.is_quote && !isBucketInvoice(i))
  // Filhas de QUOTE ficam fora de TUDO: linha de despesa de orçamento (herdada
  // dos packs) não é caixa, não é contas a pagar, não é custo — era $206k de
  // fornecedores-fantasma no Balanço antes deste filtro.
  const realIds = new Set(real.map((i: any) => i.id))
  const byReal = (r: any) => realIds.has(r.invoice_id)
  return {
    invoices: real,
    payments: payments.filter(byReal), invExpenses: invExpenses.filter(byReal),
    bucket: invExpenses.filter((r: any) => bucketIds.has(r.invoice_id)), bucketInvoice: bucketInvs[0] || null,
    invParts: invParts.filter(byReal), invServices: invServices.filter(byReal),
    expenses, fixedExpenses: fixedExpensesOwn,
    fixedSuppliers: new Map(fixedSuppliers.map((s: any) => [s.id, s])),
    goods, goodExpenses, inputs, inventory,
    rides: new Map(rides.map((r: any) => [r.id, r])),
    clients: new Map(clients.map((c: any) => [c.id, c])),
    invoiceById: new Map(real.map((i: any) => [i.id, i])),
    estornadas,
    // A conta pessoal de sócio dentro de invoice de QUOTE segue a régua das outras: orçamento não é dinheiro.
    partnerCharges: partnerCharges.filter(c => c.tabela !== 'invoice_expenses' || (realIds.has(c.linha.invoice_id) || bucketIds.has(c.linha.invoice_id))),
    dataFixes,
    capitalEvents, financing: financingRows, financingEvents, cashBalances, intercompany,
    ledgersReady: !!(capitalEvents && financingRows && financingEvents && cashBalances),
  }
}

// ── QUEM PAGOU, uma régua só (FIN 0.14.2 — levantamento de 9/set: DFC lia só paid_from, Balanço e GZ-FLOW
// liam paid_from || source, e os três discordavam nas mesmas linhas). paid_from manda; o SOURCE legado vale
// quando é um pagador do vocabulário (Regions = GZ28US); vazio = ninguém sabe (o DFC segue tratando como
// GZ28US e o card «Quem pagou?» encolhe isso todo dia). ──
// SÃO DOIS PAGADORES, e só (Márcio, 11/set): a GZ28US e a GZ28BR. Saíram CLIENT (é regra do app do BR) e
// RAFA/BETO/HERALDO — sócio que banca conta da LLC vai morar em outra área do app, quando existir; hoje não
// existe. Nenhuma linha se perdeu: ZERO em paid_from, paid_to e source de TODAS as tabelas de dinheiro, e
// ZERO com source GZ28BR/RAFA e paid_from vazio (medido pela REST em 11/set) — o apelido RAFA nunca foi usado.
// SÓCIO VOLTOU, COM SENTIDO NOVO (Márcio, 10/11/2026: «sempre que tiver PAID BY BETO é aporte dele» · «nada a ver com o flow US vs BR,
// este é outro flow, dos sócios»). PAID BY BETO = o sócio pagou a conta do bolso: a despesa é nossa (DRE igual), o dinheiro nunca passou
// na Regions, e o valor é APORTE DE CAPITAL dele — derivado DA PRÓPRIA LINHA (partnerContributions), sem par em capital_events, para
// não existir jeito de contar duas vezes nem de esquecer o par. Fora da conta corrente GZ28BR.
// OS 3 SÓCIOS (03/12/2026 — lib/partners.ts): PAID BY DEMA / CHEFE / BETO valem o mesmo que o BETO valia — aporte em espécie.
export const PAYERS = ['GZ28US', 'GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES] as readonly string[]
export function whoPaid(r: { paid_from?: string | null; source?: string | null }): string | null {
  const norm = (v: unknown) => { const s = String(v || '').trim().toUpperCase(); if (!s) return null; if (s === 'REGIONS') return 'GZ28US'; return (PAYERS as readonly string[]).includes(s) ? s : null }
  return norm(r.paid_from) || norm(r.source)
}

// ── CONTA CORRENTE GZ28BR — UMA conta só (FIN 0.15.0): o Balanço e o card «Conta corrente GZ28BR» do Data Checker leem
// daqui; o GZ-FLOW usa a mesma régua (whoPaid). GOT = receita nossa que entrou lá (invoice_incomes paid_to GZ28BR, recebidos)
// + conta da BR que nós pagamos; PAID = conta nossa que a BR pagou.
// Só linha PAGA (payment_date); TODAS as tabelas, inclusive PESSOAL e estoque doado — a varredura do Balanço.
// BLIND = linha paga sem pagador nenhum (nem paid_from nem SOURCE): o DFC assume Regions até alguém dizer.
// SÓCIO SAIU (11/set): a conta paga do bolso do Beto ou do Heraldo era desviada daqui pra virar «empréstimo de
// sócio» no passivo do Balanço. Nunca houve uma — as duas somas deram US$ 0,00 em todas as leituras — e o
// Márcio decidiu que, quando houver, mora em outra área do app. Empréstimo de sócio de verdade continua no
// LEDGERS (financing: os dois desembolsos do Heraldo estão lá), que este cálculo nunca tocou. ──
export function brAccount(d: FinData) {
  const gotIncome = d.payments.filter(p => isBR(p.paid_to) && p.paid_at).reduce((s, p) => s + num(p.amount), 0)
  let got = gotIncome, paid = 0, usPaidBr = 0, blind = 0, blindN = 0
  const scan = (rows: any[], amt: (r: any) => number) => {
    for (const r of rows) {
      if (!r.payment_date) continue
      const by = whoPaid(r) || '', bill = String(r.paid_to || ''); const a = amt(r)
      if (isPartnerCode(by)) continue   // aporte do sócio: outro fluxo, nunca conta corrente BR×US (e não é cego: tem pagador)
      if (isBR(bill) && !isBR(by)) { got += a; usPaidBr += a }
      else if (isBR(by) && !isBR(bill)) paid += a
      if (!by) { blind += a; blindN++ }
    }
  }
  scan(d.invExpenses, expLine); scan(d.goods, qtyLine); scan(d.goodExpenses, r => num(r.amount))
  scan(d.inputs, qtyLine); scan(d.inventory, stockLine)
  scan(d.fixedExpenses, r => num(r.amount)); scan(d.expenses, r => num(r.amount))
  // Conta pessoal de sócio paga pela GZ28BR continua sendo dinheiro do BR que bancou o lado de cá (o sócio deve à empresa, a empresa ao BR).
  scan(d.partnerCharges.map(c => ({ ...c.linha, __v: c.valor })), r => r.__v)
  return { gotIncome, usPaidBr, got, paid, net: got - paid, blind, blindN }
}

// ── Totais por invoice (mesmas fórmulas da tela de invoices) ────────────────
export function invoiceTotals(d: FinData, inv: any) {
  const minhas = d.invParts.filter(p => p.invoice_id === inv.id)
  // A BASE é a coluna GERADA (o Postgres calcula): unit_price × quantity, a não ser
  // que a linha fosse do cliente — e essa hipótese acabou no app US em 11/set. Sem
  // CLIENT, base_tributavel = unit_price × quantity nas 804 linhas (conferido ao
  // centavo), e a onda 9 tira a perna do CLIENT da própria expressão. Continua sendo
  // a coluna do banco que se lê, e não uma conta feita aqui.
  // FL SALES TAX PELA LEI (26/out/2026 — lib/flTax.ts): status pelo OWNER & DESTINATION do carro (ou endereço do cliente),
  // peça + mão de obra, desconto antes do imposto. A alíquota antiga (florida_taxes) não é lida.
  const ride = inv.ride_id ? d.rides.get(inv.ride_id) : null
  const client = d.clients.get(inv.client_id || ride?.client_id) || null
  const m = docMoneyFor(inv, ride?.title_scope, client, minhas.map(p => num(p.base_tributavel)), d.invServices.filter(s2 => s2.invoice_id === inv.id).map(x => num(x.price)))
  const parts = m.parts, services = m.services, flTax = m.tax, discount = m.discount, grand = m.grand
  const cost = d.invExpenses.filter(e => e.invoice_id === inv.id).reduce((s, e) => s + expLine(e), 0)
  // O GRAND TOTAL era `grand + o que o cliente pagou direto`: a compra no cartão dele
  // virava venda de margem zero, somada DEPOIS do imposto e DEPOIS do desconto pra não
  // gerar FL tax nem prejuízo. Como o app US não tem mais CLIENT, essa parcela é
  // sempre zero — e uma soma que só pode somar zero é mentira esperando acontecer.
  // `clientCost` sai do retorno junto: ninguém lia (conferido por grep).
  const received = d.payments.filter(p => p.invoice_id === inv.id && p.paid_at).reduce((s, p) => s + num(p.amount), 0)
  return { parts, services, flTax, discount, grand, cost, received, taxStatus: m.status, taxBase: m.taxBase }
}

// Dono do carro (OWNER & DESTINATION): OWN/TOOL são NOSSOS — o custo deles é frota/
// imobilizado, nunca WIP de projeto. PART_OUT (27/set/2026) também é nosso: carcaça
// que vira estoque de peça. O resto é carro de cliente.
export const rideScope = (d: FinData, inv: any): string | null =>
  (inv?.ride_id && d.rides.get(inv.ride_id)?.title_scope) || null
export const isOurRide = (d: FinData, inv: any) => {
  const s = rideScope(d, inv); return s === 'OWN' || s === 'TOOL' || s === 'PART_OUT'
}

// Rótulo e link de uma invoice (padrão do gz-flow: rides/<id>/invoices/<id>).
export function invoiceMeta(d: FinData, invoiceId: string) {
  const inv = d.invoiceById.get(invoiceId)
  const ride = inv?.ride_id ? d.rides.get(inv.ride_id) : null
  const car = ride ? (ride.project_name || [ride.model, ride.version].filter(Boolean).join(' ')) : ''
  const ownerSeg = inv?.ride_id ? 'rides/' + inv.ride_id : 'clients/' + inv?.client_id
  return { code: inv?.invoice_code || '—', car, href: inv ? '/' + ownerSeg + '/invoices/' + inv.id : '/invoices' }
}

// ── DFC: todo movimento de caixa vira um evento datado ──────────────────────
// section OPER/INVEST/FIN + line (chave da linha na tabela). amount>0 entra,
// amount<0 sai. Sem payment_date ⇒ ainda não é caixa ⇒ fica de fora (vai pro
// contas-a-pagar do Balanço).
export type CashEvent = {
  date: string; section: 'OPER' | 'INVEST' | 'FIN'; line: string
  amount: number; code: string; label: string; href: string
}

// CARROS × OFICINA (D2/D3 — João decidiu 25/ago): detector POR LINHA do carro
// de export — ≥$15k + vocabulário de carro OU o apelido do próprio ride, com
// guarda de peça (engine/kit/heads/câmbio… nunca é carro). Validado contra as
// 41 linhas ≥$15k do banco real: zero erro depois do apelido (caso "KR TX
// CHRYS - Joker 2nd Payment") e da guarda (caso "Demon 170 NEW Full Engine").
const CAR_TOKENS = /car purchase|compra |challenger|charger|demon|hellcat|redeye|widebody|superstock|camaro|z\/28|vin\s|corvette|mustang|durango/i
const CAR_PART_GUARD = /engine|kit\b|heads|camshaft|transmission|c[âa]mbio|turbo|porting|supercharger|pulley|injector/i
export function isCarLine(text: string | null | undefined, amount: number, nickname?: string | null): boolean {
  const t = String(text || '')
  if (amount < 15000 || CAR_PART_GUARD.test(t)) return false
  if (CAR_TOKENS.test(t)) return true
  const nick = String(nickname || '').trim()
  return nick.length >= 4 && t.toUpperCase().includes(nick.toUpperCase())
}
export const invNickname = (d: FinData, invoiceId: string): string | null => {
  const inv = d.invoiceById.get(invoiceId)
  // BUG corrigido 26/ago: a coluna é project_name (rides não tem nickname) — com
  // nickname o apelido voltava null e o caso Joker (KR TX Chrys) escapava.
  return (inv?.ride_id && d.rides.get(inv.ride_id)?.project_name) || null
}

// G4 (25/ago — João classificou a frota): depreciação linear POR LINHA DE CUSTO.
// Cada gasto do carro deprecia da SUA data (payment_date/expense_date), pela
// vida útil da classe (padrão 60 meses). DESENVOLVIMENTO e TRABALHO depreciam;
// MONUMENTO (a alma) e RESERVA (ativo em carteira) ficam ao custo. Retorna null
// enquanto a MIGRATION_g4_fleet.sql não rodou (coluna ausente = sem alarme).
// VENDIDO (09/12/2026, rides.sold_at): a depreciação do carro PARA no mês da venda. `own`/`tool`/`accum` seguem sendo a despesa
// reconhecida (inclui o que o carro vendido depreciou até sair); `soldOwn`/`soldTool` é a parte dos vendidos — o Balanço a tira,
// porque o carro e a depreciação dele saíram do Imobilizado juntos.
const ymOf = (dt: string) => Number(dt.slice(0, 4)) * 12 + Number(dt.slice(5, 7))
export function fleetDepreciation(d: FinData): { own: number; tool: number; accum: number; soldOwn: number; soldTool: number } | null {
  const today = new Date()
  const ym = today.getFullYear() * 12 + today.getMonth() + 1
  let any = false, own = 0, tool = 0, soldOwn = 0, soldTool = 0
  // COLECIONÁVEL (João, 25/ago — caso Devil170, Demon 170 de produção única): o
  // CHASSI não deprecia (valorização provável fica FORA dos livros até realizar
  // — conservadorismo; vira ganho na venda); os EXPERIMENTOS gastos nele sim.
  // isCarLine separa chassi de mod, linha a linha — o mesmo detector validado.
  const cls = new Map<string, { scope: string; life: number; dep: boolean; col: boolean; nick: string | null; soldYm: number | null }>()
  for (const r of d.rides.values()) {
    const c = (r as any).asset_class
    if (c !== undefined) any = true
    if (r.title_scope !== 'OWN' && r.title_scope !== 'TOOL') continue
    cls.set(r.id, { scope: r.title_scope, life: num((r as any).asset_life_months) || 60, dep: c === 'DESENVOLVIMENTO' || c === 'TRABALHO' || c === 'COLECIONAVEL', col: c === 'COLECIONAVEL', nick: r.project_name || null, soldYm: okDate((r as any).sold_at) ? ymOf(String((r as any).sold_at)) : null })
  }
  if (!any) return null
  for (const e of d.invExpenses) {
    const rid = d.invoiceById.get(e.invoice_id)?.ride_id
    const k = rid && cls.get(rid)
    if (!k || !k.dep) continue
    const base = expLine(e)
    if (k.col && isCarLine(e.item, base, k.nick)) continue   // chassi colecionável: ao custo
    const dt = String(e.payment_date || e.expense_date || '')
    if (!okDate(dt) || !base) continue
    const months = Math.max(0, Math.min(ym, k.soldYm ?? ym) - ymOf(dt))
    const dep = base * Math.min(months / k.life, 1)
    if (k.scope === 'OWN') own += dep; else tool += dep
    if (k.soldYm !== null) { if (k.scope === 'OWN') soldOwn += dep; else soldTool += dep }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100
  return { own: r2(own), tool: r2(tool), accum: r2(own + tool), soldOwn: r2(soldOwn), soldTool: r2(soldTool) }
}

// VENDA DE CARRO DA FROTA (Márcio, 09/12/2026: «quando compra, aparece no resultado… quando vende, tem que aparecer também» — caso
// Devil170, entregue em troca no GT500). O carro da casa é ATIVO: a compra vai para o Imobilizado e só chega ao resultado pela
// depreciação. Na venda ele sai do Imobilizado e o resultado recebe a DIFERENÇA: o que entrou pela venda − o valor de livro
// (custo − depreciação até o mês da venda). Era a promessa do G4 («vira ganho na venda»).
//   proceeds = rendas RECEBIDAS nas invoices do carro (carro da casa não tem outra renda; troca conta — não é caixa, é resultado)
//   cost     = o mesmo custo que o Balanço carregava (invoiceTotals.cost das invoices do carro)
export type FleetSale = { rideId: string; code: string; name: string; scope: string; soldAt: string; soldTo: string; proceeds: number; cost: number; depAtSale: number; book: number; gain: number }
export function fleetSales(d: FinData): FleetSale[] {
  const out: FleetSale[] = []
  const r2 = (v: number) => Math.round(v * 100) / 100
  for (const r of d.rides.values()) {
    const x = r as any
    if ((r.title_scope !== 'OWN' && r.title_scope !== 'TOOL') || !okDate(x.sold_at)) continue
    const soldAt = String(x.sold_at).slice(0, 10), soldYm = ymOf(soldAt)
    const invs = d.invoices.filter((i: any) => i.ride_id === r.id)
    const ids = new Set(invs.map((i: any) => i.id))
    const cost = invs.reduce((s: number, i: any) => s + invoiceTotals(d, i).cost, 0)
    const c = x.asset_class
    const depClass = c === 'DESENVOLVIMENTO' || c === 'TRABALHO' || c === 'COLECIONAVEL'
    const life = num(x.asset_life_months) || 60
    let depAtSale = 0
    if (depClass) for (const e of d.invExpenses) {
      if (!ids.has(e.invoice_id)) continue
      const base = expLine(e)
      if (c === 'COLECIONAVEL' && isCarLine(e.item, base, r.project_name || null)) continue
      const dt = String(e.payment_date || e.expense_date || '')
      if (!okDate(dt) || !base) continue
      depAtSale += base * Math.min(Math.max(0, soldYm - ymOf(dt)) / life, 1)
    }
    const proceeds = d.payments.filter((p: any) => ids.has(p.invoice_id) && p.paid_at && !p.mirror_expense_id).reduce((s: number, p: any) => s + num(p.amount), 0)
    const book = cost - depAtSale
    out.push({ rideId: r.id, code: String(x.project_code || ''), name: String(r.project_name || ''), scope: r.title_scope, soldAt, soldTo: String(x.sold_to || ''), proceeds: r2(proceeds), cost: r2(cost), depAtSale: r2(depAtSale), book: r2(book), gain: r2(proceeds - book) })
  }
  return out.sort((a, b) => a.soldAt.localeCompare(b.soldAt))
}

export function buildCashEvents(d: FinData): CashEvent[] {
  const ev: CashEvent[] = []
  const push = (date: string | null | undefined, section: CashEvent['section'], line: string,
    amount: number, code: string, label: string, href: string) => {
    if (!okDate(date) || !amount) return
    ev.push({ date: String(date).slice(0, 10), section, line, amount, code, label, href })
  }

  // FIN 0.9.8 (João decidiu, 25/ago — pendência #21): despesa paga por OUTRO
  // caixa (a GZ28BR) não saiu do caixa GZ28US — mas o custo é nosso. A saída
  // operacional fica e nasce a entrada de FINANCIAMENTO espelhada (quem bancou):
  // efeito zero no caixa, igual ao passivo que o Balanço já declara. paid_from
  // vazio segue valendo GZ28US (o card "Quem pagou?" encolhe essa incerteza todo dia).
  // Restou UM financiador: os espelhos de sócio (FUND_BETO, FUND_HERALDO) e o apelido
  // RAFA saíram em 11/set com o resto do vocabulário — zero eventos nos dois, sempre.
  const FUNDERS: Record<string, { line: string; who: string }> = {
    GZ28LEGACY: { line: 'FUND_BR', who: 'GZ28LEGACY (conta corrente)' },
    GZ28BR: { line: 'FUND_BR', who: 'GZ28BR (conta corrente)' },
    // 10/11/2026 (BETO) → 03/12/2026 (os 3): saída operacional + aporte espelhado = zero no caixa
    ...Object.fromEntries(PARTNERS.map(p => [p.code, { line: 'CAPITAL', who: `APORTE DO SÓCIO · PAID BY ${p.code}` }])),
  }
  const fund = (row: { paid_from?: string | null; source?: string | null }, date: string | null | undefined, amount: number, label: string) => {
    const f = FUNDERS[String(whoPaid(row) || '').trim().toUpperCase()]   // FIN 0.15.0: a mesma régua do Balanço e do GZ-FLOW (SOURCE legado conta)
    if (f && amount) push(date, 'FIN', f.line, amount, 'FUNDED', f.who + ' · ' + label, '/adm/check')
  }

  // Invoices COM carro (linha de carro na venda ou no custo): os recebimentos
  // delas vão pra linha própria — o caixa não se aloca por linha, então a
  // separação de ENTRADA é por invoice (a nota da tela confessa isso).
  const carInv = new Set<string>()
  for (const e of d.invExpenses) if (isCarLine(e.item, expLine(e), invNickname(d, e.invoice_id))) carInv.add(e.invoice_id)
  for (const p of d.invParts) if (isCarLine(p.description, num(p.unit_price) * num(p.quantity), invNickname(d, p.invoice_id))) carInv.add(p.invoice_id)

  // Recebimentos — só o que TEM paid_at (agendado ainda não é caixa). Recebido
  // pela GZ28BR (2025) é linha própria: é receita nossa que virou saldo lá.
  // SHOPPING INVOICE 006.N (cliente GZ28BR): o dinheiro que entrava nela era o BR pagando a conta corrente — desde 23/10/2026 isso é
  // TRANSFERÊNCIA (intercompany_transfers), lançada abaixo em FUND_BR. A renda da 006.N fica como história e sai do caixa aqui.
  const shoppingInv = new Set(d.invoices.filter((i: any) => i.client_id === US_CLIENT_GZ28BR).map((i: any) => i.id))
  for (const p of d.payments) {
    if (!p.paid_at) continue
    if (shoppingInv.has(p.invoice_id)) continue
    // ESPELHO NÃO É CAIXA. Renda nascida de despesa paga pelo cliente não era
    // dinheiro entrando. A máquina que criava essas linhas saiu do app US em
    // 11/set e nunca gravou nenhuma (0 de 220 com o elo, medido); o corte fica
    // enquanto a coluna existir no banco, porque uma linha teimosa virando caixa
    // seria receita inventada. A marca sempre foi o ELO, nunca `paid_from`.
    if (p.mirror_expense_id) continue
    // TROCA NÃO É CAIXA (09/12/2026): renda recebida em carro (source TRADE) — lib/trade.ts.
    if (isTradeIncome(p)) continue
    const m = invoiceMeta(d, p.invoice_id)
    // Data do caixa é o RECEBIMENTO (paid_at); payment_date é só o agendado.
    const cashDate = String(p.paid_at).slice(0, 10)
    const cd = okDate(cashDate) ? cashDate : p.payment_date
    push(cd, 'OPER',
      isBR(p.paid_to) ? 'RECEIPTS_BR' : carInv.has(p.invoice_id) ? 'RECEIPTS_CARS' : 'RECEIPTS',
      num(p.amount), m.code, m.car || p.description || p.source || '', m.href)
    // Recebeu na GZ28BR = o dinheiro ficou LÁ: espelho negativo na conta corrente.
    if (isBR(p.paid_to)) push(cd, 'FIN', 'FUND_BR', -num(p.amount), 'FUNDED',
      'GZ28BR (conta corrente) · recebeu por nós — ' + (m.car || p.description || ''), '/adm/check')
  }
  // A CONTA CORRENTE BR↔US (23/10/2026): o que só existe no app BR ou em transferência. FUND_BR + = a GZ28BR bancou/pagou a conta
  // corrente (dinheiro dela entrou na Regions ou pagou conta nossa); − = o US bancou conta do BR ou o dinheiro nosso ficou lá.
  //   · despesa do BR PAID BY GZ28US → saiu da Regions por conta do BR → FUND_BR −
  //   · renda do BR RECEIVED BY GZ28US → cliente do BR pagou na Regions → FUND_BR +
  //   · transferência BR→US chegada → FUND_BR + ; US→BR → FUND_BR −
  // (as linhas do app US — despesa PAID BY GZ28BR e renda RECEIVED BY GZ28BR — já entram acima por fund() e pela renda.)
  for (const e of d.intercompany?.entries || []) {
    if (e.app === 'BR' && e.kind === 'EXPENSE') push(e.date, 'FIN', 'FUND_BR', -num(e.usd), 'FUNDED', `GZ28US bancou conta do BR — ${e.code || ''} ${e.label || ''}`.trim(), '/gz-flow')
    else if (e.app === 'BR' && e.kind === 'INCOME') push(e.date, 'FIN', 'FUND_BR', num(e.usd), 'FUNDED', `cliente do BR pagou na Regions — ${e.code || ''} ${e.label || ''}`.trim(), '/gz-flow')
    else if (e.kind === 'TRANSFER') push(e.date, 'FIN', 'FUND_BR', e.side === 'US_OWES' ? num(e.usd) : -num(e.usd), 'FUNDED', `transferência ${e.code || ''} — ${e.label || ''}`.trim(), '/gz-flow')
  }
  // Compras a atribuir: saída operacional sem dono — linha BUCKET dentro da
  // contribuição dos projetos; esvazia conforme a fila atribui. Nunca CAR_BUY.
  for (const e of d.bucket) {
    push(e.payment_date, 'OPER', 'BUCKET', -expLine(e), 'A ATRIBUIR', [e.supplier, e.item].filter(Boolean).join(' · '), '/adm/bank#a-atribuir')
    fund(e, e.payment_date, expLine(e), ['A ATRIBUIR', e.item].filter(Boolean).join(' · '))
  }
  // Fornecedores de projeto (inclui compra de carro — separação é papo do DRE/D3).
  for (const e of d.invExpenses) {
    // TROCA NÃO É CAIXA (09/12/2026): despesa paga com carro (elo trade_income_id) — lib/trade.ts.
    if (isTradeExpense(e)) continue
    const m = invoiceMeta(d, e.invoice_id)
    const car = isCarLine(e.item, expLine(e), invNickname(d, e.invoice_id))
    push(e.payment_date, 'OPER', car ? 'CAR_BUY' : 'JOB_COST', -expLine(e), m.code,
      [m.car, e.item].filter(Boolean).join(' · '), m.href)
    fund(e, e.payment_date, expLine(e), [m.code, e.item].filter(Boolean).join(' · '))
  }
  // Folha e retiradas — origin separa a empresa do pessoal do Márcio.
  // Decisão dos sócios (26/ago): pessoal de sócio = custo de equipe, não retirada.
  // DRAW no DFC ficou só pras retiradas FORMAIS do livro (capital_events).
  for (const x of d.expenses) {
    push(x.payment_date, 'OPER', 'PAYROLL',
      -num(x.amount), 'STAFF', x.description || x.type || '', '/staff')
    fund(x, x.payment_date, num(x.amount), x.description || x.type || '')
  }
  // Custos fixos por família (cost_type do fornecedor).
  for (const f of d.fixedExpenses) {
    const sup = d.fixedSuppliers.get(f.supplier_id)
    const ct = sup?.cost_type || 'UNCLASSIFIED'
    const line = ct === 'APP' ? 'APPS' : (ct === 'MARKETING' || ct === 'MERCHANDISE') ? 'MARKETING' : ct === 'FIXED' ? 'FIXED' : ct === 'BANK' ? 'BANK_FEES' : ct === 'STAFF' ? 'PAYROLL' : ct === 'FLEET' ? 'FLEET_COST' : 'MISC'
    const href = ct === 'APP' ? '/costs/apps/' + f.supplier_id : (ct === 'MARKETING' || ct === 'MERCHANDISE' || ct === 'ASSET') ? '/costs/assets/' + f.supplier_id : ct === 'BANK' ? '/costs/bank' : '/costs/fixed/' + f.supplier_id
    push(f.payment_date, 'OPER', line, -num(f.amount), ct,
      [sup?.company, f.description].filter(Boolean).join(' · '), f.supplier_id ? href : '/costs/fixed')
    fund(f, f.payment_date, num(f.amount), [sup?.company, f.description].filter(Boolean).join(' · '))
  }
  // Consumíveis & diversos (inputs: oficina, apartamento, gatos — D10 decide depois).
  for (const x of d.inputs) {
    push(x.payment_date, 'OPER', 'MISC', -qtyLine(x), (x.category || 'SUPPLY'), x.description || '', '/supplies')
    fund(x, x.payment_date, qtyLine(x), x.description || '')
  }
  // Investimento: equipamento (GOODS) e estoque comprado.
  for (const g of d.goods) {
    push(g.payment_date, 'INVEST', 'EQUIP', -qtyLine(g), 'GOODS', g.description || '', '/goods/' + g.id)
    fund(g, g.payment_date, qtyLine(g), g.description || '')
  }
  for (const g of d.goodExpenses) {
    push(g.payment_date, 'INVEST', 'EQUIP', -num(g.amount), 'GOODS', g.description || '', '/goods/' + g.good_id)
    fund(g, g.payment_date, num(g.amount), g.description || '')
  }
  for (const s of d.inventory)
    if (s.source_type === 'PURCHASED') {
      push(s.payment_date, 'INVEST', 'STOCK', -stockLine(s), 'STOCK', s.description || '', '/inventory')
      fund(s, s.payment_date, stockLine(s), s.description || '')
    }

  // CONTA-CORRENTE DOS SÓCIOS (03/12/2026): conta pessoal de sócio paga pela casa = RETIRADA dele (nunca custo da empresa);
  // pelo próprio sócio = nada (dinheiro dele, conta dele); por outro sócio = aporte de um, retirada do outro, zero no caixa.
  for (const c of d.partnerCharges) {
    const r = c.linha, by = String(whoPaid(r) || '').toUpperCase()
    if (!r.payment_date || by === c.partner) continue
    const lab = `${c.partner} · conta pessoal — ${r.description || r.item || r.type || ''}`
    push(r.payment_date, 'FIN', 'DRAW', -c.valor, 'SÓCIO', lab, '/staff')
    fund(r, r.payment_date, c.valor, lab)
  }
  // Renda RECEIVED BY sócio: entrou como recebimento acima e o dinheiro ficou com ele — retirada espelhada, zero no caixa.
  for (const p of d.payments) {
    if (!p.paid_at || !isPartnerCode(p.paid_to)) continue
    const m = invoiceMeta(d, p.invoice_id)
    push(String(p.paid_at).slice(0, 10), 'FIN', 'DRAW', -num(p.amount), 'SÓCIO', `${String(p.paid_to).toUpperCase()} · recebeu por nós — ${m.code} ${m.car || p.description || ''}`.trim(), m.href)
  }

  // Fase 2 — livros: aporte/retirada de sócio e eventos de empréstimo.
  if (d.ledgersReady) {
    for (const c of d.capitalEvents!) {
      push(c.event_date, 'FIN', c.kind === 'CONTRIBUTION' ? 'CAPITAL' : 'DRAW',
        (c.kind === 'CONTRIBUTION' ? 1 : -1) * num(c.amount), 'CAPITAL',
        [c.member, c.description].filter(Boolean).join(' · '), '/adm/financials/ledgers')
    }
    const finById = new Map(d.financing!.map((f: any) => [f.id, f]))
    for (const e of d.financingEvents!) {
      const lender = finById.get(e.financing_id)?.lender || ''
      const line = e.kind === 'DISBURSEMENT' ? 'LOAN_IN' : e.kind === 'PAYMENT' ? 'LOAN_PAY' : 'INTEREST'
      push(e.event_date, 'FIN', line, (e.kind === 'DISBURSEMENT' ? 1 : -1) * num(e.amount),
        'LOAN', [lender, e.description].filter(Boolean).join(' · '), '/adm/financials/ledgers')
    }
  }

  return ev.sort((a, b) => a.date.localeCompare(b.date))
}

// Totais dos livros da Fase 2 (null enquanto a migration não rodou):
// capital, retiradas formais, saldo devedor de empréstimos, juros pagos e o
// último saldo de caixa POR CONTA (o Balanço soma; a conciliação compara).
// APORTE EM ESPÉCIE DO SÓCIO = toda linha PAGA com PAID BY BETO, nas sete tabelas de gasto (a mesma varredura do brAccount).
// 03/12/2026: os 3 sócios (lib/partners.ts) — e também a conta pessoal de um sócio paga por OUTRO sócio (aporte de quem pagou).
type PartnerRow = { table: string; id: string; date: string; amount: number; label: string; partner: string }
const rowLabel = (d: FinData, table: string, r: any) => table === 'invoice_expenses'
  ? [invoiceMeta(d, r.invoice_id).code, r.item].filter(Boolean).join(' · ')
  : String(r.description || r.type || '')
export function partnerContributions(d: FinData) {
  const rows: PartnerRow[] = []
  const add = (table: string, r: any, amount: number) => {
    const by = String(whoPaid(r) || '').toUpperCase()
    if (r.payment_date && isPartnerCode(by)) rows.push({ table, id: r.id, date: String(r.payment_date).slice(0, 10), amount, label: rowLabel(d, table, r), partner: by })
  }
  const scan = (table: string, list: any[], amt: (r: any) => number) => { for (const r of list) add(table, r, amt(r)) }
  scan('invoice_expenses', d.invExpenses, expLine)
  scan('assets', d.goods, qtyLine); scan('assets_expenses', d.goodExpenses, r => num(r.amount))
  scan('inputs', d.inputs, qtyLine); scan('inventory', d.inventory.filter(s => s.source_type === 'PURCHASED'), stockLine)
  scan('fixed_cost_expenses', d.fixedExpenses, r => num(r.amount)); scan('staff_expenses', d.expenses, r => num(r.amount))
  for (const c of d.partnerCharges) if (String(whoPaid(c.linha) || '').toUpperCase() !== c.partner) add(c.tabela, c.linha, c.valor)
  rows.sort((a, b) => b.date.localeCompare(a.date))
  return { rows, total: rows.reduce((s, r) => s + r.amount, 0) }
}

// RETIRADA DERIVADA (03/12/2026): conta pessoal do sócio paga por outro (casa, BR ou outro sócio) + renda que ficou com ele.
export function partnerDraws(d: FinData) {
  const rows: PartnerRow[] = []
  for (const c of d.partnerCharges) {
    const r = c.linha
    if (!r.payment_date || String(whoPaid(r) || '').toUpperCase() === c.partner) continue
    rows.push({ table: c.tabela, id: r.id, date: String(r.payment_date).slice(0, 10), amount: c.valor, label: rowLabel(d, c.tabela, r), partner: c.partner })
  }
  for (const p of d.payments) {
    if (!p.paid_at || !isPartnerCode(p.paid_to)) continue
    const m = invoiceMeta(d, p.invoice_id)
    rows.push({ table: 'invoice_incomes', id: p.id, date: String(p.paid_at).slice(0, 10), amount: num(p.amount), label: `recebeu por nós · ${m.code} ${m.car || p.description || ''}`.trim(), partner: String(p.paid_to).trim().toUpperCase() })
  }
  // PAID FOR sócio que mora numa invoice do app BR/LEGACY (ex.: créditos HPT do Equalizer BR.542 = Chefe) e o US pagou: só listada daqui.
  for (const b of d.intercompany?.partnerRows || []) {
    if (b.rel !== 'FOR' || !b.paid || !b.date || String(b.payer || '').toUpperCase() === b.partner) continue
    rows.push({ table: 'BR:' + b.table, id: b.id, date: b.date, amount: num(b.usd), label: b.label, partner: b.partner })
  }
  rows.sort((a, b) => b.date.localeCompare(a.date))
  return { rows, total: rows.reduce((s, r) => s + r.amount, 0) }
}

// ── CONTA-CORRENTE DE CADA SÓCIO (03/12/2026 — régua em lib/partners.ts) ──
// Crédito = aporte (livro de capital + PAID BY ele em conta que não é dele). Débito = retirada (livro + conta pessoal dele
// paga por outro + renda que ficou com ele). Saldo > 0 = a empresa deve a ele; < 0 = ele deve à empresa.
// INFO = conta dele paga por ele mesmo: não mexe no saldo, aparece no extrato para ninguém procurar.
// LINHA DO EXTRATO (Márcio 04/12/2026: «sempre que for uma atividade paid by ou paid for chefe, liste assim … INCOME - DESCRIÇÃO - Paid For Chefe»):
// `line` = TIPO - DESCRIÇÃO — relação com o sócio (Paid By / Paid For / Received By + apelido) - held as CREDIT|DEBIT.
export type PartnerMove = { date: string; kind: 'CREDIT' | 'DEBIT' | 'INFO'; amount: number; label: string; source: string; type?: string; rel?: string; line?: string; table?: string; id?: string }
// REMUNERAÇÃO DO SÓCIO NÃO PAGA = CRÉDITO (Márcio 03/12/2026, sobre o Chefe: «todo dia 15 ele tem que receber USD 2k, ponha isso como
// remuneração dele no staff, e quando ele não recebe, automaticamente vai pra conta corrente dele como crédito»). A taxa vive na SEASON
// do sócio (pay_type/pay_rate/pay_day, como todo staff); cada dia de pagamento vira linha em staff_expenses (cron). Linha da folha
// (MONTHLY/WEEKLY/DAILY) do sócio com data já vencida (Orlando) e SEM payment_date = CRÉDITO dele. Pagou → a linha ganha payment_date
// e o crédito some sozinho (a empresa não deve mais aquele mês). seasonsByPartner: código do sócio → ids das seasons dele.
export function partnerAccount(d: FinData, opts?: { seasonsByPartner?: Record<string, string[]> }) {
  const acc = new Map<string, PartnerMove[]>(PARTNERS.map(p => [p.code, []]))
  const nick = (code: string) => PARTNERS.find(p => p.code === code)?.nickname || code
  const put = (code: string, m: PartnerMove) => {
    const rel = m.rel ? `${m.rel} ${nick(code)}` : ''
    // Márcio 04/12/2026: «INCOME - Zelle from ADVANCED TRANSPORTS INC (conf 5711329685) — Paid For Chefe - held as CREDIT».
    const held = m.kind === 'CREDIT' ? 'held as CREDIT' : m.kind === 'DEBIT' ? 'held as DEBIT' : 'no balance'
    acc.get(code)?.push({ ...m, rel, line: `${m.type ? m.type + ' - ' : ''}${m.label || '—'}${rel ? ' — ' + rel : ''} - ${held}` })
  }
  if (opts?.seasonsByPartner) {
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
    const dono = new Map<string, string>()
    for (const [code, ids] of Object.entries(opts.seasonsByPartner)) for (const id of ids) dono.set(id, code)
    for (const r of d.expenses as any[]) {
      const code = dono.get(r.season_id)
      if (!code || r.payment_date || !['MONTHLY', 'WEEKLY', 'DAILY'].includes(r.type)) continue
      const dia = String(r.expense_date || '').slice(0, 10)
      if (!dia || dia > hoje) continue
      put(code, { date: dia, kind: 'CREDIT', amount: num(r.amount), label: `remuneração de ${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)} não recebida`, source: 'STAFF · REMUNERAÇÃO EM ABERTO', type: 'REMUNERAÇÃO', rel: 'Paid To', table: 'staff_expenses', id: r.id })
    }
  }
  for (const r of partnerContributions(d).rows) put(r.partner, { date: r.date, kind: 'CREDIT', amount: r.amount, label: r.label, source: 'PAID BY ' + r.partner, type: r.table === 'invoice_incomes' ? 'INCOME' : 'EXPENSE', rel: 'Paid By', table: r.table, id: r.id })
  for (const r of partnerDraws(d).rows) put(r.partner, { date: r.date, kind: 'DEBIT', amount: r.amount, label: r.label, source: r.table === 'invoice_incomes' ? 'PAID TO ' + r.partner : 'PAID TO ' + r.partner, type: r.table === 'invoice_incomes' ? 'INCOME' : 'EXPENSE', rel: 'Paid To', table: r.table, id: r.id })
  for (const c of d.partnerCharges) {
    const r = c.linha
    if (String(whoPaid(r) || '').toUpperCase() !== c.partner) continue
    put(c.partner, { date: String(r.payment_date || r.expense_date || r.purchase_date || '').slice(0, 10), kind: 'INFO', amount: c.valor, label: rowLabel(d, c.tabela, r), source: 'PAID BY + TO ' + c.partner, type: 'EXPENSE', rel: 'Paid By + To', table: c.tabela, id: r.id })
  }
  // Linhas dos apps BR/LEGACY com sócio (rota /api/intercompany/ledger): PAID FOR por outro = débito (em partnerDraws, acima);
  // PAID BY sócio para conta que não é dele = crédito; dele com dele = informação.
  for (const b of d.intercompany?.partnerRows || []) {
    if (!b.date) continue
    const self = String(b.payer || '').toUpperCase() === b.partner
    if (b.rel === 'BY' && !self) { put(b.partner, { date: b.date, kind: 'CREDIT', amount: num(b.usd), label: b.label, source: 'PAID BY ' + b.partner + ' (app BR)', type: 'EXPENSE', rel: 'Paid By', table: 'BR:' + b.table, id: b.id }); continue }
    if (!self) continue
    put(b.partner, { date: b.date, kind: 'INFO', amount: num(b.usd), label: b.label, source: 'PAID BY + TO ' + b.partner, type: 'EXPENSE', rel: 'Paid By + To', table: 'BR:' + b.table, id: b.id })
  }
  for (const e of d.capitalEvents || []) {
    const p = partnerFromMember(e.member)
    if (!p) continue
    put(p.code, { date: String(e.event_date || '').slice(0, 10), kind: e.kind === 'CONTRIBUTION' ? 'CREDIT' : 'DEBIT', amount: num(e.amount), label: e.description || (e.kind === 'CONTRIBUTION' ? 'aporte' : 'retirada'), source: 'LEDGERS · ' + (e.kind === 'CONTRIBUTION' ? 'APORTE' : 'RETIRADA'), type: e.kind === 'CONTRIBUTION' ? 'APORTE' : 'RETIRADA', rel: e.kind === 'CONTRIBUTION' ? 'Paid By' : 'Paid To', table: 'capital_events', id: e.id })
  }
  // EMPRÉSTIMO DE SÓCIO (LEDGERS → financing, lender = nome do sócio): também é dinheiro dele na empresa — RECEBEU = crédito,
  // AMORTIZOU = débito. Juros não entram (é custo da empresa, não devolução do principal).
  const finById = new Map((d.financing || []).map((f: any) => [f.id, f]))
  for (const e of d.financingEvents || []) {
    const p = partnerFromMember(finById.get(e.financing_id)?.lender)
    if (!p || (e.kind !== 'DISBURSEMENT' && e.kind !== 'PAYMENT')) continue
    put(p.code, { date: String(e.event_date || '').slice(0, 10), kind: e.kind === 'DISBURSEMENT' ? 'CREDIT' : 'DEBIT', amount: num(e.amount), label: e.description || (e.kind === 'DISBURSEMENT' ? 'empréstimo à empresa' : 'amortização do empréstimo'), source: 'LEDGERS · EMPRÉSTIMO ' + (e.kind === 'DISBURSEMENT' ? 'RECEBIDO' : 'AMORTIZADO'), type: e.kind === 'DISBURSEMENT' ? 'INCOME' : 'EXPENSE', rel: e.kind === 'DISBURSEMENT' ? 'Paid By' : 'Paid To', table: 'financing_events', id: e.id })
  }
  return PARTNERS.map(p => {
    const moves = (acc.get(p.code) || []).sort((a, b) => b.date.localeCompare(a.date))
    const credit = moves.filter(m => m.kind === 'CREDIT').reduce((s, m) => s + m.amount, 0)
    const debit = moves.filter(m => m.kind === 'DEBIT').reduce((s, m) => s + m.amount, 0)
    return { ...p, moves, credit, debit, balance: credit - debit }
  })
}
export { partnerOf }

export function ledgerTotals(d: FinData) {
  if (!d.ledgersReady) return null
  const partnerInKind = partnerContributions(d).total
  const partnerDrawn = partnerDraws(d).total
  const contributions = d.capitalEvents!.filter((c: any) => c.kind === 'CONTRIBUTION').reduce((s: number, c: any) => s + num(c.amount), 0) + partnerInKind
  const capDraws = d.capitalEvents!.filter((c: any) => c.kind === 'DRAW').reduce((s: number, c: any) => s + num(c.amount), 0) + partnerDrawn
  let loanBalance = 0, interestPaid = 0
  for (const e of d.financingEvents!) {
    if (e.kind === 'DISBURSEMENT') loanBalance += num(e.amount)
    else if (e.kind === 'PAYMENT') loanBalance -= num(e.amount)
    else interestPaid += num(e.amount)
  }
  const latest = new Map<string, { date: string; balance: number }>()
  for (const b of d.cashBalances!) {
    const cur = latest.get(b.account)
    if (!cur || String(b.balance_date) > cur.date) latest.set(b.account, { date: String(b.balance_date), balance: num(b.balance) })
  }
  const cashAccounts = [...latest.entries()].map(([account, v]) => ({ account, date: v.date, balance: v.balance }))
    .sort((a, b) => b.balance - a.balance)
  const cashTotal = cashAccounts.reduce((s, a) => s + a.balance, 0)
  return { contributions, partnerInKind, partnerDrawn, capDraws, loanBalance, interestPaid, cashAccounts, cashTotal }
}

// Data de reconhecimento de um invoice FECHADO (insight do Márcio, 20/ago):
// CLOSED já exige todo income datado E recebido — então o último recebimento
// é uma data de conclusão DERIVÁVEL. Hierarquia: conclusion_date explícita
// (verdade do trabalho, capturada pela trava do fechamento) > delivery_date >
// último income. Invoice aberto não tem data mesmo: é WIP sob D2.
// ONLINE (REALTIME) conta também (Márcio, 10/12/2026: «invoice online tem que contar também»): mesma hierarquia da CLOSED;
// sem conclusão, entrega nem income, cai na data da própria invoice (contratação > entrada). INCOMPLETE continua sem data (fica fora).
export function recognitionDate(d: FinData, inv: any): string | null {
  if (inv.live_status !== 'CLOSED' && inv.live_status !== 'REALTIME') return null
  if (inv.conclusion_date) return inv.conclusion_date
  if (inv.delivery_date) return inv.delivery_date
  let last = ''
  for (const p of d.payments) if (p.invoice_id === inv.id) {
    const dt = p.paid_at ? String(p.paid_at).slice(0, 10) : (p.payment_date || '')
    if (dt && dt > last) last = dt
  }
  if (last) return last
  if (inv.live_status === 'REALTIME') return String(inv.hiring_date || inv.entry_date || '').slice(0, 10) || null
  return null
}

// Sem data de pagamento = ainda devido (vira Fornecedores a Pagar no Balanço).
export function unpaidTotals(d: FinData) {
  // Conta AGENDADA do futuro não é dívida de hoje (FIN 0.14.1 — a régua do DRE 0.13.1, medido em 9/set:
  // 105 contas futuras, $84,8k, entravam no passivo; só 8 venciam): entra o que venceu ou não tem data prevista;
  // o resto é compromisso, devolvido à parte em `scheduled` pra quem quiser mostrar como memorando.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const due = (e: any) => !okDate(e.payment_date) && (!e.expense_date || String(e.expense_date).slice(0, 10) <= today)
  const inv = d.invExpenses.filter(e => !okDate(e.payment_date)).reduce((s, e) => s + expLine(e), 0)
  const fixed = d.fixedExpenses.filter(due).reduce((s, e) => s + num(e.amount), 0)
  const staff = d.expenses.filter(due).reduce((s, e) => s + num(e.amount), 0)   // pessoal incluso (decisão 26/ago)
  const scheduled = d.fixedExpenses.filter(e => !okDate(e.payment_date) && !due(e)).reduce((s, e) => s + num(e.amount), 0) + d.expenses.filter(e => !okDate(e.payment_date) && !due(e)).reduce((s, e) => s + num(e.amount), 0)
  const purchases = d.goods.filter(g => !okDate(g.payment_date)).reduce((s, g) => s + qtyLine(g), 0)
    + d.goodExpenses.filter(g => !okDate(g.payment_date)).reduce((s, g) => s + num(g.amount), 0)
    + d.inputs.filter(x => !okDate(x.payment_date)).reduce((s, x) => s + qtyLine(x), 0)
    + d.inventory.filter(x => x.source_type === 'PURCHASED' && !okDate(x.payment_date)).reduce((s, x) => s + stockLine(x), 0)
  return { inv, fixed, staff, purchases, scheduled, total: inv + fixed + staff + purchases }
}
