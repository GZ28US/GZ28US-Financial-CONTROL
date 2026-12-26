'use client'

// DRE — Demonstração do Resultado, regime de competência: ACUMULADA desde o início ou por período.
// 24/12/2026 (FIN 0.22.11): UMA regra nas duas visões — receita e custo de invoice só entram na CONCLUSÃO (recognitionDate, a
// CONCLUSION DATE). Antes a ACUMULADA era as-booked (somava a invoice aberta) e não batia com a visão por período nem com o Balanço,
// onde o custo da aberta é WIP e o recebido é adiantamento. A margem das contratadas abertas aparece em linha própria, «a realizar»,
// FORA do resultado (lib/finCore openContracts, a mesma régua do bloco «still to receive / still to pay» do Balanço).
import { useEffect, useMemo, useState } from 'react'
import Header from '@/components/Header'
import FinBadge from '@/components/FinBadge'
import { BASE_PATH } from '@/lib/utils'
import { loadFinancials, invoiceTotals, invoiceMeta, recognitionDate, ledgerTotals, qtyLine, expLine, isCarLine, fleetDepreciation, leaseholdAmortization, fleetSales, partOutSales, stockSales, openContracts, isHouseCar, todayNY, CAP_FLOOR, DEPOSIT_ASSET_IDS, bucketTotal, FinData } from '@/lib/financials'
import { isIntercompanyHistory } from '@/lib/intercompanyHistory'
import { downloadStatementPdf } from '@/lib/statementPdf'
import { stageOf } from '@/lib/invoiceStage'

const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US')

