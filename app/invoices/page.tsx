'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Header from '@/components/Header'
import DocPicker from '@/components/DocPicker'
import { supabase } from '@/lib/supabase'
import { docMoneyFor, primeApproved } from '@/lib/money'
import { formatUSD } from '@/lib/utils'
import { soOQueConta, despesasQueContam, valorDespesa, valorItem } from '@/lib/estorno'
import { STAGES, STAGE_LABEL, stageBadge, stageOf, clientMoney, ourMoney, CLIENT_MONEY_LABEL, CLIENT_MONEY_CLASS, OUR_MONEY_LABEL, OUR_MONEY_CLASS, type InvoiceStage } from '@/lib/invoiceStage'

function isValidDate(d: string | null) { return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) }
function fmtDate(d: string | null) {
  if (!isValidDate(d)) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

type Stats = {
  paymentsBalance: number; expensesBalance: number
  currentProfit: number; currentProfitPct: number
  finalProfit: number; finalProfitPct: number
  expensesTotalPaid: number; expensesTotalGlobal: number
  grandTotal: number
  received: number; unpaidExpenses: number
}


// Global list of every PROJECT (real, non-quote) ride invoice, newest saved first.
export default function InvoicesPage() {
  const [rows, setRows] = useState<any[]>([])
  const [stats, setStats] = useState<Record<string, Stats>>({})
  const [loading, setLoading] = useState(true)
  // ETAPAS (19/12/2026, lib/invoiceStage.ts): o filtro é a ETAPA, que sai das datas — nada de status escrito à mão.
  const [stageFilter, setStageFilter] = useState<'ALL' | InvoiceStage>('ALL')
  const [picker, setPicker] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // SHOP area shows origin=SHOP invoices; the default (PROJECTS) shows origin=PROJECT.
  const [mode] = useState<'project' | 'shop'>(() => {
    if (typeof window === 'undefined') return 'project'
    return new URLSearchParams(window.location.search).get('mode') === 'shop' ? 'shop' : 'project'
  })

  useEffect(() => { load() }, [])

  async function load() {
    const { data } = await supabase
      .from('invoices')
      .select('id, invoice_code, ride_id, client_id, fl_tax_override, hiring_date, entry_date, conclusion_date, delivery_date, expected_conclusion_date, lost_date, stage, mileage, service, florida_taxes, global_discount, fl_tax_expense_date, created_at, updated_at, rides(project_code, project_name)')
      .not('hiring_date', 'is', null)   // contratada = tem HIRING DATE (quote não tem)
      .eq('origin', mode === 'shop' ? 'SHOP' : 'PROJECT')
      // Cinto e suspensório (AUTO-BOOK fase B, 4/set/2026): o .eq acima já
      // exclui o balde A ATRIBUIR (origin BUCKET); a guarda fica explícita
      // porque o REMOVE desta lista apagaria o balde inteiro em cascata.
      .neq('origin', 'BUCKET')
      // CAR DEALS (21/11/2026): a invoice de COMPRA do carro não é serviço de oficina — mora em CARS → CAR DEALS.
      .neq('kind', 'CAR_PURCHASE')
      .not('ride_id', 'is', null)
      .order('updated_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    const list = data || []
    setRows(list)
    // o imposto pela lei precisa do carro (OWNER & DESTINATION) e do cliente
    const [{ data: ridesTax }, { data: clientsTax }] = await Promise.all([supabase.from('rides').select('id, client_id, title_scope'), supabase.from('clients').select('id, country, state')])
    const rideTax = new Map<string, any>((ridesTax || []).map((r: any) => [r.id, r])), clientTax = new Map<string, any>((clientsTax || []).map((c: any) => [c.id, c]))


    // Bulk-load the children for every listed invoice (one query each, grouped in memory).
    const ids = list.map((i: any) => i.id)
    const group = <T extends { invoice_id: string }>(rs: T[] | null) => {
      const mm = new Map<string, T[]>()
      for (const r of rs || []) { const a = mm.get(r.invoice_id) || []; a.push(r); mm.set(r.invoice_id, a) }
      return mm
    }
    let paysBy = new Map<string, any[]>(), expsBy = new Map<string, any[]>(), partsBy = new Map<string, any[]>(), svcsBy = new Map<string, any[]>()
    if (ids.length) {
      await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
      const [pRes, eRes, prRes, sRes] = await Promise.all([
        supabase.from('invoice_incomes').select('invoice_id, amount, paid_at').in('invoice_id', ids),
        // cancel_status (+ order_number da despesa): estornado sai do total pela régua de lib/estorno.ts (14/set/2026).
        supabase.from('invoice_expenses').select('invoice_id, price, quantity, payment_date, tax, extra, order_number, cancel_status, paid_to').in('invoice_id', ids),
        supabase.from('invoice_items').select('invoice_id, unit_price, quantity, cancel_status').in('invoice_id', ids),
        supabase.from('invoice_services').select('invoice_id, price').in('invoice_id', ids),
      ])
      const porInvoice = (r: { invoice_id: string }) => r.invoice_id
      paysBy = group(pRes.data); expsBy = group(despesasQueContam(eRes.data || [], valorDespesa, porInvoice)); partsBy = group(soOQueConta(prRes.data || [], valorItem, porInvoice)); svcsBy = group(sRes.data)
    }
    const expenseLine = (e: any) => (parseFloat(e.price) || 0) * (parseFloat(e.quantity) || 1) + (parseFloat(e.tax) || 0) + (parseFloat(e.extra) || 0)

    const statsMap: Record<string, Stats> = {}
    for (const inv of list) {
      const ip = paysBy.get(inv.id) || []
      const ie = expsBy.get(inv.id) || []
      const ipa = partsBy.get(inv.id) || []
      const isv = svcsBy.get(inv.id) || []
      const rideT = inv.ride_id ? rideTax.get(inv.ride_id) : null
      const money = docMoneyFor(inv, rideT?.title_scope, clientTax.get(inv.client_id || rideT?.client_id) || null, ipa.map((p: any) => (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 0)), isv.map((sv: any) => parseFloat(sv.price) || 0))
      const partsSubTotal = money.parts
      const flTaxAmount = money.tax
      const flTaxPaid = isValidDate(inv.fl_tax_expense_date)
      const totalPaid = ip.filter((p: any) => !!p.paid_at).reduce((s: number, p: any) => s + (parseFloat(p.amount) || 0), 0)
      const totalIncomeAll = ip.reduce((s: number, p: any) => s + (parseFloat(p.amount) || 0), 0)
      const expensesTotalGlobal = flTaxAmount + ie.reduce((s: number, e: any) => s + expenseLine(e), 0)
      const expensesTotalPaid = (flTaxPaid ? flTaxAmount : 0) + ie.filter((e: any) => isValidDate(e.payment_date)).reduce((s: number, e: any) => s + expenseLine(e), 0)
      const currentProfit = totalPaid - expensesTotalPaid
      const finalProfit = totalIncomeAll - expensesTotalGlobal
      const grandTotal = money.grand
      statsMap[inv.id] = {
        paymentsBalance: totalIncomeAll - totalPaid,
        expensesBalance: expensesTotalPaid - expensesTotalGlobal,
        currentProfit,
        currentProfitPct: expensesTotalPaid > 0 ? (currentProfit / expensesTotalPaid) * 100 : 0,
        finalProfit,
        finalProfitPct: expensesTotalGlobal > 0 ? (finalProfit / expensesTotalGlobal) * 100 : 0,
        expensesTotalPaid, expensesTotalGlobal,
        grandTotal,
        received: totalPaid,
        unpaidExpenses: ie.filter((e: any) => !isValidDate(e.payment_date)).reduce((s: number, e: any) => s + expenseLine(e), 0),
      }
    }
    setStats(statsMap)
    setLoading(false)
  }

  async function removeInvoice(id: string) {
    const { error } = await supabase.from('invoices').delete().eq('id', id)
    if (error) { alert(error.message); return }
    setConfirmId(null)
    load()
  }

  // Toda invoice desta lista é contratada (quote não entra) — todas contam nos números.
  const filtered = rows.filter(r => stageFilter === 'ALL' || stageOf(r) === stageFilter)
  const stageCount = (st: InvoiceStage) => rows.filter(r => stageOf(r) === st).length

  // Consolidated dash — the current view.
  const agg = filtered.reduce((a, inv) => {
    const s = stats[inv.id]; if (!s) return a
    return {
      currentProfit: a.currentProfit + s.currentProfit,
      finalProfit: a.finalProfit + s.finalProfit,
      paymentsBalance: a.paymentsBalance + s.paymentsBalance,
      expensesBalance: a.expensesBalance + s.expensesBalance,
      sumExpPaid: a.sumExpPaid + s.expensesTotalPaid,
      sumExpGlobal: a.sumExpGlobal + s.expensesTotalGlobal,
      toReceive: a.toReceive + (clientMoney(s.grandTotal, s.received).status === 'TO_RECEIVE' ? clientMoney(s.grandTotal, s.received).amount : 0),
      toPay: a.toPay + ourMoney(s.unpaidExpenses).amount,
    }
  }, { currentProfit: 0, finalProfit: 0, paymentsBalance: 0, expensesBalance: 0, sumExpPaid: 0, sumExpGlobal: 0, toReceive: 0, toPay: 0 })
  const aggCurrentPct = agg.sumExpPaid > 0 ? (agg.currentProfit / agg.sumExpPaid) * 100 : 0
  const aggFinalPct = agg.sumExpGlobal > 0 ? (agg.finalProfit / agg.sumExpGlobal) * 100 : 0
  const readyCount = filtered.length

  const chip = (active: boolean) => `px-4 py-2 rounded-2xl font-bold text-sm ${active ? 'bg-white text-black' : 'bg-gray-700 hover:bg-gray-600 text-gray-200'}`

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      {confirmId && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-sm w-full mx-4">
            <h2 className="text-2xl font-bold mb-2">Remove Invoice</h2>
            <p className="text-gray-400 text-lg mb-8">Are you sure you want to remove this invoice? This action cannot be undone.</p>
            <div className="flex gap-4">
              <button onClick={() => setConfirmId(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-xl">CANCEL</button>
              <button onClick={() => removeInvoice(confirmId)} className="flex-1 bg-red-700 hover:bg-red-600 px-5 py-4 rounded-2xl font-bold text-xl">REMOVE</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 mb-8 flex-wrap">
        <div className="flex items-center gap-4 flex-wrap">
          <h1 className="text-4xl font-bold">{mode === 'shop' ? 'SHOP ' : ''}INVOICES ({filtered.length})</h1>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setStageFilter('ALL')} className={chip(stageFilter === 'ALL')}>ALL</button>
            {STAGES.filter(st => st !== 'QUOTE').map((st) => (
              <button key={st} onClick={() => setStageFilter(st)} className={chip(stageFilter === st)}>{STAGE_LABEL[st]} ({stageCount(st)})</button>
            ))}
          </div>
        </div>
        <button onClick={() => setPicker(true)} className="bg-green-700 hover:bg-green-600 px-6 py-4 rounded-2xl text-xl font-bold">ADD A NEW INVOICE</button>
      </div>
      {picker && <DocPicker type="invoice" onClose={() => setPicker(false)} origin={mode === 'shop' ? 'SHOP' : undefined} />}

      {!loading && readyCount > 0 && (
        <div className="bg-gray-900 border border-gray-700 rounded-3xl p-5 mb-6">
          <p className="text-sm font-bold text-gray-400 mb-2">CONSOLIDATED ({readyCount})</p>
          <div className="flex gap-3 flex-wrap">
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${CLIENT_MONEY_CLASS[agg.toReceive > 0.009 ? 'TO_RECEIVE' : 'PAID']}`}>TO RECEIVE: {formatUSD(agg.toReceive)}</span>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${OUR_MONEY_CLASS[agg.toPay > 0.009 ? 'TO_PAY' : 'SETTLED']}`}>TO PAY: {formatUSD(agg.toPay)}</span>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.currentProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>CURRENT CASH FLOW: {formatUSD(agg.currentProfit)} / {aggCurrentPct.toFixed(1)}%</span>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.paymentsBalance > 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>DUE by CLIENTS: {formatUSD(agg.paymentsBalance)}</span>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.finalProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>FINAL MARKUP: {formatUSD(agg.finalProfit)} / {aggFinalPct.toFixed(1)}%</span>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.expensesBalance < 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>DUE by GZ28US: {formatUSD(agg.expensesBalance)}</span>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-2xl text-gray-400">Loading...</p>
      ) : filtered.length === 0 ? (
        <p className="text-2xl text-gray-400">No invoices yet.</p>
      ) : (
        <div className="space-y-4">
          {filtered.map((inv) => {
            const statusBadge = stageBadge(inv)
            const cm = stats[inv.id] ? clientMoney(stats[inv.id].grandTotal, stats[inv.id].received) : null
            const om = stats[inv.id] ? ourMoney(stats[inv.id].unpaidExpenses) : null
            const ride = Array.isArray(inv.rides) ? inv.rides[0] : inv.rides
            const s = stats[inv.id]
            return (
              <div key={inv.id} className="bg-gray-900 border border-gray-800 rounded-3xl p-6 flex items-center justify-between gap-6">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1 flex-wrap">
                    <h2 className="text-2xl font-bold">{[ride?.project_code, ride?.project_name].filter(Boolean).join(' — ') || inv.invoice_code}</h2>
                    <span title={statusBadge.hint} className={`px-3 py-1 rounded-full text-sm font-bold ${statusBadge.cls}`}>{statusBadge.label}</span>
                    {cm && <span className={`px-3 py-1 rounded-full text-sm font-bold ${CLIENT_MONEY_CLASS[cm.status]}`}>{CLIENT_MONEY_LABEL[cm.status]}{cm.amount ? ` ${formatUSD(cm.amount)}` : ''}</span>}
                    {om && <span className={`px-3 py-1 rounded-full text-sm font-bold ${OUR_MONEY_CLASS[om.status]}`}>{OUR_MONEY_LABEL[om.status]}{om.amount ? ` ${formatUSD(om.amount)}` : ''}</span>}
                  </div>
                  {[ride?.project_code, ride?.project_name].some(Boolean) && <p className="text-lg text-gray-400">{inv.invoice_code}</p>}
                  {inv.service && <p className="text-lg text-gray-400">{inv.service}</p>}
                  <p className="text-lg font-bold text-gray-200">{s ? formatUSD(s.grandTotal) : '—'}</p>
                  <p className="text-lg text-gray-400">{fmtDate(inv.hiring_date)}{isValidDate(inv.expected_conclusion_date) && !isValidDate(inv.conclusion_date) ? ` — 🗓 PROMISED TO ${fmtDate(inv.expected_conclusion_date)}` : ''}{inv.delivery_date ? ` — Delivery: ${fmtDate(inv.delivery_date)}` : ''}</p>

                  {s && (
                    <div className="flex gap-3 mt-3 flex-wrap">
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${s.currentProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>CURRENT CASH FLOW: {formatUSD(s.currentProfit)} / {s.currentProfitPct.toFixed(1)}%</span>
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${s.paymentsBalance > 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>DUE by CLIENTS: {formatUSD(s.paymentsBalance)}</span>
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${s.finalProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>FINAL MARKUP: {formatUSD(s.finalProfit)} / {s.finalProfitPct.toFixed(1)}%</span>
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${s.expensesBalance < 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>DUE by GZ28US: {formatUSD(s.expensesBalance)}</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-3 flex-wrap shrink-0">
                  <Link href={`/rides/${inv.ride_id}/invoices/${inv.id}`} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold">VIEW</Link>
                  <Link href={`/rides/${inv.ride_id}/invoices/edit/${inv.id}`} className="bg-blue-700 hover:bg-blue-600 px-5 py-3 rounded-2xl font-bold">EDIT</Link>
                  <button onClick={() => setConfirmId(inv.id)} className="bg-red-700 hover:bg-red-600 px-5 py-3 rounded-2xl font-bold">REMOVE</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </main>
  )
}
