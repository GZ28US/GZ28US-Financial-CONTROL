// FINANCIAL STATEMENTS — O NÚCLEO NEUTRO (19/12/2026). Sem 'use client' e sem cliente de banco: o mesmo dataset e as mesmas
// réguas valem no navegador (lib/financials.ts loadFinancials, que reexporta tudo daqui) e no servidor (lib/contaCorrente.server.ts,
// o motor único das contas-correntes, que monta o dataset com a chave de serviço). Antes a régua vivia num módulo 'use client' e
// o servidor não podia chamá-la (closeScore.server.ts: «whoPaid/brAccount/expLine/qtyLine precisam morar num módulo neutro»).
//
// Uma busca só, paginada (invoice_expenses passa de 1.000 linhas e o PostgREST corta em 1.000 por request). As telas leem o
// MESMO dataset para os números baterem entre si — a regra de cada linha mora aqui, não nas telas.
//
// Fonte de custo é SEMPRE invoice_expenses — invoice_items.base_cost é campo de
// exibição (espelha o preço de venda nos car deals) e não entra em conta nenhuma.
import { isNonCashIncome, isTradeExpense } from './trade'
import { docMoneyFor } from '@/lib/money'
import { foraDoDinheiro } from '@/lib/estorno'
import { isIntercompanyHistory } from '@/lib/intercompanyHistory'
import { isBR } from '@/lib/books'
import { isHired, stageOf } from '@/lib/invoiceStage'
import { noMoneyMoved, type NoMoneyReason } from '@/lib/noMoneyMoved'
import { PARTNERS, PARTNER_CODES, isOwnerPosition, isPartnerCode, partnerOf, relationOf } from '@/lib/partners'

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

// DEPÓSITOS REEMBOLSÁVEIS (por id — a tabela assets não tem natureza para depósito): não são equipamento nem ferramental;
// ficam no Balanço em «deposits» e FORA do DRE, qualquer que seja o valor.
//  · 2ed7833d = caução do lease do galpão (Space ORL), US$ 26.000, paga pela C2B
//  · d0ce0820 = depósito de garantia da Duke Energy (luz do galpão, conta final 6932), US$ 820, pago pela C2B em 15/07/2025
export const DEPOSIT_ASSET_IDS = new Set(["2ed7833d-6645-488c-9474-e8b53d595760", "d0ce0820-0715-4025-8d0e-000000000820"])

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FinData = {
  invoices: any[]           // só reais (contratadas: com hiring_date)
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
  // VENDA AVULSA DO ESTOQUE (FIN 0.22.9): as pernas de inventory_sales — kind INCOME (a venda) e kind EXPENSE (tarifa, frete). Cruas;
  // a régua é stockSales(), no fim deste arquivo.
  stockSaleRows: any[]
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
  // season → código do sócio (POSITION «Owner» + apelido). SEMPRE calculado (19/12/2026): a remuneração vencida do sócio é conta
  // dele (lib/contaCorrente.server.ts, natureza REMUNERACAO) e sai de Fornecedores a pagar (unpaidTotals.partnerPay).
  seasonPartner: Map<string, string>
  dataFixes: any[] | null       // trilha do DATA CHECK (null até MIGRATION_data_fixes.sql)
  // Fase 2 — os três livros (null até MIGRATION_financial_ledgers.sql rodar)
  capitalEvents: any[] | null
  financing: any[] | null
  financingEvents: any[] | null
  cashBalances: any[] | null
  ledgersReady: boolean
  // A CONTA CORRENTE BR↔US CALCULADA (23/10/2026, rota /api/intercompany/ledger): os lançamentos do app BR (despesa PAID BY GZ28US,
  // renda RECEIVED BY GZ28US) e as transferências — o DFC lê daqui a linha FUND_BR que não nasce em tabela do US.
  // 19/12/2026: falha NÃO é mais null calado — intercompanyError diz por quê, e as telas mostram «NÃO CONFIÁVEL» em vez de um
  // número menor (antes o DFC omitia FUND_BR em silêncio).
  intercompany: { entries: any[]; transfers: any[] } | null
  intercompanyError: string | null
}

// Quem busca: o navegador (anon + sessão, lib/financials.ts) ou o servidor (chave de serviço, lib/contaCorrente.server.ts).
// fetchAll falha lançando; fetchOpt devolve null quando a tabela ainda não existe (livros da Fase 2).
export type FinFetch = { fetchAll: (table: string, select: string) => Promise<any[]>; fetchOpt: (table: string, select: string) => Promise<any[] | null> }

/** O fetcher paginado sobre um cliente supabase-js qualquer (ORDER BY id estável: sem ele uma linha na fronteira dos 1.000 some ou duplica). */
export function finFetchFrom(db: { from: (t: string) => any }): FinFetch {
  const fetchAll = async (table: string, select: string): Promise<any[]> => {
    const out: any[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(table).select(select).order('id').range(from, from + 999)
      if (error) throw new Error(table + ': ' + error.message)
      out.push(...(data || []))
      if (!data || data.length < 1000) break
    }
    return out
  }
  return { fetchAll, fetchOpt: async (t, s) => { try { return await fetchAll(t, s) } catch { return null } } }
}

