'use client'

import { useEffect, useState, useRef } from 'react'
import { useParams, usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import QuoteStaffPanel from '@/components/quote/QuoteStaffPanel'
import DocPicker from '@/components/DocPicker'
import { supabase } from '@/lib/supabase'
import { FL_TAX_STATUS_LABEL, FL_TAX_RATE_LABEL } from '@/lib/flTax'
import { docMoneyFor, primeApproved } from '@/lib/money'
import { isPackageInvoice, laborIncluded } from '@/lib/packageRule'
import { formatUSD, BASE_PATH, orderIncomes, formatPhone, toWaNumber, clientSpeaksPortuguese, realEdition } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { servicesHours, shownHourRate, fmtServiceHours } from '@/lib/serviceHours'
import { loadFixedMember, markups, type FixedMember } from '@/lib/laborCost'
import MarkupFooter from '@/components/MarkupFooter'
import { OrderChip, DeliverChip, CancelChip, hasDeliverChip, type DeliverChipRow } from '@/components/DeliverChip'
import { foraDoDinheiro, contaDeSocio, cancelOf } from '@/lib/estorno'
import { isBR } from '@/lib/books'
import { stageBadge, clientMoney, ourMoney, isClosed, CLIENT_MONEY_LABEL, CLIENT_MONEY_CLASS, OUR_MONEY_LABEL, OUR_MONEY_CLASS } from '@/lib/invoiceStage'

type Invoice = {
  id: string
  invoice_code: string
  hiring_date: string | null
  entry_date: string | null
  conclusion_date: string | null
  delivery_date: string | null
  expected_conclusion_date: string | null
  mileage: number | null
  service: string | null
  florida_taxes: number | null
  global_discount: number | null
  lost_date?: string | null
  stage?: string | null      // gerada pelo banco a partir das datas (lib/invoiceStage.ts)
  show_part_numbers: boolean | null
  fl_tax_expense_date: string | null
  is_quote: boolean | null   // NÃO é coluna (saiu em 19/12/2026): derivado na leitura = sem HIRING DATE
}

type Client = {
  name: string
  email: string | null
  instagram: string | null
  facebook: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  client_number: number | null
  country: string | null
  preferred_message_method: string | null
}

// paid_from SAIU DO TIPO (11/set): a única coisa que lia paid_from de PEÇA era a
// conta do que o cliente pagou direto, e o CLIENT saiu do app US. A coluna sai do banco
// na onda 9 (MIGRATION_pacote_onda9_regra_dos_campos.sql); o tipo não promete mais um
// campo que a tela não usa.
// cancel_status (14/set/2026, MIGRATION_invoice_items_cancel_status.sql): o item estornado fica na lista, riscado, e sai dos totais.
type Part = { id: string; description: string; unit_price: number; quantity: number; payment_date: string | null; kit_group?: string | null; kit_name?: string | null; source_item?: string | null; mirror_expense_id?: string | null; cancel_status?: string | null; price_tbc?: boolean | null; image_url?: string | null }
type Service = { id: string; description: string; price: number; third_party?: boolean | null }
type Payment = { id: string; amount: number; amount_brl: number | null; payment_date: string | null; source: string | null; paid_to: string | null; description: string | null; paid_at: string | null; date_label: string | null }
type Note = { id: string; note: string }
// order_number: ORDER NUMBER é SAGRADO (29/ago/2026) — o pedido mora na linha.
// E o RASTREIO também: DeliverChipRow são as colunas de rastreio da linha — e o
// STATUS não está entre elas desde 30/ago/2026, porque virou derivação. Colunas de
// invoice_expenses, trazidas pelo select('*') desta tela. Zero join.
type Expense = DeliverChipRow & { id: string; expense_date: string | null; supplier: string | null; item: string; price: number; tax: number; extra: number; quantity: number; payment_date: string | null; receipt_url: string | null; purchase_group?: string | null; kit_name?: string | null; payment_method?: string | null; paid_from?: string | null; paid_to?: string | null; order_number?: string | null }

function isTodayOrPast(dateStr: string | null) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const today = new Date(); today.setHours(0, 0, 0, 0)
  return new Date(dateStr + 'T00:00:00') <= today
}

function parseReceiptUrls(raw: string | null): string[] {
  if (!raw) return []
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : [raw] } catch { return raw ? [raw] : [] }
}


function pad3(n: number) { return String(n).padStart(3, '0') }

