// ════════════════════════════════════════════════════════════════════════════
// lib/contaCorrenteGuardian.server.ts · 19/12/2026 — O GUARDIÃO DAS 5 CONTAS-CORRENTES (SÓ SERVIDOR, SÓ LEITURA)
//
// As regras RED/YELLOW de docs/AUDITORIA-5-CONTAS-CORRENTES-2026-12-19.json (guardiao_regras_pt). Um RED na conta = selo NOT TRUSTED
// (NÃO CONFIÁVEL) no topo do extrato, no Balanço e no card do Data Checker. YELLOW avisa e não derruba o selo.
// Só lê: quem corrige é gente, na linha de origem.
//
// IMPLEMENTADAS (calculáveis com o que o banco já tem):
//   RED  LEDGER_FALHOU          ledger BR↔US não carregou — todas as contas (as linhas do BR de cada sócio vêm dele)
//   YEL  FX_INFORMATIVO_FALHOU  o câmbio falhou: o número não muda (só US$ gravado conta), só o R$ informativo / as estimativas
//   RED  AMARRACAO_BALANCO      a soma de cada natureza nas 5 contas ≠ a linha que o dataset do Balanço/DFC calcula (ao centavo)
//   RED  LIVRO_DESCONHECIDO     paid_from / paid_to fora dos 7 livros (GZ28US, GZ28LEGACY, GZ28BR, DEMA, CHEFE, BETO, C2B; REGIONS = GZ28US)
//   RED  SOCIO_SEM_CODIGO       SOURCE com texto de sócio e PAID BY sem o código (ex.: BR.517.1 «Humberto (Beto)»)
//   RED  CAPITAL_DE_PARTE_RELACIONADA  capital_events com member C2B (parte relacionada nunca é capital)
//   RED  CAPITAL_SEM_CODIGO     capital_events.member que não é um CÓDIGO (o capital ficaria fora de toda conta)
//   RED  SOCIO_EM_QUOTE / PAGO_EM_QUOTE   linha de sócio, ou paga, dentro de invoice que é orçamento (BR.554.1)
//   RED  SEM_CAMBIO             linha cross-border sem a outra moeda gravada (BR sem amount_usd)
//   RED  RENDA_BR_PAID_FROM_GZ28US  renda do BR que o motor lê mas não sabe classificar (US.009.2/.3) — decisão pendente
//   RED  COBERTURA_EM_RENDA_006 / COBERTURA_DE_REMESSA_NAO_CHEGADA  cobertura de remessa apontando para histórico ou remessa anulada
//   RED  GOODS_BR_PAGO_PELO_US  GOODS do BR pago pelo US (sem amount_usd na tabela)
//   YEL  REMESSA_SEM_COMPROVANTE transferência contada sem comprovante (nenhum dos dois lados)
//   YEL  PENDENCIA_ABERTA       CREDITO_A_DECIDIR, SEM_DATA, RENDA_NO_BR_SEM_REMESSA (>30 dias por definição), em trânsito, a revisar, sem Regions
//   YEL  EMPRESTIMO_SEM_TERMOS  financing de membro sem juros (rate_apr) — prazo não tem campo ainda
//   YEL  CREDOR_PARECE_MEMBRO   financing SEM partner_code cujo credor tem nome de membro (o motor não casa por nome)
//   YEL  PAID_FROM_X_SOURCE     paid_from diz um membro e o SOURCE diz outro (as 10 linhas C2B com source BETO)
//   YEL  PESSOAL_SEM_PAGADOR    conta PESSOAL de sócio paga sem pagador (o débito existe, a contraparte não)
//   YEL  MEMBRO_PAGOU_LIVRO_BR  membro pagou conta de livro do BR (PAID BY membro FOR GZ28BR/LEGACY no US; BY sócio no app BR) — decisão pendente
//   YEL  SOCIO_FORA_DO_SALDO    linha do membro que o motor deixou de fora (não paga, sem câmbio, paga pelo BR) — está no leftOut
//
// TODO (precisam de dado que o app ainda não guarda, ou de varredura cruzada pesada — ficam para o próximo passo):
//   · RED mesma renda nos dois apps (valor ±0,02, mesmo carro, ±5 dias) — as 5 cópias US.009.1/US.007.1/US.049.1 no BR;
//   · RED mesmo pedido de compra (order number normalizado + peça) nos dois apps, ou mais unidades que as compradas (HHP 362223, eBay 17-13722-80545);
//   · RED taxa implícita fora da faixa do dia (Borla 11,02) — precisa do bid por linha e de uma faixa acordada;
//   · RED venda intercompany com uma ponta só (BR.532.1 supercharger, WV.014.1) — precisa do elo entre as duas pontas;
//   · RED remessa ≠ linha da Regions sem explicação (REM-10-16-ALLAN 29.882 × 29.582) — precisa ler bank_transactions;
//   · RED o mesmo dinheiro credita o BR duas vezes (Cash Celsinho / Badillac) — precisa da planilha do caixa;
//   · YEL mês faltando em despesa recorrente de parte relacionada (aluguel Space ORL abr/2025);
//   · YEL remuneração de sócio sem documento; credor pessoa física com dinheiro vindo de empresa (ADVANCED TRANSPORTS INC);
//   · YEL valor do banco ≠ valor do comprovante/memória (Hellion 15.641,52 × 15.626,15);
//   · YEL idade real das pendências (looseEnds ainda não carregam a data de abertura);
//   · RED livro desconhecido também nas linhas do app BR que o ledger não lê (hoje só o app US é varrido).

