'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Header from '@/components/Header'
import { GradeBadge } from '@/components/ClientGrade'
import { supabase } from '@/lib/supabase'
import { docMoneyFor, primeApproved } from '@/lib/money'
import { clientCode, formatPhone } from '@/lib/utils'
import { soOQueConta, despesasQueContam, valorDespesa, valorItem } from '@/lib/estorno'
import { maisRecente, msAtividade, atividadeDasInvoices, rotuloAtividade } from '@/lib/ultimaAtividade'
import { isQuote, clientMoney, ourMoney, CLIENT_MONEY_CLASS, OUR_MONEY_CLASS } from '@/lib/invoiceStage'

type Client = {
  id: string
  name: string
  email: string | null
  country: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  client_number: number | null
  grade: number | null
  grade_note: string | null
  is_quote: boolean | null
  origin: string | null
}

function isValidDate(d: string | null) { return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) }

function formatUSD(v: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v)
}

export default function ClientsPage() {
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // PROJECTS = origin PROJECT + is_quote false; QUOTES = origin PROJECT +
  // is_quote true; SHOP = origin SHOP (shop customers, kept fully separate).
  const [mode] = useState<'project' | 'quote' | 'shop'>(() => {
    if (typeof window === 'undefined') return 'project'
    const m = new URLSearchParams(window.location.search).get('mode')
    return m === 'quote' ? 'quote' : m === 'shop' ? 'shop' : 'project'
  })
  const [search, setSearch] = useState('')

  useEffect(() => { loadClients() }, [])

  async function loadClients() {
    const { data } = await supabase
      .from('clients')
      .select('*')
      .order('name', { ascending: true })

    const clientList = (data || []).filter((c: any) =>
      mode === 'shop'
        ? c.origin === 'SHOP'
        : c.origin !== 'SHOP' && (!!c.is_quote === (mode === 'quote')))


    const withStats = await Promise.all(clientList.map(async (client) => {
      // All invoices tied to this client: personal invoices (client_id) PLUS invoices on rides they own.
      const { data: ridesOwned } = await supabase.from('rides').select('id, project_code, title_scope, created_at, updated_at').eq('client_id', client.id)
      const rideIds = (ridesOwned || []).map(r => r.id)

      const orParts: string[] = [`client_id.eq.${client.id}`]
      if (rideIds.length > 0) orParts.push(`ride_id.in.(${rideIds.join(',')})`)

      const { data: invoices } = await supabase
        .from('invoices')
        .select('id, invoice_code, ride_id, hiring_date, global_discount, fl_tax_override, fl_tax_expense_date, created_at, updated_at')
        .or(orParts.join(','))

      const invoiceList = invoices || []
      const invoiceIds = invoiceList.map(i => i.id)

      // ÚLTIMA ATIVIDADE (01/10/2026 — «last activity 1st»): o que mexeu DENTRO de TODAS as invoices (quote e não
      // report-ready inclusos) + o dyno mais recente dos rides do cliente. Disparado já, em paralelo com o dinheiro.
      const atividadeDentroP = atividadeDasInvoices(invoiceIds)
      // dyno_pulls se liga ao ride por ride_code (= rides.project_code), não por ride_id (quase sempre vazio).
      const ultimoDynoP = (async () => {
        const codes = (ridesOwned || []).map(r => r.project_code).filter(Boolean)
        if (codes.length === 0) return ''
        const { data } = await supabase.from('dyno_pulls').select('created_at').in('ride_code', codes)
          .order('created_at', { ascending: false }).limit(1)
        return ((data || [])[0] as { created_at?: string | null } | undefined)?.created_at || ''
      })()

      let currentProfit = 0
      let finalProfit = 0
      let paymentsBalance = 0
      let expensesBalance = 0
      let sumExpensesPaid = 0
      let sumExpensesGlobal = 0
      let toReceive = 0
      let toPay = 0

      if (invoiceIds.length > 0) {
        await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
        const [paymentsRes, expensesRes, partsRes, servicesRes] = await Promise.all([
          supabase.from('invoice_incomes').select('invoice_id, amount, payment_date, paid_at').in('invoice_id', invoiceIds),
          // cancel_status (+ order_number da despesa): estornado sai do total pela régua de lib/estorno.ts (14/set/2026).
          supabase.from('invoice_expenses').select('invoice_id, price, quantity, payment_date, tax, extra, order_number, cancel_status, paid_to').in('invoice_id', invoiceIds),
          supabase.from('invoice_items').select('invoice_id, unit_price, quantity, cancel_status').in('invoice_id', invoiceIds),
          supabase.from('invoice_services').select('invoice_id, price').in('invoice_id', invoiceIds),
        ])

        const byInvoice = <T extends { invoice_id: string }>(rows: T[] | null) => {
          const m = new Map<string, T[]>()
          for (const r of rows || []) {
            const arr = m.get(r.invoice_id) || []
            arr.push(r); m.set(r.invoice_id, arr)
          }
          return m
        }
        const paymentsBy = byInvoice(paymentsRes.data)
        const expensesBy = byInvoice(despesasQueContam(expensesRes.data || [], valorDespesa, r => r.invoice_id))
        const partsBy = byInvoice(soOQueConta(partsRes.data || [], valorItem, r => r.invoice_id))
        const servicesBy = byInvoice(servicesRes.data)

        // Per-item expense line including Tax + Extra Costs, matching the edit page.
        const expenseLine = (e: any) => (parseFloat(e.price) || 0) * (parseFloat(e.quantity) || 1) + (parseFloat(e.tax) || 0) + (parseFloat(e.extra) || 0)

        for (const inv of invoiceList) {
          // Os números contam toda invoice CONTRATADA (lib/invoiceStage.ts — quote nunca é dinheiro).
          if (isQuote(inv)) continue
          const parts = partsBy.get(inv.id) || []
          const services = servicesBy.get(inv.id) || []
          const payments = paymentsBy.get(inv.id) || []
          const expenses = expensesBy.get(inv.id) || []

          // FL tax pela lei (lib/flTax): OWNER & DESTINATION do carro, senão o endereço deste cliente
          const money = docMoneyFor(inv, (ridesOwned || []).find(r => r.id === (inv as any).ride_id)?.title_scope, client, parts.map(p => (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 0)), services.map(sv => parseFloat(sv.price) || 0))
          const partsSubTotal = money.parts
          const floridaTaxesAmount = money.tax
          const grandTotal = money.grand

          // Income counts only payments explicitly marked PAID (paid_at), plus stock-sale income.
          const totalPaid = payments.filter(p => !!p.paid_at).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)
          const totalIncomeAll = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)

          const flTaxAmount = floridaTaxesAmount
          const flTaxPaid = isValidDate(inv.fl_tax_expense_date)
          const expensesTotalGlobal = flTaxAmount + expenses.reduce((s, e) => s + expenseLine(e), 0)
          const expensesTotalPaid = (flTaxPaid ? flTaxAmount : 0) + expenses.filter(e => isValidDate(e.payment_date)).reduce((s, e) => s + expenseLine(e), 0)

          currentProfit += totalPaid - expensesTotalPaid
          finalProfit += totalIncomeAll - expensesTotalGlobal
          paymentsBalance += totalIncomeAll - totalPaid
          expensesBalance += expensesTotalPaid - expensesTotalGlobal
          sumExpensesPaid += expensesTotalPaid
          sumExpensesGlobal += expensesTotalGlobal
          const cm = clientMoney(grandTotal, totalPaid)
          if (cm.status === 'TO_RECEIVE') toReceive += cm.amount
          toPay += ourMoney(expenses.filter(e => !isValidDate(e.payment_date)).reduce((s, e) => s + expenseLine(e), 0)).amount
        }
      }

      const currentProfitPct = sumExpensesPaid > 0 ? (currentProfit / sumExpensesPaid) * 100 : 0
      const finalProfitPct = sumExpensesGlobal > 0 ? (finalProfit / sumExpensesGlobal) * 100 : 0

      // Atividade (01/10/2026 — «last activity 1st») = a mais nova entre: cliente, rides dele, TODAS as invoices dele
      // (criadas/alteradas), cada linha dentro delas (renda, despesa, item, serviço, nota) e o dyno dos rides.
      const [atividadeDentro, ultimoDyno] = await Promise.all([atividadeDentroP, ultimoDynoP])
      const lastActivity = maisRecente(
        client.created_at, client.updated_at,
        ...(ridesOwned || []).flatMap(r => [r.created_at, r.updated_at]),
        ...invoiceList.flatMap((inv: any) => [inv.created_at, inv.updated_at]),
        atividadeDentro, ultimoDyno,
      )
      const activityTime = msAtividade(lastActivity)

      // Badges reflect the most recently touched invoice across this client's rides + shopping.
      const latestInv = [...invoiceList].sort((a: any, b: any) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))[0] as any
      return {
        ...client,
        _hasInvoices: invoiceIds.length > 0,
        _toReceive: toReceive,
        _toPay: toPay,
        _activityTime: activityTime,
        _lastActivity: lastActivity,
        _currentProfit: currentProfit,
        _currentProfitPct: currentProfitPct,
        _finalProfit: finalProfit,
        _finalProfitPct: finalProfitPct,
        _paymentsBalance: paymentsBalance,
        _expensesBalance: expensesBalance,
      }
    }))

    // Mais recente primeiro, em milissegundos (01/10/2026 — «last activity 1st»); a busca filtra esta ordem.
    withStats.sort((a, b) => msAtividade(b._lastActivity) - msAtividade(a._lastActivity))

    setClients(withStats)
    setLoading(false)
  }

  async function removeClient(id: string) {
    const { error } = await supabase.from('clients').delete().eq('id', id)
    if (error) { alert(error.message); return }
    setConfirmId(null)
    loadClients()
  }

  // Format by country: US -> +1 (XXX) XXX-XXXX, Brazil -> +55 (XX) XXXXX.XXXX.

  // Search by client name or code.
  const q = search.trim().toLowerCase()
  const filtered = clients.filter((c: any) => !q || (c.name || '').toLowerCase().includes(q) || clientCode(c).toLowerCase().includes(q))

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />

      {confirmId && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-sm w-full mx-4">
            <h2 className="text-2xl font-bold mb-2">Remove Client</h2>
            <p className="text-gray-400 text-lg mb-8">Are you sure you want to remove this client? This action cannot be undone.</p>
            <div className="flex gap-4">
              <button onClick={() => setConfirmId(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-xl">CANCEL</button>
              <button onClick={() => removeClient(confirmId)} className="flex-1 bg-red-700 hover:bg-red-600 px-5 py-4 rounded-2xl font-bold text-xl">REMOVE</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-8 gap-4 flex-wrap">
        <h1 className="text-4xl font-bold">{mode === 'quote' ? 'QUOTE' : mode === 'shop' ? 'SHOP' : 'PROJECT'} CLIENTS ({filtered.length})</h1>
        <div className="flex items-center gap-3 flex-wrap">
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search clients…" className="bg-gray-800 border border-gray-700 rounded-2xl px-5 py-4 text-lg w-72" />
          <Link href={`/clients/new?mode=${mode}`} className="bg-green-700 hover:bg-green-600 px-6 py-4 rounded-2xl text-xl font-bold">ADD A NEW CLIENT</Link>
        </div>
      </div>

      {loading ? (
        <p className="text-2xl text-gray-400">Loading...</p>
      ) : filtered.length === 0 ? (
        <p className="text-2xl text-gray-400">No clients yet.</p>
      ) : (
        <div className="space-y-5">
          {filtered.map((client) => (
            <div key={client.id} className="bg-gray-900 border border-gray-800 rounded-3xl p-6 flex items-center justify-between gap-6">
              <div className="flex-1 min-w-0">
                <h2 className="text-2xl font-bold mb-1">{clientCode(client)} — {client.name} <GradeBadge grade={client.grade} note={client.grade_note} /></h2>
                <p className="text-lg text-gray-400">{client.email || '-'}</p>
                <p className="text-lg text-gray-400">{formatPhone(client.phone, client.country)}</p>
                <p className="text-lg text-gray-400">{[client.city, client.state, client.zip].filter(Boolean).join(', ')}</p>
                {client.country && <p className="text-lg text-gray-400">{client.country}</p>}
                {rotuloAtividade(client._lastActivity) && <p className="text-sm text-gray-500">{rotuloAtividade(client._lastActivity)}</p>}

                {client._hasInvoices && (
                  <div className="flex gap-3 mt-3 flex-wrap">
                    {client._toReceive > 0.009 && <span className={`px-3 py-1 rounded-full text-sm font-bold ${CLIENT_MONEY_CLASS.TO_RECEIVE}`}>TO RECEIVE {formatUSD(client._toReceive)}</span>}
                    {client._toPay > 0.009 && <span className={`px-3 py-1 rounded-full text-sm font-bold ${OUR_MONEY_CLASS.TO_PAY}`}>TO PAY {formatUSD(client._toPay)}</span>}
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${client._currentProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
                      CURRENT CASH FLOW: {formatUSD(client._currentProfit)} / {client._currentProfitPct.toFixed(1)}%
                    </span>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${client._paymentsBalance > 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
                      DUE by CLIENTS: {formatUSD(client._paymentsBalance)}
                    </span>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${client._finalProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
                      FINAL MARKUP: {formatUSD(client._finalProfit)} / {client._finalProfitPct.toFixed(1)}%
                    </span>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${client._expensesBalance < 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
                      DUE by GZ28US: {formatUSD(client._expensesBalance)}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex gap-3 flex-wrap shrink-0">
                <Link href={`/clients/${client.id}`} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold">VIEW</Link>
                <Link href={`/clients/edit/${client.id}`} className="bg-blue-700 hover:bg-blue-600 px-5 py-3 rounded-2xl font-bold">EDIT</Link>
                <button onClick={() => setConfirmId(client.id)} className="bg-red-700 hover:bg-red-600 px-5 py-3 rounded-2xl font-bold">REMOVE</button>
                <Link href={`/rides?mode=${mode}&client=${client.id}`} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold">RIDES</Link>
                <Link href={`/clients/${client.id}/invoices`} className="bg-gray-700 hover:bg-gray-600 px-5 py-3 rounded-2xl font-bold">{mode === 'quote' ? 'SHOPPING QUOTES' : 'SHOPPING INVOICES'}</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