export default function ViewInvoicePage() {
  const params = useParams()
  const router = useRouter()
  const pathname = usePathname()
  const ownerId = String(params.id)
  const invoiceId = String(params.invoiceId)
  const isClient = (pathname || '').includes('/clients/')
  const basePath = isClient ? `/clients/${ownerId}/invoices` : `/rides/${ownerId}/invoices`

  const [loading, setLoading] = useState(true)
  const [projectCode, setProjectCode] = useState('')
  const [projectName, setProjectName] = useState('')
  const [client, setClient] = useState<Client | null>(null)
  const [ride, setRide] = useState<any>(null)
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [parts, setParts] = useState<Part[]>([])
  // item (lowercased) -> manufacturer part number, for the SHOW PART NUMBERS display.
  const [pnByItem, setPnByItem] = useState<Map<string, string>>(new Map())
  const [services, setServices] = useState<Service[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [openReceiptsIndex, setOpenReceiptsIndex] = useState<number | null>(null)
  const [sending, setSending] = useState(false)
  // Archived pre-conversion quote (if this invoice was once a quote) + its modal.
  const [quoteBackup, setQuoteBackup] = useState<any | null>(null)
  const [showQuoteBackup, setShowQuoteBackup] = useState(false)
  const [showSendChooser, setShowSendChooser] = useState(false)
  const [portalKey, setPortalKey] = useState(0)            // bumps → the embedded QuoteStaffPanel reloads (after SEND)
  const [portalInvoice, setPortalInvoice] = useState(false) // an INVOICE born from a portal quote (has revisions) shows the panel too
  const [showDuplicate, setShowDuplicate] = useState(false)
  // Ref to the hidden .print-page container. SEND temporarily un-hides it
  // off-screen so html2canvas can capture the exact print layout to a PDF.
  const printPageRef = useRef<HTMLDivElement>(null)

  const [fixedMember, setFixedMember] = useState<FixedMember | null>(null)
  const [dutySecs, setDutySecs] = useState(0)
  const [dutyRows, setDutyRows] = useState<{ service_id: string | null; estimated_seconds: number | null }[]>([])   // horas do serviço = 2× as duties (lib/serviceHours)
  useEffect(() => { loadAll(); loadLabor() }, [])

  // MÃO DE OBRA DA CASA no FINAL MARKUP — as horas PREVISTAS das duties desta
  // invoice à taxa do membro fixo, lida da season corrente dele (Márcio,
  // 26/ago/2026: "MARKUP (grand total − expenses − staff cost)"). A tela de
  // visualização não lista duties, então só o somatório do previsto é buscado.
  async function loadLabor() {
    setFixedMember(await loadFixedMember())
    const { data } = await supabase.from('invoice_duties').select('id, estimated_seconds, service_id').eq('invoice_id', invoiceId)
    setDutySecs((data || []).reduce((t: number, d: any) => t + (Number(d.estimated_seconds) || 0), 0))
    setDutyRows((data || []) as any)
  }

  // Load part numbers from the parts DB (only used when SHOW PART NUMBERS is on).
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('parts_database').select('item, part_number')
      const pm = new Map<string, string>()
      for (const d of data || []) { if (d.part_number) pm.set((d.item || '').trim().toLowerCase(), String(d.part_number)) }
      setPnByItem(pm)
    })()
  }, [])

  async function loadAll() {
    await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
    if (isClient) {
      const { data: clientData } = await supabase.from('clients').select('*').eq('id', ownerId).single()
      if (clientData) {
        setClient(clientData)
        setProjectName(clientData.name || '')
      }
    } else {
      const { data: rideData } = await supabase.from('rides').select('*').eq('id', ownerId).single()
      if (rideData) {
        setRide(rideData)
        setProjectCode(rideData.project_code || '')
        setProjectName(rideData.project_name || '')
        // The invoice's OWN client stamp wins (ownership transfers: old
        // invoices stay with the previous owner); the ride's current owner is
        // only the fallback for unstamped rows.
        const { data: invOwner } = await supabase.from('invoices').select('client_id').eq('id', invoiceId).single()
        const ownerClientId = invOwner?.client_id || rideData.client_id
        if (ownerClientId) {
          const { data: clientData } = await supabase.from('clients').select('*').eq('id', ownerClientId).single()
          if (clientData) setClient(clientData)
        }
      }
    }
    const { data: inv } = await supabase.from('invoices').select('*').eq('id', invoiceId).single()
    // Balde do Bank Link (AUTO-BOOK fase B, 4/set/2026): a pseudo-invoice
    // A ATRIBUIR (origin BUCKET) não tem página de VIEW — SEND mandaria o PDF
    // de um balde. Vai direto pra fila. (next/router já inclui o basePath /ca.)
    if (inv?.origin === 'BUCKET') { router.replace('/adm/bank#a-atribuir'); return }
    if (inv) setInvoice({ ...inv, is_quote: !inv.hiring_date })   // quote = sem HIRING DATE (lib/invoiceStage.ts)
    if (inv && inv.hiring_date) {
      const { count } = await supabase.from('invoice_revisions').select('id', { count: 'exact', head: true }).eq('invoice_id', invoiceId)
      setPortalInvoice((count || 0) > 0)
    }
    // If this invoice was converted from a quote, surface the archived original.
    const { data: backup } = await supabase.from('quote_backups').select('*').eq('invoice_id', invoiceId).order('archived_at', { ascending: false }).limit(1).maybeSingle()
    if (backup) setQuoteBackup(backup)
    const { data: partsData } = await supabase.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('position', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true })
    // PAGO PELO CLIENTE SAIU DO APP US (Márcio, 11/set/2026). A carga separava os
    // items espelhados da despesa do cliente (mirror_expense_id) pra dar bloco próprio
    // a eles, fora da base do imposto e do desconto. O elo está preenchido em 0 de 804
    // linhas — nunca houve um item espelho — e a máquina que os criava saiu; o filtro
    // fica de pé enquanto a coluna existir no banco, pra nenhuma linha teimosa aparecer
    // duas vezes na invoice impressa.
    if (partsData) setParts(partsData.filter((p: any) => !p.mirror_expense_id))
    const { data: servicesData } = await supabase.from('invoice_services').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (servicesData) setServices(servicesData)
    const { data: paymentsData } = await supabase.from('invoice_incomes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (paymentsData) setPayments(orderIncomes(paymentsData))
    const { data: notesData } = await supabase.from('invoice_notes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (notesData) setNotes(notesData)
    const { data: expensesData } = await supabase.from('invoice_expenses').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (expensesData) setExpenses(expensesData)
    setLoading(false)
  }

  function formatDate(d: string | null) {
    if (!d) return '—'
    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  }
  function isValidDate(d: string | null) { return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) }

  function handlePrint() {
    if (!invoice) return
    const code = invoice.invoice_code
    const project = ride?.project_name || ''
    const svc = invoice.service || ''
    const parts = [code, project, svc].filter(Boolean).join(' - ')
    const noun = invoice.is_quote ? 'QUOTE' : 'INVOICE'
    const filename = `GZ28 V8 SpeedShop - ${noun} - ${parts}`
    const prev = document.title
    document.title = filename
    window.print()
    setTimeout(() => { document.title = prev }, 1000)
  }

  // The exact name the recipient sees on the delivered file. Storage keys are
  // sanitized separately (see handleSend) — this human name is only used as the
  // WhatsApp document filename and the email subject.
  function deliveredFilename(): string {
    const code = invoice?.invoice_code || ''
    const noun = invoice?.is_quote ? 'QUOTE' : 'INVOICE'
    if (isClient) {
      const cc = client?.client_number != null ? pad3(client.client_number) : ''
      const cn = client?.name || ''
      return `GZ28 V8 SpeedShop ${cc}.${cn} - Shopping ${noun} ${code}.pdf`
    }
    const rn = projectName || ''
    return `GZ28 V8 SpeedShop ${projectCode}.${rn} - ${noun} ${code}.pdf`
  }

  // Render the hidden print layout to a one-or-more-page letter PDF, entirely in
  // the browser. html2canvas can't capture a display:none node, so we briefly
  // reveal .print-page off-screen, rasterize the .pi block, then restore it.
  async function generatePdfBlob(): Promise<Blob> {
    const html2canvas = (await import('html2canvas')).default
    const jsPDFmod: any = await import('jspdf')
    const JsPDF = jsPDFmod.jsPDF || jsPDFmod.default
    const page = printPageRef.current
    if (!page) throw new Error('Print layout not available')
    const target = page.querySelector('.pi') as HTMLElement | null
    if (!target) throw new Error('Print content not found')
    const wm = page.querySelector('.pi-watermark') as HTMLElement | null

    // Reveal off-screen at letter width (8.5in * 96dpi = 816px) for capture.
    page.style.display = 'block'
    page.style.position = 'fixed'
    page.style.left = '-10000px'
    page.style.top = '0'
    page.style.width = '816px'
    page.style.background = '#ffffff'
    page.style.zIndex = '-1'
    if (wm) wm.style.position = 'absolute'  // keep watermark inside the captured node

    try {
      const canvas = await html2canvas(target, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        windowWidth: 816,
      })
      const pdf = new JsPDF({ unit: 'pt', format: 'letter' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const margin = 18  // ~0.25in, matching the print @page margin
      const usableW = pageW - margin * 2
      const pageContentH = pageH - margin * 2
      // PAGE BREAKS (09/11/2026, Márcio: «fix the cut lines»): the picture used to be sliced every page-height, straight
      // through a table row / a line of text. Now each page ends at the last row/block edge that fits — never mid-line.
      const pxPerPt = canvas.width / usableW
      const pagePx = Math.floor(pageContentH * pxPerPt)
      const scale = canvas.width / target.getBoundingClientRect().width
      const top0 = target.getBoundingClientRect().top
      const edges = Array.from(target.querySelectorAll('tr, .pi-header, .pi-two-col, .pi-info-block, .pi-sec, .pi-sec-title, .pi-totals-wrap, .pi-notes, .pi-notes-title, .pi-notes p, .pi-sig'))
        .flatMap(el => { const r = el.getBoundingClientRect(); return [Math.round((r.top - top0) * scale), Math.round((r.bottom - top0) * scale)] })
        .filter(v => v > 0 && v < canvas.height).sort((a, b) => a - b)
      let start = 0, first = true
      while (start < canvas.height - 2) {
        let end = Math.min(canvas.height, start + pagePx)
        if (end < canvas.height) {
          const fit = edges.filter(v => v > start + pagePx * 0.4 && v <= end)
          if (fit.length) end = fit[fit.length - 1]
        }
        const slice = document.createElement('canvas')
        slice.width = canvas.width; slice.height = end - start
        const ctx = slice.getContext('2d')!
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, slice.width, slice.height)
        ctx.drawImage(canvas, 0, start, canvas.width, end - start, 0, 0, canvas.width, end - start)
        if (!first) pdf.addPage()
        pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, usableW, (end - start) / pxPerPt)
        first = false
        start = end
      }
      return pdf.output('blob')
    } finally {
      page.style.display = ''
      page.style.position = ''
      page.style.left = ''
      page.style.top = ''
      page.style.width = ''
      page.style.background = ''
      page.style.zIndex = ''
      if (wm) wm.style.position = ''
    }
  }

  // SEND: build the PDF, upload it to the public invoice-pdfs bucket, then deliver
  // by the client's preferred method:
  //   WhatsApp -> automatic UltraMsg document send to the client's number
  //   SMS      -> open the SMS composer prefilled with a link to the PDF
  //   E-Mail   -> open the mail composer prefilled with a link to the PDF
  // ONE SEND (10/11/2026, Márcio: «the client gets the beautiful invoice, and all the new features below it … in the existing areas»).
  // For a QUOTE the client no longer gets a bare PDF: SEND locks the revision (quote_send) and the client gets THE LINK — the printable
  // paper on top, approve & sign + pay below (/q/<token>). Changed since the last revision went out → confirm, then a new revision.
  // An INVOICE with a live link (hired through the portal) sends the pay link. Anything else keeps the PDF as before.
  // REPORTS keeps the PDF + markup (and carries the client link when there is one).
  const SEND_CH: Record<string, string> = { WhatsApp: 'WHATSAPP', SMS: 'SMS', 'E-Mail': 'EMAIL', Instagram: 'INSTAGRAM', Facebook: 'FACEBOOK' }
  async function portalLink(method: string): Promise<{ url: string; text: string } | null | 'STOP'> {
    if (!invoice) return 'STOP'
    const h = await sessionHeaders()
    const st = await fetch(`${BASE_PATH}/api/doc/${invoiceId}/state`, { headers: h })
    const s = await st.json().catch(() => ({}))
    if (!st.ok) { if (invoice.is_quote) { alert('Quote link unavailable:\n' + (s.error || `HTTP ${st.status}`)); return 'STOP' } return null }
    const getLink = async () => {
      const r = await fetch(`${BASE_PATH}/api/doc/${invoiceId}/link`, { headers: h })
      const j = await r.json().catch(() => ({}))
      return r.ok && j.url ? { url: String(j.url), text: String(j.text || j.url) } : null
    }
    if (!invoice.is_quote) return s.liveLink ? await getLink() : null
    if (s.live && (!s.presentedDrift || s.approvalOnLive)) return await getLink()
    if (s.live) {
      if (!confirm(`This quote changed after revision ${s.live.seq} was sent.\n\nOK = lock revision ${s.live.seq + 1} and send it.`)) return 'STOP'
      const r = await fetch(`${BASE_PATH}/api/doc/${invoiceId}/revision`, { method: 'POST', headers: h, body: '{}' })
      if (!r.ok) { const j = await r.json().catch(() => ({})); alert('New revision failed:\n' + (j.error || `HTTP ${r.status}`)); return 'STOP' }
    }
    const sentTo = method === 'E-Mail' ? client?.email : method === 'Facebook' ? client?.facebook : method === 'Instagram' ? client?.instagram : client?.phone
    const r = await fetch(`${BASE_PATH}/api/doc/${invoiceId}/send`, { method: 'POST', headers: h,
      body: JSON.stringify({ channel: SEND_CH[method] || 'COPY', sent_to: sentTo || null, valid_days: s.terms?.valid_days || 30 }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) {
      alert('Not ready to send:\n' + (j.problems ? j.problems.join('\n') : j.error || `HTTP ${r.status}`) + '\n\nFix it in «QUOTE · CLIENT LINK» (PLAN & TERMS) on this screen.')
      setPortalKey(k => k + 1); return 'STOP'
    }
    setPortalKey(k => k + 1)
    return j.url ? { url: String(j.url), text: String(j.text || j.url) } : await getLink()
  }

  async function handleSend(target: 'REPORTS' | 'CLIENT' | 'BOTH' = 'CLIENT') {
    if (!invoice) return
    setShowSendChooser(false)
    const method = client?.preferred_message_method || 'WhatsApp'
    setSending(true)
    try {
      const link = target === 'REPORTS' ? null : await portalLink(method)
      if (link === 'STOP') { setSending(false); return }
      let pdfUrl = ''
      if (target !== 'CLIENT' || !link) {
        const blob = await generatePdfBlob()
        // Sanitized storage key (no spaces/slashes/quotes); the human name rides
        // along as the WhatsApp document filename / email subject instead.
        const key = `${invoiceId}-${Date.now()}.pdf`
        const { error: upErr } = await supabase.storage.from('invoice-pdfs').upload(key, blob, { contentType: 'application/pdf', upsert: true })
        if (upErr) { alert('Could not upload the PDF:\n' + upErr.message); setSending(false); return }
        pdfUrl = supabase.storage.from('invoice-pdfs').getPublicUrl(key).data.publicUrl
      }
      const fname = deliveredFilename()

      const ownerLbl = isClient ? (client?.name || '') : `${projectCode}${projectName ? ` — ${projectName}` : ''}`
      const docNoun = invoice.is_quote ? 'Quote' : 'Invoice'
      // A QUOTE message DIVERGES by destination: the CLIENT gets a courtesy line and
      // NEVER the markup; the REPORTS GROUP gets the markup and NEVER the courtesy
      // line. Invoices are identical for both.
      // DELIVERY DATE without CONCLUSION DATE = the PROMISED TO date — carried
      // on every report, always.
      const promisedLine = isValidDate(invoice.expected_conclusion_date) && !isValidDate(invoice.conclusion_date)
        ? `\n🗓 PROMISED TO: *${formatDate(invoice.expected_conclusion_date)}*` : ''
      const head = `*GZ28 V8 SpeedShop*\n${isClient ? 'Shopping ' : ''}${docNoun} ${invoice.invoice_code}${ownerLbl ? ` — ${ownerLbl}` : ''}\nGrand Total: *${formatUSD(clientTotal)}*${exclFlTax ? ' Excl. FL Tax' : ''}${promisedLine}`
      const markupLine = `MarkUp: *${leanTxt}*`
      // CLIENTE vê só o VALOR EM ABERTO (Márcio, 30/09/2026: «Substitua o Grand Total somente pelo
      // valor em aberto… msgs pro cliente both apps»): Grand Total − incomes QUITADAS (paid_at).
      // Parcela agendada sem paid_at conta como aberta. Quote não tem pagamento: fica o total.
      // O grupo REPORTS continua com o Grand Total.
      const openBalance = Math.max(0, grandTotal - totalPaid)
      const clientHead = invoice.is_quote ? head : head.replace(`Grand Total: *${formatUSD(grandTotal)}*`, `Open balance: *${formatUSD(openBalance)}*`)
      const clientCaption = invoice.is_quote ? `${head}\n\nAt your disposal for any questions.` : clientHead
      const groupCaption = (invoice.is_quote ? `${head}\n${markupLine}` : head) + (link ? `\n🔗 Client link: ${link.url}` : '')

      // GZ28US Control App REPORTS — WhatsApp document to the default reports group
      // (no `to` => the API falls back to ULTRAMSG_GROUP_ID). For BOTH, fall through
      // to the client delivery afterwards.
      if (target === 'REPORTS' || target === 'BOTH') {
        const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
          method: 'POST',
          headers: await sessionHeaders(),
          body: JSON.stringify({ body: groupCaption + '\n\nSent by GZ28 Control App', documentUrl: pdfUrl, filename: fname }),
        })
        const data = await res.json()
        if (!data.ok) {
          const detailErr = data?.detail?.error
          alert('Send to GZ28US Control App REPORTS failed:\n' + (typeof detailErr === 'object' ? JSON.stringify(detailErr) : String(detailErr || data?.error || data?.raw || `HTTP ${res.status}`)))
          setSending(false)
          return
        }
        if (target === 'REPORTS') {
          setSending(false)
          return
        }
      }

      if (method === 'SMS') {
        const text = link ? link.text : `${clientCaption.replace(/\*/g, '')}\n\nView/download your invoice:\n${pdfUrl}`
        window.location.href = `sms:${client?.phone || ''}?&body=${encodeURIComponent(text)}`
        setSending(false)
        return
      }

      if (method === 'E-Mail') {
        // Sent BY THE APP: HTML e-mail with the PDF ATTACHED + button link —
        // mailto: made plain-text emails with dead links (Johnny/NiteKing, 31/jul).
        if (!client?.email) { alert('This client has no email on file.\nAdd an email first (client EDIT).'); setSending(false); return }
        if (link && invoice.is_quote) {
          // the portal e-mail: button to the link + the revision PDF attached (lib/quoteMail.server, kind quote-link)
          const r = await fetch(`${BASE_PATH}/api/mail/client`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ kind: 'quote-link', id: invoiceId }) })
          const d = await r.json().catch(() => ({}))
          alert(d.ok ? `Quote link emailed to ${d.to}.` : 'E-mail send failed:\n' + (d.error || `HTTP ${r.status}`))
          setSending(false)
          return
        }
        const res = await fetch(`${BASE_PATH}/api/mail/client`, {
          method: 'POST', headers: await sessionHeaders(),
          body: JSON.stringify({ kind: 'invoice-pdf', id: invoiceId, pdfUrl, filename: fname }),
        })
        const d = await res.json().catch(() => ({}))
        if (!d.ok) { alert('E-mail send failed:\n' + (d.error || `HTTP ${res.status}`)) }
        else { alert(`${docNoun} emailed to ${client.email} with the PDF attached.`) }
        setSending(false)
        return
      }

      if (method === 'Instagram') {
        // Instagram has no document-send API or prefill link — copy the invoice
        // link to the clipboard and open the client's DM/profile to paste & send.
        const linkText = link ? link.text : `${clientCaption.replace(/\*/g, '')}\n\nView/download: ${pdfUrl}`
        try { await navigator.clipboard.writeText(linkText) } catch {}
        const handle = (client?.instagram || '').replace(/^@/, '').trim()
        window.open(handle ? `https://instagram.com/${handle}` : 'https://www.instagram.com/direct/inbox/', '_blank')
        alert('Invoice link copied to clipboard. Instagram opened — paste it into the client’s DM to send.')
        setSending(false)
        return
      }

      if (method === 'Facebook') {
        // Facebook/Messenger has no document-send API — copy the invoice link and
        // open the client's Facebook/Messenger to paste & send.
        const linkText = link ? link.text : `${clientCaption.replace(/\*/g, '')}\n\nView/download: ${pdfUrl}`
        try { await navigator.clipboard.writeText(linkText) } catch {}
        const fb = (client?.facebook || '').trim()
        let url = 'https://www.facebook.com/messages/'
        if (fb) {
          if (/^https?:\/\//i.test(fb)) url = fb
          else if (fb.includes('facebook.com')) url = `https://${fb.replace(/^\/+/, '')}`
          else url = `https://www.facebook.com/${fb.replace(/^@/, '').trim()}`
        }
        window.open(url, '_blank')
        alert('Invoice link copied to clipboard. Facebook/Messenger opened — paste it to the client to send.')
        setSending(false)
        return
      }

      // WhatsApp (default) — automatic via UltraMsg through the existing route.
      const to = toWaNumber(client?.phone, client?.country)
      if (!to) {
        alert('This client has no phone number for WhatsApp.\nAdd a phone on the client page, or change their preferred method to SMS / E-Mail.')
        setSending(false)
        return
      }
      const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
        method: 'POST',
        headers: await sessionHeaders(),
        body: JSON.stringify(link ? { to, body: link.text + '\n\nSent by GZ28 Control App' } : { to, body: clientCaption + '\n\nSent by GZ28 Control App', documentUrl: pdfUrl, filename: fname }),
      })
      const data = await res.json()
      if (!data.ok) {
        const detailErr = data?.detail?.error
        alert('WhatsApp send failed:\n' + (typeof detailErr === 'object' ? JSON.stringify(detailErr) : String(detailErr || data?.error || data?.raw || `HTTP ${res.status}`)))
        setSending(false)
        return
      }
    } catch (err) {
      alert('Could not generate or send the PDF:\n' + String(err))
    }
    setSending(false)
  }

  if (loading) return (
    <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-2xl text-gray-400">Loading...</p></main>
  )
  if (!invoice) return (
    <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-2xl text-gray-400">Invoice not found.</p></main>
  )

  const showPartNumbers = !!invoice.show_part_numbers
  const pnFor = (p: { source_item?: string | null; description: string }) => pnByItem.get(((p.source_item || p.description) || '').trim().toLowerCase()) || ''
  // ESTORNO (14/set/2026 — Márcio, sobre o HHP 382526 da 006.27: «deixe nas invoices como estornado, e faça os controles
  // financeiros»). Item e despesa que não contam dinheiro pela régua de lib/estorno.ts CONTINUAM nas listas (tela e papel),
  // marcados e riscados, e saem de TODO total desta página: sub-total, FL tax, grand total, balance, custo, cash flow e markup.
  const partLine = (p: Part) => p.unit_price * p.quantity
  const expLineOf = (e: Expense) => e.price * (e.quantity || 1) + (e.tax || 0) + (e.extra || 0)
  const partFora = foraDoDinheiro(parts, partLine, () => invoiceId)
  const expFora = foraDoDinheiro(expenses, expLineOf, () => invoiceId)
  const partsVivos = parts.filter(p => !partFora.has(p))
  const expensesVivas = expenses.filter(e => !expFora.has(e) && !contaDeSocio(e))   // conta de sócio (reembolso, compra pessoal) não é custo do carro
  const partsSubTotal = partsVivos.reduce((s, p) => s + partLine(p), 0)
  // FL SALES TAX PELA LEI (26/out/2026 — lib/flTax): OWNER & DESTINATION do carro / endereço do cliente / exceção gravada.
  const money = docMoneyFor(invoice, ride?.title_scope, client, partsVivos.map(partLine), services.map(sv => sv.price))
  const floridaTaxesAmount = money.tax
  const partsTotal = partsSubTotal
  const servicesTotal = services.reduce((s, sv) => s + sv.price, 0)
  const partsAndServicesTotal = partsTotal + servicesTotal
  const hasDiscount = (invoice.global_discount || 0) > 0
  const globalDiscountAmount = money.discount
  const grandTotal = money.grand
  // QUOTE PARA O CLIENTE SEM FL TAX (Márcio 25/12/2026): impressão, PDF e legenda mostram o subtotal com «Excl. FL Tax»; a tela interna segue inteira.
  const exclFlTax = !!invoice?.is_quote && money.taxable && money.tax > 0
  const clientTotal = exclFlTax ? Math.round((money.subtotal - money.discount) * 100) / 100 : grandTotal
  // Match the edit page exactly: income counts only payments explicitly marked
  // PAID (paid_at), and the Florida parts tax is itself an expense GZ28 owes —
  // included in both the global and paid expense totals.
  // A invoice impressa tinha três lugares do cliente que pagava o fornecedor direto: o
  // clone da despesa no bloco PARTS, a linha «ITEMS PAID DIRECTLY BY THE CLIENT» acima do
  // GRAND TOTAL e a entrada de margem zero no INCOME. Os três saíram em 11/set com a
  // opção CLIENT — é regra do app do BR. Nenhuma invoice do US tinha uma: ZERO despesas
  // com paid_from CLIENT nas 1.689 linhas, ZERO items espelhados nas 804.
  const totalPaid = payments.filter(p => !!p.paid_at).reduce((s, p) => s + p.amount, 0)
  const totalIncomeAll = payments.reduce((s, p) => s + p.amount, 0)
  const balance = totalPaid - grandTotal
  // R$ (BRL) incomes: when any payment was paid via GZ28BR, the PDF shows a
  // second amount column with the recorded R$ values.
  const hasBrlIncome = payments.some(p => Number(p.amount_brl) > 0)
  const totalPaidBrl = payments.filter(p => !!p.paid_at).reduce((s, p) => s + (Number(p.amount_brl) || 0), 0)
  const flTaxExpenseAmount = floridaTaxesAmount
  const flTaxExpensePaid = isValidDate(invoice.fl_tax_expense_date)
  const expensesTotalGlobal = flTaxExpenseAmount + expensesVivas.reduce((s, e) => s + expLineOf(e), 0)
  const expensesTotalPaid = (flTaxExpensePaid ? flTaxExpenseAmount : 0) + expensesVivas.filter(e => isValidDate(e.payment_date)).reduce((s, e) => s + expLineOf(e), 0)
  const expensesBalance = expensesTotalPaid - expensesTotalGlobal
  const currentProfit = totalPaid - expensesTotalPaid
  const currentProfitPct = expensesTotalPaid > 0 ? (currentProfit / expensesTotalPaid) * 100 : 0
  // When no income is recorded yet, the client still owes the grand total, so use it
  // as the income basis for the markup math.
  const markupIncome = totalIncomeAll > 0.005 ? totalIncomeAll : grandTotal
  const { lean, full } = markups({ income: markupIncome, flTax: floridaTaxesAmount, expenses: expensesTotalGlobal - flTaxExpenseAmount, seconds: dutySecs, member: fixedMember })
  const leanTxt = lean ? `${formatUSD(lean.profit)} / ${lean.pct.toFixed(1)}%` : 'n/a'   // texto do report: só o markup sem estrutura
  const profitColor = (val: number) => val < 0 ? 'text-red-500' : 'text-blue-400'
  const statusBadge = stageBadge(invoice)
  const cmView = clientMoney(grandTotal, totalPaid)
  const omView = ourMoney(expensesVivas.filter(e => !isValidDate(e.payment_date)).reduce((s, e) => s + expLineOf(e), 0))
  const closedView = !invoice.is_quote && isClosed(statusBadge.stage, cmView.status, omView.status, payments.every(p => isValidDate(p.payment_date) || !!(p as any).date_label))
  const sendMethod = client?.preferred_message_method || 'WhatsApp'

  const rowClass = 'flex items-center justify-between gap-4 px-4 py-3 border-b border-gray-700 last:border-0'
  const labelClass = 'text-gray-400 font-bold'
  const sectionClass = 'bg-gray-900 border border-gray-700 rounded-2xl overflow-hidden'

  // Regra do Márcio (31/jul/2026, caso Sidney Penna): cliente do BRASIL recebe a
  // fatura IMPRESSA/ENVIADA em PORTUGUÊS — os rótulos do print viram PT pelo
  // client.country; a tela do app segue em inglês. Desde 13/set/2026 vale pra todo
  // cliente de língua portuguesa (ANGOLA também) — só o rótulo "UF" é do Brasil.
  const ptPrint = clientSpeaksPortuguese(client?.country)
  const svcHours = servicesHours(services, dutyRows)
  // MÃO DE OBRA TOTAL no topo (Márcio 13/12/2026): serviço a US$ 0 com duty mostra o TEMPO (2×) no lugar do preço
  const hoursAsPrice = (sv: { id: string; price: number; third_party?: boolean | null }) => !sv.third_party && laborIncluded(services) && Number(sv.price) === 0 && svcHours.has(sv.id)
  const svcHasHours = services.some(sv => svcHours.has(sv.id) && !hoursAsPrice(sv))
  const hourRate = shownHourRate(servicesTotal, svcHours.values()), hourRateTxt = hourRate != null ? ` (${formatUSD(hourRate)}/h)` : ''   // só exibição (25/12/2026)
  const T = ptPrint ? {
    quoteNo: 'Orçamento #', invoiceNo: 'Fatura #', hiring: 'Contratação', entry: 'Entrada', deliveryHdr: 'Entrega',
    clientT: 'Cliente', name: 'Nome', address: 'Endereço', cityst: client?.country === 'ANGOLA' ? 'Cidade/Província' : 'Cidade/UF', phone: 'Telefone', email: 'E-Mail', noClient: 'Sem cliente vinculado',
    vehicle: 'Veículo', make: 'Marca / Fabricante', model: 'Modelo', yearvin: 'Ano / VIN', colorplate: 'Cor / Placa / Mi', pack: 'Serviço',
    items: 'Itens', desc: 'Descrição', unit: 'Preço Unit.', qt: 'Qt', total: 'Total', subtotal: 'Sub-Total', flTax: 'Imposto sobre vendas da Flórida', flExempt: 'Isento de imposto sobre vendas da Flórida', itemsTotal: 'Total dos Itens',
    services: 'Serviços', servicesTotal: 'Total dos Serviços', hours: 'Horas', itemsServices: 'Itens + Serviços', discount: 'Desconto', grand: 'Total Geral',
    payments: 'Pagamentos', date: 'Data', source: 'Origem', amount: 'Valor', totalPaidL: 'Total Pago', balance: 'Saldo',
    notesT: 'Observações', deliverySig: 'Data de Entrega', clientSig: 'Cliente — Nome Legível', courtesy: 'CORTESIA', tbc: 'A CONFIRMAR', third: 'TERCEIROS', included: 'INCLUÍDO',
    REFUNDED: 'ESTORNADO', CANCELLED: 'CANCELADO',
  } : {
    quoteNo: 'Quote #', invoiceNo: 'Invoice #', hiring: 'Hiring', entry: 'Entry', deliveryHdr: 'Delivery',
    clientT: 'Client', name: 'Name', address: 'Address', cityst: 'City/ST', phone: 'Phone', email: 'E-Mail', noClient: 'No client linked',
    vehicle: 'Vehicle', make: 'Make / Brand', model: 'Model', yearvin: 'Year / VIN', colorplate: 'Color / Plate / Mi', pack: 'Service',
    items: 'Items', desc: 'Description', unit: 'Unit Price', qt: 'Qt', total: 'Total', subtotal: 'Sub-Total', flTax: 'Florida Sales Tax', flExempt: 'Florida sales tax exempt', itemsTotal: 'Items Total',
    services: 'Services', servicesTotal: 'Services Total', hours: 'Hours', itemsServices: 'Items + Services', discount: 'Discount', grand: 'Grand Total',
    payments: 'Payments', date: 'Date', source: 'Source', amount: 'Amount', totalPaidL: 'Total Paid', balance: 'Balance',
    notesT: 'Notes', deliverySig: 'Delivery Date', clientSig: 'Client — Printed Name', courtesy: 'COURTESY', tbc: 'TO BE CONFIRMED', third: 'THIRD PARTY', included: 'INCLUDED',
    REFUNDED: 'REFUNDED', CANCELLED: 'CANCELLED',
  }
  // PACOTE (09/11/2026, Márcio «wrong!!!!»): componente de pacote não é cortesia — é INCLUÍDO no preço do pacote. Toda linha
  // US$ 0 e todo total de grupo zerado dizem INCLUDED quando a invoice é pacote; COURTESY só fora de pacote. Mesma regra do PDF
  // do portal (lib/packageRule).
  const ZERO = isPackageInvoice(invoice, partsVivos, services) ? T.included : T.courtesy
  // linha de US$ 0 marcada «a confirmar» (invoice_items.price_tbc, Márcio 13/12/2026) nunca diz cortesia/incluído
  const ZERO_SVC = laborIncluded(services) ? T.included : ZERO   // mão de obra total com preço → serviço a US$ 0 é INCLUDED
  const zeroSvc = (sv: { third_party?: boolean | null }) => sv.third_party ? T.third : ZERO_SVC   // «terceiros no lugar do tempo» (Márcio 13/12)
  const zeroOf = (p: { price_tbc?: boolean | null }) => p.price_tbc ? T.tbc : ZERO

  return (
    <>
      <style>{`
        @media print {
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { background: white !important; margin: 0; }
          .no-print { display: none !important; }
          .print-page { display: block !important; }
          @page { margin: 0.25in; size: letter; }
        }
        .print-page { display: none; }
        .pi * { box-sizing: border-box; margin: 0; padding: 0; font-family: Arial, sans-serif; }
        .pi { background: white; color: #111; font-size: 9px; position: relative; }
        .pi-watermark { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); opacity: 0.055; width: 500px; pointer-events: none; z-index: 0; }
        .pi-content { position: relative; z-index: 1; }
        .pi-header { display: grid; grid-template-columns: 156px 1fr 156px; align-items: center; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 8px; gap: 10px; }
        .pi-logo { width: 156px; height: auto; display: block; }
        .pi-company { text-align: center; }
        .pi-company-name { font-size: 13px; font-weight: 900; letter-spacing: 0.5px; margin-bottom: 2px; }
        .pi-company-sub { font-size: 8px; color: #555; line-height: 1.5; }
        .pi-inv-box { text-align: right; }
        .pi-inv-label { font-size: 7px; color: #888; text-transform: uppercase; letter-spacing: 1px; }
        .pi-inv-num { font-size: 20px; font-weight: 900; color: #cc0000; letter-spacing: 1px; line-height: 1; }
        .pi-inv-date { font-size: 8px; color: #555; margin-top: 2px; }
        .pi-two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
        .pi-info-block { border: 0.5px solid #ccc; border-radius: 3px; padding: 5px 8px; }
        .pi-info-title { font-size: 7px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #888; border-bottom: 0.5px solid #eee; padding-bottom: 2px; margin-bottom: 3px; }
        .pi-info-row { display: flex; gap: 3px; margin-bottom: 1px; }
        .pi-info-label { font-weight: 700; color: #666; min-width: 80px; font-size: 8px; flex-shrink: 0; }
        .pi-info-value { color: #111; font-size: 8px; }
        .pi-sec { margin-bottom: 7px; }
        .pi-sec-title { background: #111; color: white; font-weight: 700; font-size: 8px; letter-spacing: 1px; text-transform: uppercase; padding: 3px 8px; }
        .pi-table { width: 100%; border-collapse: collapse; font-size: 8px; }
        .pi-table thead tr { background: #e0e0e0; }
        .pi-table thead th { padding: 4px 6px; text-align: left; font-weight: 700; font-size: 7px; text-transform: uppercase; border: 0.5px solid #bbb; }
        .pi-table thead th.r { text-align: right; }
        .pi-table tbody td { padding: 4px 6px; vertical-align: top; border-left: 0.5px solid #e8e8e8; border-right: 0.5px solid #e8e8e8; border-bottom: 0.5px solid #ececec; }
        .pi-table tbody tr:nth-child(even) td { background: #fafafa; }
        .pi-table td.r { text-align: right; }
        .pi-subtotal td { background: #efefef !important; font-weight: 700; padding: 4px 6px; border-top: 1px solid #bbb !important; }
        .pi-taxes td { background: #cc0000 !important; color: white !important; font-weight: 700; padding: 4px 6px; }
        .pi-ptotal td { background: #111 !important; color: white !important; font-weight: 900; font-size: 9px; padding: 4px 6px; }
        .pi-stotal td { background: #111 !important; color: white !important; font-weight: 900; font-size: 9px; padding: 4px 6px; }
        .pi-totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 7px; }
        .pi-totals-tbl { width: 250px; border-collapse: collapse; font-size: 8px; }
        .pi-totals-tbl td { padding: 4px 6px; }
        .pi-totals-tbl .r { text-align: right; }
        .pi-psrow td { background: #f0f0f0; font-weight: 700; }
        .pi-discrow td { background: #f0f0f0; font-weight: 700; color: #cc0000; }
        .pi-grandrow td { background: #1a1a2e !important; color: #f0c040 !important; font-weight: 900; font-size: 11px; padding: 5px 6px; border-top: 2px solid #f0c040 !important; }
        .pi-pay-subtotal td { background: #efefef !important; font-weight: 700; padding: 4px 6px; border-top: 1px solid #bbb !important; }
        .pi-balance td { background: #1a1a2e !important; color: #4ade80 !important; font-weight: 900; font-size: 10px; padding: 4px 6px; }
        .pi-notes { border: 0.5px solid #ccc; border-radius: 3px; padding: 6px 12px; margin-bottom: 8px; text-align: center; }
        .pi-notes-title { font-weight: 700; text-transform: uppercase; font-size: 7px; letter-spacing: 0.5px; color: #888; margin-bottom: 4px; }
        .pi-notes p { font-size: 8px; margin-bottom: 1px; }
        .pi-sig { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 10px; border-top: 1px solid #ccc; padding-top: 8px; page-break-inside: avoid; break-inside: avoid; }
        .pi-sig-block { text-align: center; }
        .pi-sig-line { border-bottom: 1px solid #333; height: 24px; margin-bottom: 3px; }
        .pi-sig-label { font-size: 7px; color: #888; text-transform: uppercase; letter-spacing: 0.5px; }
      `}</style>

      {/* PRINT PAGE */}
      <div className="print-page" ref={printPageRef}>
        <div className="pi">
          <img src={`${BASE_PATH}/logo_gz28.jpg`} className="pi-watermark" alt="" aria-hidden="true" />
          <div className="pi-content">
            <div className="pi-header">
              <img src={`${BASE_PATH}/logo_gz28.jpg`} className="pi-logo" alt="GZ28 Logo" />
              <div className="pi-company">
                <div className="pi-company-name">GZ28 V8 SpeedShop USA LLC</div>
                <div className="pi-company-sub">11320 Space Blvd, 32837, Orlando / FL</div>
                <div className="pi-company-sub">PHONE: (321) 315.0973 · EMAIL: gz28us@hotmail.com</div>
                <div className="pi-company-sub">IG: @gz28us · FB: Dema De Maria</div>
              </div>
              <div className="pi-inv-box">
                <div className="pi-inv-label">{invoice.is_quote ? T.quoteNo : T.invoiceNo}</div>
                <div className="pi-inv-num">{invoice.invoice_code}</div>
                <div className="pi-inv-date">{T.hiring}: {formatDate(invoice.hiring_date)}</div>
                <div className="pi-inv-date">{T.entry}: {formatDate(invoice.entry_date)}</div>
                {invoice.delivery_date && <div className="pi-inv-date">{T.deliveryHdr}: {formatDate(invoice.delivery_date)}</div>}
              </div>
            </div>

            <div className="pi-two-col">
              <div className="pi-info-block">
                <div className="pi-info-title">{T.clientT}</div>
                {client ? <>
                  <div className="pi-info-row"><span className="pi-info-label">{T.name}:</span><span className="pi-info-value">{client.name}</span></div>
                  {client.address && <div className="pi-info-row"><span className="pi-info-label">{T.address}:</span><span className="pi-info-value">{client.address}</span></div>}
                  {(client.city || client.state) && <div className="pi-info-row"><span className="pi-info-label">{T.cityst}:</span><span className="pi-info-value">{[client.city, client.state].filter(Boolean).join(' / ')}{client.zip ? ` ${client.zip}` : ''}</span></div>}
                  {client.phone && <div className="pi-info-row"><span className="pi-info-label">{T.phone}:</span><span className="pi-info-value">{formatPhone(client.phone, client.country)}</span></div>}
                  {client.email && <div className="pi-info-row"><span className="pi-info-label">{T.email}:</span><span className="pi-info-value">{client.email}</span></div>}
                </> : <div className="pi-info-value" style={{color:'#999',fontStyle:'italic'}}>{T.noClient}</div>}
              </div>
              {/* VEÍCULO SEMPRE no papel (09/11/2026, Márcio «where's the car info???»): também aberto pelo cliente (/clients/…);
                  sem carro na invoice, a caixa fica com «—». */}
              <div className="pi-info-block">
                {/* Numa QUOTE o carro ainda não é um projeto da casa: o apelido
                    (project_name) é interno e não diz nada pro cliente. Só o título
                    (Márcio, 26/ago/2026). Na invoice o nome fica, que aí é o carro
                    dele batizado. */}
                <div className="pi-info-title">{T.vehicle}{!invoice.is_quote && ride?.project_name && <span style={{color:'#111', fontWeight:900, textTransform:'none', letterSpacing:0}}> — {ride.project_name}</span>}</div>
                {(ride?.manufacturer || ride?.brand) && <div className="pi-info-row"><span className="pi-info-label">{T.make}:</span><span className="pi-info-value">{[ride?.manufacturer, ride?.brand].filter(Boolean).join(' / ')}</span></div>}
                {/* A EDIÇÃO ESPECIAL é de fábrica (JailBreak, Final Edition, Super
                    Bee) — identidade do CARRO, não algo que a gente venda. Vinha
                    saindo na linha "Pack / Service", ao lado do nosso serviço, o que
                    dava a entender que era pacote nosso. Lugar certo é aqui, colada
                    na versão, que é como o carro se chama de verdade. */}
                {ride?.model && <div className="pi-info-row"><span className="pi-info-label">{T.model}:</span><span className="pi-info-value">{ride.model}{ride.version ? ` — ${ride.version}` : ''}{realEdition(ride?.special_edition) ? ` ${realEdition(ride?.special_edition)}` : ''}</span></div>}
                {(ride?.year || ride?.vin) && <div className="pi-info-row"><span className="pi-info-label">{T.yearvin}:</span><span className="pi-info-value">{[ride?.year, ride?.vin].filter(Boolean).join(' — ')}</span></div>}
                {(ride?.color || ride?.plate || invoice.mileage) && <div className="pi-info-row"><span className="pi-info-label">{T.colorplate}:</span><span className="pi-info-value">{[ride?.color, ride?.plate, invoice.mileage ? Number(invoice.mileage).toLocaleString('en-US') : null].filter(Boolean).join(' — ')}</span></div>}
                {!ride && <div className="pi-info-row"><span className="pi-info-label">{T.model}:</span><span className="pi-info-value">—</span></div>}
                {invoice.service && <div className="pi-info-row"><span className="pi-info-label">{T.pack}:</span><span className="pi-info-value">{invoice.service}</span></div>}
              </div>
            </div>

            {parts.length > 0 && <div className="pi-sec">
              <div className="pi-sec-title">{T.items}</div>
              <table className="pi-table">
                <thead><tr>
                  <th style={{width:'56%'}}>{T.desc}</th>
                  <th className="r" style={{width:'16%'}}>{T.unit}</th>
                  <th className="r" style={{width:'8%'}}>{T.qt}</th>
                  <th className="r" style={{width:'20%'}}>{T.total}</th>
                </tr></thead>
                <tbody>
                  {(() => {
                    // Group parts under their kit (📦 header + indented members), matching
                    // the on-screen view. Ungrouped parts render as plain rows.
                    const seen = new Set<string>()
                    const rows: React.ReactElement[] = []
                    parts.forEach(p => {
                      if (p.kit_group && !seen.has(p.kit_group)) {
                        seen.add(p.kit_group)
                        const members = partsVivos.filter(x => x.kit_group === p.kit_group)
                        const kitTotal = members.reduce((s, x) => s + partLine(x), 0)
                        // Kit com TODOS os itens estornados não é cortesia: diz o carimbo.
                        const kitEst = members.length === 0 ? (cancelOf(parts.find(x => x.kit_group === p.kit_group)) || 'REFUNDED') : null
                        rows.push(
                          <tr key={`k-${p.kit_group}`} style={{ background: '#eef2f2' }}>
                            <td colSpan={3} style={{ fontWeight: 700 }}>📦 {p.kit_name || 'Kit'}</td>
                            <td className="r" style={{ fontWeight: 700 }}>{kitEst ? T[kitEst] : kitTotal === 0 ? ZERO : formatUSD(kitTotal)}</td>
                          </tr>
                        )
                      }
                      // PAPEL (14/set/2026): o item estornado APARECE no documento — riscado, com ESTORNADO/REFUNDED no
                      // lugar do total — e fica fora do sub-total. Mesma régua da tela; nada some do papel que o cliente recebe.
                      const est = partFora.has(p) ? cancelOf(p) : null
                      const strike = est ? { textDecoration: 'line-through', color: '#999' } : undefined
                      rows.push(
                        <tr key={p.id}>
                          <td style={{ ...(p.kit_group ? { paddingLeft: '16px' } : {}), ...(est ? { color: '#999' } : {}) }}>{p.image_url && <a href={p.image_url} target="_blank" rel="noopener noreferrer" style={{ float: 'left', marginRight: 6, lineHeight: 0 }}><img src={p.image_url} alt="" style={{ width: 34, height: 34, objectFit: 'cover', border: '1px solid #bbb', borderRadius: 3, background: '#fff' }} /></a>}{p.description}{est && <span style={{ fontWeight: 700, color: '#cc0000' }}> ({T[est]})</span>}{showPartNumbers && pnFor(p) && <span style={{ display: 'block', fontSize: '0.78em', color: '#666' }}>PN: {pnFor(p)}</span>}</td>
                          <td className="r" style={strike}>{p.unit_price === 0 ? zeroOf(p) : formatUSD(p.unit_price)}</td>
                          <td className="r" style={strike}>{p.quantity}</td>
                          <td className="r" style={est ? { fontWeight: 700, color: '#cc0000' } : undefined}>{est ? T[est] : p.unit_price === 0 ? zeroOf(p) : formatUSD(p.unit_price * p.quantity)}</td>
                        </tr>
                      )
                    })
                    return rows
                  })()}
                  <tr className="pi-subtotal"><td colSpan={3} className="r">{T.subtotal}</td><td className="r">{formatUSD(partsSubTotal)}</td></tr>
                  <tr className="pi-ptotal"><td colSpan={3} className="r">{T.itemsTotal}</td><td className="r">{Math.abs(partsTotal) < 0.005 && parts.length > 0 ? (parts.some(p => p.price_tbc) ? T.tbc : ZERO) : formatUSD(partsTotal)}</td></tr>
                </tbody>
              </table>
            </div>}

            {services.length > 0 && <div className="pi-sec">
              <div className="pi-sec-title">{T.services}</div>
              <table className="pi-table">
                <thead><tr>
                  <th style={{width: svcHasHours ? '68%' : '80%'}}>{T.desc}</th>
                  {svcHasHours && <th className="r" style={{width:'12%'}}>{T.hours}</th>}
                  <th className="r" style={{width:'20%'}}>{T.total}</th>
                </tr></thead>
                <tbody>
                  {services.map(sv => (
                    <tr key={sv.id}>
                      <td>{sv.description}</td>
                      {svcHasHours && <td className="r">{hoursAsPrice(sv) ? '' : fmtServiceHours(svcHours.get(sv.id), ptPrint ? 'pt' : 'en')}</td>}
                      <td className="r">{hoursAsPrice(sv) ? fmtServiceHours(svcHours.get(sv.id), ptPrint ? 'pt' : 'en') : sv.price === 0 ? zeroSvc(sv) : formatUSD(sv.price)}</td>
                    </tr>
                  ))}
                  <tr className="pi-stotal"><td className="r" colSpan={svcHasHours ? 2 : 1}>{T.servicesTotal}{hourRateTxt}</td><td className="r">{/* pacote fechado: o preço está no item, todo serviço INCLUÍDO → nunca «$0.00» (09/11/2026) */}{Math.abs(servicesTotal) < 0.005 ? ZERO : formatUSD(servicesTotal)}</td></tr>
                </tbody>
              </table>
            </div>}

            <div className="pi-totals-wrap">
              <table className="pi-totals-tbl">
                <tbody>
                  <tr className="pi-psrow"><td>{T.itemsServices}</td><td className="r">{formatUSD(partsAndServicesTotal)}</td></tr>
                  {hasDiscount && <tr className="pi-discrow"><td>{T.discount} ({invoice.global_discount}%)</td><td className="r">— {formatUSD(globalDiscountAmount)}</td></tr>}
                  {exclFlTax ? null : money.taxable
                    ? <tr className="pi-psrow"><td>{T.flTax} ({FL_TAX_RATE_LABEL})</td><td className="r">{formatUSD(floridaTaxesAmount)}</td></tr>
                    : (money.status === 'EXPORT' || money.status === 'OUT_OF_STATE' || money.status === 'OVERRIDE_EXEMPT') && <tr className="pi-psrow"><td>{T.flExempt}</td><td className="r">—</td></tr>}
                  <tr className="pi-grandrow"><td>{T.grand}{exclFlTax && <div style={{ fontSize: 9 }}>Excl. FL Tax</div>}</td><td className="r">{formatUSD(clientTotal)}</td></tr>
                </tbody>
              </table>
            </div>

            {payments.length > 0 && <div className="pi-sec">
              <div className="pi-sec-title">{T.payments}</div>
              <table className="pi-table">
                <thead><tr>
                  <th style={{width: hasBrlIncome ? '14%' : '16%'}}>{T.date}</th>
                  <th style={{width: hasBrlIncome ? '18%' : '22%'}}>{T.source}</th>
                  <th style={{width: hasBrlIncome ? '34%' : '42%'}}>{T.desc}</th>
                  <th className="r" style={{width: hasBrlIncome ? '17%' : '20%'}}>{T.amount}{hasBrlIncome ? ' (US$)' : ''}</th>
                  {hasBrlIncome && <th className="r" style={{width:'17%'}}>{T.amount} (R$)</th>}
                </tr></thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id}>
                      {/* Undated milestone incomes (ARRIVAL / CONCLUSION) print their label as the date. */}
                      <td>{p.payment_date ? formatDate(p.payment_date) : (p.date_label || '—')}</td>
                      <td>{p.source || '—'}</td>
                      <td>{p.description || '—'}</td>
                      <td className="r">{formatUSD(p.amount)}</td>
                      {hasBrlIncome && <td className="r">{Number(p.amount_brl) > 0 ? `R$ ${Number(p.amount_brl).toFixed(2)}` : '—'}</td>}
                    </tr>
                  ))}
                  <tr className="pi-pay-subtotal"><td colSpan={3} className="r">{T.totalPaidL}</td><td className="r">{formatUSD(totalPaid)}</td>{hasBrlIncome && <td className="r">{`R$ ${totalPaidBrl.toFixed(2)}`}</td>}</tr>
                  <tr className="pi-balance"><td colSpan={3} className="r">{T.balance}</td><td className="r">{totalPaid - clientTotal === 0 ? '$ —' : formatUSD(totalPaid - clientTotal)}</td>{hasBrlIncome && <td className="r"></td>}</tr>
                </tbody>
              </table>
            </div>}

            {notes.length > 0 && <div className="pi-notes">
              <div className="pi-notes-title">{T.notesT}</div>
              {notes.map(n => <p key={n.id}>{n.note}</p>)}
            </div>}

            <div className="pi-sig">
              <div className="pi-sig-block"><div className="pi-sig-line"></div><div className="pi-sig-label">{T.deliverySig}</div></div>
              <div className="pi-sig-block"><div className="pi-sig-line"></div><div className="pi-sig-label">{T.clientSig}</div></div>
            </div>
          </div>
        </div>
      </div>

      {/* SCREEN UI */}
      <main className="min-h-screen bg-black text-white p-8 pb-28 no-print">
        <Header />

        {showDuplicate && <DocPicker type="quote" duplicateFrom={invoiceId} onClose={() => setShowDuplicate(false)} />}

        {showSendChooser && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setShowSendChooser(false)}>
            <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-2xl font-bold mb-1">Send {invoice?.is_quote ? 'quote' : 'invoice'} to…</h2>
              <p className="text-sm text-gray-400 mb-5">Choose where to send {invoice?.invoice_code}.</p>
              <div className="space-y-3">
                <button onClick={() => handleSend('REPORTS')} className="w-full bg-purple-700 hover:bg-purple-600 px-5 py-4 rounded-2xl font-bold text-lg text-left">📊 GZ28US Control App REPORTS</button>
                <button onClick={() => handleSend('CLIENT')} className="w-full bg-green-700 hover:bg-green-600 px-5 py-4 rounded-2xl font-bold text-lg text-left">👤 Client{sendMethod ? ` · ${sendMethod}` : ''}</button>
                <button onClick={() => handleSend('BOTH')} className="w-full bg-blue-700 hover:bg-blue-600 px-5 py-4 rounded-2xl font-bold text-lg text-left">📨 Both</button>
              </div>
              <button onClick={() => setShowSendChooser(false)} className="mt-5 w-full bg-gray-700 hover:bg-gray-600 px-5 py-3 rounded-2xl font-bold">CANCEL</button>
            </div>
          </div>
        )}

        {showQuoteBackup && quoteBackup && (() => {
          const b = quoteBackup.snapshot || {}
          const bInv = b.invoice || {}
          const bParts = b.parts || []
          const bServices = b.services || []
          const bExpenses = b.expenses || []
          const bNotes = b.notes || []
          const bPayments = b.payments || []
          const partsSub = bParts.reduce((s: number, p: any) => s + (Number(p.unit_price) || 0) * (Number(p.quantity) || 0), 0)
          const flTax = partsSub * ((Number(bInv.florida_taxes) || 0) / 100)
          const partsTot = partsSub + flTax
          const svcTot = bServices.reduce((s: number, sv: any) => s + (Number(sv.price) || 0), 0)
          const pAndS = partsTot + svcTot
          const disc = pAndS * ((Number(bInv.global_discount) || 0) / 100)
          const grand = pAndS - disc
          const paid = bPayments.filter((p: any) => !!p.paid_at).reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0)
          return (
            <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
              <div className="bg-gray-900 border border-amber-600 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-2xl font-bold text-amber-400">ORIGINAL QUOTE — {bInv.invoice_code || invoice.invoice_code}</h2>
                  <button onClick={() => setShowQuoteBackup(false)} className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-2xl font-bold shrink-0">CLOSE</button>
                </div>
                <p className="text-sm text-gray-400">Archived {new Date(quoteBackup.archived_at).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{bInv.service ? ` · ${bInv.service}` : ''}</p>

                {bParts.length > 0 && (
                  <div>
                    <p className="font-bold text-gray-300 mb-1">ITEMS</p>
                    {bParts.map((p: any, i: number) => (
                      <div key={i} className="flex justify-between gap-4 text-sm border-b border-gray-800 py-1">
                        <span className="min-w-0 truncate" title={p.description}>{p.description}</span>
                        <span className="text-gray-400 shrink-0">{Number(p.unit_price) === 0 ? zeroOf(p) : `${formatUSD(Number(p.unit_price) || 0)} × ${Number(p.quantity) || 0} = ${formatUSD((Number(p.unit_price) || 0) * (Number(p.quantity) || 0))}`}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-sm font-bold pt-1"><span>ITEMS TOTAL{(Number(bInv.florida_taxes) || 0) > 0 ? ` (incl. ${bInv.florida_taxes}% FL tax)` : ''}</span><span>{formatUSD(partsTot)}</span></div>
                  </div>
                )}

                {bServices.length > 0 && (
                  <div>
                    <p className="font-bold text-gray-300 mb-1">SERVICES</p>
                    {bServices.map((sv: any, i: number) => (
                      <div key={i} className="flex justify-between gap-4 text-sm border-b border-gray-800 py-1">
                        <span className="min-w-0 truncate" title={sv.description}>{sv.description}</span>
                        <span className="text-gray-400 shrink-0">{hoursAsPrice(sv) ? fmtServiceHours(svcHours.get(sv.id)) : Number(sv.price) === 0 ? zeroSvc(sv) : formatUSD(Number(sv.price) || 0)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-sm font-bold pt-1"><span>SERVICES TOTAL</span><span>{formatUSD(svcTot)}</span></div>
                  </div>
                )}

                <div className="flex justify-between text-lg font-bold border-t border-gray-700 pt-2">
                  <span>GRAND TOTAL{(Number(bInv.global_discount) || 0) > 0 ? ` (after ${bInv.global_discount}% discount)` : ''}</span>
                  <span>{formatUSD(grand)}</span>
                </div>
                {bInv.target_grand_total != null && (
                  <div className="flex justify-between text-sm text-gray-400"><span>TARGET GRAND TOTAL</span><span>{formatUSD(Number(bInv.target_grand_total) || 0)}</span></div>
                )}

                {bExpenses.length > 0 && (
                  <div>
                    <p className="font-bold text-gray-300 mb-1">EXPENSES</p>
                    {bExpenses.map((e: any, i: number) => (
                      <div key={i} className="flex justify-between gap-4 text-sm border-b border-gray-800 py-1">
                        <span className="min-w-0 truncate" title={e.item}>{e.item}{e.supplier ? ` — ${e.supplier}` : ''}</span>
                        <span className="text-gray-400 shrink-0">{formatUSD((Number(e.price) || 0) * (Number(e.quantity) || 1) + (Number(e.tax) || 0) + (Number(e.extra) || 0))}</span>
                      </div>
                    ))}
                  </div>
                )}

                {bPayments.length > 0 && (
                  <div>
                    <p className="font-bold text-gray-300 mb-1">INCOME</p>
                    {bPayments.map((p: any, i: number) => (
                      <div key={i} className="flex justify-between gap-4 text-sm border-b border-gray-800 py-1">
                        <span className={p.paid_at ? '' : 'text-yellow-400'}>{formatUSD(Number(p.amount) || 0)}{p.paid_at ? '' : ' — PENDING'}{p.source ? ` · ${p.source}` : ''}</span>
                        <span className="text-gray-400 shrink-0">{p.payment_date ? formatDate(p.payment_date) : '—'}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-sm font-bold pt-1"><span>TOTAL PAID</span><span>{formatUSD(paid)}</span></div>
                  </div>
                )}

                {bNotes.length > 0 && (
                  <div>
                    <p className="font-bold text-gray-300 mb-1">NOTES</p>
                    {bNotes.map((n: any, i: number) => <p key={i} className="text-sm text-gray-300 whitespace-pre-wrap">{n.note}</p>)}
                  </div>
                )}
              </div>
            </div>
          )
        })()}

        <div className="flex items-center justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1 flex-wrap">
              <h1 className="text-4xl font-bold">{invoice.invoice_code}</h1>
              <span title={statusBadge.hint} className={`px-3 py-1 rounded-full text-sm font-bold ${statusBadge.cls}`}>{statusBadge.label}</span>
              {!invoice.is_quote && <span className={`px-3 py-1 rounded-full text-sm font-bold ${CLIENT_MONEY_CLASS[cmView.status]}`}>{CLIENT_MONEY_LABEL[cmView.status]}{cmView.amount ? ` ${formatUSD(cmView.amount)}` : ''}</span>}
              {!invoice.is_quote && <span className={`px-3 py-1 rounded-full text-sm font-bold ${OUR_MONEY_CLASS[omView.status]}`}>{OUR_MONEY_LABEL[omView.status]}{omView.amount ? ` ${formatUSD(omView.amount)}` : ''}</span>}
              {closedView && <span className="px-3 py-1 rounded-full text-sm font-bold bg-white text-black">CLOSED</span>}
            </div>
            <p className="text-gray-400 text-xl">{isClient ? `${client?.client_number ?? ''}${client?.name ? ` — ${client.name}` : ''}` : `${projectCode}${projectName ? ` — ${projectName}` : ''}`}</p>
          </div>
          <div className="flex gap-3">
            {quoteBackup && (
              <button onClick={() => setShowQuoteBackup(true)} className="bg-amber-600 hover:bg-amber-500 text-black px-6 py-4 rounded-2xl text-xl font-bold">📋 ORIGINAL QUOTE</button>
            )}
            {client && (
              <button onClick={() => setShowSendChooser(true)} disabled={sending} className={`px-6 py-4 rounded-2xl text-xl font-bold ${sending ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-700 hover:bg-green-600'}`}>
                {sending ? 'SENDING…' : `📤 SEND · ${sendMethod}`}
              </button>
            )}
            <button onClick={handlePrint} className="bg-white text-black hover:bg-gray-200 px-6 py-4 rounded-2xl text-xl font-bold">🖨 PRINT</button>
            {invoice.is_quote && !isClient && (
              <button onClick={() => setShowDuplicate(true)} className="bg-amber-600 hover:bg-amber-500 text-black px-6 py-4 rounded-2xl text-xl font-bold">⧉ DUPLICATE QUOTE</button>
            )}
            <Link href={basePath} className="bg-gray-700 hover:bg-gray-600 px-6 py-4 rounded-2xl text-xl font-bold">BACK</Link>
            <Link href={`${basePath}/edit/${invoiceId}`} className="bg-blue-700 hover:bg-blue-600 px-6 py-4 rounded-2xl text-xl font-bold">EDIT</Link>
          </div>
        </div>

        {/* THE PORTAL LIVES HERE (10/11/2026): plan & terms, revisions, approval, deposit/payments, void, change order — for every quote,
            and for invoices that came through the portal. SEND above sends the client link. */}
        {(invoice.is_quote || portalInvoice) && <div className="max-w-3xl -mt-4"><QuoteStaffPanel invoiceId={invoiceId} reloadKey={portalKey} /></div>}

        <div className="grid grid-cols-1 gap-5 max-w-2xl">

          <div className={sectionClass}>
            {isValidDate(invoice.hiring_date) && <div className={rowClass}><span className={labelClass}>{isClient ? 'REQUEST DATE' : 'HIRING DATE'}</span><span className="font-bold">{formatDate(invoice.hiring_date)}</span></div>}
            {!isClient && isValidDate(invoice.entry_date) && <div className={rowClass}><span className={labelClass}>ENTRY DATE</span><span className="font-bold">{formatDate(invoice.entry_date)}</span></div>}
            {invoice.mileage && <div className={rowClass}><span className={labelClass}>MILEAGE</span><span className="font-bold">{Number(invoice.mileage).toLocaleString('en-US')} mi</span></div>}
            {invoice.service && <div className={rowClass}><span className={labelClass}>SERVICE</span><span className="font-bold">{invoice.service}</span></div>}
          </div>

          {ride && (
            <div>
              <label className="block mb-3 text-lg font-bold">VEHICLE</label>
              <div className={sectionClass}>
                {(ride.manufacturer || ride.brand) && <div className={rowClass}><span className={labelClass}>MAKE / BRAND</span><span className="font-bold">{[ride.manufacturer, ride.brand].filter(Boolean).join(' / ')}</span></div>}
                {ride.model && <div className={rowClass}><span className={labelClass}>MODEL</span><span className="font-bold">{ride.model}{ride.version ? ` — ${ride.version}` : ''}{realEdition(ride?.special_edition) ? ` ${realEdition(ride?.special_edition)}` : ''}</span></div>}
                {ride.year && <div className={rowClass}><span className={labelClass}>YEAR</span><span className="font-bold">{ride.year}</span></div>}
                {ride.color && <div className={rowClass}><span className={labelClass}>COLOR</span><span className="font-bold">{ride.color}</span></div>}
                {ride.vin && <div className={rowClass}><span className={labelClass}>VIN</span><span className="font-bold">{ride.vin}</span></div>}
                {ride.plate && <div className={rowClass}><span className={labelClass}>PLATE</span><span className="font-bold">{ride.plate}</span></div>}

              </div>
            </div>
          )}

          {client && (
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

          {parts.length > 0 && (
            <div>
              <label className="block mb-3 text-lg font-bold">PARTS</label>
              <div className={sectionClass}>
                {(() => { const seen = new Set<string>(); return parts.map((part) => {
                  if (part.kit_group) {
                    if (seen.has(part.kit_group)) return null
                    seen.add(part.kit_group)
                    const members = parts.filter((x: any) => x.kit_group === part.kit_group)
                    const total = members.filter(m => !partFora.has(m)).reduce((s: number, m: any) => s + m.unit_price * m.quantity, 0)
                    return (
                      <div key={part.id} className="border-b border-gray-700">
                        <div className="flex items-center justify-between gap-4 px-4 py-2 bg-teal-900/30">
                          <span className="text-base font-bold truncate" title={part.kit_name || 'Kit'}>📦 {part.kit_name || 'Kit'}</span>
                          <span className="font-bold shrink-0">{formatUSD(total)}</span>
                        </div>
                        <div className="pl-4 border-l-2 border-teal-800 ml-3">
                          {members.map((m: any) => {
                            const mPaid = isValidDate(m.payment_date)
                            const mOut = partFora.has(m)
                            return (
                              <div key={m.id} className="flex items-center justify-between gap-4 px-4 py-2">
                                {m.image_url && <a href={m.image_url} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Open photo in a new tab"><img src={m.image_url} alt="" loading="lazy" className="w-12 h-12 object-cover rounded-lg border border-gray-600 bg-white" /></a>}
                                <div className="flex-1 min-w-0">
                                  <p className={`text-base truncate ${mOut ? 'text-gray-500' : (invoice.is_quote || mPaid) ? '' : 'text-yellow-400'}`} title={m.description}>{m.description}{mOut || invoice.is_quote || mPaid ? '' : ' — PENDING'}</p>
                                  {showPartNumbers && pnFor(m) && <p className="text-xs text-gray-500">PN: {pnFor(m)}</p>}
                                  <p className={`text-sm text-gray-400 ${mOut ? 'line-through' : ''}`}>{m.unit_price === 0 ? zeroOf(m) : `${formatUSD(m.unit_price)} × ${m.quantity} = ${formatUSD(m.unit_price * m.quantity)}`}</p>
                                  {(mOut || !!m.cancel_status) && <div className="flex items-center gap-2 mt-1 flex-wrap"><CancelChip status={m.cancel_status} />{mOut && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}</div>}
                                  {!invoice.is_quote && !mOut && <p className="text-sm text-gray-500">{mPaid ? `Paid: ${formatDate(m.payment_date)}` : 'Not paid yet'}</p>}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }
                  const partPaid = isValidDate(part.payment_date)
                  const partOut = partFora.has(part)
                  return (
                  <div key={part.id} className="flex items-center justify-between gap-4 px-4 py-3 border-b border-gray-700">
                    {part.image_url && <a href={part.image_url} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Open photo in a new tab"><img src={part.image_url} alt="" loading="lazy" className="w-12 h-12 object-cover rounded-lg border border-gray-600 bg-white" /></a>}
                    <div className="flex-1 min-w-0">
                      <p className={`text-base font-bold truncate ${partOut ? 'text-gray-500' : (invoice.is_quote || partPaid) ? '' : 'text-yellow-400'}`} title={part.description}>{part.description}{partOut || invoice.is_quote || partPaid ? '' : ' — PENDING'}</p>
                      {showPartNumbers && pnFor(part) && <p className="text-xs text-gray-500">PN: {pnFor(part)}</p>}
                      <p className={`text-sm text-gray-400 ${partOut ? 'line-through' : ''}`}>
                        {part.unit_price === 0 ? zeroOf(part) : `${formatUSD(part.unit_price)} × ${part.quantity} = ${formatUSD(part.unit_price * part.quantity)}`}
                      </p>
                      {(partOut || !!part.cancel_status) && <div className="flex items-center gap-2 mt-1 flex-wrap"><CancelChip status={part.cancel_status} />{partOut && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}</div>}
                    </div>
                  </div>
                  )
                }) })()}
                <div className="border-t border-gray-700 px-4 py-3 flex justify-between"><span className="text-gray-400 font-bold">ITEMS SUB-TOTAL</span><span className="font-bold">{formatUSD(partsSubTotal)}</span></div>
                <div className="px-4 py-3 flex justify-between border-t border-gray-700"><span className="font-bold text-lg">ITEMS TOTAL</span><span className="text-xl font-bold">{formatUSD(partsTotal)}</span></div>
              </div>
            </div>
          )}

          {services.length > 0 && (
            <div>
              <label className="block mb-3 text-lg font-bold">SERVICES</label>
              <div className={sectionClass}>
                {services.map((svc, index) => (
                  <div key={svc.id} className={`flex items-center justify-between gap-4 px-4 py-3 ${index < services.length - 1 ? 'border-b border-gray-700' : ''}`}>
                    <p className="text-base font-bold flex-1 truncate" title={svc.description}>{svc.description}</p>
                    {svcHours.has(svc.id) && !hoursAsPrice(svc) && <p className="text-gray-400 font-bold shrink-0" title="2× the real hours of its duties — display only">{fmtServiceHours(svcHours.get(svc.id))}</p>}
                    <p className="text-gray-400 font-bold">{hoursAsPrice(svc) ? fmtServiceHours(svcHours.get(svc.id)) : svc.price === 0 ? zeroSvc(svc) : formatUSD(svc.price)}</p>
                  </div>
                ))}
                <div className="border-t border-gray-700 px-4 py-3 flex justify-between"><span className="font-bold text-lg">SERVICES TOTAL{hourRateTxt}</span><span className="text-xl font-bold">{formatUSD(servicesTotal)}</span></div>
              </div>
            </div>
          )}

          <div className={sectionClass}>
            <div className={rowClass}><span className={labelClass}>ITEMS + SERVICES TOTAL</span><span className="font-bold">{formatUSD(partsAndServicesTotal)}</span></div>
            {hasDiscount && <div className={rowClass}><span className={labelClass}>GLOBAL DISCOUNT ({invoice.global_discount}%)</span><span className="font-bold text-red-400">- {formatUSD(globalDiscountAmount)}</span></div>}
            <div className={rowClass}><span className={labelClass}>FL SALES TAX{money.taxable ? ` (${FL_TAX_RATE_LABEL})` : ''} <span className="text-gray-500 font-normal text-sm">· {FL_TAX_STATUS_LABEL[money.status]}{exclFlTax ? ' · NOT SHOWN TO THE CLIENT ON THE QUOTE (Excl. FL Tax)' : ''}</span></span><span className={`font-bold ${money.taxable ? '' : 'text-gray-500'}`}>{money.taxable ? formatUSD(floridaTaxesAmount) : 'EXEMPT'}</span></div>
            <div className="px-4 py-3 flex justify-between"><span className="font-bold text-xl">GRAND TOTAL</span><span className="text-3xl font-bold">{formatUSD(grandTotal)}</span></div>
          </div>

          {!invoice.is_quote && payments.length > 0 && (
            <div>
              <label className="block mb-3 text-lg font-bold">INCOME</label>
              <div className={sectionClass}>
                {payments.map((payment, index) => {
                  const isPaid = !!payment.paid_at
                  return (
                    <div key={payment.id} className={`flex items-center justify-between gap-4 px-4 py-3 ${index < payments.length - 1 ? 'border-b border-gray-700' : ''}`}>
                      <div>
                        <p className={`text-base font-bold ${isPaid ? '' : 'text-yellow-400'}`}>{formatUSD(payment.amount)}{!isPaid ? ' — PENDING' : ''}</p>
                        <p className="text-sm text-gray-400">{[payment.source, isBR(payment.paid_to) ? `→ PAID TO ${payment.paid_to}` : ''].filter(Boolean).join(' · ')}{isBR(payment.paid_to) && payment.amount_brl ? ` · R$ ${(Number(payment.amount_brl) || 0).toFixed(2)}` : ''}{payment.payment_date ? ` — ${formatDate(payment.payment_date)}` : ''}</p>
                        {payment.description && <p className="text-sm text-gray-500">{payment.description}</p>}
                      </div>
                    </div>
                  )
                })}
                <div className="border-t border-gray-700 px-4 py-3 flex justify-between"><span className={labelClass}>TOTAL PAID</span><span className="font-bold">{formatUSD(totalPaid)}</span></div>
                <div className="px-4 py-3 flex justify-between"><span className="font-bold text-lg">BALANCE</span><span className={`text-2xl font-bold ${balance < -0.005 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(balance)}</span></div>
              </div>
            </div>
          )}

          {notes.length > 0 && (
            <div>
              <label className="block mb-3 text-lg font-bold">NOTES</label>
              <div className={sectionClass}>
                {notes.map((n, index) => (
                  <div key={n.id} className={`px-4 py-3 ${index < notes.length - 1 ? 'border-b border-gray-700' : ''}`}>
                    <p className="text-base text-gray-300 whitespace-pre-wrap">{n.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(isValidDate(invoice.conclusion_date) || isValidDate(invoice.delivery_date) || isValidDate(invoice.expected_conclusion_date)) && (
            <div className={sectionClass}>
              {isValidDate(invoice.expected_conclusion_date) && (() => {
                // Régua do prazo: FATO (conclusão, senão entrega) × PREVISÃO.
                // Sem fato e previsão vencida = EM ATRASO correndo até hoje.
                const expected = invoice.expected_conclusion_date as string
                const actual = isValidDate(invoice.conclusion_date) ? invoice.conclusion_date : (isValidDate(invoice.delivery_date) ? invoice.delivery_date : null)
                const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
                const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5)
                let badge = null as { txt: string; cls: string } | null
                if (actual) {
                  const dd = days(actual, expected)
                  badge = dd > 0 ? { txt: `ATRASADA ${dd}d`, cls: 'bg-red-950 text-red-400' }
                    : dd < 0 ? { txt: `ADIANTADA ${-dd}d`, cls: 'bg-emerald-950 text-emerald-400' }
                    : { txt: 'NO PRAZO', cls: 'bg-sky-950 text-sky-300' }
                } else if (today > expected) {
                  badge = { txt: `EM ATRASO ${days(today, expected)}d`, cls: 'bg-amber-950 text-amber-300' }
                }
                return (
                  <div className={rowClass}>
                    <span className={labelClass}>EXPECTED CONCLUSION</span>
                    <span className="font-bold flex items-center gap-2">{formatDate(expected)}
                      {badge && <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}>{badge.txt}</span>}
                    </span>
                  </div>
                )
              })()}
              {isValidDate(invoice.conclusion_date) && <div className={rowClass}><span className={labelClass}>CONCLUSION DATE</span><span className="font-bold">{formatDate(invoice.conclusion_date)}</span></div>}
              {isValidDate(invoice.delivery_date) && <div className={rowClass}><span className={labelClass}>DELIVERY DATE</span><span className="font-bold">{formatDate(invoice.delivery_date)}</span></div>}
            </div>
          )}

          {expenses.length > 0 && (
            <div>
              <label className="block mb-3 text-lg font-bold">EXPENSES</label>
              <div className={sectionClass}>
                {(() => {
                  const seen = new Set<string>()
                  const renderRow = (exp: any, index: number, inKit: boolean) => {
                    const isPaid = isValidDate(exp.payment_date)
                    const expOut = expFora.has(exp)
                    const rowColor = expOut ? 'text-gray-500' : invoice.is_quote ? '' : (isPaid ? 'text-blue-400' : 'text-red-400')
                    const receiptUrls = parseReceiptUrls(exp.receipt_url)
                    return (
                    <div key={exp.id} className={inKit ? 'px-4 py-2' : 'px-4 py-3 border-b border-gray-700'}>
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <p className={`text-base font-bold truncate ${rowColor}`} title={exp.item}>{exp.item}{exp.supplier ? ` — ${exp.supplier}` : ''}</p>
                          <p className={`text-sm ${rowColor} ${expOut ? 'line-through' : ''}`}>Qty: {exp.quantity || 1} × {formatUSD(exp.price)} = {formatUSD(exp.price * (exp.quantity || 1))}{(exp.tax || 0) > 0 ? ` · Tax: ${formatUSD(exp.tax)}` : ''}{(exp.extra || 0) > 0 ? ` · Extra Costs: ${formatUSD(exp.extra)}` : ''}{((exp.tax || 0) > 0 || (exp.extra || 0) > 0) ? ` · TOTAL: ${formatUSD(exp.price * (exp.quantity || 1) + (exp.tax || 0) + (exp.extra || 0))}` : ''}</p>
                          {/* Uma data só (lei 18/ago/2026): a da expense é a do PAGAMENTO.
                              Quem pagou aparece como está gravado (vazio não vira GZ28US). O PAID TO
                              saiu da tela em 12/set/2026 — é sempre GZ28US, escondido (Márcio, 11/set) —
                              e só volta a aparecer quando o gravado foge da régua. */}
                          {!invoice.is_quote && <p className={`text-sm font-bold ${rowColor}`}>{isPaid ? `Paid: ${formatDate(exp.payment_date)}` : 'Not paid yet'}{exp.payment_method ? ` · ${exp.payment_method}` : ''}{exp.paid_from ? ` · ${exp.paid_from}` : ''}{exp.paid_to && exp.paid_to !== 'GZ28US' ? ` → ${exp.paid_to}` : ''}</p>}
                          {contaDeSocio(exp) && <p className="text-xs text-gray-500 font-bold">OUT OF TOTALS · {exp.paid_to} current account</p>}
                          {/* ORDER NUMBER sagrado + semáforo do STREAM (join por
                              order_number normalizado — tracking nunca mora aqui).
                              CASCATA (Márcio, 29/ago/2026): "PAGOU? Bought / TEM
                              RASTREIO? Shipped / ENTREGOU? Delivered". Item PAGO
                              SEMPRE tem status — sem remessa casada ele é BOUGHT e a
                              tela tem de dizer isso. Quem sabe do pagamento aqui é o
                              isPaid que a própria linha já calcula (payment_date), o
                              mesmo que pinta a linha de azul/vermelho. Linha NÃO paga
                              não tem status: some o chip. Peça vinda do estoque DOADA
                              (stock_source_type DONATED) não foi comprada — fica sem
                              chip, como manda a lei anterior. */}
                          {(String(exp.order_number || '').trim() || hasDeliverChip(exp) || expOut) && exp.stock_source_type !== 'DONATED' && (
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              {String(exp.order_number || '').trim() ? <OrderChip order={String(exp.order_number || '').trim()} /> : null}
                              {/* O carimbo aparece mesmo quando a cascata do chip não acende (linha sem natureza de viagem). */}
                              {hasDeliverChip(exp) ? <DeliverChip row={exp} /> : expOut ? <CancelChip status={exp.cancel_status} /> : null}
                              {expOut && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}
                            </div>
                          )}
                        </div>
                        {receiptUrls.length > 0 && (
                          <div className="relative shrink-0">
                            <button onClick={() => setOpenReceiptsIndex(openReceiptsIndex === index ? null : index)} className="bg-purple-700 hover:bg-purple-600 px-3 py-1 rounded-xl font-bold text-sm">
                              RECEIPTS{receiptUrls.length > 1 ? ` (${receiptUrls.length})` : ''}
                            </button>
                            {openReceiptsIndex === index && (
                              <div className="absolute right-0 top-8 bg-gray-800 border border-gray-600 rounded-xl p-2 z-10 min-w-40 space-y-1">
                                {receiptUrls.map((url: string, ui: number) => (
                                  <a key={ui} href={url} target="_blank" rel="noopener noreferrer" className="block text-blue-400 hover:text-blue-300 text-sm truncate" title={`File ${ui + 1}`}>File {ui + 1}</a>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    )
                  }
                  return expenses.map((exp, index) => {
                    if (exp.purchase_group && exp.kit_name) {
                      if (seen.has(exp.purchase_group)) return null
                      seen.add(exp.purchase_group)
                      const memberIdx = expenses.map((e: any, i: number) => ({ e, i })).filter(({ e }) => e.purchase_group === exp.purchase_group)
                      const total = memberIdx.filter(x => !expFora.has(x.e) && !contaDeSocio(x.e)).reduce((s: number, { e }: any) => s + e.price * (e.quantity || 1) + (e.tax || 0) + (e.extra || 0), 0)
                      return (
                        <div key={exp.id} className="border-b border-gray-700">
                          <div className="flex items-center justify-between gap-4 px-4 py-2 bg-teal-900/30">
                            <span className="text-base font-bold truncate" title={exp.kit_name}>📦 {exp.kit_name}</span>
                            <span className="font-bold shrink-0">{formatUSD(total)}</span>
                          </div>
                          <div className="pl-4 border-l-2 border-teal-800 ml-3">
                            {memberIdx.map(({ e, i }: any) => renderRow(e, i, true))}
                          </div>
                        </div>
                      )
                    }
                    return renderRow(exp, index, false)
                  })
                })()}
                {flTaxExpenseAmount > 0 && (
                  <div className="px-4 py-3 border-b border-gray-700">
                    <p className={`text-base font-bold ${flTaxExpensePaid ? 'text-blue-400' : 'text-red-400'}`}>Florida State Taxes</p>
                    <p className={`text-sm ${flTaxExpensePaid ? 'text-blue-400' : 'text-red-400'}`}>{formatUSD(flTaxExpenseAmount)}</p>
                    <p className="text-sm text-gray-500">{flTaxExpensePaid ? `Paid: ${formatDate(invoice.fl_tax_expense_date)}` : 'Not paid yet'}</p>
                  </div>
                )}
                <div className="border-t border-gray-700 px-4 py-3 flex justify-between"><span className={labelClass}>TOTAL GLOBAL</span><span className="font-bold">{formatUSD(expensesTotalGlobal)}</span></div>
                {!invoice.is_quote && <div className="px-4 py-3 flex justify-between border-t border-gray-700"><span className={labelClass}>TOTAL PAID</span><span className="font-bold">{formatUSD(expensesTotalPaid)}</span></div>}
                {!invoice.is_quote && <div className="px-4 py-3 flex justify-between border-t border-gray-700"><span className="font-bold text-lg">BALANCE</span><span className={`text-2xl font-bold ${expensesBalance < 0 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(expensesBalance)}</span></div>}
                {!invoice.is_quote && <div className="border-t border-gray-700 px-4 py-3 flex justify-between"><span className={labelClass}>CURRENT CASH FLOW</span><span className={`font-bold ${profitColor(currentProfit)}`}>{formatUSD(currentProfit)} / {currentProfitPct.toFixed(1)}%</span></div>}
              </div>
            </div>
          )}

        </div>
      </main>

      {/* Fixed footer dash — TOTAL + MARKUP always visible, like the edit page. */}
      <div className="fixed bottom-0 left-0 right-0 bg-black/95 backdrop-blur border-t border-gray-800 p-4 z-40 no-print">
        <div className="max-w-2xl mx-auto px-8 flex items-center justify-center gap-x-10 gap-y-1 flex-wrap text-xs leading-tight text-white">
          {/* QUOTE: rodapé nunca mostra o FL tax; fechou e virou INVOICE: GRAND TOTAL com o imposto, sempre (Márcio 25/12/2026). Os markups são sem imposto nos dois casos. */}
          <div className="flex items-baseline gap-2"><span className="text-sm text-gray-400 font-bold">{invoice.is_quote && floridaTaxesAmount > 0 ? 'TOTAL (excl. FL Tax)' : 'GRAND TOTAL'}</span><span className="text-xl font-bold text-white">{formatUSD(invoice.is_quote ? grandTotal - floridaTaxesAmount : grandTotal)}</span></div>
          {!invoice.is_quote && <div className="flex items-baseline gap-2"><span className="text-gray-400 font-bold">CURRENT CASH FLOW</span><span className={`font-bold ${profitColor(currentProfit)}`}>{formatUSD(currentProfit)} / {currentProfitPct.toFixed(1)}%</span></div>}
          <div><MarkupFooter lean={lean} full={full} member={fixedMember} hours={dutySecs / 3600} /></div>
        </div>
      </div>
    </>
  )
}
