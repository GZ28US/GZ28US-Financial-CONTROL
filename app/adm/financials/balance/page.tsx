'use client'

// BALANÇO PATRIMONIAL — a foto de hoje, com o que o banco de dados já sabe derivar.
//
// CAR DESTINY dirige os veículos ao vivo: OWN = frota de marketing (ativo), TOOL = veículo de serviço (imobilizado); todo o custo
// dessas invoices sai do WIP e vira frota. Carro de cliente (USA/EXPORT/CLIENT) nunca é ativo nosso, mesmo titulado no nome da LLC.
//
// 19/12/2026 — AS 5 CONTAS-CORRENTES (auditoria; Márcio: «pagamento de sócio nunca vira capital sozinho»; a C2B é PARTE RELACIONADA):
//   · cada membro × natureza vira UMA linha, lida do motor único (/api/conta-corrente — lib/contaCorrente.server.ts):
//     «Current account – <membro>» (ativo se o membro deve; passivo se a empresa deve), «Related party – C2B Agency LLC»,
//     «Related-party loans – <membro>», «Partner pay payable – <membro>», «Due to/from GZ28BR» e «Due to/from GZ28LEGACY» separados.
//   · «Capital» SÓ de capital_events. «Loans & financing» só terceiros (financing sem partner_code). A folha vencida do sócio sai de
//     «Accounts payable» (unpaidTotals.partnerPay) — nada é somado duas vezes.
//   · Depósito de garantia (Space ORL, 26.000) → «Deposits»; obra da Ovation → «Leasehold improvements». Os dois saem de «Equipment».
//     O valor da obra é o que foi PAGO: 203.355,99 (18 pagamentos de 2025, C2B) + 4.456,00 (nº 19, A/C, pago pela LLC em 31/03/2026).
//     O 157.450,78 antigo era o valor de CONTRATO da planilha de 16/10/2025, não a soma dos pagamentos.
// 21/12/2026 — AMORTIZAÇÃO DA BENFEITORIA (prontidão do valuation): linear, por dia, da entrada em serviço (Certificate of Occupancy,
//   04/03/2026) até o fim do lease (28/02/2030, sem renovação; a obra fica para o locador). A tela mostra bruto, amortização acumulada
//   e líquido; só o líquido entra no ativo — o patrimônio (residual) desce junto. Régua única: lib/finCore.ts leaseholdAmortization.
//   · Motor fora do ar → as linhas mostram «?», ficam FORA dos totais e o selo fica vermelho (NOT TRUSTED). Nunca um número velho.
// 21/12/2026 — ADIANTAMENTO DE CLIENTE (prontidão do valuation): invoice de cliente ainda ABERTA (etapa ≠ DONE/LOST) não entregou o
//   trabalho — tudo o que ela já recebeu (incomes com paid_at) é PASSIVO, «Customer advances (open invoices)», e não patrimônio.
//   O par no ativo já existe: «Work in progress (WIP)», ao custo, sobre as mesmas invoices. A linha antiga «Customer advances»
//   (recebido > faturado) fica só para as concluídas — nas abertas o excesso já está dentro do recebido (nada somado duas vezes).
// 24/12/2026 — A RECEBER E A PAGAR (FIN 0.22.11; Márcio: «o importante é computar o que ainda temos a receber e pagar, pois já são
//   dinheiros nossos e contas nossas»): bloco «Contracted, still to receive / still to pay», com a coluna do que JÁ está no Balanço
//   separada da do que está FORA dele (contratadas abertas e compras planejadas). Informativo: não entra em ativo, passivo nem
//   patrimônio. Régua única: lib/finCore.ts openContracts.
// UI e PDF em inglês (app US); comentários em português.
import { useEffect, useMemo, useState } from 'react'
import Header from '@/components/Header'
import FinBadge from '@/components/FinBadge'
import { BASE_PATH } from '@/lib/utils'
import { loadFinancials, loadContasCorrentes, invoiceTotals, rideScope, ledgerTotals, qtyLine, stockLine, soldStockIds, expLine, unpaidTotals, isCarLine, isCommittedExpense, fleetDepreciation, leaseholdAmortization, LEASEHOLD_ASSET_IDS, DEPOSIT_ASSET_IDS, CAP_FLOOR, openContracts, isHouseCar, FinData, ContractRow } from '@/lib/financials'
import { isIntercompanyHistory } from '@/lib/intercompanyHistory'
import { downloadStatementPdf } from '@/lib/statementPdf'
import { stageOf } from '@/lib/invoiceStage'
import type { CcPayload } from '@/lib/contaCorrente'

const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US')
const usd2 = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
// data de calendário YYYY-MM-DD → MM/DD/YYYY (app US), sem passar por Date (nada de fuso no meio)
const mdy = (s: string) => `${s.slice(5, 7)}/${s.slice(8, 10)}/${s.slice(0, 4)}`

// A caução da locação do galpão (Space ORL), paga pela C2B — por id: a tabela assets não tem natureza para depósito
// nem benfeitoria (CHECK category = FLEET/MACHINERY/ELECTRONICS/GOODS). TODO: campo de natureza do ativo + tabela de contrato de locação.
// As linhas da obra (LEASEHOLD_ASSET_IDS) e o prazo do lease moram em lib/finCore.ts, junto da régua da amortização.
// (DEPOSIT_ASSET_IDS: lib/finCore.ts)
// (LEASEHOLD_ASSET_IDS: lib/finCore.ts)
const MEMBER_NAME: Record<string, string> = { C2B: 'C2B Agency LLC', DEMA: 'Dema', BETO: 'Beto', CHEFE: 'Heraldo (Chefe)' }

type CcSignal = { state: 'loading' } | { state: 'error'; error: string } | { state: 'ok'; data: CcPayload }
type Line = { label: string; value: number | null; side: 'ASSET' | 'LIABILITY'; note: string; href?: string }

