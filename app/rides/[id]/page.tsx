'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import { supabase } from '@/lib/supabase'
import { docMoneyFor, primeApproved } from '@/lib/money'
import { BASE_PATH, formatPhone, toWaNumber, carDestiny, insuresCar, isOurCar, isClientTitledCar, clientSpeaksPortuguese, realEdition } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { plateStatus, fmtPlateExpiry, PLATE_RENEWAL_URL } from '@/lib/plateExpiry'
import { OrderChip, DeliverChip, DeliverFields, hasDeliverChip, normCancelStatus, DELIVER_COLUMNS, type DeliverChipRow, type CancelStatus } from '@/components/DeliverChip'
import { hiddenPayers } from '@/lib/payerRule'
import { soOQueConta, despesasQueContam, foraDoDinheiro, valorDespesa, valorItem } from '@/lib/estorno'
import HptLicensesBox from '@/components/HptLicensesBox'

type Ride = {
  id: string
  project_code: string
  project_name: string | null
  manufacturer: string | null
  brand: string | null
  model: string | null
  version: string | null
  special_edition: string | null
  body_style?: string | null
  transmission: string | null
  color: string | null
  vin: string | null
  plate: string | null
  plate_expiry: string | null
  year: number | null
  photo_url: string | null
  client_id: string | null
  title_scope: string | null
  admission_mileage: number | null
  exported: boolean | null
  show_on_site?: boolean | null
  title_transferred: boolean | null
  insurance_company: string | null
  insurance_policy: string | null
  insurance_expiry: string | null
  title_notes: string | null
}

type Client = {
  id: string
  name: string
  email: string | null
  phone: string | null
  instagram: string | null
  facebook: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  country: string | null
  preferred_message_method: string | null
}

type Invoice = {
  id: string
  invoice_code: string
  entry_date: string | null
  delivery_date: string | null
  service: string | null
  mileage: number | null
  florida_taxes: number | null
  global_discount: number | null
  fl_tax_expense_date: string | null
}

// DESPESA DO CARRO DA FROTA (Márcio, 27/ago/2026). Vive em invoice_expenses,
// como sempre viveu — o carro do FLEET não mostra invoice na tela, mas é lá que
// o gasto dele mora, e é de lá que o card do ASSETS lê. Nenhuma tabela nova.
// O RASTREIO NÃO SE REDIGITA AQUI. DeliverChipRow traz o bloco inteiro
// (picked_up, tracking_number, carrier, eta, delivered_at, last_event,
// payment_date) e o compilador cobra que o select o traga por inteiro. A lista
// à mão que existia aqui esquecia eta e last_event: o badge saía sem o
// "ETA ..." e sem o tooltip do último evento — mesmo defeito de formato que
// apagava o DELIVERED nas telas de edição.
type FleetExp = DeliverChipRow & {
  id: string; item: string | null; supplier: string | null
  price: number; quantity: number; tax: number; extra: number; item_discount: number
  expense_date: string | null; payment_date: string | null
  paid_to?: string | null   // o EDIT precisa saber se o PAID TO escondido está vazio antes de marcar PAID
  // ORDER NUMBER é SAGRADO (29/ago/2026): a despesa da frota também nasce com
  // o pedido. E o RASTREIO mora na MESMA linha desde a virada de chave do mesmo
  // dia — "o tracking, carrier e o que quer que seja necessario pra rastrear
  // agora vive como coluna nova da tabela dos itens comprados, na origem".
  order_number: string | null
  // Degrau 1 da cascata: peça DOADA vinda do estoque não foi comprada e não
  // acende badge. Vem no select de propósito — sem ela a derivação não veria.
  stock_source_type: string | null
}
const expLine = (e: FleetExp) =>
  // item_discount é PERCENTUAL, não moeda — ver expLine em lib/financials.ts e a
  // régua em invoices/edit:1384. `price` já é o custo líquido; subtrair o percentual
  // aqui tirava reais do custo e inflava o lucro.
  (Number(e.price) || 0) * (Number(e.quantity) || 1) + (Number(e.tax) || 0) + (Number(e.extra) || 0)
// wasPaid/paidTo: como a despesa estava ANTES do EDIT — decidem se o PAID TO escondido nasce
// neste salvamento (hiddenPayers). Linha nova não usa: nasce com ele no insert.
const emptyExpForm = { id: '', item: '', supplier: '', amount: '', date: '', paid: true, orderNumber: '', pickedUp: false, cancelStatus: null as CancelStatus | null, tracking: '', carrier: '', wasPaid: false, paidTo: '' }

type Stats = {
  currentProfit: number
  currentProfitPct: number
  finalProfit: number
  finalProfitPct: number
  paymentsBalance: number
  expensesBalance: number
  expensesTotalPaid: number
  expensesTotalGlobal: number
}

function formatUSD(v: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v)
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

function isValidDate(d: string | null) { return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) }