// withFixes: a trilha data_fixes (38 mil linhas em 04/12/2026, ~40 páginas de 1.000) só serve ao histórico do DATA CHECK; as
// outras telas (DRE, DFC, Balanço, CONTA-CORRENTE do sócio) ficavam em «Loading...» baixando tudo isso.
// O ledger BR↔US NÃO é buscado aqui (é rota do servidor): o navegador o pendura depois (loadFinancials); o servidor não precisa.
export async function assembleFinData(f: FinFetch, opts: { withFixes?: boolean } = {}): Promise<FinData> {
  const { fetchAll, fetchOpt } = f
  const [invoices, payments, invExpensesAll, invPartsAll, invServices, expensesAll,
    fixedExpenses, fixedSuppliers, goodsAll, goodExpensesAll, inputsAll, inventoryAll, rides, clients, stockSalesAll] = await Promise.all([
    fetchAll('invoices', 'id, invoice_code, ride_id, client_id, stage, lost_date, origin, florida_taxes, global_discount, fl_tax_override, fl_tax_expense_date, entry_date, hiring_date, conclusion_date, delivery_date, expected_conclusion_date, mileage'),
    // mirror_expense_id é a cicatriz do espelho do cliente, que saiu do app US em
    // 11/set: a máquina que criava essas linhas morreu, a COLUNA fica até a onda que
    // a derruba no banco. Está preenchida em 0 de 220 linhas (medido) — o corte
    // abaixo continua de pé só pra nenhuma linha teimosa virar caixa.
    fetchAll('invoice_incomes', 'id, invoice_id, amount, payment_date, paid_at, source, paid_to, description, mirror_expense_id, receipt_url'),
    fetchAll('invoice_expenses', 'id, invoice_id, item, supplier, price, quantity, tax, extra, expense_date, payment_date, paid_from, paid_to, source, purchase_group, created_at, receipt_url, order_number, cancel_status, trade_income_id, stock_source_type, stock_donor, tracking_number, delivered_at, picked_up'),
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
    fetchAll('staff_expenses', 'id, type, description, amount, expense_date, payment_date, origin, paid_from, paid_to, source, season_id, order_number, cancel_status, receipt_url'),
    fetchAll('fixed_cost_expenses', 'id, supplier_id, description, amount, expense_date, payment_date, paid_from, paid_to, source, bank_transaction_id, receipt_url'),
    fetchAll('fixed_cost_suppliers', 'id, company, description, cost_type, date_conclusion, periodicity, payment_day_1, payment_day_2'),
    fetchAll('assets', 'id, description, supplier, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status, receipt_url'),
    fetchAll('assets_expenses', 'id, good_id, description, amount, expense_date, payment_date, paid_from, paid_to, source, order_number, cancel_status, receipt_url'),
    // order_number entra no select (29/ago/2026): o MOVE pra estoque do Data
    // Checker leva o pedido junto — ORDER NUMBER é sagrado e não se perde.
    fetchAll('inputs', 'id, description, supplier, category, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status, receipt_url'),
    fetchAll('inventory', 'id, description, source_type, unit_price, quantity, purchase_date, payment_date, paid_from, paid_to, source, purchase_group, order_number, cancel_status, receipt_url'),
    // rides via '*': tabela pequena e é a que mais ganha coluna nova — select
    // explícito derrubava o dataset inteiro quando o deploy chegava antes da
    // migration (caso rides.exported). Com '*', coluna ausente vira undefined.
    fetchAll('rides', '*'),
    fetchAll('clients', 'id, name, country, state'),
    // inventory_sales (FIN 0.22.9): fetchAll, não fetchOpt — venda que some calada é receita que some calada.
    fetchAll('inventory_sales', 'id, inventory_id, kind, amount, entry_date, description, payment_reference'),
  ])
  const [capitalEvents, financingRows, financingEvents, cashBalances, dataFixes, seasonsOwn, staffOwn] = await Promise.all([
    fetchOpt('capital_events', '*'), fetchOpt('financing', '*'),
    fetchOpt('financing_events', '*'), fetchOpt('cash_balances', '*'),
    opts.withFixes ? fetchOpt('data_fixes', '*') : Promise.resolve(null),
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
  const real = invoices.filter((i: any) => isHired(i) && !isBucketInvoice(i))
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
    stockSaleRows: stockSalesAll,
    rides: new Map(rides.map((r: any) => [r.id, r])),
    clients: new Map(clients.map((c: any) => [c.id, c])),
    invoiceById: new Map(real.map((i: any) => [i.id, i])),
    estornadas,
    // A conta pessoal de sócio dentro de invoice de QUOTE segue a régua das outras: orçamento não é dinheiro. A do BALDE (A ATRIBUIR)
    // fica — e o crédito do sócio no balde também conta (lib/contaCorrente.server.ts lê d.invExpenses + d.bucket): a MESMA régua
    // dos dois lados (antes o débito via o balde e o crédito não).
    partnerCharges: partnerCharges.filter(c => c.tabela !== 'invoice_expenses' || (realIds.has(c.linha.invoice_id) || bucketIds.has(c.linha.invoice_id))),
    seasonPartner,
    dataFixes,
    capitalEvents, financing: financingRows, financingEvents, cashBalances, intercompany: null, intercompanyError: null,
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
// 19/12/2026 (auditoria das 5 contas): o SOURCE legado NUNCA vale como sócio. As 10 linhas da C2B têm paid_from C2B e source BETO —
// se o paid_from fosse apagado, o fallback mandaria US$ 242.497,61 para o Beto. Sócio só pelo PAID BY (paid_from); sem ele a linha
// fica CEGA (Data Checker) até alguém dizer quem pagou.
export function whoPaid(r: { paid_from?: string | null; source?: string | null }): string | null {
  const norm = (v: unknown) => { const s = String(v || '').trim().toUpperCase(); if (!s) return null; if (s === 'REGIONS') return 'GZ28US'; return (PAYERS as readonly string[]).includes(s) ? s : null }
  const src = norm(r.source)
  return norm(r.paid_from) || (src && !isPartnerCode(src) ? src : null)
}

// ── PAGADOR CEGO (19/12/2026; era brAccount) ── O saldo GZ28BR NÃO mora aqui: é o ledger (lib/intercompanyLedger.server.ts),
// lido pelo motor único (lib/contaCorrente.server.ts). O GOT/PAID/net que brAccount devolvia era uma quarta fórmula que ninguém
// mostrava como saldo — saiu. Fica o CEGO do Data Checker: linha PAGA (payment_date) sem pagador nenhum (nem paid_from nem um
// SOURCE do vocabulário), que o DFC assume Regions até alguém dizer. TODAS as tabelas, inclusive PESSOAL e estoque doado.
// ONDE NENHUM DINHEIRO ANDOU NÃO HÁ PAGADOR A DIZER (FIN 0.22.3, 21/12/2026 — lib/noMoneyMoved.ts): linha de valor zero, estoque
// DOADO e despesa de invoice de valor zero alimentada pelo estoque (stock_source_type STOCK/DONATED) saem do CEGO. O fornecedor 'STOCK' sozinho
// não tira ninguém. Para a linha paga de valor zero não sumir calada, blindScan devolve também `zeroPaid` (card próprio no Data
// Checker: «Linha paga com valor zero») — TODA linha paga de valor zero, com ou sem pagador, menos a que é zero de propósito
// (doada / alimentada por estoque doado).
export type BlindRow = { tabela: string; linha: any; valor: number }
export function blindScan(d: FinData) {
  const blind: BlindRow[] = [], zeroPaid: (BlindRow & { semPagador: boolean })[] = [], skipped: (BlindRow & { motivo: NoMoneyReason })[] = []
  // `moved` = o valor que decide se dinheiro andou. No estoque é o da COMPRA (qtyLine): stockLine zera a peça baixada para um carro,
  // e quantidade zero não apaga a compra.
  const scan = (tabela: string, rows: any[], amt: (r: any) => number, moved: (r: any) => number = amt) => {
    for (const r of rows) {
      if (!r.payment_date) continue
      const semPagador = !whoPaid(r)
      const motivo = noMoneyMoved(r, moved(r))
      if (motivo === 'ZERO') zeroPaid.push({ tabela, linha: r, valor: moved(r), semPagador })
      if (!semPagador) continue
      if (motivo) { skipped.push({ tabela, linha: r, valor: amt(r), motivo }); continue }
      blind.push({ tabela, linha: r, valor: amt(r) })
    }
  }
  scan('invoice_expenses', d.invExpenses, expLine); scan('assets', d.goods, qtyLine); scan('assets_expenses', d.goodExpenses, r => num(r.amount))
  scan('inputs', d.inputs, qtyLine); scan('inventory', d.inventory, stockLine, qtyLine)
  scan('fixed_cost_expenses', d.fixedExpenses, r => num(r.amount)); scan('staff_expenses', d.expenses, r => num(r.amount))
  for (const c of d.partnerCharges) scan(c.tabela, [c.linha], () => c.valor)
  return { blind, zeroPaid, skipped }
}
export function blindPayers(d: FinData) {
  const { blind } = blindScan(d)
  return { blind: blind.reduce((s, x) => s + x.valor, 0), blindN: blind.length }
}

// COMPRA PLANEJADA NÃO É DÍVIDA NEM WIP (FIN 0.22.6, 23/12/2026 — valuation GZ28US). No editor da invoice «não pago = UNDATED»: a linha
// sem payment_date é o placeholder da compra que ainda vai ser feita («A COMPRAR», «CUSTO PREVISTO») — a casa paga no pedido (cartão).
// Não existe campo «a comprar»: o texto do item não é régua. PLANEJADA = sem pagamento E sem NENHUM fato de compra: sem data
// (expense_date), sem pedido (order_number), sem rastreio (tracking_number), sem entrega (delivered_at / picked_up) e sem documento
// (receipt_url — conta anexada e não paga É dívida). Qualquer um desses fatos ⇒ foi comprada/incorrida ⇒ Fornecedores a pagar.
// Medido em 23/12/2026: das 47 linhas sem pagamento (US$ 67.256,22), 41 são planejadas (US$ 67.161,22) e 6 têm fato de compra
// (US$ 95,00 da importação PowerTrade da 002.1 + 5 linhas de valor zero).
export const isPlannedExpense = (e: any): boolean =>
  !okDate(e?.payment_date) && !okDate(e?.expense_date) && !String(e?.order_number || '').trim() && !String(e?.tracking_number || '').trim()
  && !e?.delivered_at && e?.picked_up !== true && !String(e?.receipt_url || '').trim()
// COMPROMISSO («cost to complete») = planejada em invoice que ainda NÃO concluiu. Em invoice DONE a receita já foi reconhecida e o
// DRE já levou o custo: a peça que falta comprar é obrigação de verdade (custo a incorrer de job entregue) e fica em Fornecedores a pagar.
// CARRO DA CASA JÁ VENDIDO (FIN 0.22.12, 26/12/2026 — Devil170, SC.170.1): a venda já está no resultado com o custo inteiro (fleetSales),
// então o que falta pagar daquele carro (título, taxas) é dívida de verdade — a invoice dele nunca «conclui» como a de cliente.
const isSoldFleetInvoice = (d: FinData, inv: any): boolean => {
  const r: any = inv?.ride_id ? d.rides.get(inv.ride_id) : null
  return !!r && (r.title_scope === 'OWN' || r.title_scope === 'TOOL') && okDate(r.sold_at)
}
export const isCommittedExpense = (d: FinData, e: any): boolean => {
  const inv = d.invoiceById.get(e.invoice_id)
  return isPlannedExpense(e) && stageOf(inv) !== 'DONE' && !isSoldFleetInvoice(d, inv)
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
  // committed = a parte de `cost` que é compra PLANEJADA em invoice não concluída (custo a completar). Ativo (WIP/frota) = cost − committed.
  const committed = d.invExpenses.filter(e => e.invoice_id === inv.id && isCommittedExpense(d, e)).reduce((s, e) => s + expLine(e), 0)
  return { parts, services, flTax, discount, grand, cost, committed, received, taxStatus: m.status, taxBase: m.taxBase }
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

// BENFEITORIA EM IMÓVEL DE TERCEIRO (21/12/2026, prontidão do valuation) — amortização linear da obra do galpão pelo prazo que RESTA
// do contrato de locação. Cálculo puro: sem tabela nova, sem gravação.
//   · Lease Space ORL (11300 Space Blvd 2A): 01/03/2025 → 28/02/2030, sem opção de renovação; a benfeitoria fica para o locador no
//     fim — logo a vida útil é o que resta do lease e o valor residual é zero.
//   · Entrada em serviço = Certificate of Occupancy do Orange County, emitido em 04/03/2026 (permit B25903321, tenant GZ28 V8 Speedshop
//     USA LLC — ADM/CONTRATO GZ28/GZ28US_Certificate_of_Occupancy_OrangeCounty_2026-03-04.pdf). Antes disso a obra é construção em
//     andamento e não amortiza.
//   · Cada linha amortiza da MAIOR entre a entrada em serviço e a própria data (o 19º pagamento, A/C, é de 31/03/2026), por DIA:
//       acumulada = custo × dias corridos (início..data, as duas pontas contam) ÷ dias totais (início..28/02/2030)
//     «monthly» = custo ÷ dias totais × 365,25/12 (mês médio). Depois de 28/02/2030 o líquido é zero.
//   · Os ativos entram POR ID: a tabela assets não tem natureza de benfeitoria (TODO: campo de natureza + tabela de contrato de locação).
export const LEASE_HQ = { start: '2025-03-01', end: '2030-02-28', inService: '2026-03-04' } as const
export const LEASEHOLD_ASSET_IDS = new Set([
  '5f8652eb-9a71-4a03-91b8-f6a51a975b6b',   // Ovation — os 18 pagamentos de 2025, pagos pela C2B (203.355,99)
  'e6e36619-2c29-4b06-8a16-6b556c97f6a6',   // Ovation nº 19 (A/C) — pago pela LLC, Regions 31/03/2026 (4.456,00; Orlando Magic Services)
])
const dayNum = (dt: string) => Math.round(Date.UTC(Number(dt.slice(0, 4)), Number(dt.slice(5, 7)) - 1, Number(dt.slice(8, 10))) / 86400000)
export type LeaseholdLine = { id: string; description: string; gross: number; start: string; totalDays: number; elapsedDays: number; accum: number; net: number; monthly: number }
export function leaseholdAmortization(d: FinData, asOf: string = todayNY()): { gross: number; accum: number; net: number; monthly: number; asOf: string; inService: string; leaseEnd: string; lines: LeaseholdLine[] } {
  const r2 = (v: number) => Math.round(v * 100) / 100
  const lines: LeaseholdLine[] = []
  for (const g of d.goods) {
    if (!LEASEHOLD_ASSET_IDS.has(g.id)) continue
    const gross = qtyLine(g)
    const own = String(g.purchase_date || g.payment_date || '').slice(0, 10)
    const start = okDate(own) && own > LEASE_HQ.inService ? own : LEASE_HQ.inService
    const totalDays = Math.max(1, dayNum(LEASE_HQ.end) - dayNum(start) + 1)
    const elapsedDays = Math.max(0, Math.min(totalDays, dayNum(asOf) - dayNum(start) + 1))
    const accum = r2(gross * elapsedDays / totalDays)
    lines.push({ id: g.id, description: g.description || '', gross: r2(gross), start, totalDays, elapsedDays, accum, net: r2(gross - accum), monthly: elapsedDays >= totalDays ? 0 : r2(gross / totalDays * 365.25 / 12) })
  }
  const sum = (f: (l: LeaseholdLine) => number) => r2(lines.reduce((s, l) => s + f(l), 0))
  return { gross: sum(l => l.gross), accum: sum(l => l.accum), net: sum(l => l.net), monthly: sum(l => l.monthly), asOf, inService: LEASE_HQ.inService, leaseEnd: LEASE_HQ.end, lines }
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
    // 10/11/2026 (BETO) → 03/12/2026 (os 3): saída operacional + espelho de financiamento = zero no caixa.
    // 19/12/2026 (Márcio: pagamento de sócio NUNCA vira capital sozinho): o espelho deixa de ser «Aportes de capital» — vai para a
    // conta-corrente do sócio (PARTNER_CC) ou, para a C2B Agency LLC (parte relacionada, não sócia da LLC), RELATED_PARTY.
    // CAPITAL no DFC = só capital_events.
    ...Object.fromEntries(PARTNERS.map(p => [p.code, relationOf(p.code) === 'RELATED_PARTY'
      ? { line: 'RELATED_PARTY', who: `PARTE RELACIONADA · PAID BY ${p.code}` }
      : { line: 'PARTNER_CC', who: `CONTA-CORRENTE DO SÓCIO · PAID BY ${p.code}` }])),
  }
  const ccLine = (code: string) => relationOf(code) === 'RELATED_PARTY' ? 'RELATED_PARTY' : 'PARTNER_CC'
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
  const shoppingInv = new Set(d.invoices.filter(isIntercompanyHistory).map((i: any) => i.id))   // a régua única (lib/intercompanyHistory)
  for (const p of d.payments) {
    if (!p.paid_at) continue
    if (shoppingInv.has(p.invoice_id)) continue
    // ESPELHO NÃO É CAIXA. Renda nascida de despesa paga pelo cliente não era
    // dinheiro entrando. A máquina que criava essas linhas saiu do app US em
    // 11/set e nunca gravou nenhuma (0 de 220 com o elo, medido); o corte fica
    // enquanto a coluna existir no banco, porque uma linha teimosa virando caixa
    // seria receita inventada. A marca sempre foi o ELO, nunca `paid_from`.
    if (p.mirror_expense_id) continue
    // RENDA NÃO-CAIXA (lib/trade.ts isNonCashIncome, régua única desde FIN 0.22.8): troca (source TRADE, 09/12/2026) e crédito de
    // estoque (source STOCK, 23/12/2026) — nenhum dinheiro entrou.
    if (isNonCashIncome(p)) continue
    const m = invoiceMeta(d, p.invoice_id)
    // Data do caixa é o RECEBIMENTO (paid_at); payment_date é só o agendado.
    const cashDate = dayNY(p.paid_at) || String(p.paid_at).slice(0, 10)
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
    // 19/12/2026 (verificação): a MESMA régua do motor das contas-correntes — linha de sócio numa shopping invoice 006.N (histórico do
    // espelho) não credita a conta-corrente dele (o motor a põe no leftOut); senão a amarração motor × DFC quebra no 1º caso.
    if (shoppingInv.has(e.invoice_id) && isPartnerCode(whoPaid(e))) continue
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
  // VENDA AVULSA DO ESTOQUE (FIN 0.22.9 — stockSales, no fim do arquivo): cada perna datada de inventory_sales é caixa das operações —
  // a venda entra, a tarifa e o frete saem. A tabela não tem PAID BY / PAID TO: toda perna é lida como dinheiro da GZ28US (Regions ou
  // o cash da casa, igual à renda de invoice em CASH). Venda acertada na conta-corrente do Brasil (caso do kit D170 de 10/04/2026,
  // US$ 7.000) entra aqui como recebimento e fecha com a despesa do BR PAID BY GZ28US que o ledger já lança em FUND_BR: zero de caixa.
  for (const e of stockSales(d).events)
    if (e.kind !== 'COST') push(e.date, 'OPER', 'STOCK_SALES', e.kind === 'INCOME' ? e.amount : -e.amount, 'SALE', e.label, e.href)

  // CONTA-CORRENTE DOS SÓCIOS (03/12/2026; 19/12/2026 deixa de ser RETIRADA): conta pessoal de sócio paga pela casa = DÉBITO na
  // conta-corrente dele (PARTNER_CC −; nunca custo da empresa); pelo próprio sócio = nada (dinheiro dele, conta dele); por outro
  // sócio = crédito de um, débito do outro, zero no caixa. DRAW no DFC = só capital_events.
  for (const c of d.partnerCharges) {
    const r = c.linha, by = String(whoPaid(r) || '').toUpperCase()
    if (!r.payment_date || by === c.partner) continue
    const lab = `${c.partner} · conta pessoal — ${r.description || r.item || r.type || ''}`
    push(r.payment_date, 'FIN', ccLine(c.partner), -c.valor, 'SÓCIO', lab, '/staff/book/' + c.partner)
    fund(r, r.payment_date, c.valor, lab)
  }
  // Renda RECEIVED BY sócio: entrou como recebimento acima e o dinheiro ficou com ele — débito espelhado, zero no caixa.
  for (const p of d.payments) {
    if (!p.paid_at || !isPartnerCode(p.paid_to)) continue
    if (shoppingInv.has(p.invoice_id)) continue   // histórico 006 não entrou como recebimento acima: o espelho também não entra
    const m = invoiceMeta(d, p.invoice_id)
    const code = String(p.paid_to).trim().toUpperCase()
    push(dayNY(p.paid_at) || String(p.paid_at).slice(0, 10), 'FIN', ccLine(code), -num(p.amount), 'SÓCIO', `${code} · recebeu por nós — ${m.code} ${m.car || p.description || ''}`.trim(), m.href)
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

// ── OS LIVROS DA FASE 2 (null enquanto a migration não rodou) ──────────────────
// 19/12/2026 (auditoria das 5 contas-correntes — Márcio: pagamento de sócio NUNCA vira capital sozinho):
//   · contributions / capDraws = SÓ capital_events (antes somavam o «aporte em espécie» PAID BY sócio e o PAID FOR sócio —
//     US$ 259.180,69 de «capital» que era dívida com a C2B, o Beto e o Chefe). Pagamento de sócio é CONTA-CORRENTE dele
//     (lib/contaCorrente.server.ts), e volta ao Balanço como linha própria, por membro e por natureza.
//   · empréstimos: separados por financing.partner_code — sem código = terceiro (banco, financeira) → «Loans & financing»;
//     com código = parte relacionada → natureza EMPRESTIMO da conta do membro (o Balanço lê do motor, nunca os dois).
// Juros pagos e o último saldo de caixa POR CONTA (o Balanço soma; a conciliação compara) seguem aqui.
export function ledgerTotals(d: FinData) {
  if (!d.ledgersReady) return null
  const contributions = d.capitalEvents!.filter((c: any) => c.kind === 'CONTRIBUTION').reduce((s: number, c: any) => s + num(c.amount), 0)
  const capDraws = d.capitalEvents!.filter((c: any) => c.kind === 'DRAW').reduce((s: number, c: any) => s + num(c.amount), 0)
  const related = new Set(d.financing!.filter((f: any) => isPartnerCode(f.partner_code)).map((f: any) => f.id))
  let loanBalance = 0, loanThirdParty = 0, loanRelated = 0, interestPaid = 0
  for (const e of d.financingEvents!) {
    const v = e.kind === 'DISBURSEMENT' ? num(e.amount) : e.kind === 'PAYMENT' ? -num(e.amount) : 0
    if (e.kind === 'INTEREST') { interestPaid += num(e.amount); continue }
    loanBalance += v
    if (related.has(e.financing_id)) loanRelated += v; else loanThirdParty += v
  }
  const latest = new Map<string, { date: string; balance: number }>()
  for (const b of d.cashBalances!) {
    const cur = latest.get(b.account)
    if (!cur || String(b.balance_date) > cur.date) latest.set(b.account, { date: String(b.balance_date), balance: num(b.balance) })
  }
  const cashAccounts = [...latest.entries()].map(([account, v]) => ({ account, date: v.date, balance: v.balance }))
    .sort((a, b) => b.balance - a.balance)
  const cashTotal = cashAccounts.reduce((s, a) => s + a.balance, 0)
  return { contributions, capDraws, loanBalance, loanThirdParty, loanRelated, interestPaid, cashAccounts, cashTotal }
}

// REMUNERAÇÃO DE SÓCIO VENCIDA E NÃO PAGA (Márcio 03/12/2026, Chefe: «todo dia 15 ele tem que receber USD 2k … quando ele não recebe,
// automaticamente vai pra conta corrente dele como crédito»; 19/12/2026: US$ 2.000/mês confirmados). Linha da folha MONTHLY/WEEKLY/
// DAILY numa season de sócio, vencida (Orlando) e SEM payment_date. UMA régua para o motor (natureza REMUNERACAO) e para o Balanço
// (sai de Fornecedores a pagar — antes os 6.000 do Chefe estavam no passivo de fornecedores E na conta dele).
export const PAY_TYPES = ['MONTHLY', 'WEEKLY', 'DAILY'] as const
export const todayNY = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
/** O DIA de um instante (timestamptz, ex.: invoice_incomes.paid_at) em Orlando — nunca o dia UTC do slice(0,10). Meia-noite UTC exata é
 *  data de calendário gravada crua e fica como está (a mesma régua de lib/intercompanyLedger.server.ts dayIn). */
export function dayNY(ts: unknown): string | null {
  if (!ts) return null
  const d = new Date(String(ts)); if (isNaN(d.getTime())) return null
  const iso = d.toISOString()
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
}
export function partnerPayDue(d: FinData, today = todayNY()): { row: any; partner: string; date: string; amount: number }[] {
  const out: { row: any; partner: string; date: string; amount: number }[] = []
  for (const r of d.expenses as any[]) {
    const partner = d.seasonPartner.get(r.season_id)
    if (!partner || okDate(r.payment_date) || !(PAY_TYPES as readonly string[]).includes(String(r.type || '').toUpperCase())) continue
    const dia = String(r.expense_date || '').slice(0, 10)
    if (!okDate(dia) || dia > today) continue
    out.push({ row: r, partner, date: dia, amount: num(r.amount) })
  }
  return out
}

// Data de reconhecimento da receita (19/12/2026, etapas da invoice — lib/invoiceStage): receita é reconhecida na CONCLUSÃO.
// Só DONE (tem CONCLUSION DATE) reconhece, e a data é a própria conclusion_date. Tudo antes (APPROVED / IN_PROGRESS) é WIP;
// LOST não reconhece nada.
export function recognitionDate(_d: FinData, inv: any): string | null {
  if (stageOf(inv) !== 'DONE') return null
  return inv.conclusion_date
}

// Sem data de pagamento = ainda devido (vira Fornecedores a Pagar no Balanço).
export function unpaidTotals(d: FinData) {
  // Conta AGENDADA do futuro não é dívida de hoje (FIN 0.14.1 — a régua do DRE 0.13.1, medido em 9/set:
  // 105 contas futuras, $84,8k, entravam no passivo; só 8 venciam): entra o que venceu ou não tem data prevista;
  // o resto é compromisso, devolvido à parte em `scheduled` pra quem quiser mostrar como memorando.
  const today = todayNY()
  const due = (e: any) => !okDate(e.payment_date) && (!e.expense_date || String(e.expense_date).slice(0, 10) <= today)
  // FIN 0.22.6: compra PLANEJADA em invoice não concluída é compromisso (memo `committed`), não dívida — ver isPlannedExpense.
  const committed = d.invExpenses.filter(e => isCommittedExpense(d, e)).reduce((s, e) => s + expLine(e), 0)
  const inv = d.invExpenses.filter(e => !okDate(e.payment_date) && !isCommittedExpense(d, e)).reduce((s, e) => s + expLine(e), 0)
  const fixed = d.fixedExpenses.filter(due).reduce((s, e) => s + num(e.amount), 0)
  // 19/12/2026: a remuneração vencida de SÓCIO sai daqui — é «Partner pay payable», natureza REMUNERACAO da conta dele (uma vez só).
  const payRows = new Set(partnerPayDue(d, today).map(p => p.row))
  const partnerPay = [...payRows].reduce((s, r: any) => s + num(r.amount), 0)
  const staff = d.expenses.filter(e => due(e) && !payRows.has(e)).reduce((s, e) => s + num(e.amount), 0)   // pessoal incluso (decisão 26/ago)
  const scheduled = d.fixedExpenses.filter(e => !okDate(e.payment_date) && !due(e)).reduce((s, e) => s + num(e.amount), 0) + d.expenses.filter(e => !okDate(e.payment_date) && !due(e)).reduce((s, e) => s + num(e.amount), 0)
  const purchases = d.goods.filter(g => !okDate(g.payment_date)).reduce((s, g) => s + qtyLine(g), 0)
    + d.goodExpenses.filter(g => !okDate(g.payment_date)).reduce((s, g) => s + num(g.amount), 0)
    + d.inputs.filter(x => !okDate(x.payment_date)).reduce((s, x) => s + qtyLine(x), 0)
    + d.inventory.filter(x => x.source_type === 'PURCHASED' && !okDate(x.payment_date)).reduce((s, x) => s + stockLine(x), 0)
  return { inv, fixed, staff, partnerPay, purchases, scheduled, committed, total: inv + fixed + staff + purchases }
}

// O QUE AINDA TEMOS A RECEBER E A PAGAR (FIN 0.22.11, 24/12/2026 — Márcio: «o importante é computar o que ainda temos a receber e
// pagar, pois já são dinheiros nossos e contas nossas»). UMA régua para o bloco do Balanço e para a «margem a realizar» do DRE:
//   · A RECEBER = grand total − recebido, invoice a invoice, em TODA invoice contratada de cliente: a concluída (já é «Accounts
//     receivable» no Balanço) e a aberta, APPROVED / IN_PROGRESS (fora do Balanço: a receita só nasce na conclusão).
//   · A PAGAR = toda linha de despesa sem pagamento: a já comprada (Fornecedores a pagar) e a PLANEJADA (isCommittedExpense, custo a
//     completar), mais custo fixo, folha, compras soltas e remuneração de sócio VENCIDOS (unpaidTotals). Conta agendada para data
//     futura não entra — volta em `scheduled`.
//   · Invoice paga ACIMA do total NÃO abate o a receber das outras: sai em `over`, à parte.
//   · Quote nunca chega aqui (assembleFinData só traz contratada). LOST não tem a receber nem compra planejada; o que nela já foi comprado e
//     não pago continua dívida, e o que o cliente já pagou nela sai em `over` (dinheiro dele). A mesma régua no A/R do Balanço. Carro da casa (OWN/TOOL/DONOR/PART_OUT) não fatura ninguém, mas a conta dele é nossa. Histórico do
//     espelho (isIntercompanyHistory) fica fora. A despesa que sair por LOST/espelho volta em `outside`, para nada sumir calado.
// «inBooks» = já está no ativo/passivo do Balanço; «notInBooks» = contratado, fora dele. Nunca somar o total ao Balanço.
export const isHouseCar = (d: FinData, inv: any): boolean => { const s = rideScope(d, inv); return isOurRide(d, inv) || s === 'DONOR' }
export type ContractLine = { item: string; supplier: string; amount: number; planned: boolean }
export type ContractRow = {
  id: string; code: string; car: string; href: string; stage: string; open: boolean
  billed: boolean          // tem cliente a cobrar (não é carro da casa, não é LOST)
  grand: number; received: number; toReceive: number; over: number
  incurred: number         // comprado / cobrado e não pago
  planned: number          // compra planejada, ainda não feita (custo a completar)
  net: number              // receita líquida contratada (peças + mão de obra − desconto, sem imposto)
  cost: number             // custo lançado, com o planejado dentro
  carNet: number; carCost: number   // a parte das linhas de CARRO (isCarLine), para a visão OFICINA do DRE
  lines: ContractLine[]    // as linhas a pagar
}
export function openContracts(d: FinData) {
  const r2 = (v: number) => Math.round(v * 100) / 100
  const rows: ContractRow[] = []
  let outIncurred = 0, outPlanned = 0
  for (const inv of d.invoices) {
    const st = stageOf(inv), history = isIntercompanyHistory(inv)
    const mine = d.invExpenses.filter(e => e.invoice_id === inv.id)
    const unpaid = mine.filter(e => !okDate(e.payment_date)).map(e => ({ e, amount: expLine(e), planned: isCommittedExpense(d, e) }))
    if (history) { for (const u of unpaid) { if (u.planned) outPlanned += u.amount; else outIncurred += u.amount } continue }
    if (st === 'LOST') for (const u of unpaid) if (u.planned) outPlanned += u.amount
    const pay = unpaid.filter(u => u.amount && !(st === 'LOST' && u.planned))
    const t = invoiceTotals(d, inv), meta = invoiceMeta(d, inv.id)
    const billed = !isHouseCar(d, inv) && st !== 'LOST'
    const bal = isHouseCar(d, inv) ? 0 : (st === 'LOST' ? 0 : t.grand) - t.received
    const nick = invNickname(d, inv.id)
    const carP = d.invParts.filter(p => p.invoice_id === inv.id && isCarLine(p.description, qtyLine(p), nick)).reduce((s, p) => s + qtyLine(p), 0)
    const carTax = t.parts + t.services > 0 ? t.flTax * (carP / (t.parts + t.services)) : 0
    rows.push({
      id: inv.id, code: meta.code, car: meta.car, href: meta.href, stage: st, open: st === 'APPROVED' || st === 'IN_PROGRESS', billed,
      grand: st === 'LOST' ? 0 : t.grand, received: t.received, toReceive: bal > 0.004 ? bal : 0, over: bal < -0.004 ? -bal : 0,
      incurred: pay.filter(u => !u.planned).reduce((s, u) => s + u.amount, 0), planned: pay.filter(u => u.planned).reduce((s, u) => s + u.amount, 0),
      net: t.parts + t.services - t.discount, cost: t.cost,
      carNet: carP - (carP + carTax) * (num(inv.global_discount) / 100),
      carCost: mine.filter(e => isCarLine(e.item, expLine(e), nick)).reduce((s, e) => s + expLine(e), 0),
      lines: pay.map(u => ({ item: String(u.e.item || '—'), supplier: String(u.e.supplier || ''), amount: u.amount, planned: u.planned })).sort((a, b) => b.amount - a.amount),
    })
  }
  const sum = (f: (r: ContractRow) => number) => r2(rows.reduce((s, r) => s + f(r), 0))
  const u = unpaidTotals(d)
  const receive = { inBooks: sum(r => r.open ? 0 : r.toReceive), notInBooks: sum(r => r.open ? r.toReceive : 0), total: sum(r => r.toReceive) }
  const over = { inBooks: sum(r => r.open ? 0 : r.over), notInBooks: sum(r => r.open ? r.over : 0), total: sum(r => r.over) }
  const pay = { invoices: sum(r => r.incurred), fixed: r2(u.fixed), staff: r2(u.staff), partnerPay: r2(u.partnerPay), purchases: r2(u.purchases), planned: sum(r => r.planned), inBooks: 0, total: 0 }
  pay.inBooks = r2(pay.invoices + pay.fixed + pay.staff + pay.partnerPay + pay.purchases)
  pay.total = r2(pay.inBooks + pay.planned)
  return {
    rows, receive, over, pay,
    net: { inBooks: r2(receive.inBooks - pay.inBooks), notInBooks: r2(receive.notInBooks - pay.planned), total: r2(receive.total - pay.total) },
    scheduled: r2(u.scheduled), outside: { incurred: r2(outIncurred), planned: r2(outPlanned) },
    // contrato aberto SEM PREÇO (total zero) que já tem compra a pagar: falta lançar o que o cliente deve, ou é cortesia da casa
    unpriced: rows.filter(r => r.open && r.billed && r.grand < 0.005 && r.incurred + r.planned > 0.004),
  }
}

// VENDA DE PEÇA DE PART-OUT (19/12/2026 — PO.002 PrisionBreak, dono GZ28US desde 19/12): a carcaça é nossa (PART_OUT), então o
// DRE nunca somava a invoice dela como receita (carro da casa não fatura). Mas o dinheiro das peças vendidas a terceiros É receita:
// rendas RECEBIDAS (paid_at) das invoices de ride PART_OUT, fora espelho do cliente e troca (lib/trade.ts). O custo dessas invoices
// é o do carro da casa (fora do CPV, no Balanço). A carcaça comprada pelo BR (US$ 3.000 no app BR) é dado do passo 9 — não mora aqui.
export function partOutSales(d: FinData) {
  const rows: { invoiceId: string; code: string; car: string; date: string; amount: number; href: string }[] = []
  for (const p of d.payments) {
    if (!p.paid_at || p.mirror_expense_id || isNonCashIncome(p)) continue   // «o dinheiro das peças»: troca e crédito de estoque não são dinheiro
    const inv = d.invoiceById.get(p.invoice_id)
    if (!inv || rideScope(d, inv) !== 'PART_OUT' || isIntercompanyHistory(inv)) continue
    const m = invoiceMeta(d, p.invoice_id)
    rows.push({ invoiceId: p.invoice_id, code: m.code, car: m.car, date: dayNY(p.paid_at) || String(p.paid_at).slice(0, 10), amount: num(p.amount), href: m.href })
  }
  return { rows, total: rows.reduce((s, r) => s + r.amount, 0) }
}

// VENDA AVULSA DE PEÇA DO ESTOQUE (FIN 0.22.9, 23/12/2026 — valuation GZ28US). A venda feita pelo botão SELL do estoque, pelo
// MARKETPLACE ou pela loja mora em inventory_sales, com duas pernas: kind INCOME (a venda) e kind EXPENSE (tarifa do cartão, frete).
// O painel e /payments já as mostravam; DRE, DFC e Balanço não liam a tabela. UMA régua para os três:
//   · RECEITA  = pernas INCOME, na entry_date de cada uma. Perna sem data não conta (a mesma régua do painel) e volta em `undated`.
//   · DESPESA DE VENDA = pernas EXPENSE, na entry_date.
//   · CUSTO    = o que sai da prateleira por causa da venda, na data da 1ª venda do item: stockLine do item COMPRADO (unit_price ×
//                quantidade gravada — o SELL não mexe na quantidade). Item DOADO (take-off, sobra) tem custo ZERO: ninguém pagou por
//                ele e a entrada dele nunca passou pelo resultado; o unit_price do doado é MSRP de vitrine, não custo.
//   · VENDIDO  = item com qualquer perna INCOME (a régua da tela do estoque: «An item with any sale INCOME is SOLD»). O Balanço tira o
//                vendido do estoque mesmo com quantidade > 0 (soldStockIds).
// Sem dupla contagem por construção: a venda avulsa não tem invoice (não há invoice_incomes nem invoice_items dela); peça do estoque que
// vai para um CARRO baixa a quantidade e o custo anda pela linha da invoice — essa não tem perna aqui.
export type StockSaleEvent = { kind: 'INCOME' | 'EXPENSE' | 'COST'; date: string; amount: number; inventoryId: string; label: string; href: string }
export type StockSaleRow = { inventoryId: string; item: string; sourceType: string; date: string; income: number; expense: number; cost: number; net: number; href: string }
const saleKind = (r: any) => String(r?.kind || '').trim().toUpperCase()
export const soldStockIds = (d: FinData): Set<string> =>
  new Set(d.stockSaleRows.filter((r: any) => saleKind(r) === 'INCOME' && r.inventory_id).map((r: any) => String(r.inventory_id)))
export function stockSales(d: FinData) {
  const r2 = (v: number) => Math.round(v * 100) / 100
  const itemById = new Map<string, any>(d.inventory.map((s: any) => [String(s.id), s]))
  const events: StockSaleEvent[] = []
  const by = new Map<string, StockSaleRow>()
  let undatedN = 0, undated = 0
  const sorted = [...d.stockSaleRows].sort((a: any, b: any) => String(a.entry_date || '').localeCompare(String(b.entry_date || '')))
  for (const r of sorted) {
    const kind = saleKind(r), amount = num(r.amount)
    if ((kind !== 'INCOME' && kind !== 'EXPENSE') || !amount) continue
    if (!okDate(r.entry_date)) { undatedN++; undated += kind === 'INCOME' ? amount : -amount; continue }
    const id = String(r.inventory_id || ''), it = itemById.get(id)
    const date = String(r.entry_date).slice(0, 10), href = '/inventory/sell/' + id
    const item = String(it?.description || r.description || 'Inventory')
    let row = by.get(id)
    if (!row) { row = { inventoryId: id, item, sourceType: String(it?.source_type || ''), date, income: 0, expense: 0, cost: 0, net: 0, href }; by.set(id, row) }
    if (kind === 'INCOME') {
      // custo só na 1ª venda do item, e só de item COMPRADO que ainda está na prateleira (stockLine)
      if (!row.income && it && it.source_type === 'PURCHASED') {
        const cost = stockLine(it)
        if (cost) { row.cost = cost; events.push({ kind: 'COST', date, amount: cost, inventoryId: id, label: item, href }) }
      }
      if (!row.income) row.date = date
      row.income += amount
    } else row.expense += amount
    events.push({ kind, date, amount, inventoryId: id, label: [item, r.description].filter(Boolean).join(' — ').slice(0, 240), href })
  }
  const rows = [...by.values()].map(x => ({ ...x, income: r2(x.income), expense: r2(x.expense), cost: r2(x.cost), net: r2(x.income - x.expense - x.cost) }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const sum = (f: (x: StockSaleRow) => number) => r2(rows.reduce((s, x) => s + f(x), 0))
  const income = sum(x => x.income), expense = sum(x => x.expense), cost = sum(x => x.cost)
  return { rows, events, income, expense, cost, total: r2(income - expense - cost), undatedN, undated: r2(undated) }
}