// Barra de composição: cada fatia proporcional ao peso na soma, com legenda.
const COMP_COLORS = ['bg-emerald-600', 'bg-sky-600', 'bg-amber-500', 'bg-purple-500', 'bg-rose-500', 'bg-teal-500', 'bg-orange-600', 'bg-indigo-500']
function Composition({ items }: { items: [string, number][] }) {
  const list = items.filter(([, v]) => v > 0)
  const total = list.reduce((s, [, v]) => s + v, 0) || 1
  return (
    <div>
      <div className="flex h-7 rounded-lg overflow-hidden mb-3">
        {list.map(([label, v], i) => (
          <div key={label} title={`${label}: ${usd(v)}`} className={COMP_COLORS[i % COMP_COLORS.length]} style={{ width: `${v / total * 100}%` }} />
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
        {list.map(([label, v], i) => (
          <div key={label} className="flex items-baseline gap-2 text-sm">
            <span className={`inline-block w-3 h-3 rounded-sm shrink-0 ${COMP_COLORS[i % COMP_COLORS.length]}`} />
            <span className="text-gray-400 flex-1 truncate">{label}</span>
            <span className="tabular-nums font-bold">{usd(v)}</span>
            <span className="text-gray-600 text-xs w-10 text-right">{(v / total * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// CONTRACTED, STILL TO RECEIVE / STILL TO PAY — as linhas do resumo (tela e PDF leem a MESMA lista).
type Oc = ReturnType<typeof openContracts>
type OcSum = { label: string; note: string; inBooks: number; notInBooks: number; total: number; bold?: boolean }
const ocSummary = (oc: Oc): OcSum[] => [
  { label: 'Customers', note: 'invoice total − received, invoice by invoice · concluded = Accounts receivable · open = APPROVED / IN PROGRESS', inBooks: oc.receive.inBooks, notInBooks: oc.receive.notInBooks, total: oc.receive.total },
  { label: 'TOTAL TO RECEIVE', note: '', inBooks: oc.receive.inBooks, notInBooks: oc.receive.notInBooks, total: oc.receive.total, bold: true },
  { label: 'Suppliers, on invoices', note: 'already bought or billed = Accounts payable · planned purchases = cost to complete', inBooks: oc.pay.invoices, notInBooks: oc.pay.planned, total: oc.pay.invoices + oc.pay.planned },
  { label: 'Fixed costs due', note: '', inBooks: oc.pay.fixed, notInBooks: 0, total: oc.pay.fixed },
  { label: 'Payroll due', note: '', inBooks: oc.pay.staff, notInBooks: 0, total: oc.pay.staff },
  { label: 'Partner pay due', note: '', inBooks: oc.pay.partnerPay, notInBooks: 0, total: oc.pay.partnerPay },
  { label: 'Other purchases', note: 'goods, supplies and stock', inBooks: oc.pay.purchases, notInBooks: 0, total: oc.pay.purchases },
  { label: 'TOTAL TO PAY', note: '', inBooks: oc.pay.inBooks, notInBooks: oc.pay.planned, total: oc.pay.total, bold: true },
  { label: 'NET (to receive less to pay)', note: '', inBooks: oc.net.inBooks, notInBooks: oc.net.notInBooks, total: oc.net.total, bold: true },
]
const ocMoney = (r: ContractRow) => r.toReceive > 0 || r.lines.length > 0
const ocSort = (a: ContractRow, b: ContractRow) => (b.toReceive + b.incurred + b.planned) - (a.toReceive + a.incurred + a.planned)
const ocName = (r: ContractRow) => `${r.code} ${r.car}`.trim() + (r.billed ? '' : r.stage === 'LOST' ? ' (lost)' : ' (our own car)')
const OC_STAGE: Record<string, string> = { APPROVED: 'APPROVED', IN_PROGRESS: 'IN PROGRESS', DONE: 'CONCLUDED', LOST: 'LOST' }

// Uma linha por invoice; as contas a pagar dela abrem embaixo.
function ContractList({ title, rows }: { title: string; rows: ContractRow[] }) {
  if (!rows.length) return null
  return (
    <details className="border-t border-gray-800">
      <summary className="px-4 py-2.5 cursor-pointer font-bold text-sm text-gray-300 hover:bg-gray-900">{title} · {rows.length} · to receive {usd(rows.reduce((s, r) => s + r.toReceive, 0))} · to pay {usd(rows.reduce((s, r) => s + r.incurred + r.planned, 0))}</summary>
      <div className="overflow-x-auto bg-black/40">
        <table className="min-w-full text-sm">
          <thead><tr className="text-xs text-gray-500">{['INVOICE', 'STAGE', 'TOTAL', 'RECEIVED', 'TO RECEIVE', 'TO PAY'].map((h, i) => <th key={h} className={`px-4 py-2 ${i < 2 ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t border-gray-900 align-top">
                <td className="px-4 py-1.5"><a href={BASE_PATH + r.href} target="_blank" rel="noreferrer" className="text-gray-300 hover:text-white hover:underline">{ocName(r)}</a>
                  {r.lines.length > 0 && <details className="text-xs text-gray-500"><summary className="cursor-pointer hover:text-gray-300">{r.lines.length} to pay</summary>
                    {r.lines.map((l, i) => <div key={i} title={l.item} className="flex justify-between gap-4 max-w-xl py-0.5"><span className="line-clamp-2">{l.planned ? 'PLANNED · ' : 'BOUGHT · '}{l.supplier ? l.supplier + ' · ' : ''}{l.item}</span><span className="tabular-nums whitespace-nowrap">{usd2(l.amount)}</span></div>)}
                  </details>}</td>
                <td className="px-4 py-1.5 text-gray-500 whitespace-nowrap">{OC_STAGE[r.stage] || r.stage}</td>
                <td className="px-4 py-1.5 text-right tabular-nums text-gray-500">{r.billed ? usd2(r.grand) : '—'}</td>
                <td className="px-4 py-1.5 text-right tabular-nums text-gray-500">{r.billed ? usd2(r.received) : '—'}</td>
                <td className="px-4 py-1.5 text-right tabular-nums text-emerald-400">{r.toReceive ? usd2(r.toReceive) : '—'}</td>
                <td className="px-4 py-1.5 text-right tabular-nums text-red-400">{r.incurred + r.planned ? usd2(r.incurred + r.planned) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export default function BalancePage() {
  const [d, setD] = useState<FinData | null>(null)
  const [error, setError] = useState('')
  const [cc, setCc] = useState<CcSignal>({ state: 'loading' })
  useEffect(() => { loadFinancials().then(setD).catch(e => setError(String(e?.message || e))) }, [])
  useEffect(() => {
    let alive = true
    loadContasCorrentes().then(data => { if (alive) setCc({ state: 'ok', data }) }).catch(e => { if (alive) setCc({ state: 'error', error: String(e?.message || e) }) })
    return () => { alive = false }
  }, [])

  const m = useMemo(() => {
    if (!d) return null
    let ar = 0, advances = 0, openAdvances = 0, openAdvN = 0, wip = 0, wipCars = 0, fleetOwn = 0, fleetTool = 0, donorCost = 0, flPayable = 0, historyN = 0
    for (const inv of d.invoices) {
      const t = invoiceTotals(d, inv)
      const scope = rideScope(d, inv)
      // DONOR / PART_OUT: carcaça nossa — o dinheiro que entra dela é venda de peça, nunca adiantamento; não gera A/R.
      const ours = isHouseCar(d, inv)
      if (!ours) {
        // LOST (FIN 0.22.11): o cliente não deve nada (nem imposto), e o que ele já pagou é dinheiro dele.
        const lost = stageOf(inv) === 'LOST'
        const bal = (lost ? 0 : t.grand) - t.received
        const open = stageOf(inv) !== 'DONE' && stageOf(inv) !== 'LOST'
        // Histórico do espelho (006.N / 085.N — lib/intercompanyHistory) não é A/R de cliente: o BR↔US mora na conta GZ28BR.
        if (isIntercompanyHistory(inv)) historyN++
        else {
          // A/R so existe em invoice CONCLUIDA: aberta ainda nao tem receita (DRE reconhece na conclusao) — saldo a faturar nao e ativo.
          if (bal > 0) { if (!open) ar += bal } else if (!open) advances += -bal
          // ABERTA: o recebido inteiro é adiantamento (o trabalho ainda não foi entregue).
          if (open && t.received > 0) { openAdvances += t.received; openAdvN++ }
        }
        // Imposto a recolher nasce com a venda (conclusao). Em invoice aberta o recebido inteiro ja esta em Adiantamentos de clientes.
        if (t.flTax > 0 && !inv.fl_tax_expense_date && !open && !lost) flPayable += t.flTax
      }
      // VENDIDO (rides.sold_at): saiu do Imobilizado — o resultado da venda está no DRE.
      const sold = !!(inv.ride_id && (d.rides.get(inv.ride_id) as any)?.sold_at) && (scope === 'OWN' || scope === 'TOOL')
      // FIN 0.22.6: ativo é o custo INCORRIDO — a compra planejada (t.committed) ainda não existe, nem como WIP nem como frota.
      const incurred = t.cost - t.committed
      if (sold) { /* fora do ativo */ }
      else if (scope === 'OWN') fleetOwn += incurred
      else if (scope === 'TOOL') fleetTool += incurred
      else if (scope === 'PART_OUT') donorCost += incurred
      else if (stageOf(inv) !== 'DONE' && stageOf(inv) !== 'LOST' && !(inv.ride_id && d.rides.get(inv.ride_id)?.exported)) {
        wip += incurred
        const nick = (inv.ride_id && d.rides.get(inv.ride_id)?.project_name) || null
        wipCars += d.invExpenses.filter((e: any) => e.invoice_id === inv.id && !isCommittedExpense(d, e) && isCarLine(e.item, expLine(e), nick)).reduce((s: number, e: any) => s + expLine(e), 0)
      }
    }
    const fdep = fleetDepreciation(d)
    const depOwn = (fdep?.own || 0) - (fdep?.soldOwn || 0), depTool = (fdep?.tool || 0) - (fdep?.soldTool || 0)
    fleetOwn = Math.max(0, fleetOwn - depOwn)
    fleetTool = Math.max(0, fleetTool - depTool)

    // FIN 0.22.9: item com venda (perna INCOME em inventory_sales) saiu da prateleira — fora do estoque mesmo com quantidade > 0
    // (o SELL não mexe na quantidade). A venda está no DRE e no DFC (lib/finCore stockSales).
    const soldStock = soldStockIds(d)
    const stockPurch = d.inventory.filter(s => s.source_type === 'PURCHASED' && !soldStock.has(String(s.id))).reduce((s, r) => s + stockLine(r), 0)
    const stockDon = d.inventory.filter(s => s.source_type === 'DONATED' && !soldStock.has(String(s.id))).reduce((s, r) => s + stockLine(r), 0)
    const deposits = d.goods.filter(g => DEPOSIT_ASSET_IDS.has(g.id)).reduce((s, g) => s + qtyLine(g), 0)
    // Benfeitoria: bruto − amortização acumulada até hoje (Orlando). Só o LÍQUIDO entra no ativo.
    const lh = leaseholdAmortization(d)
    const leasehold = lh.net
    const equip = d.goods.filter(g => !DEPOSIT_ASSET_IDS.has(g.id) && !LEASEHOLD_ASSET_IDS.has(g.id) && qtyLine(g) >= CAP_FLOOR).reduce((s, g) => s + qtyLine(g), 0)
      + d.goodExpenses.filter(g => (parseFloat(g.amount) || 0) >= CAP_FLOOR).reduce((s, g) => s + (parseFloat(g.amount) || 0), 0)
    const unpaid = unpaidTotals(d)
    const lt = ledgerTotals(d)
    const cash = lt ? lt.cashTotal : 0
    const thirdLoans = lt ? lt.loanThirdParty : 0

    // ── as linhas das 5 contas-correntes (cada membro × natureza), do motor ──
    const ccLines: Line[] = []
    const ok = cc.state === 'ok'
    const accs = ok ? cc.data.accounts : []
    const seal = !ok ? 'NOT_TRUSTED' : cc.data.global.some(h => h.level === 'RED') || accs.some(a => a.seal !== 'TRUSTED') ? 'NOT_TRUSTED' : 'TRUSTED'
    const signed = (label: string, v: number | null, note: string, href: string) => ccLines.push({ label, value: v == null ? null : Math.abs(v), side: v != null && v < 0 ? 'ASSET' : 'LIABILITY', note, href })
    // GZ28BR: os dois livros separados (positivo = a GZ28US deve ao Brasil)
    const gz = accs.find(a => a.member === 'GZ28BR')
    for (const b of ['GZ28BR', 'GZ28LEGACY']) {
      const t = gz && !gz.error ? gz.byBook?.[b] : null
      const v = ok && gz && !gz.error ? (t ? t.balance : 0) : null
      ccLines.push({ label: v != null && v < 0 ? `Due from ${b}` : `Due to ${b}`, value: v == null ? null : Math.abs(v), side: v != null && v < 0 ? 'ASSET' : 'LIABILITY', note: `BR↔US flow, book ${b} — same number as GZ-FLOW`, href: '/staff/book/GZ28BR' })
    }
    for (const code of ['C2B', 'DEMA', 'BETO', 'CHEFE']) {
      const a = accs.find(x => x.member === code)
      const bad = !ok || !a || !!a.error
      const name = MEMBER_NAME[code]
      const cur = bad ? null : a!.totals.CONTA_CORRENTE.net
      const href = `/staff/book/${code}`
      if (bad || Math.abs(cur!) >= 0.005) signed(code === 'C2B' ? 'Related party – C2B Agency LLC' : `Current account – ${name}`, cur, code === 'C2B' ? 'what C2B paid for GZ28US (deposit, Ovation build-out, rents) — GZ28US debt to a related party, never capital' : (cur ?? 0) < 0 ? `${name} owes GZ28US` : `GZ28US owes ${name}`, href)
      const loan = bad ? null : a!.totals.EMPRESTIMO.net
      if (bad || Math.abs(loan!) >= 0.005) signed(`Related-party loans – ${name}`, loan, 'financing with partner_code — principal received − repaid', href)
      const pay = bad ? null : a!.totals.REMUNERACAO.net
      if (bad || Math.abs(pay!) >= 0.005) signed(`Partner pay payable – ${name}`, pay, 'partner pay due and not paid (moved out of Accounts payable)', href)
    }
    const ccAssets = ccLines.filter(l => l.side === 'ASSET' && l.value != null).reduce((s, l) => s + (l.value as number), 0)
    const ccLiab = ccLines.filter(l => l.side === 'LIABILITY' && l.value != null).reduce((s, l) => s + (l.value as number), 0)
    const capital = lt ? lt.contributions - lt.capDraws : null

    const totalAssets = cash + ar + wip + stockPurch + stockDon + equip + deposits + leasehold + fleetTool + fleetOwn + donorCost + ccAssets
    const totalLiab = unpaid.total + advances + openAdvances + flPayable + Math.max(thirdLoans, 0) + ccLiab
    // Residual = ativo − passivo − capital. É o resultado acumulado MAIS o que ainda não foi lançado.
    const residual = lt && ok ? totalAssets - totalLiab - (capital || 0) : null
    return { ar, advances, openAdvances, openAdvN, wip, wipCars, fleetOwn, fleetTool, depOwn, depTool, donorCost, flPayable, historyN, stockPurch, stockDon, equip, deposits, leasehold, lh, unpaid, lt, thirdLoans, ccLines, seal, capital, totalAssets, totalLiab, residual }
  }, [d, cc])

  // A RECEBER / A PAGAR (lib/finCore openContracts): informativo, nunca somado ao Balanço. O que o bloco diz que JÁ está no Balanço
  // é conferido contra as linhas do Balanço; não batendo, o selo do bloco fica vermelho.
  const oc = useMemo(() => (d ? openContracts(d) : null), [d])
  useEffect(() => { if (oc && window.location.hash === '#to-receive-to-pay') document.getElementById('to-receive-to-pay')?.scrollIntoView() }, [oc])
  const ocTies = !!m && !!oc && ([
    [oc.receive.inBooks, m.ar], [oc.over.inBooks, m.advances],
    [oc.pay.inBooks + oc.outside.incurred, m.unpaid.total + m.unpaid.partnerPay], [oc.pay.planned + oc.outside.planned, m.unpaid.committed],
  ] as [number, number][]).every(([a, b]) => Math.abs(a - b) < 0.02)
  const ocOutNote = !m || !oc ? '' : `Not counted here: FL sales tax payable ${usd(m.flPayable)}, current accounts and loans with partners and GZ28BR, customer advances (owed in work, not in cash) and bills scheduled for future dates ${usd(oc.scheduled)}.`
    + (oc.outside.incurred || oc.outside.planned ? ` Unpaid lines on lost or mirror-history invoices, left out: ${usd2(oc.outside.incurred + oc.outside.planned)}.` : '')

  const ccNote = cc.state === 'ok' ? `current accounts from the single engine (/api/conta-corrente) · generated ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'short', timeStyle: 'short' }).format(new Date(cc.data.generatedAt))} ET`
    : cc.state === 'loading' ? 'reading the current accounts…'
    : `current-account engine unavailable — lines shown as «?» and left OUT of the totals (${cc.error.slice(0, 120)})`

  async function downloadPdf() {
    if (!m || !oc) return
    const na = 'no record'
    const fmt = (v: number | null) => (v === null ? '?' : usd(v))
    await downloadStatementPdf({
      filename: 'GZ28US_Balance_Sheet.pdf',
      title: 'Balance Sheet',
      subtitle: `Position today · derived live from the Control App · current accounts ${m.seal === 'TRUSTED' ? 'TRUSTED' : 'NOT TRUSTED'}`,
      kpis: [
        ['Total assets', usd(m.totalAssets)],
        ['Known liabilities', usd(m.totalLiab)],
        ['Capital (capital_events)', m.capital === null ? '?' : usd(m.capital)],
        ['Own fleet', usd(m.fleetOwn + m.fleetTool)],
      ],
      tables: [
        {
          title: 'ASSETS', head: ['', 'TODAY'], rows: [
            { cells: ['Cash and equivalents', m.lt ? usd(m.lt.cashTotal) : `? (${na})`] },
            { cells: ['Accounts receivable', usd(m.ar)] },
            ...m.ccLines.filter(l => l.side === 'ASSET').map(l => ({ cells: [l.label, fmt(l.value)] })),
            { cells: ['Work in progress (WIP)', usd(m.wip)] },
            { cells: ['Parts inventory', usd(m.stockPurch)] },
            { cells: ['Donated inventory', usd(m.stockDon)] },
            { cells: ['Deposits', usd(m.deposits)] },
            { cells: ['Leasehold improvements — cost', usd(m.lh.gross)] },
            { cells: ['  less accumulated amortization', usd(-m.lh.accum)] },
            { cells: ['Leasehold improvements — net', usd(m.leasehold)] },
            { cells: ['Equipment', usd(m.equip)] },
            { cells: ['Service vehicles (TOOL)', usd(m.fleetTool)] },
            { cells: ['Marketing & development fleet (OWN)', usd(m.fleetOwn)] },
            { cells: ['Part-out cars', usd(m.donorCost)] },
            { cells: ['TOTAL ASSETS', usd(m.totalAssets)], bold: true },
          ],
        },
        {
          title: 'LIABILITIES', head: ['', 'TODAY'], rows: [
            { cells: ['Accounts payable', usd(m.unpaid.total)] },
            { cells: ['Customer advances (open invoices)', usd(m.openAdvances)] },
            { cells: ['Customer advances (received > billed, concluded)', usd(m.advances)] },
            { cells: ['FL sales tax payable', usd(m.flPayable)] },
            ...m.ccLines.filter(l => l.side === 'LIABILITY').map(l => ({ cells: [l.label, fmt(l.value)] })),
            { cells: ['Loans & financing (third parties)', m.lt ? usd(m.thirdLoans) : `? (${na})`] },
            { cells: ['TOTAL LIABILITIES (known)', usd(m.totalLiab)], bold: true },
          ],
        },
        {
          title: 'EQUITY', head: ['', 'TODAY'], rows: [
            { cells: ['Capital (capital_events only)', m.capital === null ? `? (${na})` : usd(m.capital)] },
            { cells: ['Retained earnings + not yet booked (residual)', m.residual === null ? 'waiting for ledgers / engine' : usd(m.residual)] },
          ],
        },
        {
          title: 'CONTRACTED, STILL TO RECEIVE / STILL TO PAY (memo, not added to the statement above)',
          head: ['', 'ALREADY IN THE BALANCE SHEET', 'NOT IN THE BALANCE SHEET', 'TOTAL'],
          rows: ocSummary(oc).map(r => ({ cells: [r.label, usd(r.inBooks), usd(r.notInBooks), usd(r.total)], bold: r.bold })),
        },
        {
          title: 'BY INVOICE', head: ['INVOICE', 'STAGE', 'TOTAL', 'RECEIVED', 'TO RECEIVE', 'TO PAY'],
          rows: [...oc.rows.filter(r => r.open && ocMoney(r)).sort(ocSort), ...oc.rows.filter(r => !r.open && ocMoney(r)).sort(ocSort)]
            .map(r => ({ cells: [ocName(r), OC_STAGE[r.stage] || r.stage, r.billed ? usd2(r.grand) : '—', r.billed ? usd2(r.received) : '—', r.toReceive ? usd2(r.toReceive) : '—', r.incurred + r.planned ? usd2(r.incurred + r.planned) : '—'] })),
        },
        ...(oc.over.total ? [{
          title: 'PAID ABOVE THE INVOICE TOTAL (listed apart, not netted)', head: ['INVOICE', 'STAGE', 'TOTAL', 'RECEIVED', 'ABOVE'],
          rows: oc.rows.filter(r => r.over > 0).sort((a, b) => b.over - a.over).map(r => ({ cells: [ocName(r), OC_STAGE[r.stage] || r.stage, usd2(r.grand), usd2(r.received), usd2(r.over)] })),
        }] : []),
      ],
      notes: [
        'Partner payments never become capital by themselves: what a member paid or lent is a current account or a loan, one line per member and nature.',
        'C2B Agency LLC is a related party, not an LLC member: everything it paid and lent is GZ28US debt to C2B.',
        'Customer cars (USA/EXPORT/CLIENT) are never LLC assets, even titled in our name; OWN/TOOL are ours and capitalize.',
        `Leasehold improvements: warehouse build-out at cost, amortized straight-line by day from the in-service date (Certificate of Occupancy, ${mdy(m.lh.inService)}) to the end of the lease (${mdy(m.lh.leaseEnd)}; no renewal option, improvements revert to the landlord). About ${usd(m.lh.monthly)} per month; position as of ${mdy(m.lh.asOf)}.`,
        'Customer advances (open invoices): everything already received on customer invoices not yet concluded (stage other than DONE/LOST) is a liability until the job is concluded; its counterpart in assets is Work in progress, at cost.',
        `Accounts payable: purchases made or billed and not yet paid. Planned purchases on open jobs (no date, order, tracking, delivery or document) are a commitment, not a liability and not WIP — cost to complete ${usd(m.unpaid.committed)}, outside the totals.`,
        `Contracted, still to receive / still to pay: a memo, never added to assets, liabilities or equity. ${ocTies ? 'Its first column ties to the balance sheet lines.' : 'WARNING: its first column does NOT tie to the balance sheet lines.'} ${ocOutNote}`,
        ccNote + '.',
      ],
    })
  }

  if (error) return <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-xl text-red-400">{error}</p></main>
  if (!d || !m || !oc) return <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-xl text-gray-400">Loading…</p></main>

  const Chip = ({ kind, label }: { kind: 'ok' | 'gap' | 'dec'; label: string }) => (
    <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${kind === 'ok' ? 'bg-emerald-950 text-emerald-400' : kind === 'gap' ? 'bg-red-950 text-red-400' : 'bg-amber-950 text-amber-300'}`}>{label}</span>
  )
  const Row = ({ label, value, chip, note, total, href, muted }: { label: string; value: number | null; chip?: React.ReactNode; note?: string; total?: boolean; href?: string; muted?: boolean }) => (
    <div className={`px-4 py-2.5 flex justify-between items-baseline gap-3 border-t border-gray-800 ${total ? 'bg-gray-900 font-bold' : ''}`}>
      <span className={`flex items-baseline gap-2 flex-wrap ${total ? '' : 'text-gray-300'}`}>{href ? <a href={BASE_PATH + href} className="hover:underline">{label}</a> : label}{chip}
        {note && <span className="block w-full text-xs text-gray-600">{note}</span>}</span>
      <span className={`tabular-nums whitespace-nowrap ${value === null ? 'text-red-400' : muted ? 'text-gray-500' : ''} ${total ? 'text-lg' : ''}`}>{value === null ? '?' : usd(value)}</span>
    </div>
  )
  const ccChip = <Chip kind={m.seal === 'TRUSTED' ? 'ok' : 'gap'} label={cc.state === 'loading' ? 'READING' : m.seal === 'TRUSTED' ? 'TRUSTED' : 'NOT TRUSTED'} />

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <div className="flex items-baseline gap-4 flex-wrap mb-1">
        <h1 className="text-4xl font-bold">BALANCE SHEET</h1>
        <FinBadge />
        <a href={`${BASE_PATH}/adm/financials`} className="text-gray-400 hover:text-white font-bold">← FINANCIAL HUB</a>
      </div>
      <p className="text-gray-400 mb-5 max-w-3xl">Position today, derived live. CAR DESTINY separates what is ours from what is only in our name.</p>

      <div className="flex gap-3 mb-6 items-center flex-wrap"><button onClick={downloadPdf} className="px-4 py-2 rounded-xl font-bold bg-emerald-700 hover:bg-emerald-600 border border-emerald-500">⬇ DOWNLOAD PDF</button>
        <a href={`${BASE_PATH}/staff/book`} className="px-4 py-2 rounded-xl font-bold bg-yellow-600 hover:bg-yellow-500 text-black">CURRENT ACCOUNTS</a>
        <a href="#to-receive-to-pay" className="px-4 py-2 rounded-xl font-bold bg-sky-800 hover:bg-sky-700">STILL TO RECEIVE {usd(oc.receive.total)} · STILL TO PAY {usd(oc.pay.total)} · NET {usd(oc.net.total)} ↓</a>
        <span className={`px-4 py-1 rounded-full font-bold ${m.seal === 'TRUSTED' ? 'bg-emerald-800' : 'bg-red-700'}`}>{cc.state === 'loading' ? 'READING…' : m.seal === 'TRUSTED' ? 'TRUSTED' : 'NOT TRUSTED'}</span></div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mb-6">
        {([['TOTAL ASSETS', m.totalAssets, 'text-gray-200'], ['KNOWN LIABILITIES', m.totalLiab, 'text-red-400'], ['CAPITAL', m.capital, 'text-sky-300'], ['OWN FLEET (OWN+TOOL)', m.fleetOwn + m.fleetTool, 'text-amber-300']] as [string, number | null, string][]).map(([label, v, cls]) => (
          <div key={label} className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-1">{label}</p>
            <p className={`text-2xl font-bold tabular-nums ${cls}`}>{v === null ? '?' : usd(v)}</p>
          </div>
        ))}
      </div>

      {cc.state === 'error' && (
        <div className="bg-red-950/50 border border-red-900 rounded-2xl p-4 mb-6 text-sm text-red-200 max-w-2xl"><p className="font-bold">CURRENT ACCOUNTS NOT TRUSTED</p><p>{ccNote}</p></div>
      )}
      {!m.lt && (
        <div className="bg-red-950/50 border border-red-900 rounded-2xl p-4 mb-6 text-sm text-red-200 max-w-2xl">
          <p className="font-bold">THIS BALANCE SHEET DOES NOT CLOSE YET — on purpose.</p>
          <p>Cash, capital and loans have no record. Run MIGRATION_financial_ledgers.sql and post the ledgers in LEDGERS.</p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 max-w-6xl mb-8 items-start">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
          <p className="text-sm font-bold text-gray-400 mb-4">WHAT THE ASSETS ARE MADE OF</p>
          <Composition items={[
            ['Cash', m.lt ? m.lt.cashTotal : 0], ['Accounts receivable', m.ar], ['WIP — shop', m.wip - m.wipCars], ['WIP — export cars', m.wipCars],
            ...m.ccLines.filter(l => l.side === 'ASSET').map(l => [l.label, l.value ?? 0] as [string, number]),
            ['Marketing & development fleet (OWN)', m.fleetOwn], ['Inventory (purchased + donated)', m.stockPurch + m.stockDon], ['Equipment', m.equip],
            ['Deposits', m.deposits], ['Leasehold improvements', m.leasehold], ['Service vehicles (TOOL)', m.fleetTool], ['Part-out cars', m.donorCost],
          ]} />
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
          <p className="text-sm font-bold text-gray-400 mb-4">WHAT THE KNOWN LIABILITIES ARE MADE OF</p>
          <Composition items={[
            ['Accounts payable', m.unpaid.total], ['Customer advances (open invoices)', m.openAdvances], ['Customer advances', m.advances], ['FL sales tax payable', m.flPayable], ['Loans & financing (third parties)', m.thirdLoans],
            ...m.ccLines.filter(l => l.side === 'LIABILITY').map(l => [l.label, l.value ?? 0] as [string, number]),
          ]} />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 max-w-6xl items-start">
        <div className="border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-gray-900 font-bold text-lg">ASSETS</div>
          {m.lt
            ? <Row label="Cash and equivalents" value={m.lt.cashTotal} chip={<Chip kind="ok" label="LEDGERS" />}
                note={m.lt.cashAccounts.length ? m.lt.cashAccounts.map(a => `${a.account}: ${usd(a.balance)} on ${a.date}`).join(' · ') : 'no balance posted yet — LEDGERS → CASH BALANCES'} />
            : <Row label="Cash and equivalents" value={null} chip={<Chip kind="gap" label="G5" />} note="run MIGRATION_financial_ledgers.sql and post balances in LEDGERS" />}
          <Row label="Accounts receivable" value={m.ar} chip={<Chip kind="ok" label="LIVE" />} note={`billed − received on CONCLUDED invoices only (an open invoice has no revenue yet, so nothing is receivable until CONCLUSION DATE) — the ${m.historyN} mirror-history invoices (006.N) stay out: BR↔US lives in Due to/from`} />
          {m.ccLines.filter(l => l.side === 'ASSET').map(l => <Row key={l.label} label={l.label} value={l.value} chip={ccChip} note={l.note} href={l.href} />)}
          <Row label="Work in progress (WIP)" value={m.wip} chip={<Chip kind="dec" label="D2/D3" />} note="cost INCURRED on open customer jobs — planned purchases are out (memo below) · EXPORTED cars already left" />
          <Row label="Parts inventory" value={m.stockPurch} chip={<Chip kind="ok" label="LIVE" />} />
          <Row label="Donated inventory" value={m.stockDon} chip={<Chip kind="dec" label="D6" />} note="value credited to the donor job" />
          <Row label="Deposits" value={m.deposits} chip={<Chip kind="ok" label="LIVE" />} note="security deposit — Space ORL lease (paid by C2B, owed to C2B)" />
          <Row label="Leasehold improvements — cost" value={m.lh.gross} chip={<Chip kind="ok" label="LIVE" />} note={`Ovation build-out, what was paid: ${m.lh.lines.map(l => usd(l.gross)).join(' + ')} (2025 payments by C2B; the last one, A/C, by the LLC on 03/31/2026) — not added to the total, the net line below is`} muted />
          <Row label="less accumulated amortization" value={-m.lh.accum} chip={<Chip kind="ok" label="STRAIGHT-LINE" />} note={`by day, from the Certificate of Occupancy (${mdy(m.lh.inService)}) to the end of the lease (${mdy(m.lh.leaseEnd)}, no renewal, improvements revert to the landlord) · about ${usd(m.lh.monthly)} per month · as of ${mdy(m.lh.asOf)}`} muted />
          <Row label="Leasehold improvements — net" value={m.leasehold} chip={<Chip kind="ok" label="LIVE" />} note="cost − accumulated amortization; this is the number inside TOTAL ASSETS" />
          <Row label="Equipment" value={m.equip} chip={<Chip kind="dec" label="D8" />} note={`GOODS ≥ $${CAP_FLOOR.toLocaleString()}, without deposit and leasehold · no depreciation yet (G4)`} />
          <Row label="Service vehicles (TOOL)" value={m.fleetTool} chip={<Chip kind="ok" label="TOOL" />} note={m.depTool > 0 ? `net of depreciation ${usd(m.depTool)}` : 'all invested in TOOL rides'} />
          <Row label="Marketing & development fleet (OWN)" value={m.fleetOwn} chip={<Chip kind="ok" label="OWN" />} note={m.depOwn > 0 ? `net of depreciation ${usd(m.depOwn)}` : 'all invested in OWN rides'} />
          <Row label="Part-out cars" value={m.donorCost} chip={<Chip kind="ok" label="PART_OUT" />} />
          <Row label="TOTAL ASSETS" value={m.totalAssets} total />
        </div>

        <div className="space-y-8">
          <div className="border border-gray-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 bg-gray-900 font-bold text-lg">LIABILITIES</div>
            <Row label="Accounts payable" value={m.unpaid.total} chip={<Chip kind="dec" label="G6" />}
              note={`projects ${usd(m.unpaid.inv)} · fixed ${usd(m.unpaid.fixed)} · payroll ${usd(m.unpaid.staff)} · purchases ${usd(m.unpaid.purchases)} — partner pay is its own line below`} />
            <Row label="Customer advances (open invoices)" value={m.openAdvances} chip={<Chip kind="ok" label="LIVE" />}
              note={`received (paid_at) on the ${m.openAdvN} customer invoices not concluded yet (stage ≠ DONE/LOST) — owed in work until CONCLUSION DATE; the asset side is WIP, at cost`} />
            <Row label="Customer advances" value={m.advances} chip={<Chip kind="dec" label="D9" />} note="received > billed, on concluded invoices" />
            <Row label="FL sales tax payable" value={m.flPayable} chip={<Chip kind="ok" label="LIVE" />} note="billed on concluded invoices, fl_tax_expense_date empty" />
            {m.ccLines.filter(l => l.side === 'LIABILITY').map(l => <Row key={l.label} label={l.label} value={l.value} chip={ccChip} note={l.note} href={l.href} />)}
            {m.lt
              ? <Row label="Loans & financing (third parties)" value={m.thirdLoans} chip={<Chip kind="ok" label="LEDGERS" />} note="financing without partner_code: received − repaid" />
              : <Row label="Loans & financing (third parties)" value={null} chip={<Chip kind="gap" label="G3" />} note="run the migration and post contracts in LEDGERS" />}
            <Row label="TOTAL LIABILITIES (known)" value={m.totalLiab} total />
            <Row label="Memo — cost to complete (planned purchases)" value={m.unpaid.committed} chip={<Chip kind="dec" label="COMMITMENT" />} muted
              note="parts and services still TO BUY on open jobs: no payment, date, order, tracking, delivery or document — not a liability, not WIP, outside the totals" />
          </div>

          <div className="border border-gray-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 bg-gray-900 font-bold text-lg">EQUITY</div>
            <Row label="Capital" value={m.capital} chip={<Chip kind="ok" label="CAPITAL_EVENTS" />} note="contributions − draws in the capital book only; partner payments are never capital by themselves" />
            <Row label="Retained earnings + not yet booked" value={m.residual} chip={<Chip kind="dec" label="RESIDUAL" />} note="assets − liabilities − capital; converges to the real result as the books fill" />
          </div>
        </div>
      </div>

      {/* A RECEBER / A PAGAR (FIN 0.22.11): informativo, fora de ativo, passivo e patrimônio. */}
      <div id="to-receive-to-pay" className="max-w-6xl mt-10 border border-sky-900 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 bg-sky-950/60">
          <p className="font-bold text-lg flex items-baseline gap-2 flex-wrap">CONTRACTED, STILL TO RECEIVE / STILL TO PAY <Chip kind="dec" label="MEMO" /><Chip kind={ocTies ? 'ok' : 'gap'} label={ocTies ? 'TIES TO THE BALANCE' : 'DOES NOT TIE'} /></p>
          <p className="text-xs text-gray-400 mt-1">All the money still to come in and still to go out, open invoices included. Not added to assets, liabilities or equity: the first column is already up there, the second is not.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4">
          {([['TOTAL TO RECEIVE', oc.receive.total, 'text-emerald-400'], ['TOTAL TO PAY', oc.pay.total, 'text-red-400'], ['NET', oc.net.total, oc.net.total < 0 ? 'text-red-400' : 'text-emerald-400']] as [string, number, string][]).map(([label, v, cls]) => (
            <div key={label} className="bg-gray-900 border border-gray-800 rounded-2xl p-4"><p className="text-xs font-bold text-gray-500 mb-1">{label}</p><p className={`text-2xl font-bold tabular-nums ${cls}`}>{usd(v)}</p></div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead><tr className="bg-gray-900 text-xs text-gray-400"><th className="px-4 py-2" />{['ALREADY IN THE BALANCE', 'NOT IN THE BALANCE', 'TOTAL'].map(h => <th key={h} className="px-4 py-2 text-right">{h}</th>)}</tr></thead>
            <tbody>
              {ocSummary(oc).map(r => (
                <tr key={r.label} className={`border-t border-gray-800 ${r.bold ? 'bg-gray-900 font-bold' : 'text-gray-300'}`}>
                  <td className="px-4 py-2">{r.label}{r.note && <span className="block text-xs text-gray-600">{r.note}</span>}</td>
                  {[r.inBooks, r.notInBooks, r.total].map((v, i) => <td key={i} className={`px-4 py-2 text-right tabular-nums ${v < 0 ? 'text-red-400' : ''}`}>{v ? usd(v) : '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ContractList title="OPEN INVOICES (approved / in progress)" rows={oc.rows.filter(r => r.open && ocMoney(r)).sort(ocSort)} />
        <ContractList title="CONCLUDED INVOICES (already in accounts receivable / payable)" rows={oc.rows.filter(r => !r.open && ocMoney(r)).sort(ocSort)} />
        {oc.over.total > 0 && (
          <div className="border-t border-gray-800 px-4 py-3 text-sm">
            <p className="font-bold text-amber-300">PAID ABOVE THE INVOICE TOTAL: {usd2(oc.over.total)} — listed apart, not netted against what others owe</p>
            {oc.rows.filter(r => r.over > 0).sort((a, b) => b.over - a.over).map(r => (
              <p key={r.id} className="text-gray-400"><a href={BASE_PATH + r.href} target="_blank" rel="noreferrer" className="hover:text-white hover:underline">{ocName(r)}</a> · {OC_STAGE[r.stage] || r.stage} · total {usd2(r.grand)} · received {usd2(r.received)} · above {usd2(r.over)}</p>
            ))}
          </div>
        )}
        {oc.unpriced.length > 0 && (
          <p className="border-t border-gray-800 px-4 py-3 text-sm text-amber-300">NO PRICE YET: {oc.unpriced.map(r => `${ocName(r)} (${usd2(r.incurred + r.planned)} to pay)`).join(' · ')} — open invoices with a zero total and purchases still to pay; nothing to receive is counted for them.</p>
        )}
        <p className="border-t border-gray-800 px-4 py-3 text-xs text-gray-500">{ocOutNote}</p>
      </div>
    </main>
  )
}