export default function ViewRidePage() {
  const params = useParams()
  const rideId = String(params.id)

  const [loading, setLoading] = useState(true)
  const [ride, setRide] = useState<Ride | null>(null)
  const [client, setClient] = useState<Client | null>(null)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [invoiceStats, setInvoiceStats] = useState<Record<string, Stats>>({})
  const [fleetExps, setFleetExps] = useState<FleetExp[]>([])
  const [expForm, setExpForm] = useState<typeof emptyExpForm | null>(null)
  const [savingExp, setSavingExp] = useState(false)
  const [confirmExpId, setConfirmExpId] = useState<string | null>(null)
  const [sendingPic, setSendingPic] = useState(false)
  const [picSent, setPicSent] = useState(false)

  useEffect(() => { loadAll() }, [])

  // PIC FROM CLIENT — send the client a link to a login-free page (/rides/self/[id])
  // where they upload their favorite photo of THIS car; it becomes the ride photo.
  // Delivered by the client's PREFERRED method (honor it — never force WhatsApp):
  //   WhatsApp -> automatic via /api/whatsapp (per-client `to`, country-aware)
  //   SMS / E-Mail -> opens the local composer pre-filled with the link
  //   Instagram -> copies the link + opens the client's DM
  // The message is in the client's language and carries only this one link.
  async function handleSendPic() {
    if (!client) return
    const method = client.preferred_message_method || 'WhatsApp'
    const link = `${window.location.origin}${BASE_PATH}/rides/self/${rideId}`
    const firstName = (client.name || '').split(' ')[0]
    const isPT = clientSpeaksPortuguese(client.country)
    // WhatsApp uses *bold*/_italic_ markdown; SMS / E-Mail / Instagram use plain text.
    const waBody = isPT
      ? `Oi${firstName ? ` ${firstName}` : ''}! 👋\n\nQueremos a sua foto favorita do seu carro para o registro na *_GZ28 V8 SpeedShop_*. É só abrir o link, escolher a foto e tocar em *ENVIAR FOTO*:\n\n${link}\n\nObrigado! 📸`
      : `Hi${firstName ? ` ${firstName}` : ''}! 👋\n\nWe'd love your favorite picture of your car for your record at *_GZ28 V8 SpeedShop_*. Just open the link, choose the photo and tap *SEND PHOTO*:\n\n${link}\n\nThank you! 📸`
    const plain = waBody.replace(/[*_]/g, '')
    const flashSent = () => { setPicSent(true); setTimeout(() => setPicSent(false), 3000) }
    const notifyGroup = () => { void (async () => { await fetch(`${BASE_PATH}/api/whatsapp`, {
      method: 'POST', headers: await sessionHeaders(),
      body: JSON.stringify({ body: `📸 *CAR PHOTO — LINK SENT TO CLIENT*\n${client.name || '—'}\nThe system asked the client for their favorite car photo (via ${method}). Awaiting the upload.` }),
    }) })().catch(() => {}) }

    if (method === 'SMS') {
      if (!client.phone) { alert('This client has no phone on file.\nAdd a number first (client EDIT).'); return }
      window.location.href = `sms:${client.phone}?&body=${encodeURIComponent(plain)}`
      notifyGroup(); flashSent(); return
    }
    if (method === 'E-Mail') {
      // Sent BY THE APP (Graph, HTML with a clickable button) — mailto: made
      // plain-text emails with dead links (31/jul, Johnny/NiteKing case).
      if (!client.email) { alert('This client has no email on file.\nAdd an email first (client EDIT).'); return }
      setSendingPic(true)
      try {
        const r = await fetch(`${BASE_PATH}/api/mail/client`, {
          method: 'POST', headers: await sessionHeaders(),
          body: JSON.stringify({ kind: 'car-photo', id: rideId }),
        })
        const d = await r.json().catch(() => ({}))
        if (!d.ok) { alert('E-mail send failed:\n' + (d.error || `HTTP ${r.status}`)); return }
        notifyGroup(); flashSent()
      } finally { setSendingPic(false) }
      return
    }
    if (method === 'Instagram') {
      try { await navigator.clipboard.writeText(plain) } catch {}
      const handle = (client.instagram || '').replace(/^@/, '').trim()
      window.open(handle ? `https://instagram.com/${handle}` : 'https://www.instagram.com/direct/inbox/', '_blank')
      alert('Link copied. Open the client’s Instagram DM and paste to send.')
      notifyGroup(); flashSent(); return
    }
    if (method === 'Facebook') {
      try { await navigator.clipboard.writeText(plain) } catch {}
      const fb = (client.facebook || '').trim()
      let url = 'https://www.facebook.com/messages/'
      if (fb) {
        if (/^https?:\/\//i.test(fb)) url = fb
        else if (fb.includes('facebook.com')) url = `https://${fb.replace(/^\/+/, '')}`
        else url = `https://www.facebook.com/${fb.replace(/^@/, '').trim()}`
      }
      window.open(url, '_blank')
      alert('Link copied. Open the client’s Facebook / Messenger and paste to send.')
      notifyGroup(); flashSent(); return
    }

    // WhatsApp (default) — automatic via UltraMsg.
    const to = toWaNumber(client.phone, client.country)
    if (!to) { alert('This client has no phone / WhatsApp number on file.\nAdd a number first (client EDIT).'); return }
    setSendingPic(true)
    try {
      const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
        method: 'POST', headers: await sessionHeaders(),
        body: JSON.stringify({ to, body: waBody }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        const detail = typeof data?.detail?.error === 'object' ? JSON.stringify(data.detail.error) : String(data?.detail?.error || data?.error || `HTTP ${res.status}`)
        alert('Could not send the link:\n' + detail); return
      }
      flashSent(); notifyGroup()
    } catch (e) {
      alert('Failed to send: ' + String(e))
    } finally {
      setSendingPic(false)
    }
  }

  // Todas as despesas do carro, de todas as invoices dele, mais recente primeiro.
  async function loadFleetExps(invoiceIds: string[]) {
    // A COLUNA `nature` NASCE NUMA MIGRATION QUE RODA À MÃO — e enquanto ela não
    // roda, o PostgREST devolve 400/42703, não lista vazia. Sem este desvio, esta
    // tela jurava "EXPENSES (0) · $0.00" em cima de US$ 202.087 de frota, e ainda
    // recarregava depois de salvar, fazendo a despesa recém-lançada sumir.
    const COLS = 'id, item, supplier, price, quantity, tax, extra, item_discount, expense_date, payment_date, paid_to, order_number, stock_source_type, ' + DELIVER_COLUMNS
    let { data, error } = await supabase.from('invoice_expenses').select(COLS).in('invoice_id', invoiceIds)
    if (error?.code === '42703' && /\bnature\b/.test(String(error.message || ''))) {
      ({ data, error } = await supabase.from('invoice_expenses').select(COLS.replace(/,\s*nature\b/, '')).in('invoice_id', invoiceIds))
    }
    // ERRO NUNCA VIRA LISTA VAZIA: some com a lista é mentira silenciosa.
    if (error) { console.error('[frota] despesas não carregaram:', error); return }
    // O select monta a lista de colunas concatenando DELIVER_COLUMNS, e aí o
    // supabase-js perde a inferência da linha — daí o unknown no meio.
    const list = (data || []) as unknown as FleetExp[]
    list.sort((a, b) => String(b.payment_date || b.expense_date || '').localeCompare(String(a.payment_date || a.expense_date || '')))
    setFleetExps(list)
  }

  async function saveFleetExp() {
    if (!expForm) return
    if (!expForm.item.trim()) { alert('Descreva a despesa.'); return }
    const amount = parseFloat(expForm.amount)
    if (!(amount > 0)) { alert('Informe o valor.'); return }
    // A data é a do PAGAMENTO (lei do Márcio): quando pago, ela vale para as
    // duas colunas; não pago, fica só como data do lançamento.
    const d = /^\d{4}-\d{2}-\d{2}$/.test(expForm.date) ? expForm.date : null
    const row = {
      item: expForm.item.trim(),
      supplier: expForm.supplier.trim() || null,
      price: amount, quantity: 1,
      expense_date: d,
      payment_date: expForm.paid ? d : null,
      // ORDER NUMBER sagrado: o form da frota registra o pedido junto.
      order_number: expForm.orderNumber.trim() || null,
      // O ÚNICO campo da cascata que se grava. Despesa não paga continua sem
      // badge — quem corta é a derivação, lendo payment_date. Rastreio digitado
      // sobe para SHIPPED sozinho, sem status nenhum ser escrito.
      picked_up: expForm.pickedUp,
      // CANCELAMENTO (30/ago/2026): grava SÓ este campo — payment_date é do
      // botão PAID/NOT PAID, decisão humana à parte.
      cancel_status: expForm.cancelStatus,
      tracking_number: expForm.tracking.trim() || null,
      carrier: expForm.carrier.trim() || null,
    }
    setSavingExp(true)
    try {
      if (expForm.id) {
        // EDIT que marca PAID numa despesa que estava sem pagamento: o PAID TO escondido nasce
        // junto (GZ28US, só se vazio — hiddenPayers). Fora disso a edição não mexe em pagador.
        const hidden = hiddenPayers('invoice_expenses', { paid: expForm.wasPaid, paid_to: expForm.paidTo }, !!row.payment_date)
        const { error } = await supabase.from('invoice_expenses').update({ ...row, ...hidden }).eq('id', expForm.id)
        if (error) { alert(error.message); return }
      } else {
        // Sem invoice não há onde pendurar o gasto — o carro da frota sempre tem
        // a sua (a mais antiga é a conta do carro).
        if (!invoices.length) { alert('Este carro não tem invoice para receber a despesa.'); return }
        // Linha NOVA de invoice: PAID TO nasce GZ28US, escondido (Márcio, 11/set) — o mesmo
        // formulário da frota em /goods. Sem PAID FROM aqui: quem pagou segue pergunta do Data Checker.
        const { error } = await supabase.from('invoice_expenses').insert([{ ...row, invoice_id: invoices[0].id, ...hiddenPayers('invoice_expenses', null, !!row.payment_date) }])
        if (error) { alert(error.message); return }
      }
      setExpForm(null)
      await loadFleetExps(invoices.map(i => i.id))
    } finally { setSavingExp(false) }
  }

  async function removeFleetExp(id: string) {
    const { error } = await supabase.from('invoice_expenses').delete().eq('id', id)
    if (error) { alert(error.message); return }
    setConfirmExpId(null)
    await loadFleetExps(invoices.map(i => i.id))
  }

  async function loadAll() {
    const { data: rideData } = await supabase.from('rides').select('*').eq('id', rideId).single()
    if (!rideData) { setLoading(false); return }
    setRide(rideData)

    let clientRow: any = null
    if (rideData.client_id) {
      const { data: clientData } = await supabase.from('clients').select('*').eq('id', rideData.client_id).single()
      if (clientData) { setClient(clientData); clientRow = clientData }
    }

    const { data: invoicesData } = await supabase
      .from('invoices').select('*').eq('ride_id', rideId).order('invoice_code', { ascending: true })
    if (invoicesData) {
      setInvoices(invoicesData)
      if (isOurCar(rideData.title_scope) && invoicesData.length) {
        await loadFleetExps(invoicesData.map((i: any) => i.id))
      }


      const stats: Record<string, Stats> = {}
      await Promise.all(invoicesData.map(async (inv) => {
        await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
        const [paymentsRes, expensesRes, partsRes, servicesRes] = await Promise.all([
          supabase.from('invoice_incomes').select('amount, payment_date, paid_at').eq('invoice_id', inv.id),
          // cancel_status (+ order_number da despesa): estornado sai do total pela régua de lib/estorno.ts (14/set/2026).
          supabase.from('invoice_expenses').select('price, quantity, payment_date, tax, extra, order_number, cancel_status, paid_to').eq('invoice_id', inv.id),
          supabase.from('invoice_items').select('unit_price, quantity, cancel_status').eq('invoice_id', inv.id),
          supabase.from('invoice_services').select('price').eq('invoice_id', inv.id),
        ])

        const partsVivos = soOQueConta(partsRes.data || [], valorItem, () => inv.id)
        const expensesVivas = despesasQueContam(expensesRes.data || [], valorDespesa, () => inv.id)
        const partsSubTotal = partsVivos.reduce((s, p) => s + (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 0), 0)
        // FL SALES TAX PELA LEI (lib/flTax): OWNER & DESTINATION deste carro, senão o endereço do dono
        const money = docMoneyFor(inv, rideData.title_scope, clientRow, partsVivos.map((p: any) => (parseFloat(p.unit_price) || 0) * (parseFloat(p.quantity) || 0)), (servicesRes.data || []).map((sv: any) => parseFloat(sv.price) || 0))
        const floridaTaxesAmount = money.tax
        const grandTotal = money.grand

        // Edit-page math: income counts only payments marked PAID (paid_at);
        // expenses include each item's qty, Tax and Extra Costs, plus the
        // Florida parts tax GZ28 owes.
        const totalPaid = (paymentsRes.data || []).filter(p => !!p.paid_at).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)
        const totalIncomeAll = (paymentsRes.data || []).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)
        const expenseLine = (e: any) => (parseFloat(e.price) || 0) * (parseFloat(e.quantity) || 1) + (parseFloat(e.tax) || 0) + (parseFloat(e.extra) || 0)
        const flTaxAmount = floridaTaxesAmount
        const flTaxPaid = isValidDate(inv.fl_tax_expense_date)
        const expensesTotalGlobal = flTaxAmount + expensesVivas.reduce((s, e) => s + expenseLine(e), 0)
        const expensesTotalPaid = (flTaxPaid ? flTaxAmount : 0) + expensesVivas.filter(e => isValidDate(e.payment_date)).reduce((s, e) => s + expenseLine(e), 0)

        const currentProfit = totalPaid - expensesTotalPaid
        const finalProfit = totalIncomeAll - expensesTotalGlobal
        stats[inv.id] = {
          currentProfit,
          currentProfitPct: expensesTotalPaid > 0 ? (currentProfit / expensesTotalPaid) * 100 : 0,
          finalProfit,
          finalProfitPct: expensesTotalGlobal > 0 ? (finalProfit / expensesTotalGlobal) * 100 : 0,
          paymentsBalance: totalIncomeAll - totalPaid,
          expensesBalance: expensesTotalPaid - expensesTotalGlobal,
          expensesTotalPaid,
          expensesTotalGlobal,
        }
      }))
      setInvoiceStats(stats)
    }

    setLoading(false)
  }

  function getStatus(deliveryDate: string | null) {
    if (!deliveryDate) return 'OPEN'
    const today = new Date(); today.setHours(0, 0, 0, 0)
    return new Date(deliveryDate + 'T00:00:00') <= today ? 'CLOSED' : 'OPEN'
  }

  if (loading) return (
    <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-2xl text-gray-400">Loading...</p></main>
  )
  if (!ride) return (
    <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-2xl text-gray-400">Ride not found.</p></main>
  )

  // Consolidated across the ride's HIRED invoices (quotes never count — lib/invoiceStage.ts).
  const reportReadyStats = invoices
    .filter((inv: any) => !!inv.hiring_date)
    .map((inv: any) => invoiceStats[inv.id])
    .filter(Boolean)
  const agg = reportReadyStats.reduce((a, v) => ({
    currentProfit: a.currentProfit + v.currentProfit,
    finalProfit: a.finalProfit + v.finalProfit,
    paymentsBalance: a.paymentsBalance + v.paymentsBalance,
    expensesBalance: a.expensesBalance + v.expensesBalance,
    sumExpensesPaid: a.sumExpensesPaid + v.expensesTotalPaid,
    sumExpensesGlobal: a.sumExpensesGlobal + v.expensesTotalGlobal,
  }), { currentProfit: 0, finalProfit: 0, paymentsBalance: 0, expensesBalance: 0, sumExpensesPaid: 0, sumExpensesGlobal: 0 })
  const aggCurrentPct = agg.sumExpensesPaid > 0 ? (agg.currentProfit / agg.sumExpensesPaid) * 100 : 0
  const aggFinalPct = agg.sumExpensesGlobal > 0 ? (agg.finalProfit / agg.sumExpensesGlobal) * 100 : 0

  const rowClass = 'flex items-center justify-between gap-4 px-4 py-3 border-b border-gray-700 last:border-0'
  const labelClass = 'text-gray-400 font-bold'
  const sectionClass = 'bg-gray-900 border border-gray-700 rounded-2xl overflow-hidden'
  const fleetFora = foraDoDinheiro(fleetExps, expLine, () => ride.id)   // estornada: riscada e fora do total (lib/estorno.ts)

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />

      {/* Standard: title + action buttons on the top line, filters/badges below. */}
      <div className="mb-8">
        <div className="flex items-center justify-between gap-4 flex-wrap mb-3">
          <h1 className="text-4xl font-bold">{ride.project_code}{(ride as any).pinned ? ' 📌' : ''}{ride.project_name ? ` — ${ride.project_name}` : ''}{ride.show_on_site && /^US\.\d{3,4}$/i.test((ride.project_code || '').trim()) && <span title="Shows on the public performance page of gz28br.com. No owner, no money. Change it in EDIT." className="ml-3 align-middle px-3 py-1 rounded-full text-sm font-bold bg-emerald-900 text-emerald-300">ON SITE</span>}</h1>
          <div className="flex gap-3 flex-wrap justify-end">
            {/* Pedir foto ao "cliente" de um carro NOSSO não faz sentido: o
                cliente seria a própria LLC. Some junto com a seção CLIENT. */}
            {client && !isOurCar(ride.title_scope) && (
              <button onClick={handleSendPic} disabled={sendingPic || picSent} className={`disabled:opacity-60 px-6 py-4 rounded-2xl text-xl font-bold ${picSent ? 'bg-green-600' : 'bg-fuchsia-700 hover:bg-fuchsia-600'}`}>{sendingPic ? 'SENDING…' : picSent ? '✓ SENT' : '📸 PIC FROM CLIENT'}</button>
            )}
            {/* BACK levaria pra /rides, onde o carro do FLEET nem aparece mais. */}
            {!isOurCar(ride.title_scope) && (
              <Link href="/rides" className="bg-gray-700 hover:bg-gray-600 px-6 py-4 rounded-2xl text-xl font-bold">BACK</Link>
            )}
            <Link href={`/rides/edit/${rideId}`} className="bg-blue-700 hover:bg-blue-600 px-6 py-4 rounded-2xl text-xl font-bold">EDIT</Link>
            {!isOurCar(ride.title_scope) && (
              <Link href={`/rides/${rideId}/invoices`} className="bg-gray-600 hover:bg-gray-500 px-6 py-4 rounded-2xl text-xl font-bold">INVOICES</Link>
            )}
            {isOurCar(ride.title_scope) && (
              <button type="button" onClick={() => setExpForm({ ...emptyExpForm, date: new Date().toISOString().slice(0, 10) })} className="bg-green-700 hover:bg-green-600 px-6 py-4 rounded-2xl text-xl font-bold">+ ADD EXPENSE</button>
            )}
            <Link href={`/rides/${rideId}/performance`} className="bg-red-700 hover:bg-red-600 px-6 py-4 rounded-2xl text-xl font-bold">PERFORMANCE</Link>
          </div>
        </div>
        {/* Carro do FLEET não tem ITEM, SERVICE nem INCOME — só despesa (Márcio,
            27/ago/2026). Sem receita não existe markup, nem cliente devendo:
            estes selos falariam de um lucro que nunca vai existir, e -100% em
            todos eles é ruído, não informação. O gasto do carro está no FLEET,
            dentro de ASSETS. */}
        {!isOurCar(ride.title_scope) && (
        <div className="flex gap-3 flex-wrap">
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.currentProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
            CURRENT CASH FLOW: {formatUSD(agg.currentProfit)} / {aggCurrentPct.toFixed(1)}%
          </span>
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.paymentsBalance > 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
            DUE by CLIENTS: {formatUSD(agg.paymentsBalance)}
          </span>
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.finalProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
            FINAL MARKUP: {formatUSD(agg.finalProfit)} / {aggFinalPct.toFixed(1)}%
          </span>
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${agg.expensesBalance < 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
            DUE by GZ28US: {formatUSD(agg.expensesBalance)}
          </span>
        </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 max-w-2xl">

        {/* PHOTO */}
        {ride.photo_url && (
          <div className="rounded-2xl overflow-hidden border border-gray-700">
            <img src={ride.photo_url} alt={ride.project_name || ride.project_code} className="w-full max-h-80 object-cover" />
          </div>
        )}

        {/* VEHICLE */}
        <div>
          <label className="block mb-3 text-lg font-bold">VEHICLE</label>
          <div className={sectionClass}>
            {(ride.manufacturer || ride.brand) && <div className={rowClass}><span className={labelClass}>MAKE / BRAND</span><span className="font-bold">{[ride.manufacturer, ride.brand].filter(Boolean).join(' / ')}</span></div>}
            {ride.model && <div className={rowClass}><span className={labelClass}>MODEL</span><span className="font-bold">{ride.model}{ride.version ? ` — ${ride.version}` : ''}</span></div>}
            {ride.body_style && <div className={rowClass}><span className={labelClass}>BODY</span><span className="font-bold">{ride.body_style}</span></div>}
            {ride.year && <div className={rowClass}><span className={labelClass}>YEAR</span><span className="font-bold">{ride.year}</span></div>}
            {ride.transmission && <div className={rowClass}><span className={labelClass}>TRANSMISSION</span><span className="font-bold">{ride.transmission}</span></div>}
            {ride.color && <div className={rowClass}><span className={labelClass}>COLOR</span><span className="font-bold">{ride.color}</span></div>}
            {ride.vin && <div className={rowClass}><span className={labelClass}>VIN</span><span className="font-bold">{ride.vin}</span></div>}
            {ride.plate && <div className={rowClass}><span className={labelClass}>PLATE</span><span className="font-bold">{ride.plate}</span></div>}
            {/* Registration expiry + status; the renewal link shows once it's due or late. */}
            {ride.plate_expiry && (() => { const st = plateStatus(ride.plate_expiry); return (
              <div className={rowClass}>
                <span className={labelClass}>PLATE EXPIRY</span>
                <span className="font-bold flex items-center gap-2 flex-wrap justify-end">
                  {fmtPlateExpiry(ride.plate_expiry)}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${st.cls}`}>{st.label}</span>
                  {(st.state === 'due' || st.state === 'expired') && (
                    <a href={PLATE_RENEWAL_URL} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline text-sm font-bold">RENEW</a>
                  )}
                </span>
              </div>
            ) })()}
            {realEdition(ride?.special_edition) && <div className={rowClass}><span className={labelClass}>PACK</span><span className="font-bold">{realEdition(ride?.special_edition)}</span></div>}
          </div>
        </div>

        {/* HP TUNERS LICENSES — aparelhos pareados com o carro (Márcio, 19/12/2026) */}
        <HptLicensesBox rideId={rideId} />

        {/* TITLE & DOCS — who OWNS this car and who handles its paperwork (US-only).
            The seven destinations live in lib/utils CAR_DESTINY (OWNER & DESTINATION, 27/set/2026). USA / CLIENT are an
            American client's own car — never in our name, nothing tracked. EXPORT is
            the ONLY in-our-name-but-not-ours case (until it ships; Alcatraz exception:
            a dealership may have charged the taxes and transferred anyway). OWN and
            TOOL are ours and carry onto the balance sheet. */}
        {ride.title_scope && (
          <div>
            <label className="block mb-3 text-lg font-bold">TITLE &amp; DOCS</label>
            <div className={sectionClass}>
              <div className={rowClass}>
                <span className={labelClass}>OWNER &amp; DESTINATION</span>
                <span className="flex items-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-sm font-bold ${carDestiny(ride.title_scope)?.cls || 'bg-gray-700 text-gray-300'}`}>
                    {carDestiny(ride.title_scope)?.badge || 'OWNER HANDLES'}
                  </span>
                  {ride.exported && <span className="px-3 py-1 rounded-full text-sm font-bold bg-sky-900 text-sky-300">EXPORTED</span>}
                </span>
              </div>
              {ride.admission_mileage != null && (
                <div className={rowClass}>
                  <span className={labelClass}>ADMISSION MILEAGE</span>
                  <span className="font-bold flex items-center gap-2">
                    {Number(ride.admission_mileage).toLocaleString('en-US')} mi
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${Number(ride.admission_mileage) < 100 ? 'bg-emerald-950 text-emerald-400' : 'bg-gray-700 text-gray-300'}`}>{Number(ride.admission_mileage) < 100 ? 'DELIVERY MILES' : 'USED'}</span>
                  </span>
                </div>
              )}
              {!isClientTitledCar(ride.title_scope) && ride.title_scope !== 'PART_OUT' && (
                <div className={rowClass}>
                  <span className={labelClass}>TITLE</span>
                  <span className="font-bold">
                    {ride.title_transferred
                      ? 'Titled to GZ28US LLC (taxes paid)'
                      : ride.title_scope === 'EXPORT' ? 'Not transferred — endorsed title goes to the exporter' : 'Transfer pending'}
                  </span>
                </div>
              )}
              {insuresCar(ride.title_scope) && (ride.insurance_company || ride.insurance_policy) && (
                <div className={rowClass}>
                  <span className={labelClass}>INSURANCE</span>
                  <span className="font-bold">{[ride.insurance_company, ride.insurance_policy ? `#${ride.insurance_policy}` : null].filter(Boolean).join(' ')}</span>
                </div>
              )}
              {insuresCar(ride.title_scope) && ride.insurance_expiry && (() => { const st = plateStatus(ride.insurance_expiry); return (
                <div className={rowClass}>
                  <span className={labelClass}>INSURANCE EXPIRY</span>
                  <span className="font-bold flex items-center gap-2 flex-wrap justify-end">
                    {fmtPlateExpiry(ride.insurance_expiry)}
                    {st.state !== 'none' && <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${st.cls}`}>{st.label}</span>}
                  </span>
                </div>
              ) })()}
              {ride.title_notes && <div className={rowClass}><span className={labelClass}>NOTES</span><span className="font-bold text-right">{ride.title_notes}</span></div>}
            </div>
          </div>
        )}

        {/* EXPENSES — o gasto do carro da frota, uma linha por despesa, no
            mesmo formato do GOOD EXPENSES. É a única coisa que um carro nosso
            tem: sem item, sem serviço, sem receita. */}
        {isOurCar(ride.title_scope) && (
          <div>
            <div className="flex items-baseline justify-between gap-4 mb-3">
              <label className="block text-lg font-bold">EXPENSES ({fleetExps.length})</label>
              {/* Estornada (lib/estorno.ts, 14/set/2026) fica na lista, riscada, e sai do total. Todas as despesas são do MESMO carro. */}
              <span className="text-xl font-bold">{formatUSD(despesasQueContam(fleetExps, expLine, () => ride.id).reduce((a, e) => a + expLine(e), 0))}</span>
            </div>

            {expForm && (
              <div className="bg-gray-900 border border-blue-700 rounded-2xl p-5 mb-4 space-y-4">
                <h3 className="text-xl font-bold">{expForm.id ? 'EDIT EXPENSE' : 'NEW EXPENSE'}</h3>
                <div>
                  <label className="block mb-2 text-sm text-gray-400">WHAT</label>
                  <input value={expForm.item} onChange={(e) => setExpForm({ ...expForm, item: e.target.value })} placeholder="Ex.: pneus, seguro, pedágio" className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-2 text-sm text-gray-400">SUPPLIER</label>
                    <input value={expForm.supplier} onChange={(e) => setExpForm({ ...expForm, supplier: e.target.value })} className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg" />
                  </div>
                  {/* ORDER NUMBER é SAGRADO: dado da COMPRA, mora ao lado do fornecedor. */}
                  <div>
                    <label className="block mb-2 text-sm text-gray-400">ORDER NUMBER</label>
                    <input value={expForm.orderNumber} onChange={(e) => setExpForm({ ...expForm, orderNumber: e.target.value })} placeholder="e.g. 2000149-80525197" className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg" />
                  </div>
                  {/* PICKED UP / TRACKING / CARRIER — marcar "peguei na loja" é o
                      único status que se digita, e é ele que diz ao app para não
                      rastrear a linha (30/ago/2026). */}
                  <div className="sm:col-span-2">
                    <DeliverFields size="sm" pickedUp={expForm.pickedUp} cancelStatus={expForm.cancelStatus} tracking={expForm.tracking} carrier={expForm.carrier}
                      onPickedUp={(v) => setExpForm({ ...expForm, pickedUp: v })}
                      onCancelStatus={(v) => setExpForm({ ...expForm, cancelStatus: v })}
                      onTracking={(v) => setExpForm({ ...expForm, tracking: v })}
                      onCarrier={(v) => setExpForm({ ...expForm, carrier: v })} />
                  </div>
                  <div>
                    <label className="block mb-2 text-sm text-gray-400">AMOUNT</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-lg">$</span>
                      <input inputMode="decimal" value={expForm.amount} onChange={(e) => { if (e.target.value === '' || /^\d*\.?\d*$/.test(e.target.value)) setExpForm({ ...expForm, amount: e.target.value }) }} placeholder="0.00" className="w-full bg-gray-800 border border-gray-600 rounded-2xl pl-9 pr-4 py-3 text-lg" />
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block mb-2 text-sm text-gray-400">DATE</label>
                    <input type="date" value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg" />
                  </div>
                  <button type="button" onClick={() => setExpForm({ ...expForm, paid: !expForm.paid })} className={`px-6 py-3 rounded-2xl text-lg font-bold ${expForm.paid ? 'bg-green-700 hover:bg-green-600' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}>
                    {expForm.paid ? 'PAID ✓' : 'NOT PAID'}
                  </button>
                </div>
                <div className="flex gap-3 flex-wrap">
                  <button type="button" onClick={saveFleetExp} disabled={savingExp} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-6 py-3 rounded-2xl text-lg font-bold">{savingExp ? 'SAVING…' : 'SAVE'}</button>
                  <button type="button" onClick={() => setExpForm(null)} className="bg-gray-600 hover:bg-gray-500 px-6 py-3 rounded-2xl text-lg font-bold">CANCEL</button>
                </div>
              </div>
            )}

            {fleetExps.length === 0 ? (
              <p className="text-lg text-gray-400">Nenhuma despesa lançada neste carro.</p>
            ) : (
              <div className={sectionClass}>
                {fleetExps.map((e) => (
                  <div key={e.id} className={rowClass}>
                    <div className="min-w-0">
                      <p className="text-base font-bold truncate" title={e.item || ''}>{e.item}</p>
                      <p className="text-sm text-gray-500">
                        {e.supplier || '—'} · {e.payment_date ? `pago ${formatDate(e.payment_date)}` : <span className="text-amber-400 font-bold">não paga</span>}
                      </p>
                      {/* BADGE DE ENTREGA na LINHA da despesa (lei 29/ago/2026: o badge
                          é do ITEM, nunca do título da compra), DERIVADO da própria
                          linha — nenhum status é lido do banco (30/ago/2026). */}
                      {(String(e.order_number || '').trim() || hasDeliverChip(e)) && (
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {String(e.order_number || '').trim() ? <OrderChip order={String(e.order_number || '').trim()} /> : null}
                          <DeliverChip row={e} />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`font-bold ${fleetFora.has(e) ? 'line-through text-gray-500' : ''}`}>{formatUSD(expLine(e))}</span>
                      {confirmExpId === e.id ? (
                        <>
                          <button onClick={() => removeFleetExp(e.id)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">CONFIRM</button>
                          <button onClick={() => setConfirmExpId(null)} className="bg-gray-600 hover:bg-gray-500 px-3 py-1 rounded-xl font-bold text-sm">CANCEL</button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setExpForm({ id: e.id, item: e.item || '', supplier: e.supplier || '', amount: String(e.price ?? ''), date: e.payment_date || e.expense_date || '', paid: !!e.payment_date, orderNumber: e.order_number || '', pickedUp: !!e.picked_up, cancelStatus: normCancelStatus(e.cancel_status), tracking: e.tracking_number || '', carrier: e.carrier || '', wasPaid: !!e.payment_date, paidTo: e.paid_to || '' })} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                          <button onClick={() => setConfirmExpId(e.id)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CLIENT — carro do FLEET não tem cliente: ele é sempre NOSSO
            (Márcio, 27/ago/2026). O client_id continua no banco, apontando para
            a própria LLC; some só a seção da tela. */}
        {client && !isOurCar(ride.title_scope) && (
          <div>
            <label className="block mb-3 text-lg font-bold">CLIENT</label>
            <div className={sectionClass}>
              <div className={rowClass}><span className={labelClass}>NAME</span><span className="font-bold">{client.name}</span></div>
              {client.phone && <div className={rowClass}><span className={labelClass}>PHONE</span><span className="font-bold">{formatPhone(client.phone, client.country)}</span></div>}
              {client.email && <div className={rowClass}><span className={labelClass}>EMAIL</span><span className="font-bold">{client.email}</span></div>}
              {client.address && <div className={rowClass}><span className={labelClass}>ADDRESS</span><span className="font-bold">{client.address}</span></div>}
              {(client.city || client.state) && <div className={rowClass}><span className={labelClass}>CITY/ST</span><span className="font-bold">{[client.city, client.state].filter(Boolean).join(' / ')}{client.zip ? ` ${client.zip}` : ''}</span></div>}
            </div>
          </div>
        )}

        {/* INVOICES — carro do FLEET (nosso) NÃO tem invoice: não existe cliente
            para faturar (Márcio, 27/ago/2026). As invoices continuam no banco,
            porque é delas que o FLEET lê as despesas do carro; some só a seção. */}
        {invoices.length > 0 && !isOurCar(ride.title_scope) && (
          <div>
            <label className="block mb-3 text-lg font-bold">INVOICES ({invoices.length})</label>
            <div className="space-y-3">
              {invoices.map((invoice) => {
                const s = invoiceStats[invoice.id]
                const status = getStatus(invoice.delivery_date)
                return (
                  <div key={invoice.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1 flex-wrap">
                        <h3 className="text-xl font-bold">{invoice.invoice_code}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${status === 'CLOSED' ? 'bg-gray-700 text-gray-300' : 'bg-green-800 text-green-300'}`}>{status}</span>
                      </div>
                      <p className="text-gray-400">Entry: {formatDate(invoice.entry_date)}{invoice.delivery_date ? ` — Delivery: ${formatDate(invoice.delivery_date)}` : ''}</p>
                      {invoice.service && <p className="text-gray-400">{invoice.service}</p>}
                      {s && (
                        <div className="flex gap-2 mt-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.currentProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
                            CURRENT CASH FLOW: {formatUSD(s.currentProfit)} / {s.currentProfitPct.toFixed(1)}%
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.paymentsBalance > 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
                            DUE by CLIENTS: {formatUSD(s.paymentsBalance)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.finalProfit < 0 ? 'bg-red-900 text-red-300' : 'bg-blue-900 text-blue-300'}`}>
                            FINAL MARKUP: {formatUSD(s.finalProfit)} / {s.finalProfitPct.toFixed(1)}%
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.expensesBalance < 0 ? 'bg-red-900 text-red-300' : 'bg-gray-700 text-gray-300'}`}>
                            DUE by GZ28US: {formatUSD(s.expensesBalance)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Link href={`/rides/${rideId}/invoices/${invoice.id}`} className="bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded-xl font-bold text-sm">VIEW</Link>
                      <Link href={`/rides/${rideId}/invoices/edit/${invoice.id}`} className="bg-blue-700 hover:bg-blue-600 px-4 py-2 rounded-xl font-bold text-sm">EDIT</Link>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {invoices.length === 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 text-center text-gray-400 text-lg">
            No invoices yet.
          </div>
        )}

      </div>
    </main>
  )
}