import type { CcAccount, GuardHit, BalanceTie } from '@/lib/contaCorrente'
import type { CcInput } from '@/lib/contaCorrente.server'
import { ledgerTotals, unpaidTotals, buildCashEvents, whoPaid, expLine, qtyLine, stockLine, type FinData } from '@/lib/finCore'
import { PARTNER_CODES, isPartnerCode, relationOf, type MemberCode } from '@/lib/partners'
import { BR_APP_BASE } from '@/lib/intercompanyHistory'
import { isBR } from '@/lib/books'

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: unknown) => parseFloat(String(v ?? '')) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const up = (v: unknown) => String(v ?? '').trim().toUpperCase()
const BOOKS = new Set(['GZ28US', 'REGIONS', 'GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES])
// Texto de membro solto num SOURCE (palavra inteira): qual membro ele cita.
const MEMBER_TEXT: [RegExp, MemberCode][] = [[/\b(beto|humberto)\b/i, 'BETO'], [/\b(heraldo|chefe)\b/i, 'CHEFE'], [/\b(dema|m[aá]rcio)\b/i, 'DEMA'], [/\bc2b\b/i, 'C2B']]
const memberInText = (v: unknown): MemberCode | null => { const s = String(v ?? ''); for (const [re, m] of MEMBER_TEXT) if (re.test(s)) return m; return null }

const LOOSE_RED = new Set(['SEM_CAMBIO', 'RENDA_BR_PAID_FROM_GZ28US', 'COBERTURA_EM_RENDA_006', 'COBERTURA_DE_REMESSA_NAO_CHEGADA', 'PAGO_EM_QUOTE', 'GOODS_BR_PAGO_PELO_US'])
const LOOSE_YELLOW = new Set(['CREDITO_A_DECIDIR', 'SEM_DATA', 'RENDA_NO_BR_SEM_REMESSA', 'TRANSFERENCIA_EM_TRANSITO', 'TRANSFERENCIA_A_REVISAR', 'TRANSFERENCIA_SEM_REGIONS'])

function usTables(d: FinData): [string, any[], (r: any) => number][] {
  return [
    ['invoice_expenses', [...d.invExpenses, ...d.bucket], expLine], ['staff_expenses', d.expenses, r => num(r.amount)], ['fixed_cost_expenses', d.fixedExpenses, r => num(r.amount)],
    ['assets', d.goods, qtyLine], ['assets_expenses', d.goodExpenses, r => num(r.amount)], ['inputs', d.inputs, qtyLine], ['inventory', d.inventory, stockLine],
    ...[...new Set(d.partnerCharges.map(c => c.tabela))].map(t => [t, d.partnerCharges.filter(c => c.tabela === t).map(c => c.linha), (r: any) => d.partnerCharges.find(c => c.linha === r)?.valor || 0] as [string, any[], (r: any) => number]),
  ]
}

export async function runGuardian(input: CcInput, accounts: CcAccount[]): Promise<{ global: GuardHit[]; ties: BalanceTie[] }> {
  const { d, ledger, ledgerError, dbs } = input
  const global: GuardHit[] = []
  const byMember = new Map<MemberCode, GuardHit[]>(accounts.map(a => [a.member, a.guardian]))
  const hit = (m: MemberCode | null, h: GuardHit) => { if (m) byMember.get(m)?.push(h); else global.push(h) }

  // ── RED: o ledger (e o câmbio) ──
  if (ledgerError) global.push({ level: 'RED', rule: 'LEDGER_FALHOU', label: `BR↔US ledger did not load: ${ledgerError.slice(0, 200)}`, href: '/gz-flow' })
  if (ledger?.fx.failure) global.push({ level: 'YELLOW', rule: 'FX_INFORMATIVO_FALHOU', label: `FX quotes failed (${String(ledger.fx.failure).slice(0, 160)}) — the US$ balance is unchanged (only recorded US$ counts); the R$ column and estimates may be missing`, href: '/gz-flow' })

  // ── pontas soltas do ledger: GZ28BR, ou o sócio da linha ──
  // 19/12/2026 (verificação): ponta solta de LINHA DE SÓCIO do app BR (sem câmbio / sem data) NÃO é repetida aqui — o leftOut do motor
  // já a põe na conta de CADA sócio da linha (no «A paga para B», nas duas), uma vez só, no laço SOCIO_FORA_DO_SALDO abaixo.
  const partnerRowKeys = new Set((ledger?.partnerRows || []).map(p => `BR:${p.table}:${p.id}`))
  for (const l of ledger?.looseEnds || []) {
    const red = LOOSE_RED.has(l.kind) || l.kind === 'SOCIO_EM_QUOTE'
    if (l.kind === 'SOCIO_EM_QUOTE') { const m = PARTNER_CODES.find(c => l.label.includes(' de ' + c + ' ')) as MemberCode | undefined; hit(m || 'GZ28BR', { level: 'RED', rule: l.kind, label: l.label, usd: l.usd, href: l.href, external: l.external }); continue }
    if (partnerRowKeys.has(l.key)) continue
    if (red) hit('GZ28BR', { level: 'RED', rule: l.kind, label: l.label, usd: l.usd, href: l.href, external: l.external })
    else if (LOOSE_YELLOW.has(l.kind)) hit('GZ28BR', { level: 'YELLOW', rule: 'PENDENCIA_ABERTA · ' + l.kind, label: l.label, usd: l.usd, href: l.href, external: l.external })
  }
  // ── YELLOW: remessa contada sem comprovante ──
  for (const t of ledger?.transfers || []) {
    if (t.status === 'SENT' || (t.sent_amount == null && t.arrived_amount == null)) continue
    if (!t.sent_receipts.length && !t.arrived_receipts.length) hit('GZ28BR', { level: 'YELLOW', rule: 'REMESSA_SEM_COMPROVANTE', label: `${t.code} — counted transfer without any receipt`, usd: t.usd, href: '/gz-flow' })
  }

  // ── RED: livro fora do vocabulário; SOURCE com texto de membro sem código; YELLOW paid_from × source ──
  const seenBook = new Set<string>()
  for (const [table, rows, amt] of usTables(d)) for (const r of rows) {
    const k = `${table}:${r.id}`
    if (seenBook.has(k)) continue
    seenBook.add(k)
    const pf = up(r.paid_from), pt = up(r.paid_to)
    // 19/12/2026 (verificação): o hit vai para o MEMBRO quando o texto cita um (ex.: «Humberto» no PAID BY) — RED na conta dele. Sem
    // membro citado (fornecedor no PAID FOR: TRE, T1, Titan, Space ORL, Drummond) continua RED global, mas não derruba o selo das 5
    // contas (ver SEAL_RULES): é dado da empresa, não de membro.
    const bookHit = (field: 'PAID BY' | 'PAID FOR', raw: unknown) => {
      const m = memberInText(raw)
      const h: GuardHit = { level: 'RED', rule: 'LIVRO_DESCONHECIDO', label: `${table} ${String(r.id).slice(0, 8)} — ${field} «${raw}» is not one of the 7 books`, usd: r2(amt(r)) }
      if (m) hit(m, h); else global.push(h)
    }
    if (pf && !BOOKS.has(pf)) bookHit('PAID BY', r.paid_from)
    if (pt && !BOOKS.has(pt)) bookHit('PAID FOR', r.paid_to)
    const srcMember = memberInText(r.source)
    if (srcMember && !isPartnerCode(r.paid_from)) hit(srcMember, { level: 'RED', rule: 'SOCIO_SEM_CODIGO', label: `${table} ${String(r.id).slice(0, 8)} — SOURCE «${r.source}» names ${srcMember} but PAID BY is «${r.paid_from || '—'}»`, usd: r2(amt(r)) })
    else if (srcMember && isPartnerCode(r.paid_from) && up(r.paid_from) !== srcMember) hit(up(r.paid_from) as MemberCode, { level: 'YELLOW', rule: 'PAID_FROM_X_SOURCE', label: `${table} ${String(r.id).slice(0, 8)} — PAID BY ${up(r.paid_from)} but SOURCE «${r.source}»`, usd: r2(amt(r)) })
  }
  for (const p of d.payments) {
    const pt = up(p.paid_to)
    if (pt && !BOOKS.has(pt)) hit(memberInText(p.paid_to), { level: 'RED', rule: 'LIVRO_DESCONHECIDO', label: `invoice_incomes ${String(p.id).slice(0, 8)} — RECEIVED BY «${p.paid_to}» is not one of the 7 books`, usd: r2(num(p.amount)) })
  }
  // SOURCE com texto de sócio no app BR (o ledger só lê linhas que citam o código; BR.517.1 «Humberto (Beto)» fica fora dele)
  try {
    const pat = 'source.ilike.*beto*,source.ilike.*humberto*,source.ilike.*heraldo*,source.ilike.*chefe*,source.ilike.*dema*,source.ilike.*rcio*,source.ilike.*c2b*'
    for (const table of ['invoice_expenses', 'expenses', 'fixed_cost_expenses', 'inputs', 'inventory', 'goods', 'good_expenses']) {
      // paginado (19/12/2026, verificação): antes parava calado em 500 linhas
      const data: any[] = []
      for (let from = 0; ; from += 1000) {
        const { data: page, error } = await dbs.br.from(table).select('id, source, paid_from').or(pat).order('id').range(from, from + 999)
        if (error) throw new Error(`${table}: ${error.message}`)
        data.push(...(page || []))
        if (!page || page.length < 1000) break
      }
      for (const r of data) {
        const m = memberInText(r.source)
        if (m && !isPartnerCode(r.paid_from)) hit(m, { level: 'RED', rule: 'SOCIO_SEM_CODIGO', label: `BR ${table} ${String(r.id).slice(0, 8)} — SOURCE «${r.source}» names ${m} but PAID BY is «${r.paid_from || '—'}» (not in any account)`, href: `${BR_APP_BASE}`, external: true })
      }
    }
  } catch (e) { global.push({ level: 'RED', rule: 'LEITURA_BR_FALHOU', label: 'BR source scan failed: ' + String((e as Error)?.message || e).slice(0, 160) }) }

  // ── YELLOW: membro pagou conta de um livro do BRASIL (19/12/2026, verificação) — o motor credita o membro contra a GZ28US, mas nada
  // registra que o livro BR deve isso à GZ28US (o ledger não lê: o US só cita o BR no PAID FOR; a linha BR de sócio fica fora do número).
  // Até o dono decidir (creditar o membro + BR_OWES no ledger, ou dívida do membro com o BR), é dito na conta do membro. ──
  for (const [table, rows, amt] of usTables(d)) for (const r of rows) {
    if (isPartnerCode(r.paid_from) && isBR(r.paid_to) && r.payment_date) hit(up(r.paid_from) as MemberCode, { level: 'YELLOW', rule: 'MEMBRO_PAGOU_LIVRO_BR', label: `${table} ${String(r.id).slice(0, 8)} — PAID BY ${up(r.paid_from)} for ${up(r.paid_to)}: credited against GZ28US, but no BR→US receivable is recorded (owner decision pending)`, usd: r2(amt(r)) })
  }
  for (const b of ledger?.partnerRows || []) if (b.rel === 'BY') hit(b.partner as MemberCode, { level: 'YELLOW', rule: 'MEMBRO_PAGOU_LIVRO_BR', label: `BR ${b.table} ${String(b.id).slice(0, 8)} — ${b.code ? b.code + ' · ' : ''}${b.label}: ${b.partner} paid a BR-book bill; credited against GZ28US, no BR→US receivable recorded (owner decision pending)`, usd: b.usd, href: b.href, external: true })

  // ── YELLOW: conta pessoal de sócio paga sem pagador ──
  for (const c of d.partnerCharges) if (c.linha.payment_date && !whoPaid(c.linha)) hit(c.partner as MemberCode, { level: 'YELLOW', rule: 'PESSOAL_SEM_PAGADOR', label: `${c.tabela} ${String(c.linha.id).slice(0, 8)} — personal bill of ${c.partner} paid, payer unknown (${c.linha.description || c.linha.item || ''})`, usd: r2(c.valor) })

  // ── capital e empréstimos ──
  for (const e of d.capitalEvents || []) if (isPartnerCode(e.member) && relationOf(e.member) !== 'MEMBER') hit(up(e.member) as MemberCode, { level: 'RED', rule: 'CAPITAL_DE_PARTE_RELACIONADA', label: `capital_events ${String(e.id).slice(0, 8)} — member ${up(e.member)} is a related party, not an LLC member: never capital (record it as a loan or current-account line)`, usd: num(e.amount), href: '/adm/financials/ledgers' })
  for (const e of d.capitalEvents || []) if (!isPartnerCode(e.member)) global.push({ level: 'RED', rule: 'CAPITAL_SEM_CODIGO', label: `capital_events ${String(e.id).slice(0, 8)} — member «${e.member}» is not a code (DEMA/CHEFE/BETO/C2B): this capital is in no account`, usd: num(e.amount), href: '/adm/financials/ledgers' })
  for (const f of d.financing || []) {
    if (isPartnerCode(f.partner_code)) { if (f.rate_apr == null) hit(up(f.partner_code) as MemberCode, { level: 'YELLOW', rule: 'EMPRESTIMO_SEM_TERMOS', label: `loan from ${f.lender} without interest rate or term`, href: '/adm/financials/ledgers' }) }
    else if (memberInText(f.lender) || /heraldo|humberto|m[aá]rcio|c2b/i.test(String(f.lender || ''))) global.push({ level: 'YELLOW', rule: 'CREDOR_PARECE_MEMBRO', label: `loan «${f.lender}» has no partner_code — it is treated as a third party (never matched by name)`, href: '/adm/financials/ledgers' })
  }

  // ── YELLOW: o que o motor deixou fora de cada conta de sócio ──
  for (const a of accounts) if (a.member !== 'GZ28BR') for (const l of a.leftOut) {
    if (/006\.N/.test(l.reason)) continue
    hit(a.member, { level: /SEM_CAMBIO/.test(l.reason) ? 'RED' : 'YELLOW', rule: /SEM_CAMBIO/.test(l.reason) ? 'SEM_CAMBIO' : 'SOCIO_FORA_DO_SALDO', label: `${l.label} — ${l.reason}`, usd: l.usd, href: l.href, external: l.external })
  }

  // ── RED: AMARRAÇÃO com o Balanço / DFC (o mesmo dataset, ao centavo) ──
  const ties: BalanceTie[] = []
  const tie = (line: string, engine: number, balance: number) => { const diff = r2(engine - balance); ties.push({ line, engine: r2(engine), balance: r2(balance), diff, ok: Math.abs(diff) < 0.005 }) }
  const partners = accounts.filter(a => a.member !== 'GZ28BR')
  const sum = (f: (a: CcAccount) => number) => partners.reduce((s, a) => s + f(a), 0)
  const lt = ledgerTotals(d), up2 = unpaidTotals(d)
  tie('Partner pay payable (REMUNERACAO) × unpaid staff pay of partners', sum(a => a.totals.REMUNERACAO.net), up2.partnerPay)
  if (lt) {
    tie('Related-party loans (EMPRESTIMO) × financing with partner_code', sum(a => a.totals.EMPRESTIMO.net), lt.loanRelated)
    tie('Capital (CAPITAL) × capital_events', sum(a => a.totals.CAPITAL.net), lt.contributions - lt.capDraws)
  }
  // Conta-corrente US dos sócios × o que o DFC lança em PARTNER_CC / RELATED_PARTY (o mesmo dinheiro, lido pela régua do caixa).
  const dfc = buildCashEvents(d).filter(e => e.line === 'PARTNER_CC' || e.line === 'RELATED_PARTY').reduce((s, e) => s + e.amount, 0)
  const ccUs = partners.reduce((s, a) => s + a.moves.filter(m => m.nature === 'CONTA_CORRENTE' && m.origin.app === 'US').reduce((x, m) => x + (m.side === 'CREDIT' ? m.usd : m.side === 'DEBIT' ? -m.usd : 0), 0), 0)
  tie('Partner current accounts — US-app lines only (BR-app lines are outside the DFC) × DFC PARTNER_CC + RELATED_PARTY', ccUs, dfc)
  const gz = accounts.find(a => a.member === 'GZ28BR')
  if (gz && ledger) tie('GZ28BR account × BR↔US ledger (−brOwesUs)', gz.balance, -ledger.brOwesUs)
  for (const t of ties) if (!t.ok) global.push({ level: 'RED', rule: 'AMARRACAO_BALANCO', label: `${t.line}: engine ${t.engine} × statements ${t.balance} (diff ${t.diff})` })

  // ── o selo ──
  // Só os RED globais que tornam TODA conta incerta derrubam os 5 selos; o resto (LIVRO_DESCONHECIDO sem membro) fica na lista global.
  const SEAL_RULES = new Set(['LEDGER_FALHOU', 'AMARRACAO_BALANCO', 'CAPITAL_SEM_CODIGO', 'LEITURA_BR_FALHOU'])
  const globalRed = global.some(h => h.level === 'RED' && SEAL_RULES.has(h.rule))
  for (const a of accounts) {
    if (a.error) a.guardian.unshift({ level: 'RED', rule: 'LEITURA_FALHOU', label: a.error })
    a.seal = globalRed || a.guardian.some(h => h.level === 'RED') ? 'NOT_TRUSTED' : 'TRUSTED'
  }
  return { global, ties }
}