// Cascata: cada degrau da receita ao EBITDA como barra horizontal proporcional.
function Waterfall({ steps }: { steps: { label: string; value: number; kind: 'in' | 'out' | 'net' }[] }) {
  const max = Math.max(1, ...steps.map(s => Math.abs(s.value)))
  return (
    <div className="space-y-2.5">
      {steps.map(s => (
        <div key={s.label} className="flex items-center gap-3">
          <span className="w-64 shrink-0 text-sm text-gray-400 text-right">{s.label}</span>
          <div className="flex-1 h-6 bg-gray-950 rounded overflow-hidden">
            <div className={`h-full rounded ${s.kind === 'in' ? 'bg-emerald-600' : s.kind === 'out' ? 'bg-red-700' : s.value < 0 ? 'bg-red-500' : 'bg-emerald-400'}`}
              style={{ width: `${Math.max(Math.abs(s.value) / max * 100, 0.5)}%` }} />
          </div>
          <span className={`w-28 shrink-0 text-sm font-bold tabular-nums ${s.value < 0 || s.kind === 'out' ? 'text-red-400' : 'text-emerald-400'}`}>
            {usd(s.kind === 'out' ? -Math.abs(s.value) : s.value)}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function DrePage() {
  const [d, setD] = useState<FinData | null>(null)
  const [error, setError] = useState('')
  const [scope, setScope] = useState<'OFICINA' | 'COMPLETO'>('OFICINA')   // CARROS × OFICINA (João, 25/ago)
  const [mode, setMode] = useState<'ACUMULADA' | 'ANO' | 'TRI' | 'MES'>('ACUMULADA')   // POR PERÍODO (João, 26/ago)
  const [pYear, setPYear] = useState('2026')
  useEffect(() => { loadFinancials().then(setD).catch(e => setError(String(e?.message || e))) }, [])

  const m = useMemo(() => {
    if (!d) return null
    let parts = 0, services = 0, flTax = 0, discount = 0, cost = 0, fleetCost = 0
    let carRev = 0, carFlTax = 0, carDiscount = 0, carCost = 0
    let nDone = 0, lostCost = 0
    for (const inv of d.invoices) {
      // HISTÓRICO DO ESPELHO (006.N / 085.N — lib/intercompanyHistory, régua única 19/12/2026): nem receita nem custo da GZ28US.
      if (isIntercompanyHistory(inv)) continue
      const t = invoiceTotals(d, inv)
      const ours = isHouseCar(d, inv)
      // RECONHECIMENTO NA CONCLUSÃO (FIN 0.22.11): invoice de cliente sem CONCLUSION DATE não tem receita nem custo aqui — a margem
      // dela é «a realizar» (openContracts, abaixo). A mesma regra das colunas por período.
      if (!ours && !recognitionDate(d, inv)) { if (stageOf(inv) === 'LOST') lostCost += t.cost - t.committed; continue }
      if (!ours) nDone++
      // Carro nosso (OWN/TOOL) não fatura pra ninguém — linha de preço em
      // invoice nossa é display, não receita. O custo dele é somado só para sair do CPV como frota (fleetCost).
      if (!ours) { parts += t.parts; services += t.services; flTax += t.flTax; discount += t.discount }
      cost += t.cost
      // CARROS × OFICINA (João, 25/ago): a linha do carro sai da visão OFICINA —
      // venda (invoice_items) e custo (invoice_expenses) detectados por linha.
      const nick = (inv.ride_id && d.rides.get(inv.ride_id)?.project_name) || null
      if (!ours) {
        const cp = d.invParts.filter((p: any) => p.invoice_id === inv.id && isCarLine(p.description, (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), nick))
          .reduce((s: number, p: any) => s + (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), 0)
        const cft = (t.parts + t.services) > 0 ? t.flTax * (cp / (t.parts + t.services)) : 0   // a parte do carro no imposto pela lei
        carRev += cp; carFlTax += cft
        carDiscount += (cp + cft) * ((parseFloat(inv.global_discount) || 0) / 100)
        carCost += d.invExpenses.filter((e: any) => e.invoice_id === inv.id && isCarLine(e.item, expLine(e), nick))
          .reduce((s: number, e: any) => s + expLine(e), 0)
      }
      if (ours) fleetCost += t.cost                                    // frota da casa: a visão `v` a tira do CPV
    }
    // A REALIZAR: as contratadas abertas de cliente (APPROVED / IN PROGRESS), fora do resultado. Custo = incorrido (WIP) + planejado.
    const openRows = openContracts(d).rows.filter(r => r.open && r.billed)
    const todayYmd = todayNY()   // Orlando, nunca UTC (entre 20h e 24h o dia virava)
    const incurred = (f: any) => !!f.payment_date || !f.expense_date || String(f.expense_date) <= todayYmd
    const brutaTotal = parts + flTax + services
    const liquida = brutaTotal - discount - flTax
    const lucroBruto = liquida - cost
    // Decisão dos sócios (Marcio+Beto, 26/ago): retiradas ao mínimo — o pessoal
    // dos sócios é custo de equipe (sócio também é equipe). TUDO de expenses entra.
    // 19/12/2026: a folha também só conta o INCORRIDO (a régua do OPEX): linha agendada do futuro não é custo de hoje.
    const payroll = d.expenses.filter(e => incurred(e)).reduce((s, e) => s + (parseFloat(e.amount) || 0), 0)
    // FIN 0.13.1: conta AGENDADA do futuro (o gerador cria 6 meses à frente)
    // NÃO é custo incorrido — 67 linhas/$70k inflavam o OPEX acumulado.
    // Passada sem baixa continua contando (competência: a conta venceu).
    const fixedBy: Record<string, number> = {}
    for (const f of d.fixedExpenses) {
      if (!incurred(f)) continue
      // MERCHANDISE (26/ago) é gasto de marketing — soma na mesma linha MKT
      const ct0 = d.fixedSuppliers.get(f.supplier_id)?.cost_type || 'UNCLASSIFIED'
      const ct = ct0 === 'MERCHANDISE' ? 'MARKETING' : ct0
      fixedBy[ct] = (fixedBy[ct] || 0) + (parseFloat(f.amount) || 0)
    }
    // Complemento de APARTMENT/CATS: categoria nova ou nula cai aqui, nunca some.
    // Detox do blob (João, 26/ago): TEAM (comida) é Equipe; o resto (fora
    // apto/gatos) é consumível de OFICINA até o Data Checker reclassificar.
    const teamIn = d.inputs.filter(x => x.category === 'TEAM').reduce((s, x) => s + qtyLine(x), 0)
    const consum = d.inputs.filter(x => x.category !== 'APARTMENT' && x.category !== 'CATS' && x.category !== 'TEAM').reduce((s, x) => s + qtyLine(x), 0)
    const aptCats = d.inputs.filter(x => x.category === 'APARTMENT' || x.category === 'CATS').reduce((s, x) => s + qtyLine(x), 0)
    const smallTools = d.goods.filter(g => !DEPOSIT_ASSET_IDS.has(g.id) && qtyLine(g) < CAP_FLOOR).reduce((s, g) => s + qtyLine(g), 0)
      + d.goodExpenses.filter(g => (parseFloat(g.amount) || 0) < CAP_FLOOR).reduce((s, g) => s + (parseFloat(g.amount) || 0), 0)
    const opex = payroll + (fixedBy.FIXED || 0) + (fixedBy.MARKETING || 0) + (fixedBy.APP || 0)
      + (fixedBy.ASSET || 0) + (fixedBy.BANK || 0) + (fixedBy.VARIABLE || 0) + (fixedBy.STAFF || 0) + (fixedBy.FLEET || 0) + consum + teamIn + aptCats + smallTools + (fixedBy.UNCLASSIFIED || 0)
    // Juros pagos vêm do livro de empréstimos (null até a migration rodar).
    const lt = ledgerTotals(d)
    const juros = lt ? lt.interestPaid : null
    // COMPRAS A ATRIBUIR (AUTO-BOOK fase B): o banco pagou, o dono ainda não foi
    // dito — desconta do lucro bruto (a visão `v` aplica), fora de toda margem por job.
    const bucket = bucketTotal(d)
    // DESPESA SEM DATA NENHUMA: conta no acumulado (é dívida no Balanço), mas não cabe em coluna de período — é a única diferença
    // entre a ACUMULADA e a soma das colunas (além de depreciação e amortização).
    const semData = (...dts: unknown[]) => !dts.some(x => /^\d{4}-\d{2}/.test(String(x || '')))
    const undated = d.expenses.filter(x => semData(x.payment_date, x.expense_date)).reduce((s, x) => s + (parseFloat(x.amount) || 0), 0)
      + d.fixedExpenses.filter(f => semData(f.expense_date, f.payment_date)).reduce((s, f) => s + (parseFloat(f.amount) || 0), 0)
      + d.inputs.filter(x => semData(x.purchase_date, x.payment_date)).reduce((s, x) => s + qtyLine(x), 0)
      + d.goods.filter(g => !DEPOSIT_ASSET_IDS.has(g.id) && qtyLine(g) < CAP_FLOOR && semData(g.purchase_date, g.payment_date)).reduce((s, g) => s + qtyLine(g), 0)
      + d.goodExpenses.filter(g => (parseFloat(g.amount) || 0) < CAP_FLOOR && semData(g.expense_date, g.payment_date)).reduce((s, g) => s + (parseFloat(g.amount) || 0), 0)
      + d.bucket.filter(e => semData(e.payment_date)).reduce((s, e) => s + expLine(e), 0)
    return {
      juros, resultado: (lucroBruto - opex) - (juros || 0),
      parts, services, flTax, discount, brutaTotal, liquida, cost, lucroBruto,
      carRev, carFlTax, carDiscount, carCost,
      payroll, fixedBy, consum, teamIn, aptCats, smallTools, opex, ebitda: lucroBruto - opex,
      margemPct: liquida ? (lucroBruto / liquida * 100).toFixed(1) + '%' : '—',
      fleetCost, nDone, openRows, undated, lostCost,
      bucket,
    }
  }, [d])

  // Visão escolhida: OFICINA tira as linhas de carro dos dois lados; o OPEX é
  // da oficina nas duas visões. COMPLETO = como sempre foi.
  // G4: depreciação viva da frota (null até a migration rodar).
  const dep = useMemo(() => (d ? fleetDepreciation(d) : null), [d])
  // BENFEITORIA DO GALPÃO (21/12/2026): amortização linear acumulada até hoje, do Certificate of Occupancy (04/03/2026) ao fim do
  // lease (28/02/2030). Mesma régua do Balanço (lib/finCore leaseholdAmortization) — o que desce do ativo lá é a despesa daqui.
  const lhAm = useMemo(() => (d ? leaseholdAmortization(d) : null), [d])
  // VENDA DE CARRO DA FROTA (09/12/2026): o que entrou pela venda − o valor de livro. lib/financials fleetSales.
  const sales = useMemo(() => (d ? fleetSales(d) : []), [d])
  const saleGain = sales.reduce((s, x) => s + x.gain, 0)
  // VENDA DE PEÇA DE PART-OUT (19/12/2026 — PO.002 PrisionBreak, GZ28US dona): carcaça nossa não fatura, mas o dinheiro das peças
  // vendidas a terceiros é receita. lib/finCore partOutSales (o custo dessas invoices é o da frota da casa, fora do CPV).
  const partOut = useMemo(() => (d ? partOutSales(d) : { rows: [], total: 0 }), [d])
  // VENDA AVULSA DE PEÇA DO ESTOQUE (FIN 0.22.9 — inventory_sales): venda − tarifa/frete − custo do item comprado. lib/finCore stockSales.
  const stock = useMemo(() => (d ? stockSales(d) : null), [d])
  const stockNet = stock?.total || 0

  const v = useMemo(() => {
    if (!m) return null
    const off = scope === 'OFICINA'
    const parts = m.parts - (off ? m.carRev : 0)
    const flTax = m.flTax - (off ? m.carFlTax : 0)
    const discount = m.discount - (off ? m.carDiscount : 0)
    // Frota própria (OWN/TOOL) FORA do CPV nas duas visões (João fechou a promessa
    // do D2/D3, 25/ago): não é custo de venda — é capitalização; o Balanço já a
    // carrega como Imobilizado. Volta ao resultado só via depreciação (G4).
    const cost = m.cost - m.fleetCost - (off ? m.carCost : 0)
    const brutaTotal = parts + flTax + m.services
    const liquida = brutaTotal - discount - flTax
    const lucroBruto = liquida - cost - m.bucket   // compras a atribuir descontam aqui (ebitda/resultado seguem)
    const ebitda = lucroBruto - m.opex
    const resultado = ebitda - (m.juros || 0) - (dep?.accum || 0) - (lhAm?.accum || 0) + saleGain + partOut.total + stockNet
    // A REALIZAR, na mesma visão (OFICINA tira as linhas de carro dos dois lados). Nunca soma ao resultado.
    const openNet = m.openRows.reduce((s, r) => s + r.net - (off ? r.carNet : 0), 0)
    const openPlanned = m.openRows.reduce((s, r) => s + r.planned, 0)
    const openIncurred = m.openRows.reduce((s, r) => s + r.cost - (off ? r.carCost : 0), 0) - openPlanned
    const openMargin = openNet - openIncurred - openPlanned
    return { openNet, openPlanned, openIncurred, openMargin, parts, flTax, discount, cost, brutaTotal, liquida, lucroBruto, ebitda, resultado, margemPct: liquida ? (lucroBruto / liquida * 100).toFixed(1) + '%' : '—' }
  }, [m, scope, dep, lhAm, saleGain, partOut, stockNet])

  // DRILL (João, 26/ago): o que compõe cada linha, com valor por somador.
  const comp = useMemo((): Record<string, { label: string; amount: number; href?: string }[]> => {
    if (!d || !m) return {}
    type CompRow = { label: string; amount: number; href?: string }
    const off = scope === 'OFICINA'
    const cap = (list: CompRow[], n2 = 30): CompRow[] => {
      const s2 = list.filter(r => Math.abs(r.amount) > 0.004).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
      if (s2.length <= n2) return s2
      const rest = s2.slice(n2)
      return [...s2.slice(0, n2), { label: `… mais ${rest.length} itens`, amount: rest.reduce((s3, r) => s3 + r.amount, 0) }]
    }
    const partsL: CompRow[] = [], svcL: CompRow[] = [], taxL: CompRow[] = [], discL: CompRow[] = [], costL: CompRow[] = []
    for (const inv of d.invoices) {
      if (isHouseCar(d, inv) || isIntercompanyHistory(inv) || !recognitionDate(d, inv)) continue   // só as concluídas, como na linha
      const t = invoiceTotals(d, inv)
      const mm = invoiceMeta(d, inv.id)
      const nick = (inv.ride_id && d.rides.get(inv.ride_id)?.project_name) || null
      const lbl = `${mm.code} ${mm.car || ''}`.trim()
      const carP = off ? d.invParts.filter((p: any) => p.invoice_id === inv.id && isCarLine(p.description, (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), nick)).reduce((s3: number, p: any) => s3 + (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), 0) : 0
      const carC = off ? d.invExpenses.filter((e: any) => e.invoice_id === inv.id && isCarLine(e.item, expLine(e), nick)).reduce((s3: number, e: any) => s3 + expLine(e), 0) : 0
      const cft = (t.parts + t.services) > 0 ? t.flTax * (carP / (t.parts + t.services)) : 0
      partsL.push({ label: lbl, amount: t.parts - carP, href: mm.href })
      svcL.push({ label: lbl, amount: t.services, href: mm.href })
      taxL.push({ label: lbl, amount: t.flTax - cft, href: mm.href })
      discL.push({ label: lbl, amount: t.discount - (carP + cft) * ((parseFloat(inv.global_discount) || 0) / 100), href: mm.href })
      costL.push({ label: lbl, amount: t.cost - carC, href: mm.href })
    }
    const bySupplier = (ct: string): CompRow[] => {
      const acc = new Map<string, number>()
      for (const f of d.fixedExpenses) {
        if (!(f.payment_date || !f.expense_date || String(f.expense_date) <= todayNY())) continue
        const sup = d.fixedSuppliers.get(f.supplier_id)
        const sct0 = sup?.cost_type || 'UNCLASSIFIED'
        if ((sct0 === 'MERCHANDISE' ? 'MARKETING' : sct0) !== ct) continue
        const k2 = sup?.company || sup?.description || '(sem fornecedor)'
        acc.set(k2, (acc.get(k2) || 0) + (parseFloat(f.amount) || 0))
      }
      return [...acc.entries()].map(([label, amount]) => ({ label, amount }))
    }
    const consumAcc = new Map<string, number>()
    for (const x of d.inputs) { if (x.category === 'APARTMENT' || x.category === 'CATS' || x.category === 'TEAM') continue; const k2 = x.category || 'SEM CATEGORIA'; consumAcc.set(k2, (consumAcc.get(k2) || 0) + qtyLine(x)) }
    return {
      arealizar: cap(m.openRows.map(r => ({ label: `${r.code} ${r.car} · ${r.stage === 'APPROVED' ? 'contratada' : 'em andamento'} · contratado ${usd(r.net - (off ? r.carNet : 0))} − custo ${usd(r.cost - (off ? r.carCost : 0))}${r.planned ? ` (planejado ${usd(r.planned)})` : ''}`, amount: r.net - (off ? r.carNet : 0) - (r.cost - (off ? r.carCost : 0)), href: r.href })), 60),
      parts: cap(partsL), services: cap(svcL), fltax: cap(taxL), discount: cap(discL), cost: cap(costL),
      bucket: cap(d.bucket.map((e: any) => ({ label: [String(e.payment_date || '').slice(0, 10), e.supplier, e.item].filter(Boolean).join(' · '), amount: expLine(e), href: '/adm/bank#a-atribuir' }))),
      payroll: cap([
        ...d.expenses.filter((e: any) => e.payment_date || !e.expense_date || String(e.expense_date) <= todayNY()).map((e: any) => ({ label: (e.origin === 'PERSONAL' ? 'PESSOAL · ' : '') + (e.description || e.type || '—'), amount: parseFloat(e.amount) || 0, href: '/staff' })),
        ...d.inputs.filter((x: any) => x.category === 'APARTMENT' || x.category === 'CATS').map((x: any) => ({ label: (x.category === 'CATS' ? 'MASCOTES · ' : 'APARTAMENTO · ') + (x.description || ''), amount: qtyLine(x), href: '/supplies' })),
        ...bySupplier('STAFF').map(r => ({ ...r, label: 'BENEFÍCIO · ' + r.label })),
        ...d.inputs.filter((x: any) => x.category === 'TEAM').map((x: any) => ({ label: 'COMIDA/TEAM · ' + (x.description || ''), amount: qtyLine(x), href: '/supplies' })),
      ]),
      consum: cap([...consumAcc.entries()].map(([label, amount]) => ({ label, amount, href: '/supplies' }))),
      fixed: cap(bySupplier('FIXED')), marketing: cap(bySupplier('MARKETING')), apps: cap(bySupplier('APP')), bank: cap(bySupplier('BANK')), fleetcost: cap(bySupplier('FLEET')), assets: cap(bySupplier('ASSET')), unclass: cap(bySupplier('UNCLASSIFIED')),
      apt: cap(d.inputs.filter((x: any) => x.category === 'APARTMENT' || x.category === 'CATS').map((x: any) => ({ label: `${x.category} · ${x.description || ''}`, amount: qtyLine(x), href: '/supplies' }))),
      tools: cap([
        ...d.goods.filter((g: any) => !DEPOSIT_ASSET_IDS.has(g.id) && qtyLine(g) < CAP_FLOOR).map((g: any) => ({ label: g.description || '—', amount: qtyLine(g), href: '/goods' })),
        ...d.goodExpenses.filter((g: any) => (parseFloat(g.amount) || 0) < CAP_FLOOR).map((g: any) => ({ label: g.description || '—', amount: parseFloat(g.amount) || 0, href: '/goods' })),
      ]),
      dep: dep ? [{ label: 'Frota OWN (marketing & desenvolvimento)', amount: dep.own }, { label: 'Veículos TOOL (serviço)', amount: dep.tool }].filter(r => r.amount > 0) : [],
      lhamort: lhAm ? lhAm.lines.filter(l => l.accum > 0).map(l => ({ label: `${l.description.slice(0, 90)} · custo ${usd(l.gross)} · ${l.elapsedDays} de ${l.totalDays} dias`, amount: l.accum, href: '/goods/' + l.id })) : [],
      juros: cap((d.financingEvents || []).filter((e: any) => e.kind === 'INTEREST').map((e: any) => ({ label: `${e.event_date} · ${e.description || 'juros'}`, amount: parseFloat(e.amount) || 0, href: '/adm/financials/ledgers' }))),
      stocksale: cap(stockSales(d).rows.map(r => ({ label: `${r.date.split('-').reverse().join('/')} · ${r.item.slice(0, 90)} · venda ${usd(r.income)}${r.expense ? ` − despesas ${usd(r.expense)}` : ''}${r.cost ? ` − custo ${usd(r.cost)}` : ''}`, amount: r.net, href: r.href }))),
    }
  }, [d, m, scope, dep, lhAm])
  const [dreDrill, setDreDrill] = useState<string | null>(null)

  // POR PERÍODO (D1/D2 gerencial): reconhecimento na CONCLUSÃO via G1; job
  // aberto é WIP e fica FORA das colunas; OPEX cai no período da própria data.
  const pd = useMemo(() => {
    if (!d || mode === 'ACUMULADA') return null
    const off = scope === 'OFICINA'
    const perOf = (dt: string | null | undefined): string | null => {
      const s2 = String(dt || '').slice(0, 10)
      if (!/^\d{4}-\d{2}/.test(s2)) return null
      if (mode === 'ANO') return s2.slice(0, 4)
      if (s2.slice(0, 4) !== pYear) return null
      if (mode === 'MES') return s2.slice(0, 7)
      return 'T' + (Math.floor((Number(s2.slice(5, 7)) - 1) / 3) + 1)
    }
    const acc: Record<string, Record<string, number>> = {}
    const yearsSet = new Set<string>()
    const seen = (dt: string | null | undefined) => { const y = String(dt || '').slice(0, 4); if (/^\d{4}$/.test(y)) yearsSet.add(y) }
    const add = (line: string, dt: string | null | undefined, v2: number) => { seen(dt); const per = perOf(dt); if (!per || !v2) return; (acc[line] ||= {})[per] = (acc[line][per] || 0) + v2 }
    let openJobs = 0, noDate = 0
    for (const inv of d.invoices) {
      if (isHouseCar(d, inv) || isIntercompanyHistory(inv)) continue
      const rd = recognitionDate(d, inv)
      if (!rd) { const st = stageOf(inv); if (st === 'DONE') noDate++; else if (st !== 'LOST') openJobs++; continue }   // receita reconhecida na CONCLUSION DATE (etapa DONE); antes disso é WIP, fora
      const t = invoiceTotals(d, inv)
      const nick = (inv.ride_id && d.rides.get(inv.ride_id)?.project_name) || null
      const carP = off ? d.invParts.filter((p: any) => p.invoice_id === inv.id && isCarLine(p.description, (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), nick)).reduce((s3: number, p: any) => s3 + (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 1), 0) : 0
      const carC = off ? d.invExpenses.filter((e: any) => e.invoice_id === inv.id && isCarLine(e.item, expLine(e), nick)).reduce((s3: number, e: any) => s3 + expLine(e), 0) : 0
      const cft = (t.parts + t.services) > 0 ? t.flTax * (carP / (t.parts + t.services)) : 0
      const liq = (t.parts - carP) + t.services - (t.discount - (carP + cft) * ((parseFloat(inv.global_discount) || 0) / 100))
      add('REV', rd, liq)
      add('CPV', rd, t.cost - carC)
    }
    for (const f of d.fixedExpenses) {
      if (!(f.payment_date || !f.expense_date || String(f.expense_date) <= todayNY())) continue
      const sup = d.fixedSuppliers.get(f.supplier_id)
      const ct = sup?.cost_type || 'UNCLASSIFIED'
      const line = ct === 'STAFF' ? 'EQUIPE' : ct === 'APP' ? 'APP' : (ct === 'MARKETING' || ct === 'MERCHANDISE') ? 'MKT' : ct === 'BANK' ? 'BANK' : ct === 'FLEET' ? 'FLEET' : ct === 'ASSET' ? 'ASSET' : ct === 'FIXED' ? 'FIXED' : 'UNCLASS'
      add(line, f.expense_date || f.payment_date, parseFloat(f.amount) || 0)
    }
    for (const x of d.expenses) if (x.payment_date || !x.expense_date || String(x.expense_date) <= todayNY()) add('EQUIPE', x.payment_date || x.expense_date, parseFloat(x.amount) || 0)
    for (const x of d.inputs) {
      const line = (x.category === 'TEAM' || x.category === 'APARTMENT' || x.category === 'CATS') ? 'EQUIPE' : 'CONSUM'
      add(line, x.purchase_date || x.payment_date, qtyLine(x))
    }
    // Compras a atribuir: datadas pelo BANCO (payment_date) — sem dono, sem conclusão.
    for (const e of d.bucket) add('BUCKET', e.payment_date, expLine(e))
    for (const g of d.goods) if (!DEPOSIT_ASSET_IDS.has(g.id) && qtyLine(g) < CAP_FLOOR) add('TOOLS', g.purchase_date || g.payment_date, qtyLine(g))
    for (const g of d.goodExpenses) if ((parseFloat(g.amount) || 0) < CAP_FLOOR) add('TOOLS', g.expense_date || g.payment_date, parseFloat(g.amount) || 0)
    for (const e of (d.financingEvents || [])) if (e.kind === 'INTEREST') add('JUROS', e.event_date, parseFloat(e.amount) || 0)
    // Venda de carro da frota, no período da venda. Esta visão é EX-depreciação: aqui entra venda − CUSTO.
    for (const s of fleetSales(d)) add('FLEETSALE', s.soldAt, s.proceeds - s.cost)
    // Venda de peça de PART-OUT (PO.002 PrisionBreak, dono GZ28US): no dia em que o dinheiro entrou.
    for (const r of partOutSales(d).rows) add('PARTOUT', r.date, r.amount)
    // Venda avulsa de peça do estoque (inventory_sales): cada perna na data dela — a venda soma; tarifa, frete e custo descontam.
    for (const e of stockSales(d).events) add('STOCKSALE', e.date, e.kind === 'INCOME' ? e.amount : -e.amount)
    const periods = mode === 'ANO'
      ? Object.values(acc).flatMap(o => Object.keys(o)).filter((v2, i, a2) => a2.indexOf(v2) === i).sort()
      : mode === 'MES' ? Array.from({ length: 12 }, (_, i) => pYear + '-' + String(i + 1).padStart(2, '0'))
      : ['T1', 'T2', 'T3', 'T4']
    return { acc, periods, openJobs, noDate, years: [...yearsSet].sort() }
  }, [d, mode, pYear, scope])

  async function downloadPdf() {
    if (!m || !v) return
    const rows = [
      { cells: [scope === 'OFICINA' ? 'Receita de peças (oficina)' : 'Receita de peças & veículos', usd(v.parts)] },
      { cells: ['Receita de serviços', usd(m.services)] },
      { cells: ['Florida sales tax faturado', usd(v.flTax)] },
      { cells: ['RECEITA BRUTA', usd(v.brutaTotal)], bold: true },
      { cells: ['(−) Descontos globais', usd(-v.discount)] },
      { cells: ['(−) FL tax repassado ao estado', usd(-v.flTax)] },
      { cells: ['RECEITA LÍQUIDA', usd(v.liquida)], bold: true },
      { cells: ['(−) Custo dos produtos e serviços', usd(-v.cost)] },
      { cells: ['(−) Compras a atribuir', usd(-m.bucket)] },
      { cells: ['LUCRO BRUTO', usd(v.lucroBruto)], bold: true },
      { cells: ['(−) Equipe — salários & bem-estar', usd(-(m.payroll + m.aptCats + m.teamIn + (m.fixedBy.STAFF || 0)))] },
      { cells: ['(−) Consumíveis de oficina', usd(-m.consum)] },
      { cells: ['(−) Ocupação, energia, seguros & contador', usd(-(m.fixedBy.FIXED || 0))] },
      { cells: ['(−) Marketing', usd(-(m.fixedBy.MARKETING || 0))] },
      { cells: ['(−) Software & assinaturas', usd(-(m.fixedBy.APP || 0))] },
      { cells: ['(−) Tarifas bancárias', usd(-(m.fixedBy.BANK || 0))] },
      { cells: ['(−) Frota — seguros & rodagem', usd(-(m.fixedBy.FLEET || 0))] },
      { cells: ['(−) Ativos & instalações (as-booked)', usd(-(m.fixedBy.ASSET || 0))] },
      { cells: ['(−) Ferramental de baixo valor', usd(-m.smallTools)] },
      { cells: ['(−) Não classificado', usd(-(m.fixedBy.UNCLASSIFIED || 0))] },
      { cells: ['EBITDA', usd(v.ebitda)], bold: true },
      { cells: ['(−) Depreciação da frota', dep === null ? 'rode MIGRATION_g4_fleet.sql' : usd(-dep.accum)] },
      { cells: ['(−) Amortização da benfeitoria do galpão', usd(-(lhAm?.accum || 0))] },
      { cells: ['(−) Resultado financeiro (juros)', m.juros === null ? 'sem lançamento (LEDGERS)' : usd(-m.juros)] },
      ...(sales.length ? [{ cells: ['(±) Venda de carro da frota (venda − valor de livro)', usd(saleGain)] }] : []),
      ...(partOut.rows.length ? [{ cells: ['(+) Venda de peças de part-out', usd(partOut.total)] }] : []),
      ...(stock && stock.rows.length ? [{ cells: ['(+) Venda de peças do estoque (venda − tarifa/frete − custo)', usd(stock.total)] }] : []),
      { cells: ['RESULTADO ACUMULADO', usd(v.resultado)], bold: true },
      { cells: [`FORA DO RESULTADO — margem a realizar de ${m.openRows.length} invoices contratadas abertas`, usd(v.openMargin)] },
    ]
    if (scope === 'OFICINA') rows.push({ cells: ['FORA DESTA VISÃO — carros (export): faturado', usd(m.carRev) + ' · custo ' + usd(m.carCost)] })
    await downloadStatementPdf({
      filename: 'GZ28US_DRE_acumulada.pdf',
      title: 'DRE — Demonstração do Resultado',
      subtitle: `Acumulado desde o início · receita e custo reconhecidos na conclusão · visão ${scope}`,
      kpis: [
        ['Receita líquida', usd(v.liquida)],
        ['Lucro bruto', `${usd(v.lucroBruto)} (${v.margemPct})`],
        ['Despesas operacionais', usd(-m.opex)],
        ['EBITDA', usd(v.ebitda)],
      ],
      tables: [{ head: ['', 'ACUMULADO'], rows }],
      notes: [
        `Receita e custo de invoice entram só na conclusão (CONCLUSION DATE), a mesma regra da visão por período: ${m.nDone} invoices concluídas.`,
        `Fora do resultado: ${m.openRows.length} invoices contratadas e ainda abertas, com ${usd(v.openNet)} contratados, menos ${usd(v.openIncurred)} de custo já lançado e ${usd(v.openPlanned)} de compras planejadas: ${usd(v.openMargin)} de margem a realizar. No Balanço, o custo lançado delas é WIP e o recebido é adiantamento de cliente.`,
        `A frota própria (rides OWN/TOOL), ${usd(m.fleetCost)}, está fora do CPV: é Imobilizado no Balanço e volta ao resultado pela depreciação; o carro já vendido saiu do Imobilizado e está na linha de venda.`,
        ...(m.undated ? [`O acumulado inclui ${usd(m.undated)} de despesas sem data, que não aparecem nas colunas por período.`] : []),
        ...(m.lostCost ? [`Custo já incorrido em invoices perdidas (LOST), fora do resultado e do Balanço: ${usd(m.lostCost)}.`] : []),
        ...(scope === 'COMPLETO' ? ['Margem deprimida porque o valor bruto dos carros de clientes passa pela receita e pelo custo.'] : []),
        `Compras a atribuir ${usd(m.bucket)}: pago pelo banco, dono ainda não dito — some conforme a fila A ATRIBUIR atribui. Compras no cartão sem nota entram 7 dias depois da data do banco (maturidade do motor).`,
      ],
    })
  }

  if (error) return <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-xl text-red-400">{error}</p></main>
  if (!d || !m || !v) return <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-xl text-gray-400">Loading…</p></main>

  // Linha clicável (João, 26/ago): ▸ abre os somadores da linha, com valor e link.
  const Row = ({ label, value, sub, note, k }: { label: string; value: number | null; sub?: boolean; note?: string; k?: string }) => {
    const rows = k ? comp[k] : undefined
    const openD = !!k && dreDrill === k
    return (
      <>
        <div onClick={rows?.length ? () => setDreDrill(openD ? null : k!) : undefined} className={`px-4 py-2.5 flex justify-between gap-4 border-t border-gray-800 ${sub ? '' : 'bg-gray-900 font-bold'} ${rows?.length ? 'cursor-pointer hover:bg-gray-800/60' : ''}`}>
          <span className={sub ? 'text-gray-400' : ''}>{rows?.length ? <span className="text-gray-600 mr-1">{openD ? '▾' : '▸'}</span> : null}{label}{note && <span className="block text-xs text-gray-600 font-normal">{note}</span>}</span>
          <span className={`tabular-nums whitespace-nowrap ${value === null ? 'text-gray-600' : value < 0 ? 'text-red-400' : ''} ${sub ? '' : 'text-lg'}`}>
            {value === null ? '— sem registro' : usd(value)}
          </span>
        </div>
        {openD && rows && (
          <div className="bg-black/40">
            {rows.map((r, i) => (
              <div key={i} className="px-4 py-1.5 pl-10 flex justify-between gap-4 text-sm border-t border-gray-900">
                {r.href ? <a href={`${BASE_PATH}${r.href}`} target="_blank" rel="noreferrer" className="truncate text-gray-400 hover:text-white hover:underline">{r.label}</a> : <span className="truncate text-gray-500">{r.label}</span>}
                <span className="tabular-nums text-gray-500 whitespace-nowrap">{usd(r.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <div className="flex items-baseline gap-4 flex-wrap mb-1">
        <h1 className="text-4xl font-bold">DRE — RESULTADO</h1>
        <FinBadge />
        <a href={`${BASE_PATH}/adm/financials`} className="text-gray-400 hover:text-white font-bold">← FINANCIAL HUB</a>
      </div>
      <p className="text-gray-400 mb-5 max-w-3xl">Regime de competência, acumulado desde o início. Receita e custo entram na CONCLUSÃO da invoice: {m.nDone} concluídas no resultado, {m.openRows.length} contratadas abertas fora dele (margem a realizar).</p>

      {/* CARROS × OFICINA (João, 25/ago): a gestão olha a oficina; o COMPLETO
          mostra todo o dinheiro que passou. O card dos carros fica sempre à vista. */}
      <div className="flex gap-2 mb-6 items-center flex-wrap">
        {(['OFICINA', 'COMPLETO'] as const).map(s => (
          <button key={s} onClick={() => setScope(s)} className={`px-4 py-2 rounded-xl font-bold border ${scope === s ? 'bg-white text-black border-white' : 'bg-gray-900 border-gray-700 hover:bg-gray-700'}`}>{s === 'OFICINA' ? 'SÓ A OFICINA' : 'COMPLETO (com carros)'}</button>
        ))}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-2 text-xs text-gray-400">
          <span className="font-bold text-gray-300">CARROS (EXPORT), concluídos:</span> faturado {usd(m.carRev)} · custo {usd(m.carCost)} · margem {usd(m.carRev - m.carDiscount - m.carCost)}
          {scope === 'OFICINA' && <span className="text-amber-300"> — fora da visão atual</span>}
        </div>
        <button onClick={downloadPdf} className="ml-auto px-4 py-2 rounded-xl font-bold bg-emerald-700 hover:bg-emerald-600 border border-emerald-500">⬇ BAIXAR PDF</button>
      </div>

      {/* POR PERÍODO (João, 26/ago): reconhecimento na conclusão (G1). */}
      <div className="flex gap-2 mb-6 items-center flex-wrap">
        {(['ACUMULADA', 'ANO', 'TRI', 'MES'] as const).map(m2 => (
          <button key={m2} onClick={() => setMode(m2)} className={`px-4 py-2 rounded-xl font-bold border ${mode === m2 ? 'bg-white text-black border-white' : 'bg-gray-900 border-gray-700 hover:bg-gray-700'}`}>{m2 === 'ACUMULADA' ? 'ACUMULADA' : m2 === 'ANO' ? 'POR ANO' : m2 === 'TRI' ? 'TRIMESTRES' : 'MESES'}</button>
        ))}
        {mode !== 'ACUMULADA' && mode !== 'ANO' && pd && pd.years.map(y2 => (
          <button key={y2} onClick={() => setPYear(y2)} className={`px-3 py-1.5 rounded-xl font-bold border text-sm ${pYear === y2 ? 'bg-gray-200 text-black border-gray-200' : 'bg-gray-900 border-gray-700 hover:bg-gray-700'}`}>{y2}</button>
        ))}
        {mode !== 'ACUMULADA' && <span className="text-xs text-gray-500">reconhecimento na CONCLUSÃO (G1) · {pd ? `${pd.openJobs} contratadas abertas = WIP, fora` : ''}{pd && pd.noDate ? ` · ${pd.noDate} concluídas sem data` : ''} · depreciação só na ACUMULADA · PDF imprime a ACUMULADA</span>}
      </div>

      {mode !== 'ACUMULADA' && pd && (() => {
        const val = (line: string, per: string) => pd.acc[line]?.[per] || 0
        const OPEXK = ['EQUIPE', 'CONSUM', 'FIXED', 'FLEET', 'MKT', 'APP', 'BANK', 'ASSET', 'TOOLS', 'UNCLASS']
        const CPVK = ['CPV', 'BUCKET']   // custo dos projetos + compras a atribuir (AUTO-BOOK fase B)
        const rows2: { label: string; get: (per: string) => number; bold?: boolean; neg?: boolean }[] = [
          { label: 'Receita líquida', get: p2 => val('REV', p2), bold: true },
          { label: '(−) CPV (projetos concluídos)', get: p2 => -val('CPV', p2), neg: true },
          { label: '(−) Compras a atribuir', get: p2 => -val('BUCKET', p2), neg: true },
          { label: 'LUCRO BRUTO', get: p2 => val('REV', p2) - CPVK.reduce((s3, k2) => s3 + val(k2, p2), 0), bold: true },
          { label: '(−) Equipe — salários & bem-estar', get: p2 => -val('EQUIPE', p2), neg: true },
          { label: '(−) Consumíveis de oficina', get: p2 => -val('CONSUM', p2), neg: true },
          { label: '(−) Ocupação, energia & contador', get: p2 => -val('FIXED', p2), neg: true },
          { label: '(−) Frota — seguros & rodagem', get: p2 => -val('FLEET', p2), neg: true },
          { label: '(−) Marketing', get: p2 => -val('MKT', p2), neg: true },
          { label: '(−) Software & assinaturas', get: p2 => -val('APP', p2), neg: true },
          { label: '(−) Tarifas bancárias', get: p2 => -val('BANK', p2), neg: true },
          { label: '(−) Ativos & instalações', get: p2 => -val('ASSET', p2), neg: true },
          { label: '(−) Ferramental de baixo valor', get: p2 => -val('TOOLS', p2), neg: true },
          { label: '(−) Não classificado', get: p2 => -val('UNCLASS', p2), neg: true },
          { label: 'EBITDA', get: p2 => val('REV', p2) - CPVK.reduce((s3, k2) => s3 + val(k2, p2), 0) - OPEXK.reduce((s3, k2) => s3 + val(k2, p2), 0), bold: true },
          { label: '(−) Juros', get: p2 => -val('JUROS', p2), neg: true },
          { label: '(±) Venda de carro da frota (venda − custo)', get: p2 => val('FLEETSALE', p2) },
          { label: '(+) Venda de peças de part-out', get: p2 => val('PARTOUT', p2) },
          { label: '(+) Venda de peças do estoque (líquida)', get: p2 => val('STOCKSALE', p2) },
          { label: 'RESULTADO (ex-depreciação)', get: p2 => val('REV', p2) - CPVK.reduce((s3, k2) => s3 + val(k2, p2), 0) - OPEXK.reduce((s3, k2) => s3 + val(k2, p2), 0) - val('JUROS', p2) + val('FLEETSALE', p2) + val('PARTOUT', p2) + val('STOCKSALE', p2), bold: true },
        ]
        const lbl = (p2: string) => mode === 'MES' ? ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'][Number(p2.slice(5, 7)) - 1] : p2
        return (
          <div className="overflow-x-auto mb-8 border border-gray-800 rounded-2xl">
            <table className="min-w-full text-sm">
              <thead><tr className="bg-gray-900">
                <th className="text-left px-4 py-2.5 font-bold sticky left-0 bg-gray-900">DRE · {mode === 'ANO' ? 'POR ANO' : pYear}</th>
                {pd.periods.map(p2 => <th key={p2} className="px-3 py-2.5 text-right font-bold text-gray-400">{lbl(p2)}</th>)}
                <th className="px-4 py-2.5 text-right font-bold">TOTAL</th>
              </tr></thead>
              <tbody>
                {rows2.map(r2 => (
                  <tr key={r2.label} className={`border-t border-gray-800 ${r2.bold ? 'bg-gray-900/60 font-bold' : ''}`}>
                    <td className={`px-4 py-2 sticky left-0 ${r2.bold ? 'bg-gray-900' : 'bg-black'} ${r2.neg ? 'text-gray-400' : ''}`}>{r2.label}</td>
                    {pd.periods.map(p2 => { const v2 = r2.get(p2); return <td key={p2} className={`px-3 py-2 text-right tabular-nums ${v2 === 0 ? 'text-gray-700' : v2 < 0 ? 'text-red-400' : r2.bold ? 'text-emerald-400' : ''}`}>{v2 === 0 ? '—' : usd(v2)}</td> })}
                    {(() => { const tt = pd.periods.reduce((s3, p2) => s3 + r2.get(p2), 0); return <td className={`px-4 py-2 text-right tabular-nums font-bold ${tt < 0 ? 'text-red-400' : 'text-emerald-400'}`}>{tt === 0 ? '—' : usd(tt)}</td> })()}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })()}

      {mode === 'ACUMULADA' && (<>
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mb-6">
        {[['RECEITA LÍQUIDA', v.liquida, 'text-gray-200'],
          ['LUCRO BRUTO', v.lucroBruto, 'text-emerald-400'],
          ['DESPESAS OPERACIONAIS', -m.opex, 'text-red-400'],
          ['EBITDA', v.ebitda, v.ebitda < 0 ? 'text-red-400' : 'text-emerald-400']].map(([label, val, cls]) => (
          <div key={label as string} className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-1">{label}</p>
            <p className={`text-2xl font-bold tabular-nums ${cls}`}>{usd(val as number)}</p>
            {label === 'LUCRO BRUTO' && <p className="text-xs text-gray-500 mt-1">{v.margemPct} da receita líquida</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 max-w-6xl mb-6 items-start">
        {/* Cascata receita → EBITDA */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
          <p className="text-sm font-bold text-gray-400 mb-4">DA RECEITA AO EBITDA</p>
          <Waterfall steps={[
            { label: 'Receita líquida', value: v.liquida, kind: 'in' },
            { label: 'Custo dos produtos e serviços', value: v.cost, kind: 'out' },
            { label: 'Compras a atribuir', value: m.bucket, kind: 'out' },
            { label: 'Lucro bruto', value: v.lucroBruto, kind: 'net' },
            { label: 'Despesas operacionais', value: m.opex, kind: 'out' },
            { label: 'EBITDA', value: v.ebitda, kind: 'net' },
          ]} />
        </div>
        {/* Abertura do OPEX */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
          <p className="text-sm font-bold text-gray-400 mb-4">ONDE VIVE A DESPESA OPERACIONAL</p>
          <Waterfall steps={[
            { label: 'Ocupação, energia, seguros & contador', value: m.fixedBy.FIXED || 0, kind: 'out' },
            { label: 'Equipe — salários & bem-estar', value: m.payroll + m.aptCats + m.teamIn + (m.fixedBy.STAFF || 0), kind: 'out' },
            { label: 'Consumíveis de oficina', value: m.consum, kind: 'out' },
            { label: 'Marketing', value: m.fixedBy.MARKETING || 0, kind: 'out' },
            { label: 'Software & assinaturas', value: m.fixedBy.APP || 0, kind: 'out' },
            { label: 'Tarifas bancárias', value: m.fixedBy.BANK || 0, kind: 'out' },
            { label: 'Frota — seguros & rodagem', value: m.fixedBy.FLEET || 0, kind: 'out' },
            { label: 'Ativos & instalações', value: m.fixedBy.ASSET || 0, kind: 'out' },
            { label: 'Ferramental de baixo valor', value: m.smallTools, kind: 'out' },
            { label: 'Não classificado', value: m.fixedBy.UNCLASSIFIED || 0, kind: 'out' },
          ]} />
        </div>
      </div>

      <div className="max-w-2xl">
        <div className="bg-amber-950/60 border border-amber-800 rounded-2xl p-4 mb-6 text-sm text-amber-200 space-y-1">
          <p className="font-bold">RECEITA E CUSTO SÓ NA CONCLUSÃO — a mesma regra da visão por período e do Balanço</p>
          <p>Invoice de cliente entra no resultado quando tem CONCLUSION DATE. Até lá, o custo lançado dela é WIP no Balanço, o que o cliente já pagou é adiantamento, e a margem aparece no fim desta página como «a realizar», fora do resultado.</p>
          <p className="pt-1">O dinheiro que ainda falta receber e pagar, inclusive das invoices abertas, está no fim do <a href={`${BASE_PATH}/adm/financials/balance#to-receive-to-pay`} className="underline hover:text-white">Balanço</a>.</p>
        </div>

        <div className="border border-gray-800 rounded-2xl overflow-hidden">
          <Row label={scope === 'OFICINA' ? 'Receita de peças (oficina)' : 'Receita de peças & veículos'} value={v.parts} sub k="parts"
            note={scope === 'COMPLETO' ? `dos quais carros (export): ${usd(m.carRev)}` : undefined} />
          <Row label="Receita de serviços" value={m.services} sub k="services" />
          <Row label="Florida sales tax faturado" value={v.flTax} sub k="fltax" />
          <Row label="RECEITA BRUTA" value={v.brutaTotal} />
          <Row label="(−) Descontos globais" value={-v.discount} sub k="discount" />
          <Row label="(−) FL tax repassado ao estado" value={-v.flTax} sub note="pass-through — não é receita nossa (D5)" />
          <Row label="RECEITA LÍQUIDA" value={v.liquida} />
          <Row label="(−) Custo dos produtos e serviços" value={-v.cost} sub k="cost"
            note={`frota própria OWN/TOOL ${usd(m.fleetCost)} capitalizada no Balanço — FORA do CPV (volta via depreciação, G4)${scope === 'COMPLETO' ? ` · dos quais carros (export): ${usd(m.carCost)}` : ''}`} />
          <Row label="(−) Compras a atribuir" value={-m.bucket} sub k="bucket" note="conta de suspensão: o banco pagou, o carro ainda não foi dito — fora de toda margem por job; a fila A ATRIBUIR do Bank Link esvazia esta linha. Atribuir a um CARRO move o custo pro CPV do job (reconhecido na conclusão) — as colunas por período mudam de propósito. Compra no cartão sem nota entra 7 dias depois da data do banco (AUTO-LINK fase B)" />
          <Row label="LUCRO BRUTO" value={v.lucroBruto} />
          <Row label="(−) Equipe — salários & bem-estar" value={-(m.payroll + m.aptCats + m.teamIn + (m.fixedBy.STAFF || 0))} sub k="payroll" note="salários, diárias, comida (TEAM), o dia a dia dos sócios e a moradia — o custo humano completo" />
          <Row label="(−) Consumíveis de oficina" value={-m.consum} sub k="consum" note="o que mantém a OFICINA rodando: WD40, limpeza, mobília miúda — comida é Equipe (TEAM) e óleo é ESTOQUE; o card do Data Checker reclassifica o blob CONSUMPTION" />
          <Row label="(−) Ocupação, energia, seguros & contador" value={-(m.fixedBy.FIXED || 0)} sub k="fixed" note="aluguéis (galpão + apto Luma), Duke Energy, Progressive e a Drummond — serviços contratados, NÃO folha (equipe é a linha acima)" />
          <Row label="(−) Marketing" value={-(m.fixedBy.MARKETING || 0)} sub k="marketing" />
          <Row label="(−) Software & assinaturas" value={-(m.fixedBy.APP || 0)} sub k="apps" />
          <Row label="(−) Frota — seguros & rodagem" value={-(m.fixedBy.FLEET || 0)} sub k="fleetcost" note="seguros, placas e rodagem dos carros NOSSOS (OWN/TOOL) — o carro é ativo; mantê-lo na rua é despesa (Progressive cobre RAMbo, GENEZIZ e Devil170)" />
          <Row label="(−) Tarifas bancárias" value={-(m.fixedBy.BANK || 0)} sub k="bank" note="wire fees, análise de conta — o motor FEE lança, linkado à linha do banco (João, 26/ago: não é custo fixo)" />
          <Row label="(−) Ativos & instalações (as-booked)" value={-(m.fixedBy.ASSET || 0)} sub k="assets" note="capitaliza quando D8/G4 fecharem" />
          <Row label="(−) Ferramental de baixo valor" value={-m.smallTools} sub k="tools" note={`GOODS abaixo do piso de $${CAP_FLOOR.toLocaleString()} (D8)`} />
          <Row label="(−) Não classificado" value={-(m.fixedBy.UNCLASSIFIED || 0)} sub k="unclass" />
          <Row label="EBITDA" value={v.ebitda} />
          <Row label="(−) Depreciação da frota" value={dep === null ? null : -dep.accum} sub k="dep"
            note={dep === null ? 'rode MIGRATION_g4_fleet.sql e classifique a frota' : 'linear por linha de custo, da data de cada gasto · DESENVOLVIMENTO + TRABALHO depreciam · MONUMENTO e RESERVA ao custo (G4 vivo, 25/ago)'} />
          <Row label="(−) Amortização da benfeitoria do galpão" value={-(lhAm?.accum || 0)} sub k="lhamort"
            note={lhAm ? `obra da Ovation ${usd(lhAm.gross)} · linear por dia, do Certificate of Occupancy (${lhAm.inService.split('-').reverse().join('/')}) ao fim do lease (${lhAm.leaseEnd.split('-').reverse().join('/')}, sem renovação) · cerca de ${usd(lhAm.monthly)} por mês · saldo a amortizar ${usd(lhAm.net)}` : undefined} />
          <Row label="(−) Resultado financeiro (juros)" value={m.juros === null ? null : -m.juros} sub k="juros" note={m.juros === null ? 'lance os empréstimos no livro LEDGERS' : 'juros pagos, do livro de empréstimos'} />
          {partOut.rows.length > 0 && <Row label="(+) Venda de peças de part-out" value={partOut.total} sub k="partout"
            note={partOut.rows.map(r => `${r.code}${r.car ? ' ' + r.car : ''}: ${r.date.split('-').reverse().join('/')} ${usd(r.amount)}`).join(' · ')} />}
          {stock && stock.rows.length > 0 && <Row label="(+) Venda de peças do estoque" value={stock.total} sub k="stocksale"
            note={`venda avulsa (SELL do estoque, marketplace, loja): vendas ${usd(stock.income)} − tarifa e frete ${usd(stock.expense)} − custo do item comprado ${usd(stock.cost)} · ${stock.rows.length} itens · take-off / doado tem custo zero${stock.undatedN ? ` · ${stock.undatedN} perna(s) SEM DATA fora (${usd(stock.undated)})` : ''}`} />}
          {sales.length > 0 && <Row label="(±) Venda de carro da frota" value={saleGain} sub k="fleetsale"
            note={sales.map(s => `${s.code} ${s.name}: vendido ${s.soldAt.split('-').reverse().join('/')}${s.soldTo ? ' → ' + s.soldTo : ''} por ${usd(s.proceeds)} − valor de livro ${usd(s.book)} (custo ${usd(s.cost)} − depreciação ${usd(s.depAtSale)})`).join(' · ')} />}
          <Row label="RESULTADO ACUMULADO" value={v.resultado} note={m.undated ? `inclui ${usd(m.undated)} de despesas sem data, que não aparecem nas colunas por período` : undefined} />
        </div>

        {m.lostCost > 0 && <p className="mt-2 text-sm text-amber-300">Custo já incorrido em invoices perdidas (LOST), fora do resultado e do Balanço: {usd(m.lostCost)}.</p>}

        {/* FORA DO RESULTADO (FIN 0.22.11): a margem das contratadas abertas, em linha própria. */}
        <div className="border border-amber-900 rounded-2xl overflow-hidden mt-4">
          <div className="px-4 py-2 bg-amber-950/60 text-xs font-bold text-amber-200">A REALIZAR — fora do resultado acima</div>
          <Row label={`Margem a realizar (${m.openRows.length} invoices contratadas abertas)`} value={v.openMargin} sub k="arealizar"
            note={`contratado ${usd(v.openNet)} (sem imposto) − custo já lançado ${usd(v.openIncurred)} − compras planejadas ${usd(v.openPlanned)} · vira resultado na CONCLUSION DATE, pelo custo final`} />
        </div>

        <p className="mt-4 text-sm text-gray-500">{scope === 'OFICINA' ? `Visão SÓ A OFICINA: as linhas de carro (export) estão fora dos dois lados — faturado ${usd(m.carRev)}, custo ${usd(m.carCost)}. Esta é a margem real da operação.` : `Visão COMPLETA: o valor bruto dos carros passa pela receita e pelo custo — a margem parece menor por isso. Troque pra SÓ A OFICINA pra ver a operação.`} (D2/D3 resolvido em 25/ago — separação por linha, validada contra o banco.)</p>
      </div>
      </>)}
    </main>
  )
}
