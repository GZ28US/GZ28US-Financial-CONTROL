'use client'

import { useEffect, useState, useRef } from 'react'
import { useParams, useRouter, usePathname } from 'next/navigation'
import Header from '@/components/Header'
import DatePicker from '@/components/DatePicker'
import IncomeStripe from '@/components/IncomeStripe'
import { supabase } from '@/lib/supabase'
import { flTaxStatus, invoiceMoney, FL_TAX_STATUS_LABEL, FL_TAX_RATE_LABEL, type FlTaxOverride } from '@/lib/flTax'
import { servicesHours, fmtServiceHours } from '@/lib/serviceHours'
import { formatUSD, BASE_PATH, pad3, CODE_PREFIX, partMatches, toWaNumber, partStatusBadge, dutyEstSeconds, dutyEstHours, fmtDutyEst } from '@/lib/utils'
import { nextFreeCode } from '@/lib/rideCodes'
import { isHeraldoDuty, HERALDO_DUTY_TEXT, logOf, statusOf, type Crank, type TEntry } from '@/lib/tuningStatus'
import TuningStatusField, { TuningTimeline } from '@/components/TuningStatusField'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { enrollParts, normPN } from '@/lib/partsDb'
import { loadFixedMember, staffCostOf, sumEstimatedSeconds, type FixedMember } from '@/lib/laborCost'
import { fileForScan, scanCurrencyFx } from '@/lib/scanFile'
import { mirrorEnsureSupplier } from '@/lib/suppliersMirror'
import { mirrorUsInvoicePaidToBR } from '@/lib/brPaidMirror'
import { sincronizarTravessia, avisoDaTravessia, brMirrorFailureCause } from '@/lib/brShoppingMirror'
import { DEFAULT_SOURCE, matchSource } from '@/components/SourceSelect'
import { PARTNERS, isPartnerCode } from '@/lib/partners'
import { PAYMENT_METHODS, PAID_FROM_OPTIONS, PAID_TO_OPTIONS, HOUSE_PAYER, hiddenPayers, stockPayerTable, PaidFromSelect, methodsFor } from '@/components/PaymentFields'
import { OrderChip, DeliverChip, DeliverFields, CancelChip, CancelSelect, hasDeliverChip, normCancelStatus, type DeliverChipRow, type CancelStatus } from '@/components/DeliverChip'
import { foraDoDinheiro } from '@/lib/estorno'
import { pickedUpFromScan } from '@/lib/deliverStatus'
import { supplierNameForRegistry } from '@/lib/supplierGuard'
import { primeCarRegistry } from '@/lib/carRegistry'
import { matchSupplier, supplierDirectoryFrom } from '@/lib/supplierMatch'
import { reservarReport } from '@/lib/reportMark'
import { urlsDoRecibo, tiposDoRecibo, gravarRecibo, nomeDoArquivo, RECEIPT_KINDS, type ReceiptKind } from '@/lib/receiptKinds'
import { US_CLIENT_GZ28BR } from '@/lib/crossingBalance'
import { isPackageInvoice, laborIncluded } from '@/lib/packageRule'
import { isBR } from '@/lib/books'

// mirror_src (14/set/2026): o item é espelho da travessia US ⇄ BR — o US$ dele é o gravado na origem,
// e a margem viva do editor NUNCA o reprecifica (lib/crossing.server.ts).
// cancel_status (14/set/2026 — Márcio: «deixe nas invoices como estornado, e faça os controles financeiros»): o item cobrado
// também se estorna. Fica na lista, riscado, e sai de todo total (lib/estorno.ts). Coluna: MIGRATION_invoice_items_cancel_status.sql.
type Part = { id?: string; description: string; unit_price: string; quantity: string; base_cost?: string; payment_date?: string | null; kit_group?: string; kit_name?: string; source_item?: string; mirror_src?: string; cancel_status?: CancelStatus | null; price_tbc?: boolean; image_url?: string | null }
type Service = { id?: string; description: string; price: string; payment_date?: string | null; duty_ids?: string[]; third_party?: boolean }   // duty_ids: only while editing (the link lives in invoice_duties.service_id)
// paid_at: ISO timestamp string when the user explicitly clicked PAID. Empty = UNPAID.
// date_label: a milestone marker ("ARRIVAL" / "CONCLUSION") used
// INSTEAD of a calendar payment_date. Empty = a real date (or undated) is used.
// RENDA NÃO TEM PAID FROM (Márcio, 26/ago e de novo em 11/set/2026: "quem paga é o
// cliente"). O campo já não era gravado por esta tela; saiu do tipo porque a coluna
// `invoice_incomes.paid_from` sai do banco na onda 9 do pacote
// (MIGRATION_pacote_onda9_regra_dos_campos.sql) — tipo que carrega campo que não existe
// convida alguém a gravá-lo de volta.
// receipt_kinds (17/out/2026, lib/receiptKinds.ts): o TIPO de cada arquivo do receipt_url — NF, entrada no BR (PIX/TED, provisório
// no US até a remessa chegar) ou entrada na Regions. A direção 4 da travessia copia o BR_ENTRY pro espelho do BR e o cron da remessa
// troca pelo REGIONS_ENTRY; arquivo sem tipo nunca é mexido — por isso a tela deixa o humano dar o tipo.
type Payment = { id?: string; installment_id?: string | null; amount: string; amount_brl?: string; payment_date: string; source: string; paid_to: string; receipt_url: string; receipt_kinds?: Record<string, ReceiptKind>; description: string; date_label: string; paid_at: string }
type Note = { id?: string; note: string }
// stock_source_type / stock_donor are the lineage carriers: when an item is
// pulled FROM STOCK into this expense list, we copy the stock row's source_type
// and donor here so that if it gets sent back via SEND TO -> STOCK later, it
// returns to stock with its original origin intact (never re-labeled by the
// intermediate car).
type Expense = DeliverChipRow & {
  id?: string
  supplier: string
  item: string
  part_number?: string
  amount: string
  tax: string
  extra: string
  quantity: string
  // UMA DATA SÓ (lei do usuário, 18/ago/2026): a data da expense é a data em que FOI PAGA
  // (payment_date — preenchida = paga, vazia = devendo). O compromisso de compra não tem
  // data: não pago = UNDATED. expense_date virou ESPELHO legado de payment_date — todo
  // write grava as duas iguais, pra nenhum report/cron que ainda leia expense_date quebrar.
  // payment_date = the date it was PAID (set only via the PAID toggle).
  expense_date: string
  payment_date: string
  receipt_urls: string[]
  purchase_group?: string
  stock_source_type?: string
  stock_donor?: string
  export_status?: string
  item_discount?: string
  kit_name?: string
  // Legacy who-paid marker — kept in sync with paid_from on every save.
  source: string
  // Universal payment block (01/ago/2026): PAID FROM = who paid, PAID TO = whose
  // bill it is (SUPPLIER = who received, its own field). FROM ≠ TO feeds the
  // GZ28US↔GZ28BR flow.
  payment_method: string
  paid_from: string
  paid_to: string
  // PAID FOR (03/12/2026, lib/partners.ts): '' = conta da empresa; DEMA/CHEFE/BETO = conta pessoal do sócio. Só na TELA: no banco
  // é o paid_to (de quem é a conta) — um campo só (04/12/2026, a coluna paid_for caiu).
  paid_for?: string
  // ORDER NUMBER é SAGRADO (lei 29/ago/2026): o número do pedido na loja é dado
  // da COMPRA (não do dinheiro) e vive aqui na origem.
  order_number?: string
  // E O RASTREIO TAMBÉM: "o tracking, carrier e o que quer que seja necessario
  // pra rastrear agora vive como coluna nova da tabela dos itens comprados, na
  // origem". São colunas de invoice_expenses — aqui viajam como campo de
  // formulário e voltam pro banco no SAVE.
  // O STATUS NÃO ESTÁ AQUI, e é de propósito (30/ago/2026): ele é derivado, não
  // digitado. O único fato que o formulário guarda (e grava) é picked_up.
  //
  // O BLOCO DE ENTREGA VEM DO DeliverChipRow acima, e não mais de uma lista à
  // mão: picked_up, tracking_number, carrier, ETA, DELIVERED_AT e LAST_EVENT.
  // Os três últimos NÃO se digitam — são do robô do rastreio — mas TÊM de
  // viajar no objeto do formulário, senão o chip desta tela perde o degrau
  // DELIVERED e mente SHIPPED numa peça que já chegou (era o que acontecia em
  // 80 linhas de invoice_expenses aqui no US). Quem escreve não pode esquecer:
  // o compilador cobra.
}
// ── O BLOCO DE ENTREGA DE UMA LINHA QUE ACABOU DE NASCER ────────────────────
// Linha nova não tem viagem: não foi pega no balcão, não tem rastreio, não tem
// ETA, não chegou e não tem evento. Isso se escreve UMA vez e se espalha com
// spread — foi juntar campo a campo, em cada literal, que deixou delivered_at
// cair fora e o chip mentir SHIPPED numa peça entregue.
//
// O Pick<Expense, ...> é de propósito: se amanhã nascer um sexto campo de
// entrega, ESTE objeto para de compilar e alguém tem de responder por ele.
const FRESH_DELIVERY: Pick<Expense, 'picked_up' | 'cancel_status' | 'tracking_number' | 'carrier' | 'eta' | 'delivered_at' | 'last_event' | 'nature'> = {
  picked_up: false, cancel_status: null, tracking_number: '', carrier: '', eta: null, delivered_at: null, last_event: null,
  // nature NÃO é fato de entrega — é o degrau ZERO ("isso é coisa que chega?",
  // lib/itemNature.ts). Mora aqui pelo mesmo motivo dos outros sete: linha que
  // acabou de nascer tem de RESPONDER cada pergunta, e a resposta honesta dela é
  // null — "ninguém disse ainda". null VIAJA, então nada some da tela por isto:
  // regra automática pode PÔR badge, nunca TIRAR.
  nature: null,
}

type StockItem = {
  id: string
  description: string
  quantity: number
  unit_price: number
  // ORIGEM da peça — UM campo (lei 22/ago/2026): o fornecedor, ou o CARRO DOADOR quando
  // a peça saiu da invoice de um carro. `source_type` decide o rótulo (SUPPLIER × DONOR).
  supplier: string | null
  purchase_date: string | null
  source_type: string | null
  // Pedido de origem da peça COMPRADA. Numa linha DONATED o campo carrega o
  // código da invoice doadora (US.016.1) — isso é ORIGEM, não pedido, e nunca
  // deve viajar como order number de compra.
  order_number: string | null
}

// UMA PEÇA, VÁRIOS LOTES (Márcio, 23/set/2026: «several lines of the same item with 1 as
// quantity, the right way is one row with the proper quantity»).
// O estoque guarda LOTE, não saldo: uma compra de 24 quartos de óleo virou 24 linhas de
// quantidade 1 na tabela inventory (pedido 02484269649, AutoZone, 18/09). A tela mostrava as 24.
// Aqui elas viram UMA, com o saldo somado — e o consumo desce lote a lote, do mais antigo
// para o mais novo, para o histórico de cada lote continuar existindo.
// A chave junta só o que é REALMENTE a mesma coisa: mesma peça, mesma origem, mesmo preço,
// MESMO PEDIDO e mesma data. Preço ou pedido diferentes seguem em linhas separadas — pedido
// é sagrado e não se mistura ([[order-number-law]]), e preço diferente é custo diferente.
type StockGroup = {
  key: string
  description: string
  quantity: number
  unit_price: number
  supplier: string | null
  purchase_date: string | null
  source_type: string | null
  order_number: string | null
  lots: StockItem[]
}
function groupStock(items: StockItem[]): StockGroup[] {
  const by = new Map<string, StockGroup>()
  for (const it of items) {
    const key = [it.description, it.supplier ?? '', it.source_type ?? '', it.unit_price, it.order_number ?? '', it.purchase_date ?? ''].join('\u241F')
    const at = by.get(key)
    if (at) { at.quantity += Number(it.quantity) || 0; at.lots.push(it); continue }
    by.set(key, {
      key,
      description: it.description,
      quantity: Number(it.quantity) || 0,
      unit_price: it.unit_price,
      supplier: it.supplier,
      purchase_date: it.purchase_date,
      source_type: it.source_type,
      order_number: it.order_number,
      lots: [it],
    })
  }
  // FIFO: dentro do grupo, o lote mais antigo sai primeiro (id como desempate estável).
  for (const g of by.values()) {
    g.lots.sort((a, b) => String(a.purchase_date || '').localeCompare(String(b.purchase_date || '')) || a.id.localeCompare(b.id))
  }
  return [...by.values()]
}
type PartsToStock = { description: string; quantity: string; unit_price: string; date: string }
type ScannedPayment = { amount: string; amount_brl?: string; source: string; paid_to: string; date: string; receipt_url: string; receipt_kind?: ReceiptKind | ''; description: string }

const RECEIPT_KIND_LABEL: Record<ReceiptKind, string> = { NF: 'NF', BR_ENTRY: 'BR entry (provisional)', REGIONS_ENTRY: 'Regions entry' }
const RECEIPT_KIND_CHIP: Record<ReceiptKind, string> = { NF: 'NF', BR_ENTRY: 'BR ENTRY', REGIONS_ENTRY: 'REGIONS' }
// O receipt_url da renda volta no MESMO formato em que estava: um arquivo só em texto puro (como o SCAN grava) continua texto;
// lista que já era array JSON (como os robôs gravam) continua array. Dois ou mais arquivos só cabem no array.
function receiptUrlLike(original: string, urls: string[]): string {
  if (urls.length === 0) return ''
  if (urls.length === 1 && !String(original || '').trim().startsWith('[')) return urls[0]
  return gravarRecibo(urls) || ''
}
// Só os tipos dos arquivos que ainda estão na renda — tirar o arquivo tira a chave.
function kindsFor(urls: string[], kinds: Record<string, ReceiptKind> | undefined): Record<string, ReceiptKind> {
  const out: Record<string, ReceiptKind> = {}
  for (const u of urls) if (kinds?.[u]) out[u] = kinds[u]
  return out
}
const kindsToDb = (k: Record<string, ReceiptKind>) => Object.keys(k).length ? k : null
// rowIds: DB ids das linhas por trás do report — no fechamento do diálogo TODAS
// são "mutadas" na rede de segurança (report-net), enviadas ou recusadas, para o
// NÃO do usuário valer também no cron (incidente 31/jul/2026).
type IncomeReport = { amount: string; source: string; date: string; receipt_url: string; description: string; report: boolean; rowIds?: string[] }
type ExpenseReportItem = { item: string; amount: string; quantity: string; tax: string; extra: string }
type ExpenseReport = { supplier: string; date: string; receipt_url: string; items: ExpenseReportItem[]; report: boolean; rowIds?: string[] }
type DuplicateInfo = { title: string; details: string; proceed: () => void }

// Income PAYMENT METHOD (stored in the legacy `source` column) segue PAID TO:
// dinheiro que cai na conta do BR se move por PIX/TED/cheque, o do US por
// ACH/Zelle/wire — daí methodsFor(). GZ28BR nunca foi método, é PAID TO. Valor
// legado fora da lista continua selecionável.
// A renda NÃO tem PAID FROM (Márcio, 26/ago): quem paga é sempre o cliente.
const FULL_PROJECT_LABOR = 'Full Project Labor'
const SKIP_WORDS = /tax|shipping|handling|freight|delivery|s&h|surcharge|insurance/i
// A row is a pure COST line (skip on import, sink to bottom) only when it's SHORT —
// a long part description that merely MENTIONS "shipping"/"tax" is still a part
// (bug 04/aug: "MOPAR ... + shipping $98.53" never imported to ITEMS).
const isCostLine = (item: string) => SKIP_WORDS.test(item || '') && String(item || '').trim().length <= 40

function isNumeric(v: string) { return v === '' || /^\d*\.?\d*$/.test(v) }
// Like isNumeric but allows a leading minus, for expense amounts (credits/refunds).
function isSignedNumeric(v: string) { return v === '' || v === '-' || /^-?\d*\.?\d*$/.test(v) }
// Implied exchange-rate label "R$ x.xx / US$" once both USD and BRL are entered.
// Em qual das duas casas o dinheiro caiu (Márcio, 26/ago/2026: "o escaneamento
// deve detectar automaticamente quando foi pago ao GZ28BR"). A moeda decide
// sozinha: real só cai em conta brasileira — não existe Pix nem TED nos EUA. E
// quando o comprovante em dólar nomeia o recebedor, o nome desempata (um wire
// em USD pra conta do Brasil existe, é raro, e o nome impresso denuncia).
function houseFromPayee(payee: any, docIsBRL: boolean): string {
  if (docIsBRL) return 'GZ28LEGACY'
  const n = String(payee || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  // As barras invertidas tinham sumido ("GZ28s*BR"): «GZ28 BR» com espaço não casava. 01/10/2026.
  if (/GZ28\s*BR|GALPAO\s*Z28|GALPAOZ28|COMERCIO\s*E\s*SERVICOS|LTDA/.test(n)) return 'GZ28LEGACY'
  return 'GZ28US'
}

// O método lido no papel só vale se existir na lista da casa que recebeu —
// senão o <select> abriria vazio, como abriu no Pix da Falcao Odontologia.
function matchIncomeMethod(source: any, paidTo: string): string {
  const raw = String(source || '').trim()
  if (!raw) return ''
  const hit = methodsFor(paidTo).find(m => m.toUpperCase() === raw.toUpperCase())
  return hit || ''
}

function brlRate(usd: string, brl: string): string {
  const u = parseFloat(usd) || 0
  const b = parseFloat(brl) || 0
  if (u <= 0 || b <= 0) return ''
  return `R$ ${(b / u).toFixed(2)} / US$`
}
function isTodayOrPast(dateStr: string) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const today = new Date(); today.setHours(0, 0, 0, 0)
  return new Date(dateStr + 'T00:00:00') <= today
}
function parseReceiptUrls(raw: string | null): string[] {
  if (!raw) return []
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : [raw] } catch { return raw ? [raw] : [] }
}
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}
function todayStr() { return new Date().toISOString().slice(0, 10) }

function dateSortKey(d: string): number {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return Number.POSITIVE_INFINITY
  return new Date(d + 'T00:00:00').getTime()
}

// Effective date used to order an income chronologically: the day it actually came
// in (paid_at) when paid, otherwise its scheduled payment_date. Milestone/undated
// incomes (e.g. pending ARRIVAL / CONCLUSION) have neither and sort LAST.
function incomeOrderDate(p: { payment_date?: string | null; paid_at?: string | null }): string {
  const paid = (p.paid_at || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(paid)) return paid
  return p.payment_date || ''
}

function sortByDateAsc<T>(rows: T[], getDate: (row: T) => string): T[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const ka = dateSortKey(getDate(a.row))
      const kb = dateSortKey(getDate(b.row))
      return ka === kb ? a.i - b.i : ka - kb
    })
    .map(({ row }) => row)
}

// Same as sortByDateAsc but newest first. Empty/invalid dates still go LAST so
// they don't bubble to the top of a "most recent first" list.
function sortByDateDesc<T>(rows: T[], getDate: (row: T) => string): T[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const ka = dateSortKey(getDate(a.row))
      const kb = dateSortKey(getDate(b.row))
      const aMissing = !isFinite(ka)
      const bMissing = !isFinite(kb)
      if (aMissing && !bMissing) return 1
      if (!aMissing && bMissing) return -1
      return ka === kb ? a.i - b.i : kb - ka
    })
    .map(({ row }) => row)
}

function paymentStatus(p: Payment): 'PAID' | 'DELAYED' | 'PENDING' {
  if (p.paid_at) return 'PAID'
  if (p.payment_date && /^\d{4}-\d{2}-\d{2}$/.test(p.payment_date) && isTodayOrPast(p.payment_date)) return 'DELAYED'
  return 'PENDING'
}

function formatTsDate(ts: string) {
  if (!ts) return '-'
  const d = new Date(ts)
  if (isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

// A PASTA DA INVOICE (Márcio, 08/set/2026): cada invoice tem a sua dentro de
// "Invoices" na pasta do carro — "US.021.1 - Z1250sc GoldenEye Pack" — e é lá que
// os recibos das expenses dela moram. Idempotente: chamar de novo só conserta o
// nome. Nunca derruba o save: pasta é consequência, não condição.
// OS RECIBOS DA INVOICE (Márcio, 08/set/2026): os documentos das expenses moram
// na pasta da invoice, com "[cod invoice] [carro] - [fornecedor] [pedido]". Quem
// nomeia é a rota, lendo o banco — a tela só avisa que esta invoice mexeu. Não
// se espera pelo resultado: papel é consequência do lançamento, nunca condição.
function syncInvoiceReceipts(invoiceId: string) {
  sessionHeaders().then(headers => fetch(`${BASE_PATH}/api/ride-folder`, {
    method: 'POST', headers,
    body: JSON.stringify({ action: 'invoice-receipts', zone: 'US', invoiceId }),
  })).catch(() => { /* Dropbox fora do ar não derruba a invoice */ })
}

// A TRAVESSIA NÃO SE APAGA CALADA (14/set/2026). Linha com elo da travessia US ⇄ BR — mirror_src, ou o
// elo br_expense_id / br_payment_id — é espelho de uma linha do app do BR (ou o Pending balance que o
// motor mantém). O editor não a apaga sem perguntar: apagar aqui não apaga a origem, e o motor grava o
// espelho de novo enquanto a origem existir. Conferido no BANCO na hora de gravar, e não no estado da
// tela, porque são sete caminhos de REMOVE diferentes (linha, grupo, kit, scan que substitui, SEND TO).
const ELOS_DA_TRAVESSIA: Record<'invoice_expenses' | 'invoice_items' | 'invoice_incomes', string[]> = {
  invoice_expenses: ['mirror_src', 'br_expense_id'],
  invoice_items: ['mirror_src'],
  invoice_incomes: ['mirror_src', 'br_payment_id'],
}
async function linhasDaTravessia(tabela: keyof typeof ELOS_DA_TRAVESSIA, ids: string[]): Promise<{ ids: string[]; falha: string | null }> {
  if (!ids.length) return { ids: [], falha: null }
  const cols = ELOS_DA_TRAVESSIA[tabela]
  const { data, error } = await supabase.from(tabela).select(['id', ...cols].join(', ')).in('id', ids)
  if (error) return { ids: [], falha: `${tabela}: ${error.message}` }
  if (!Array.isArray(data)) return { ids: [], falha: `${tabela}: a leitura voltou sem lista` }
  return { ids: (data as any[]).filter(r => cols.some(c => r[c] != null && r[c] !== '')).map(r => String(r.id)), falha: null }
}

// A performance que nasce com a invoice do pack validado (18/10/2026) — /api/performance/seed-pack. Erro não trava o save: avisa.
async function semearPerformance(invoiceId: string) {
  try {
    const res = await fetch(`${BASE_PATH}/api/performance/seed-pack`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ invoiceId }) })
    const r = await res.json().catch(() => ({}))
    if (!res.ok || r.ok === false) alert('The invoice was saved, but the PERFORMANCE of the car (BoneStock + pack build) was not created:\n' + ((r.errors || []).join('\n') || res.status))
  } catch (err) { alert('The invoice was saved, but the PERFORMANCE of the car was not created: ' + String(err)) }
}

async function syncInvoiceFolder(rideId: string, invoiceCode: string, service: string | null, oldInvoiceCode?: string) {
  try {
    const { data: r } = await supabase.from('rides').select('project_code, project_name').eq('id', rideId).single()
    if (!r?.project_code) return
    await fetch(`${BASE_PATH}/api/ride-folder`, {
      method: 'POST', headers: await sessionHeaders(),
      body: JSON.stringify({
        action: 'invoice-folder', zone: 'US',
        code: r.project_code, name: r.project_name || '',
        invoiceCode, invoiceName: (service || '').trim() || r.project_name || '',
        oldInvoiceCode: oldInvoiceCode || undefined,
      }),
    })
  } catch { /* Dropbox fora do ar não derruba a invoice */ }
}

export default function EditInvoicePage() {
  const params = useParams()
  const router = useRouter()
  const pathname = usePathname()
  const ownerId = String(params.id)
  const invoiceId = String(params.invoiceId)
  // QUOTE PORTAL GUARD (06/11/2026; blueprint §9 #2): a SENT revision freezes the presented prices (the DB trigger refuses the
  // change — C-16). Here the editor says so up front and points to /doc, where NEW REVISION / RECORD DEPOSIT live. Legacy quotes
  // (no portal revision) see nothing. ?from=doc makes SAVE & EXIT return to /doc.
  const [portalLock, setPortalLock] = useState<{ seq: number; approved: boolean; open: boolean } | null>(null)
  // GO-LIVE RETIREMENT (06–08/11/2026, design v3 §16 «retire the editor's HIRING DATE conversion»): once app_settings
  // quote_portal.enabled is ON, a quote is hired ONLY by its deposit (the portal / RECORD DEPOSIT on the quote screen) — HIRING DATE here no
  // longer converts. While the switch is OFF (today) the editor behaves exactly as before. Read fails → treated as OFF (legacy).
  const [portalLive, setPortalLive] = useState(false)
  useEffect(() => {
    let on = true
    supabase.from('app_settings').select('value').eq('key', 'quote_portal.enabled').maybeSingle()
      .then(({ data }) => { if (on) setPortalLive(data?.value === true || data?.value === 'true') })
    return () => { on = false }
  }, [])
  useEffect(() => {
    let on = true
    ;(async () => {
      const { data: rv } = await supabase.from('invoice_revisions').select('id, seq').eq('invoice_id', invoiceId).is('superseded_at', null).in('kind', ['QUOTE', 'CHANGE_ORDER']).order('seq', { ascending: false }).limit(1)
      if (!on || !rv?.length) return
      const [{ count: ap }, { count: at }] = await Promise.all([
        supabase.from('invoice_approvals').select('id', { count: 'exact', head: true }).eq('invoice_id', invoiceId),
        supabase.from('payment_attempts').select('id', { count: 'exact', head: true }).eq('invoice_id', invoiceId).in('status', ['OPEN', 'PROCESSING']),
      ])
      if (on) setPortalLock({ seq: rv[0].seq, approved: (ap || 0) > 0, open: (at || 0) > 0 })
    })()
    return () => { on = false }
  }, [invoiceId])
  const fromDoc = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('from') === 'doc'
  const isClient = (pathname || '').includes('/clients/')
  const basePath = isClient ? `/clients/${ownerId}/invoices` : `/rides/${ownerId}/invoices`

  const [loading, setLoading] = useState(true)
  const [projectCode, setProjectCode] = useState('')
  const [projectName, setProjectName] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientNumber, setClientNumber] = useState<number | null>(null)
  // Client contact for the DELAYED-income payment reminder. Sent by the client's
  // PREFERRED method (WhatsApp / SMS / E-Mail / Instagram / Facebook), never forced.
  const [clientPhone, setClientPhone] = useState('')
  const [clientCountry, setClientCountry] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientMethod, setClientMethod] = useState('')
  const [clientInstagram, setClientInstagram] = useState('')
  const [clientFacebook, setClientFacebook] = useState('')
  const [remindingIndex, setRemindingIndex] = useState<number | null>(null)
  const [remindedIndex, setRemindedIndex] = useState<number | null>(null)
  const [invoiceCode, setInvoiceCode] = useState('')
  // Shopping invoice espelho no BR (cliente BR.085) desta invoice — lei 25/ago/2026:
  // toda despesa PAID FROM GZ28BR vira saída de caixa no app brasileiro.
  const [brInvoiceId, setBrInvoiceId] = useState<string | null>(null)
  // 006.N (shopping invoice do GZ28BR, cliente US_CLIENT_GZ28BR): a renda dela pode ser um PEDAÇO DA REMESSA, e a troca do
  // comprovante (lib/remittance.server.ts, 17/out/2026) só leva o arquivo tipado REGIONS_ENTRY — sem tipo, nunca atravessa.
  const [isShoppingInvoice, setIsShoppingInvoice] = useState(false)
  // O comprovante desta renda precisa de TIPO: renda que caiu no BR (BR_ENTRY) ou qualquer renda da 006.N (REGIONS_ENTRY).
  const receiptTypeRequired = (paidTo: string) => isBR(paidTo) || isShoppingInvoice
  // is_quote is the stored quote/invoice flag. A quote flips to an invoice on
  // SAVE once a valid HIRING DATE is present (handled in saveInvoice).
  const [isQuote, setIsQuote] = useState(false)
  // Rides: hiringDate IS the HIRING DATE (its presence converts the quote).
  // Clients (shopping quotes): hiringDate is shown as REQUEST DATE and is purely
  // informational — it must NOT convert. The client HIRING DATE that DOES convert
  // is its own field below (clientHiringDate / client_hiring_date).
  const [hiringDate, setHiringDate] = useState('')
  const [clientHiringDate, setClientHiringDate] = useState('')
  const [entryDate, setEntryDate] = useState('')
  const [conclusionDate, setConclusionDate] = useState('')
  const [deliveryDate, setDeliveryDate] = useState('')
  // PREVISÃO de conclusão (ideia do Márcio, 20/ago): a promessa mora aqui;
  // conclusion/delivery viram só FATO. É a régua do ATRASADA/ADIANTADA.
  const [expectedConclusionDate, setExpectedConclusionDate] = useState('')
  const [mileage, setMileage] = useState('')
  const [service, setService] = useState('')
  const [liveStatus, setLiveStatus] = useState('INCOMPLETE')
  // FL SALES TAX PELA LEI (26/out/2026 — lib/flTax): nada de alíquota digitada. O status nasce do OWNER & DESTINATION do
  // carro e do endereço do cliente; só a EXCEÇÃO (com motivo) é gravada na invoice.
  const [flTaxOverride, setFlTaxOverride] = useState('')
  const [flTaxOverrideReason, setFlTaxOverrideReason] = useState('')
  const [taxScope, setTaxScope] = useState<string | null>(null)
  const [taxClient, setTaxClient] = useState<{ country?: string | null; state?: string | null } | null>(null)
  const [globalDiscount, setGlobalDiscount] = useState('')
  const [targetGrandTotal, setTargetGrandTotal] = useState('')
  const [parts, setParts] = useState<Part[]>([])
  const [newPart, setNewPart] = useState<Part>({ description: '', unit_price: '', quantity: '1' })
  const [importMargin, setImportMargin] = useState('')
  const [editingPartIndex, setEditingPartIndex] = useState<number | null>(null)
  const [editingPart, setEditingPart] = useState<Part>({ description: '', unit_price: '', quantity: '1' })
  const [services, setServices] = useState<Service[]>([])
  const [newService, setNewService] = useState<Service>({ description: '', price: '' })
  const [editingServiceIndex, setEditingServiceIndex] = useState<number | null>(null)
  const [editingService, setEditingService] = useState<Service>({ description: '', price: '' })
  const [payments, setPayments] = useState<Payment[]>([])
  const [newPayment, setNewPayment] = useState<Payment>({ amount: '', amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: '', date_label: '', paid_at: '' })
  const [editingPaymentIndex, setEditingPaymentIndex] = useState<number | null>(null)
  const [editingPayment, setEditingPayment] = useState<Payment>({ amount: '', amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: '', date_label: '', paid_at: '' })
  // paidInConfirm: clicking UNPAID (to mark PAID) opens a "PAID IN?" date box,
  // defaulting to today. The chosen date sets paid_at; payment_date is untouched.
  // Going PAID -> UNPAID just clears paid_at with no box.
  const [paidInConfirm, setPaidInConfirm] = useState<{ kind: 'income' | 'expense'; index: number; date: string } | null>(null)
  const [scanningPayment, setScanningPayment] = useState(false)
  const [scannedPayments, setScannedPayments] = useState<ScannedPayment[] | null>(null)
  // Arquivos subidos NESTA edição da renda — numa renda PAID TO GZ28BR o SAVE pede o tipo de cada um.
  const [incomeUploads, setIncomeUploads] = useState<string[]>([])
  const [uploadingIncomeReceipt, setUploadingIncomeReceipt] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const [newNote, setNewNote] = useState('')
  // DUTIES — tasks on this invoice, each matched to the STAFF member who will
  // execute it. CRUD persists immediately (not deferred to SAVE CHANGES).
  const [staffList, setStaffList] = useState<{ id: string; name: string }[]>([])
  const [duties, setDuties] = useState<{ id: string; staff_id: string | null; description: string; done: boolean; priority: string; estimated_seconds: number | null; service_id?: string | null; tuning_log?: TEntry[]; tuning_promised?: string | null }[]>([])
  // MÃO DE OBRA DA CASA — a taxa/hora do membro fixo, lida da season corrente
  // dele. Não existe cópia na invoice: mudou o salário, o markup se corrige.
  const [fixedMember, setFixedMember] = useState<FixedMember | null>(null)
  const [newDuty, setNewDuty] = useState<{ order: string; description: string; staff_id: string; priority: string; est: string; tuning_log?: TEntry[]; tuning_promised?: string | null }>({ order: '', description: '', staff_id: '', priority: '1', est: '' })
  const [editingDutyIndex, setEditingDutyIndex] = useState<number | null>(null)
  const [editingDuty, setEditingDuty] = useState<{ order: string; description: string; staff_id: string; priority: string; est: string }>({ order: '', description: '', staff_id: '', priority: '1', est: '' })
  // Every duty description ever written (all invoices, deduped) — powers the
  // type-ahead datalist on the duty description fields, like the supplier field.
  const [dutySuggestions, setDutySuggestions] = useState<string[]>([])
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null)
  const [editingNote, setEditingNote] = useState('')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [suppliers, setSuppliers] = useState<{ name: string; discount: number; discount_type: string; aliases: string; email: string; seller: string; ordering_method: string }[]>([])
  // Parts-DB reference (MAP / OUR COST / % / WEIGHT) shown under every expense row.
  const [dbRef, setDbRef] = useState<any[]>([])
  useEffect(() => {
    supabase.from('parts_database').select('item, part_number, unit_price, map_price, part_discount, weight_lbs, currency').neq('currency', 'BRL').limit(3000).then(({ data }) => setDbRef(data || []))
  }, [])
  const [newExpense, setNewExpense] = useState<Expense>({ supplier: '', item: '', amount: '', tax: '0', extra: '0', quantity: '1', expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: '0', source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US', order_number: '', ...FRESH_DELIVERY })
  const [editingExpenseIndex, setEditingExpenseIndex] = useState<number | null>(null)
  const [editingExpense, setEditingExpense] = useState<Expense>({ supplier: '', item: '', amount: '', tax: '0', extra: '0', quantity: '1', expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: '0', source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US', order_number: '', ...FRESH_DELIVERY })
  const [openReceiptsIndex, setOpenReceiptsIndex] = useState<number | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [showStockModal, setShowStockModal] = useState(false)
  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [stockQtyInput, setStockQtyInput] = useState<Record<string, string>>({})
  const [stockSearch, setStockSearch] = useState('')
  const [stockTarget, setStockTarget] = useState<'new' | number>('new')
  const [scanningPurchase, setScanningPurchase] = useState(false)
  // ship_to / tracking_number / carrier: o que o DOCUMENTO diz sobre a entrega
  // (a regra do Walmart). ship_to NÃO é coluna — alimenta o picked_up de cada
  // linha na hora do confirm (30/ago/2026).
  const [scannedPurchase, setScannedPurchase] = useState<{ supplier: string; date: string; source?: string; order_number?: string; ship_to?: string; tracking_number?: string; carrier?: string; items: { description: string; part_number?: string; amount: string; quantity: string; tax: string; extra: string; item_discount: string; cost_derived?: boolean }[]; receiptUrl: string; paid: boolean } | null>(null)
  // NÃO EXISTE MAIS "FOLLOW ON STREAM?": a pergunta e a inscrição em
  // part_streams morreram na virada de chave de 29/ago/2026 ("esqueca o stream,
  // refaremos ele do zero depois. NAO USE NADA DO STREAM, nada"). O scan já
  // grava o DELIVER STATUS em cada linha, e é a linha que passa a ser rastreada.
  const [editingPurchaseGroupId, setEditingPurchaseGroupId] = useState<string | null>(null)
  const [editingPurchaseSupplier, setEditingPurchaseSupplier] = useState('')
  const [editingPurchaseDate, setEditingPurchaseDate] = useState('')
  const [editingPurchaseSource, setEditingPurchaseSource] = useState(DEFAULT_SOURCE)
  const [openedPurchasePayer, setOpenedPurchasePayer] = useState('')
  // ORDER NUMBER é dado da COMPRA (um pedido = um grupo), então se edita aqui,
  // no diálogo do grupo, e vale para todas as linhas dele.
  const [editingPurchaseOrderNumber, setEditingPurchaseOrderNumber] = useState('')
  const [editingGroupItemIndex, setEditingGroupItemIndex] = useState<number | null>(null)
  const [editingGroupItem, setEditingGroupItem] = useState<{ description: string; amount: string; quantity: string; tax: string; extra: string; item_discount: string }>({ description: '', amount: '', quantity: '1', tax: '0', extra: '0', item_discount: '0' })
  // sendToConfirm: the SEND TO button on an expense row opens this modal. The user
  // enters a quantity and chooses STOCK or GOODS as the destination. STOCK applies
  // the DONATED/PURCHASED lineage rules; GOODS inserts a fresh row into the assets
  // table without lineage tracking (assets are always purchased).
  const [sendToConfirm, setSendToConfirm] = useState<{ index: number; expense: Expense; qtyToSend: string } | null>(null)
  // Confirmation gates for expense removal. confirmRemoveExpenseIndex covers both
  // standalone expense rows and individual items inside an expanded group;
  // confirmRemovePurchaseGroupId covers the REMOVE PURCHASE button that wipes
  // every item in a scanned group at once.
  const [confirmRemoveExpenseIndex, setConfirmRemoveExpenseIndex] = useState<number | null>(null)
  const [confirmRemovePurchaseGroupId, setConfirmRemovePurchaseGroupId] = useState<string | null>(null)
  const [partsToStock, setPartsToStock] = useState<PartsToStock[]>([])
  // REMOVE only stages a deletion: the row's id is parked here and the actual DB
  // delete happens in saveInvoice (SAVE CHANGES). CANCEL never persists, so a
  // removed line reappears exactly as it was — matching the editor's intent that
  // nothing is written until SAVE.
  const [removedPartIds, setRemovedPartIds] = useState<string[]>([])
  const [removedServiceIds, setRemovedServiceIds] = useState<string[]>([])
  const [removedPaymentIds, setRemovedPaymentIds] = useState<string[]>([])
  const [removedNoteIds, setRemovedNoteIds] = useState<string[]>([])
  const [removedExpenseIds, setRemovedExpenseIds] = useState<string[]>([])
  const [newPartToStock, setNewPartToStock] = useState<PartsToStock>({ description: '', quantity: '1', unit_price: '', date: todayStr() })
  const [savedPartsToStock, setSavedPartsToStock] = useState<PartsToStock[]>([])
  // part description (lowercased) -> buyer car code, paid status, income amount. Drives the
  // stock-sale income (a part this car donated and another car pulled from stock).
  // MSRP of every DONATED stock item (by description) — the sell price a pulled part
  // imports into ITEMS at. Read live from inventory: the MSRP lives in ONE place.
  const [stockMsrp, setStockMsrp] = useState<Map<string, number>>(new Map())
  const [flTaxExpenseDate, setFlTaxExpenseDate] = useState('')
  const [incomeReports, setIncomeReports] = useState<IncomeReport[] | null>(null)
  const [expenseReports, setExpenseReports] = useState<ExpenseReport[] | null>(null)
  // Whether closing the report dialog should leave the editor: true on the
  // post-save flow, false when it popped from a PAID toggle mid-edit.
  const [reportsExitAfter, setReportsExitAfter] = useState(true)
  const [sendingReports, setSendingReports] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState<DuplicateInfo | null>(null)
  const [rideMatch, setRideMatch] = useState<{ manufacturer: string; model: string; year: string; brand?: string; version?: string }>({ manufacturer: '', model: '', year: '' })
  // Parts data bank: alias map (item -> alias) for IMPORT INTUITIVE PARTS, and
  // the IMPORT FROM DATABASE picker modal.
  const [aliasMap, setAliasMap] = useState<Map<string, string>>(new Map())
  // item (lowercased) -> manufacturer part number, for the SHOW PART NUMBERS toggle.
  const [pnByItem, setPnByItem] = useState<Map<string, string>>(new Map())
  const [showPartNumbers, setShowPartNumbers] = useState(false)
  // part_number -> RETAIL FINAL (map_price + freight), so IMPORT FROM EXPENSES prices
  // items at the part's enrolled RETAIL instead of grossing the cost up by discount.
  const [mapByPN, setMapByPN] = useState<Map<string, number>>(new Map())
  const [mapByName, setMapByName] = useState<Map<string, number>>(new Map())
  // HUNT part lookup keys ('PN:'+normPN / 'NM:'+item) -> store product URL, so a HUNTED
  // expense shows a clickable link that opens the store page (to add it to the cart).
  const [huntUrlMap, setHuntUrlMap] = useState<Map<string, string>>(new Map())
  const [showDbModal, setShowDbModal] = useState(false)
  const [dbItems, setDbItems] = useState<any[]>([])
  const [partExpandedKits, setPartExpandedKits] = useState<Set<string>>(new Set())
  const [dbSearch, setDbSearch] = useState('')
  const rideNameRef = useRef('')

  // Which button started the save. SAVE & EXIT returns to the invoice list; SAVE stays
  // in the editor and reloads from the DB — mandatory, because rows inserted by the save
  // (parts, services, notes) only get their ids there, and saving twice without them
  // would insert duplicates. A ref, not state: the post-save report dialogs read it many
  // awaits later, and a stale closure would send the user to the wrong place.
  const exitAfterSaveRef = useRef(true)
  const [savingInvoice, setSavingInvoice] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => { loadData(); loadFixedMember().then(setFixedMember) }, [])

  // `keepUi` is set by the stay-on-page SAVE: the data is refreshed from the DB but the
  // expense groups the user had open stay open (purchase_group ids survive a save).
  async function loadData(keepUi = false) {
    const applyClientContact = (c: any) => {
      setClientPhone(c?.phone || '')
      setClientCountry(c?.country || '')
      setClientEmail(c?.email || '')
      setClientMethod(c?.preferred_message_method || '')
      setClientInstagram(c?.instagram || '')
      setClientFacebook(c?.facebook || '')
    }
    if (isClient) {
      const { data: clientData } = await supabase.from('clients').select('name, client_number, phone, country, state, email, preferred_message_method, instagram, facebook').eq('id', ownerId).single()
      setClientName(clientData?.name || '')
      setTaxClient(clientData ? { country: clientData.country, state: clientData.state } : null)
      setClientNumber(clientData?.client_number ?? null)
      applyClientContact(clientData)
    } else {
      const { data: rideData } = await supabase.from('rides').select('project_code, project_name, manufacturer, brand, model, version, year, client_id, title_scope').eq('id', ownerId).single()
      setTaxScope(rideData?.title_scope || null)
      const pCode = rideData?.project_code || ''
      const pName = rideData?.project_name || ''
      setProjectCode(pCode)
      setProjectName(pName)
      setRideMatch({ manufacturer: rideData?.manufacturer || '', model: rideData?.model || '', year: rideData?.year != null ? String(rideData.year) : '', brand: rideData?.brand || '', version: rideData?.version || '' })
      rideNameRef.current = pCode + (pName ? ` — ${pName}` : '')
      // Resolve THIS invoice's client (its stamp wins — ownership transfers
      // keep old invoices with the previous owner; the ride's current owner is
      // the fallback) so reports/reminders reach the right person.
      const { data: invOwner } = await supabase.from('invoices').select('client_id').eq('id', invoiceId).single()
      const ownerClientId = invOwner?.client_id || rideData?.client_id
      if (ownerClientId) {
        const { data: c } = await supabase.from('clients').select('name, phone, country, state, email, preferred_message_method, instagram, facebook').eq('id', ownerClientId).single()
        setClientName(c?.name || '')
        setTaxClient(c ? { country: c.country, state: c.state } : null)
        applyClientContact(c)
      }
    }

    const { data, error } = await supabase.from('invoices').select('*').eq('id', invoiceId).single()
    if (error || !data) { alert('Invoice not found'); router.push(basePath); return }
    // Balde do Bank Link (AUTO-BOOK fase B, 4/set/2026): a pseudo-invoice
    // A ATRIBUIR (origin BUCKET) NÃO se edita aqui — SAVE reescreve live_status,
    // SEND manda PDF de um balde, REMOVE e SEND TO STOCK quebram o elo com a
    // linha do banco. Dono se decide na fila A ATRIBUIR do Bank Link.
    // (next/router já inclui o basePath /ca — nunca prefixar BASE_PATH aqui.)
    if (data.origin === 'BUCKET') { router.replace('/adm/bank#a-atribuir'); return }
    setInvoiceCode(data.invoice_code || '')
    setIsShoppingInvoice(data.client_id === US_CLIENT_GZ28BR)
    setBrInvoiceId((data as any).br_invoice_id || null)
    setIsQuote(!!data.is_quote)
    setHiringDate(data.hiring_date || '')
    setClientHiringDate(data.client_hiring_date || '')
    setEntryDate(data.entry_date || '')
    setConclusionDate(data.conclusion_date || '')
    setDeliveryDate(data.delivery_date || '')
    setExpectedConclusionDate(data.expected_conclusion_date || '')
    setMileage(data.mileage ? Number(data.mileage).toLocaleString('en-US') : '')
    setService(data.service || '')
    setLiveStatus(data.live_status === 'CLOSED' ? 'CLOSED' : data.live_status === 'REALTIME' ? 'REALTIME' : 'INCOMPLETE')
    setShowPartNumbers(!!data.show_part_numbers)
    setFlTaxOverride(data.fl_tax_override || '')
    setFlTaxOverrideReason(data.fl_tax_override_reason || '')
    setGlobalDiscount(data.global_discount ? String(data.global_discount) : '')
    setTargetGrandTotal(data.target_grand_total ? String(data.target_grand_total) : '')
    setImportMargin(data.import_margin ? String(data.import_margin) : '')
    setFlTaxExpenseDate(data.fl_tax_expense_date || '')

    // Saved margin baseline: any part without a stored base_cost gets one derived
    // from its current price (price / (1 + savedMargin/100)). This re-attaches every
    // item to the live MARGIN re-pricer with no price jump at the saved margin, so
    // changing MARGIN scales all items — even manually-entered/edited ones.
    const savedMargin = parseFloat(data.import_margin != null ? String(data.import_margin) : '0') || 0
    const savedFactor = 1 + savedMargin / 100
    const { data: partsData } = await supabase.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('position', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true })
    if (partsData) setParts(partsData.map(p => ({ id: p.id, description: p.description, unit_price: String(p.unit_price), quantity: String(p.quantity), base_cost: p.base_cost != null ? String(p.base_cost) : (savedFactor !== 0 ? ((Number(p.unit_price) || 0) / savedFactor).toFixed(2) : String(p.unit_price)), payment_date: p.payment_date ?? null, kit_group: p.kit_group || undefined, kit_name: p.kit_name || undefined, source_item: p.source_item || undefined, mirror_src: p.mirror_src || undefined, cancel_status: normCancelStatus(p.cancel_status), image_url: p.image_url || null, price_tbc: !!p.price_tbc })))

    const { data: servicesData } = await supabase.from('invoice_services').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (servicesData) setServices(servicesData.map(s => ({ id: s.id, description: s.description, price: String(s.price), payment_date: s.payment_date ?? null, third_party: !!s.third_party })))

    const { data: paymentsData } = await supabase.from('invoice_incomes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (paymentsData) setPayments(sortByDateAsc(paymentsData.map(p => ({
      id: p.id,
      installment_id: p.installment_id || null,
      amount: String(p.amount),
      payment_date: p.payment_date || '',
      source: p.source || '',
      paid_to: p.paid_to || 'GZ28US',
      amount_brl: p.amount_brl != null ? String(p.amount_brl) : '',
      receipt_url: p.receipt_url || '',
      receipt_kinds: tiposDoRecibo(p.receipt_kinds),
      description: p.description || '',
      date_label: p.date_label || '',
      paid_at: p.paid_at || '',
    })), incomeOrderDate))

    const { data: notesData } = await supabase.from('invoice_notes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (notesData) setNotes(notesData.map(n => ({ id: n.id, note: n.note })))

    const [{ data: dutiesData }, { data: staffData }, { data: allDutyDescs }] = await Promise.all([
      supabase.from('invoice_duties').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
      supabase.from('staff').select('id, name').order('name'),
      supabase.from('invoice_duties').select('description').order('created_at', { ascending: false }).limit(2000),
    ])
    if (dutiesData) setDuties(sortDuties(dutiesData.map((d: any) => ({ id: d.id, staff_id: d.staff_id, description: d.description || '', done: !!d.done, priority: String(d.priority || '1'), estimated_seconds: Number(d.estimated_seconds) > 0 ? Math.round(Number(d.estimated_seconds)) : null, service_id: d.service_id ?? null, tuning_log: logOf(d.tuning_log), tuning_promised: d.tuning_promised ?? null })), (staffData || []) as { id: string; name: string }[]))
    if (staffData) setStaffList(staffData as { id: string; name: string }[])
    if (allDutyDescs) setDutySuggestions([...new Set(allDutyDescs.map((d: any) => String(d.description || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)))

    const { data: expensesData } = await supabase.from('invoice_expenses').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true })
    if (expensesData) {
      // Expenses keep the manual order saved in `position` (parity with parts), so any
      // row — paid or not — can be reordered with the ▲▼ arrows and the order persists.
      const ordered = expensesData.slice().sort((a, b) => {
        const pa = a.position == null ? Infinity : Number(a.position)
        const pb = b.position == null ? Infinity : Number(b.position)
        if (pa !== pb) return pa - pb
        return String(a.created_at).localeCompare(String(b.created_at))
      })
      setExpenses(ordered.map(e => ({
        id: e.id,
        supplier: e.supplier || '',
        item: e.item,
        part_number: e.part_number || '',
        amount: String(e.price),
        tax: String(e.tax ?? 0),
        extra: String(e.extra ?? 0),
        item_discount: String(e.item_discount ?? 0),
        quantity: String(e.quantity || 1),
        expense_date: e.expense_date || '',
        payment_date: e.payment_date || '',
        receipt_urls: parseReceiptUrls(e.receipt_url),
        purchase_group: e.purchase_group || undefined,
        stock_source_type: e.stock_source_type || undefined,
        stock_donor: e.stock_donor || undefined,
        export_status: e.export_status || 'FRESH',
        kit_name: e.kit_name || undefined,
        source: e.source || DEFAULT_SOURCE,
        // Universal payment fields — legacy rows fall back to `source` (the old
        // who-paid marker) for PAID FROM. Caso Drácula (João, 25/ago): NÃO fabricar
        // DEFAULT_SOURCE ao carregar — vazio aparece vazio ("— quem pagou? —") e o
        // Data Checker e a tela contam a MESMA história.
        payment_method: e.payment_method || 'CASH',
        paid_from: e.paid_from || e.source || '',
        // PAID TO carrega a VERDADE (vazio = vazio): desde 12/set ele não aparece na tela, e
        // o `|| 'GZ28US'` de antes virava gravação na próxima edição da linha.
        paid_to: e.paid_to || '',
        paid_for: isPartnerCode(e.paid_to) ? String(e.paid_to).toUpperCase() : '',
        order_number: e.order_number || '',
        // Rastreio da PRÓPRIA LINHA — não há mais join com part_streams. E não
        // se carrega status nenhum: ele não existe mais como campo.
        picked_up: !!e.picked_up,
        // cancel_status é FATO, não status derivado: null = compra viva,
        // CANCELLED = aguardando estorno, REFUNDED = estornada (30/ago/2026).
        cancel_status: e.cancel_status || null,
        tracking_number: e.tracking_number || '',
        carrier: e.carrier || '',
        // O QUE FALTAVA (bug de 30/ago/2026): estes três NÃO se digitam — são do
        // robô do rastreio — mas SEM eles no objeto do formulário a cascata
        // perdia o degrau DELIVERED e o chip desta tela dizia SHIPPED em peça
        // já entregue (80 linhas de invoice_expenses só aqui no US). eta e
        // last_event alimentam o "ETA ..." e o tooltip do último evento.
        delivered_at: e.delivered_at || null,
        eta: e.eta || null,
        last_event: e.last_event || null,
        // A NATUREZA vem do banco no MESMO select da linha e fica no objeto do
        // formulário: é ela que o chip lê no degrau zero, e é ela que o save
        // devolve intacta. Esquecê-la aqui faria toda linha desta tela voltar a
        // viajar (undefined viaja) e o save regravaria o esquecimento.
        nature: e.nature || null,
      })))
      if (!keepUi) setExpandedGroups(new Set())
    }

    const { data: suppliersData } = await supabase.from('suppliers').select('name, discount, discount_type, aliases, email, seller, ordering_method')
    if (suppliersData) setSuppliers(suppliersData.map((s: any) => ({ name: s.name || '', discount: Number(s.discount) || 0, discount_type: s.discount_type === 'VARIABLE' ? 'VARIABLE' : 'FIXED', aliases: s.aliases || '', email: s.email || '', seller: s.seller || '', ordering_method: s.ordering_method || '' })))

    const iCode = data.invoice_code || ''
    const rName = isClient ? iCode : rideNameRef.current
    // O vínculo com a invoice é o `order_number` — o DOCUMENTO que trouxe a peça.
    // NOTES é do usuário, não do app (lei 22/ago/2026).
    void rName
    const { data: stockHistory } = await supabase.from('inventory').select('*').eq('category', 'STOCK').eq('source_type', 'DONATED').eq('order_number', iCode)
    if (stockHistory) {
      // Newest first — both for the editable PARTS TO STOCK list and the
      // "already in stock from this invoice" recap below it.
      const mapped = sortByDateDesc(stockHistory.map(s => ({
        description: s.description,
        quantity: String(s.quantity),
        unit_price: String(s.unit_price),
        date: s.purchase_date || '',
      })), p => p.date)
      setSavedPartsToStock(mapped)
      setPartsToStock(mapped)
    }

    // DONATED stock = cost ZERO to whoever pulls it; the MSRP on the stock row is the
    // sell price it imports into ITEMS at (user law 22/aug/2026).
    const { data: donatedStock } = await supabase.from('inventory').select('description, unit_price').eq('category', 'STOCK').eq('source_type', 'DONATED')
    setStockMsrp(new Map((donatedStock || []).map((r: any) => [String(r.description || '').trim().toLowerCase(), Number(r.unit_price) || 0])))

    // Aliases from the parts data bank, applied as part descriptions when
    // IMPORT INTUITIVE PARTS runs.
    const { data: dbParts } = await supabase.from('parts_database').select('item, alias, part_number, map_price, shipping, handling, currency').neq('currency', 'BRL')
    const am = new Map<string, string>()
    const mp = new Map<string, number>()
    const mn = new Map<string, number>()
    const pm = new Map<string, string>()
    for (const d of dbParts || []) {
      if (d.alias) am.set((d.item || '').trim().toLowerCase(), d.alias)
      if (d.part_number) pm.set((d.item || '').trim().toLowerCase(), String(d.part_number))
      // Normalized PN key (same normPN as the dedupe) so formatting differences
      // ("GM-12612350" vs "12612350") still hit the part's MAP.
      const pn = normPN(d.part_number || '')
      // RETAIL = map_price + freight (no tax), as enrolled at hunt/scan/manual, projected
      // into USD when the row is a reais one (a BRL MAP imported raw would price the part
      // ~5x high). No rate for a reais row => no MAP, rather than a wrong one.
      const mapFinal = (Number(d.map_price) || 0) + (Number(d.shipping) || 0) + (Number(d.handling) || 0)
      if (pn && mapFinal > 0) mp.set(pn, mapFinal)
      // MAP by item NAME — fallback for bank rows without a part number, so
      // no-PN parts never import at OUR COST (zero margin) silently.
      const nm = (d.item || '').trim().toLowerCase()
      if (nm && mapFinal > 0 && !mn.has(nm)) mn.set(nm, mapFinal)
    }
    setAliasMap(am)
    setMapByPN(mp)
    setMapByName(mn)
    setPnByItem(pm)

    // Store links for ORDER NOW — every bank part with a product_url (not only HUNT),
    // keyed by normalized PN, then item name. Separate query so a missing
    // product_url column (pre-migration) can't break the load above.
    const hu = new Map<string, string>()
    const { data: huParts } = await supabase.from('parts_database').select('item, part_number, product_url').neq('currency', 'BRL')
    // AutoZone compra é SEMPRE pelo portal Pro (conta dealer) — links do site varejo
    // viram busca no AutoZonePro pelo PN, senão o ORDER NOW abre preço/estoque errados.
    const toAzPro = (u: string, pn?: string | null) => {
      if (!/\/\/(www\.)?autozone\.com/i.test(u)) return u
      const m = u.match(/[?&]searchText=([^&]+)/i)
      const q = m ? decodeURIComponent(m[1]) : (pn || '').trim()
      return q ? `https://www.autozonepro.com/ui/product-results?searchText=${encodeURIComponent(q)}&exactMatch=true` : u
    }
    for (const d of huParts || []) {
      if (!d.product_url) continue
      const url = toAzPro(String(d.product_url), d.part_number)
      if (d.part_number) hu.set('PN:' + normPN(d.part_number), url)
      hu.set('NM:' + (d.item || '').trim().toLowerCase(), url)
    }
    setHuntUrlMap(hu)

    setLoading(false)
  }

  async function openDbModal() {
    const { data } = await supabase.from('parts_database').select('*').neq('currency', 'BRL').order('created_at', { ascending: false, nullsFirst: false })
    // kit_items must be an array of members — anything else (bad enrollment) would crash every .map/.reduce below
    setDbItems((data || []).map((d: any) => ({ ...d, kit_items: Array.isArray(d.kit_items) ? d.kit_items : [] })))
    setDbSearch('')
    setShowDbModal(true)
  }

  // Resolve a kit member to its parts_database row in the picker (normalized PN / name).
  function kitMemberRow(m: any) {
    if (m.part_number) { const k = normPN(m.part_number); return dbItems.find((d: any) => !d.is_kit && d.part_number && normPN(d.part_number) === k) }
    const nm = (m.item || '').trim().toLowerCase()
    return dbItems.find((d: any) => !d.is_kit && !d.part_number && (d.item || '').trim().toLowerCase() === nm)
  }
  // A bank row's OUR COST — ONE field (unit_price); a still-pending HUNT shows its MAP.
  function dbOurCost(d: any) { return d ? (Number(d.unit_price ?? d.map_price ?? 0) || 0) : 0 }
  // Store URL for a HUNTED expense (matched by part number, then item name); null otherwise.
  function huntUrlFor(exp: Expense): string | null {
    if (exp.part_number) { const u = huntUrlMap.get('PN:' + normPN(exp.part_number)); if (u) return u }
    return huntUrlMap.get('NM:' + (exp.item || '').trim().toLowerCase()) || null
  }
  // Supplier record for an expense (name or alias match) — powers ORDER NOW's email path.
  function supplierRecFor(name: string | undefined | null) {
    const n = (name || '').trim().toLowerCase()
    if (!n) return null
    return suppliers.find(s =>
      s.name.trim().toLowerCase() === n ||
      (s.aliases || '').split(/[,;]/).map(a => a.trim().toLowerCase()).filter(Boolean).some(a => a === n || n.includes(a) || a.includes(n))
    ) || null
  }
  // ORDER NOW (Márcio's law, 05/aug/2026): every UNPAID expense row gets a one-click
  // buy action. ONLINE part -> the exact store page; EMAIL supplier -> a compose
  // window pre-written in his locked format (car code+name first, brand/model/version
  // below, ground shipping, Dema signature). The button VANISHES once the row is PAID.
  function orderNowFor(exp: Expense): { kind: 'ONLINE'; url: string } | { kind: 'EMAIL'; url: string } | null {
    if (isValidDate(exp.payment_date || '')) return null // paid -> nothing to order
    if (isCostLine(exp.item || '')) return null          // freight/tax lines don't get ordered
    const online = huntUrlFor(exp)
    if (online) return { kind: 'ONLINE', url: online }
    const rec = supplierRecFor(exp.supplier)
    if (!rec || !rec.email) return null
    const carLine = `${projectCode}${projectName ? ` - ${projectName}` : ''}`
    const specParts = [rideMatch.brand, rideMatch.model, rideMatch.version].filter(Boolean).join(' ')
    const spec = specParts ? `(${specParts}${rideMatch.year ? ` — ${rideMatch.year}` : ''})` : ''
    const qty = exp.quantity || '1'
    const pn = (exp.part_number || '').trim()
    const itemLine = `- ${qty} × ${exp.item}${pn ? ` — PN ${pn}` : ''} — with our dealer pricing.`
    const subject = `${carLine} — Order: ${exp.item}${pn ? ` (${pn})` : ''}`
    const body = [
      carLine,
      spec,
      '',
      `Hi ${rec.seller || 'there'},`,
      '',
      'Dema here, from GZ28 V8 SpeedShop. We need this part for this build:',
      '',
      itemLine,
      '',
      'Ship to:',
      'GZ28 V8 SpeedShop USA LLC',
      '11320 Space Blvd',
      'Orlando, FL 32837',
      '',
      'Regular ground shipping is fine — no need for expedited freight.',
      "Send over the invoice with the payment link and we'll settle it same day.",
      '',
      'Thank you!',
      '',
      'Dema',
      'GZ28 V8 SpeedShop USA LLC',
      '(321) 315-0973',
    ].filter(l => l !== null).join('\n')
    return { kind: 'EMAIL', url: `mailto:${rec.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` }
  }
  function kitOurTotal(kit: any) { return (kit.kit_items || []).reduce((s: number, m: any) => s + dbOurCost(kitMemberRow(m)) * (Number(m.quantity) || 1), 0) }
  // Build a fresh expense from a parts_database row. ONE cost field (unit_price) for
  // every source; HUNTs keep dealer_supplier/freight, tax-exempt. The stamped % is
  // part_discount (MAP→OUR COST), filtered by the supplier's wholesale caste.
  function expenseFromDbRow(it: any, quantity: number): Expense {
    const isHunt = it?.source_type === 'HUNT'
    const supplier = it ? ((isHunt ? it.dealer_supplier : it.supplier) || it.supplier || '') : ''
    const amount = it ? (it.unit_price ?? 0) : 0
    const extra = it ? (isHunt ? ((Number(it.shipping) || 0) + (Number(it.handling) || 0)) : (Number(it.extra) || 0)) : 0
    const tax = it ? (isHunt ? 0 : (Number(it.tax) || 0)) : 0
    return {
      supplier: String(supplier || ''), item: it?.item || '', part_number: it?.part_number || '',
      amount: String(amount ?? 0), tax: String(tax), extra: String(extra), quantity: String(quantity || 1),
      expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: normalizeItemDiscount(String(supplier || ''), String(it?.part_discount ?? 0)),
      source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US',
      ...FRESH_DELIVERY,
    }
  }
  // Insert a parts-database item as a fresh, unpaid expense. A KIT expands into a
  // group (members share a purchase_group + carry the kit_name for the header).
  // A MÃO DE OBRA VEM COM A PEÇA (Márcio, 17/11/2026: «a m.o das peças deve morar no parts db também»). A peça — ou o kit —
  // importada do Parts DB traz o que o cadastro dela diz: labor_price vira uma linha de SERVICE (preço × quantidade, gravada
  // no SAVE como as outras) e labor_hours vira uma DUTY sem dono com o tempo previsto. Sem cadastro, não entra nada.
  // É a única escrita automática em services, e por ordem dele; pack aplicado segue com a mão de obra do próprio pack.
  async function laborFromDbRow(it: any) {
    const q = Number(it?.quantity) > 0 ? Number(it.quantity) : 1
    const price = Number(it?.labor_price) || 0, hours = Number(it?.labor_hours) || 0
    const nome = String(it?.alias || it?.item || it?.part_number || 'part').trim()
    if (price > 0) setServices(prev => [...prev, { description: `Installation — ${nome}${q > 1 ? ` (x${q})` : ''}`, price: String(Math.round(price * q * 100) / 100) }])
    if (hours > 0 && invoiceId) {
      const { data, error } = await supabase.from('invoice_duties').insert([{ invoice_id: invoiceId, staff_id: null, description: `Install ${nome}`, done: false, priority: '1', estimated_seconds: Math.round(hours * q * 3600) }]).select().single()
      if (error || !data) { alert(`The part was imported, but its install duty was not created: ${error?.message || 'no row returned'}`); return }
      setDuties(prev => sortDuties([...prev, { id: data.id, staff_id: data.staff_id, description: data.description, done: false, priority: String(data.priority || '1'), estimated_seconds: Number(data.estimated_seconds) > 0 ? Math.round(Number(data.estimated_seconds)) : null }], staffList))
    }
  }
  function addDbItem(it: any) {
    void laborFromDbRow(it)
    if (it.is_kit) {
      // purchase_group is a uuid column — the group id must be a real UUID, not a
      // "kit-…" string (that's what triggered "invalid input syntax for type uuid").
      const group = crypto.randomUUID()
      // The kit's display name everywhere (expenses + items) is the ALIAS.
      const name = it.alias || it.item || 'Kit'
      const rows = (it.kit_items || []).map((m: any) => {
        const mr = kitMemberRow(m)
        const row = expenseFromDbRow(mr, Number(m.quantity) || 1)
        row.purchase_group = group
        row.kit_name = name
        if (!mr) { row.item = m.item || m.part_number || 'Part'; row.part_number = m.part_number || '' }
        return row
      })
      setExpenses(prev => [...prev, ...rows])
      setExpandedGroups(prev => new Set(prev).add(group))
      setShowDbModal(false)
      return
    }
    setExpenses(prev => [...prev, expenseFromDbRow(it, Number(it.quantity) || 1)])
    setShowDbModal(false)
  }
  function togglePartKit(g: string) { setPartExpandedKits(prev => { const n = new Set(prev); if (n.has(g)) n.delete(g); else n.add(g); return n }) }
  function removePartGroup(g: string) {
    const removed = parts.filter(p => p.kit_group === g)
    const ids = removed.filter(p => p.id).map(p => p.id!)
    if (ids.length) setRemovedPartIds(prev => [...prev, ...ids])
    setParts(prev => prev.filter(p => p.kit_group !== g))
    // Flip the source expenses of every removed kit member to REMOVED (by source_item).
    const keys = new Set(removed.map(p => (p.source_item || p.description || '').trim().toLowerCase()).filter(Boolean))
    if (keys.size) {
      const matchIdx: number[] = []
      expenses.forEach((e, i) => { if ((e.export_status || 'FRESH') === 'EXPORTED' && keys.has((e.item || '').trim().toLowerCase())) matchIdx.push(i) })
      if (matchIdx.length) markExportStatus(matchIdx, 'REMOVED')
    }
  }

  // Returns the canonical "owner label" string used as the donor identifier.
  // For ride invoices: "PROJECT_CODE — Project Name". For client goods invoices:
  // "CLIENT_NUMBER — Client Name". Empty parts are stripped.
  function ownerLabel(): string {
    if (isClient) {
      const num = clientNumber != null ? String(clientNumber) : ''
      return [num, clientName].filter(Boolean).join(' — ')
    }
    return projectCode + (projectName ? ` — ${projectName}` : '')
  }

  async function openStockModal(target: 'new' | number) {
    setStockTarget(target)
    const { data } = await supabase
      .from('inventory')
      // order_number entra no select: a busca do modal já procura por ele
      // (partMatches lê (item as any).order_number) e ele volta pro rastreio
      // quando a peça COMPRADA entra na invoice.
      .select('id, description, quantity, unit_price, supplier, purchase_date, source_type, order_number')
      .eq('category', 'STOCK')
      .gt('quantity', 0)
      .order('description')
    setStockItems((data || []) as StockItem[])
    setStockQtyInput({})
    setStockSearch('')
    setShowStockModal(true)
  }

  async function applyStockItem(item: StockGroup) {
    const qty = parseFloat(stockQtyInput[item.key] || '1') || 1
    if (qty > item.quantity) { alert(`Only ${item.quantity} available`); return }
    const rideName = projectCode + (projectName ? ` — ${projectName}` : '')
    // DONATED stock costs the receiving car NOTHING (user law 22/aug/2026): OUR COST = 0;
    // its MSRP becomes the ITEMS price at import. PURCHASED stock keeps what we paid.
    const amount = item.source_type === 'DONATED' ? '0.00' : item.unit_price.toFixed(2)
    // Carry the stock row's origin onto the expense so a future SEND TO -> STOCK
    // restores it instead of falsely re-labeling.
    const expense: Expense = {
      supplier: 'STOCK',
      item: item.description,
      amount,
      tax: '0',
      extra: '0',
      quantity: String(qty),
      expense_date: item.purchase_date || '',
      payment_date: item.purchase_date || '',
      receipt_urls: [],
      stock_source_type: item.source_type || undefined,
      stock_donor: item.supplier || undefined,
      export_status: 'FRESH',
      item_discount: '0',
      source: DEFAULT_SOURCE,
      payment_method: 'CASH',
      paid_from: DEFAULT_SOURCE,
      paid_to: 'GZ28US',
      // Peça COMPRADA puxada do estoque mantém o pedido de origem — o rastreio
      // não se perde no caminho. DOADA não: o order_number dela é a invoice
      // doadora (origem), nunca um pedido de loja.
      order_number: item.source_type === 'DONATED' ? '' : (item.order_number || ''),
      // Peça de estoque não acende badge (supplier 'STOCK' é corte do degrau 1),
      // mas o bloco de entrega vai completo mesmo assim: objeto pela metade é
      // exatamente o que produziu o bug.
      ...FRESH_DELIVERY,
    }
    if (stockTarget === 'new') {
      setExpenses(prev => [...prev, expense])
    } else {
      const updated = [...expenses]; updated[stockTarget as number] = { ...updated[stockTarget as number], ...expense }; setExpenses(updated)
    }
    // BAIXA LOTE A LOTE, do mais antigo para o mais novo: o grupo é só a soma na tela, o
    // saldo continua morando em cada linha do inventory. Tirar tudo de um lote só deixaria
    // os outros com saldo fantasma.
    let restante = qty
    for (const lote of item.lots) {
      if (restante <= 0) break
      const tem = Number(lote.quantity) || 0
      if (tem <= 0) continue
      const tira = Math.min(tem, restante)
      const { data: inputData } = await supabase.from('inventory').select('notes').eq('id', lote.id).single()
      const existingNote = inputData?.notes || ''
      const usageNote = `Used ${tira} in ${rideName || ownerLabel()}`
      const updatedNotes = existingNote ? `${existingNote}\n${usageNote}` : usageNote
      await supabase.from('inventory').update({ quantity: tem - tira, notes: updatedNotes, updated_at: new Date().toISOString() }).eq('id', lote.id)
      restante -= tira
    }
    setShowStockModal(false)
  }

  async function handleAddPurchase(file: File) {
    setScanningPurchase(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `${ownerId}/purchases/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error: uploadError } = await supabase.storage.from('expense-receipts').upload(path, file, { upsert: true })
      if (uploadError) { alert(uploadError.message); setScanningPurchase(false); return }
      const { data: urlData } = supabase.storage.from('expense-receipts').getPublicUrl(path)
      const receiptUrl = urlData.publicUrl
      const { base64, mediaType } = await fileForScan(file)
      const response = await fetch(`${BASE_PATH}/api/scan-receipt`, {
        method: 'POST',
        headers: await sessionHeaders(),
        body: JSON.stringify({ base64, mediaType, separateExtras: true, today: todayStr() }),
      })
      const data = await response.json()
      if (data.error) { alert(`Scan error: ${data.error}\n${data.detail || ''}`); setScanningPurchase(false); return }
      const text = data.content?.map((c: any) => c.text || '').join('') || ''
      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)

      // BRL-as-USD guard: a foreign-currency document must never register its raw
      // numbers as dollars. BRL converts at today's rate (user-confirmed); any
      // other currency aborts the import.
      const fx = await scanCurrencyFx(parsed.currency)
      if (fx == null) { setScanningPurchase(false); return }
      const money = (v: any) => (((parseFloat(v) || 0) * fx)).toFixed(2)

      // O NOME DO FORNECEDOR JÁ CURADO AQUI, no instante da leitura — não só na
      // gravação (Márcio, 08/set/2026: *"o escaneamento não normalizou o nome do
      // supplier, isso não pode acontecer... quando eu escanear a compra, é pra
      // aparecer o nome do supplier certo"*).
      //
      // Curar só no confirmScannedPurchase() não bastava: a nota da AutoZone vem
      // como "Store #2484, 2074 Ctrl Fla Pkwy" e era ISSO que aparecia no popup de
      // revisão. Pior, o desconto de atacado é procurado por este nome
      // (supplierDiscount/supplierIsVariable logo abaixo do campo) — com a grafia
      // do recibo o cadastro não é encontrado e a linha nasce sem o desconto.
      // Curando na leitura, o que ele VÊ é o que o banco VAI gravar, e o campo
      // segue editável se o casamento errar.
      const supplierCru = String(parsed.supplier || '').trim()
      const supplier = matchSupplier(supplierCru, supplierDirectoryFrom(suppliers))?.name || supplierCru
      const scannedSource = String(parsed.source || '').trim()
      const paid = parsed.paid !== false
      const rawDate = String(parsed.date || '')
      // A paid receipt with no readable date is still paid — default it to today so
      // the expense enrolls as PAID (the user can adjust the date if needed).
      // A scanned PURCHASE invoice is treated as already paid, so it always needs a
      // valid invoice date: the receipt's date when present, otherwise today.
      const date = isValidDate(rawDate) ? rawDate : todayStr()
      // `nature` e `alias` viajam junto porque o catálogo precisa deles: a NATUREZA
      // decide se o item é peça (SERVICE/DIGITAL/MONEY não entram no parts DB) e o
      // apelido guarda o SKU da loja. Sem a natureza, o enrollParts cai no regex,
      // que é o fallback — foi assim que "Dodge PCM Services" virou peça.
      const items = (parsed.items || []).map((i: any) => ({ description: String(i.description || ''), part_number: String(i.part_number || ''), amount: money(i.amount), quantity: String(i.quantity || '1'), tax: money(i.tax), extra: money(i.extra), item_discount: String(i.item_discount || '0'), list_price: (parseFloat(i.list_price) || 0) > 0 ? money(i.list_price) : '0', weight_lbs: String(i.weight_lbs || '0'), nature: String(i.nature || ''), cost_derived: !!i.cost_derived }))
      const total = items.reduce((s: number, it: any) => s + (parseFloat(it.amount) || 0) * (parseFloat(it.quantity) || 1), 0)

      const openReview = () => setScannedPurchase({ supplier, date, source: matchSource(scannedSource), order_number: String(parsed.order_number || '').trim(), ship_to: String(parsed.ship_to || '').trim(), tracking_number: String(parsed.tracking_number || '').trim(), carrier: String(parsed.carrier || '').trim(), items, receiptUrl, paid })

      if (supplier && date && total > 0) {
        const { data: existing } = await supabase
          .from('invoice_expenses')
          .select('id, supplier, payment_date, price, quantity, purchase_group')
          .ilike('supplier', supplier)
          .eq('payment_date', date)

        if (existing && existing.length > 0) {
          const groupTotals = new Map<string, number>()
          existing.forEach(e => {
            const key = e.purchase_group || e.id
            const lineT = (parseFloat(e.price) || 0) * (parseFloat(e.quantity) || 1)
            groupTotals.set(key, (groupTotals.get(key) || 0) + lineT)
          })
          const matches = Array.from(groupTotals.values()).some(t => Math.abs(t - total) < 0.01)
          if (matches) {
            setScanningPurchase(false)
            setDuplicateWarning({
              title: 'POSSIBLE DUPLICATE PURCHASE',
              details: `A purchase from "${supplier}" on ${formatDate(date)} for ${formatUSD(total)} already exists.\n\nIs this the same receipt being scanned again?`,
              proceed: openReview,
            })
            return
          }
        }
      }

      openReview()
    } catch (err) {
      console.error(err)
      alert('Failed to scan receipt. Please try again or add items manually.')
    }
    setScanningPurchase(false)
  }

  async function handleScanPayment(file: File) {
    setScanningPayment(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `${ownerId}/incomes/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error: uploadError } = await supabase.storage.from('expense-receipts').upload(path, file, { upsert: true })
      if (uploadError) { alert(uploadError.message); setScanningPayment(false); return }
      const { data: urlData } = supabase.storage.from('expense-receipts').getPublicUrl(path)
      const receiptUrl = urlData.publicUrl
      const { base64, mediaType } = await fileForScan(file)
      const response = await fetch(`${BASE_PATH}/api/scan-receipt`, {
        method: 'POST',
        headers: await sessionHeaders(),
        body: JSON.stringify({ base64, mediaType, mode: 'payment', today: todayStr() }),
      })
      const data = await response.json()
      if (data.error) { alert(`Scan error: ${data.error}\n${data.detail || ''}`); setScanningPayment(false); return }
      const text = data.content?.map((c: any) => c.text || '').join('') || ''
      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      // MOEDA ANTES DE TUDO (lei sagrada): um comprovante em reais NÃO entra como dólar.
      const fxIn = await scanCurrencyFx(parsed.currency)
      if (fxIn == null) { setScanningPayment(false); return }
      const conv = (v: any) => { const n = parseFloat(String(v ?? '')) || 0; return n > 0 ? (n * fxIn).toFixed(2) : '' }
      const docIsBRL = String(parsed.currency || 'USD').toUpperCase().trim() === 'BRL'
      const list: ScannedPayment[] = (parsed.payments || []).map((p: any) => {
        const paidTo = houseFromPayee(p.payee, docIsBRL)
        const printed = parseFloat(String(p.amount ?? '')) || 0
        return {
          amount: conv(p.amount),
          // Guarda o valor COMO ESTAVA IMPRESSO no comprovante (Márcio,
          // 26/ago/2026: "deve mostrar o valor em BRL também"). O scan
          // convertia pra dólar e jogava fora os reais do documento — daí o
          // AMOUNT (R$) nascer 0,00 num Pix que dizia R$ na cara.
          amount_brl: (isBR(paidTo) && docIsBRL && printed > 0) ? printed.toFixed(2) : '',
          source: matchIncomeMethod(p.source, paidTo),
          paid_to: paidTo,
          date: String(p.date || ''),
          receipt_url: receiptUrl,
          // The payer (who SENT the money) becomes the income note.
          description: String(p.payer || ''),
        }
      })
      if (list.length === 0) list.push({ amount: '', source: '', paid_to: 'GZ28US', date: '', receipt_url: receiptUrl, description: '' })

      const openReview = () => setScannedPayments(list)

      const matchedRows: string[] = []
      for (const p of list) {
        const amount = parseFloat(p.amount) || 0
        if (amount <= 0 || !p.date) continue
        const { data: existing } = await supabase
          .from('invoice_incomes')
          .select('amount, payment_date, source')
          .eq('payment_date', p.date)
        const match = (existing || []).find(e =>
          Math.abs((parseFloat(e.amount) || 0) - amount) < 0.01 &&
          (e.source || '') === (p.source || '')
        )
        if (match) {
          matchedRows.push(`${formatUSD(amount)}${p.source ? ` (${p.source})` : ''} on ${formatDate(p.date)}`)
        }
      }

      if (matchedRows.length > 0) {
        setScanningPayment(false)
        setDuplicateWarning({
          title: 'POSSIBLE DUPLICATE INCOME',
          details: `The following income(s) appear to already exist:\n\n${matchedRows.map(s => `• ${s}`).join('\n')}\n\nIs this the same document being scanned again?`,
          proceed: openReview,
        })
        return
      }

      openReview()
    } catch (err) {
      console.error(err)
      alert('Failed to scan income. Please try again or add it manually.')
    }
    setScanningPayment(false)
  }

  function confirmScannedPayments() {
    if (!scannedPayments) return
    const valid = scannedPayments.filter(p => p.amount !== '' && !isNaN(parseFloat(p.amount)))
    if (valid.length === 0) { setScannedPayments(null); return }
    if (valid.some(p => receiptTypeRequired(p.paid_to) && p.receipt_url && !p.receipt_kind)) {
      alert('Choose the RECEIPT TYPE of the document: BR entry = the PIX/TED that landed in Brazil (provisional until the remittance reaches Regions); Regions entry = the wire/Zelle that landed at Regions (on a 006.N, only this one crosses to the covered incomes).')
      return
    }
    const newRows: Payment[] = valid.map(p => {
      const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(p.date)
        ? new Date(p.date + 'T12:00:00Z').toISOString()
        : new Date().toISOString()
      const receipt_kinds: Record<string, ReceiptKind> = p.receipt_url && p.receipt_kind ? { [p.receipt_url]: p.receipt_kind } : {}
      return { amount: p.amount, amount_brl: p.amount_brl || '', payment_date: p.date, source: p.source, paid_to: p.paid_to || 'GZ28US', receipt_url: p.receipt_url || '', receipt_kinds, description: p.description || '', date_label: '', paid_at: paidAt }
    })
    setPayments(prev => sortByDateAsc([...prev, ...newRows], incomeOrderDate))
    setScannedPayments(null)
  }

  function confirmScannedPurchase() {
    if (!scannedPurchase) return
    // O NOME DO FORNECEDOR ENTRA CURADO (ordem dele, 07/set/2026: *"normalize
    // sempre os nomes dos fornecedores, ensine todos os robôs de escaneamento a
    // fazer isso, assim os dados já entram certos"*). O recibo escreve o vendedor
    // como bem entende — "AutoZone Store 02484", "HP tuners", "Ebay" — e cada
    // grafia nova vira um fornecedor a mais no relatório. Medido nos dois bancos:
    // 459 grafias distintas para 107 cadastros, em 2.799 linhas de valor.
    //
    // Só na ESCRITA. Sem cadastro que case, fica o nome CRU: matchSupplier devolve
    // null em vez de adivinhar, e inventar fornecedor é pior que repetir a grafia
    // do recibo. O `enrollParts` abaixo não precisa disto — lib/partsDb.ts já cura
    // por dentro desde 04/set —, mas recebe o mesmo nome para não divergir.
    const fornecedor = matchSupplier(scannedPurchase.supplier, supplierDirectoryFrom(suppliers))?.name
      || scannedPurchase.supplier
    const groupId = generateUUID()
    const newItems: Expense[] = scannedPurchase.items.map(item => ({
      supplier: fornecedor,
      item: item.description,
      part_number: item.part_number || '',
      amount: item.amount,
      tax: item.tax || '0',
      extra: item.extra || '0',
      quantity: item.quantity || '1',
      expense_date: /^\d{4}-\d{2}-\d{2}$/.test(scannedPurchase.date) ? scannedPurchase.date : '',
      // A scanned purchase invoice is PAID on its invoice date — every line enters paid.
      payment_date: scannedPurchase.date,
      receipt_urls: [scannedPurchase.receiptUrl],
      purchase_group: groupId,
      export_status: 'FRESH',
      item_discount: normalizeItemDiscount(fornecedor, item.item_discount),
      source: scannedPurchase.source || DEFAULT_SOURCE,
      payment_method: 'CASH',
      // The scanned payer (matched to GZ28US/GZ28BR) is who PAID the invoice.
      paid_from: scannedPurchase.source || DEFAULT_SOURCE,
      paid_to: 'GZ28US',
      // ORDER NUMBER é SAGRADO (29/ago/2026): o número lido no scan entra em
      // TODAS as linhas do grupo AQUI, no ato do confirm — MESMO que o usuário
      // clique SKIP no diálogo do STREAM logo adiante. O SKIP é sobre o
      // rastreio (seguir ou não a remessa no quadro), nunca sobre o campo.
      order_number: scannedPurchase.order_number || '',
      // PICKED UP pelo DOCUMENTO (Márcio, 30/ago/2026): "Se teve endereco de
      // entrega no escaneamento da compra, e Bought; se nao teve, e PickUp."
      // Amazon & cia nunca são picked_up — loja online não tem balcão. Se a nota
      // trouxe rastreio, o badge vira SHIPPED sozinho, por derivação.
      picked_up: pickedUpFromScan({ supplier: fornecedor, shipTo: scannedPurchase.ship_to }),
      // O scan NÃO aprende cancelamento (30/ago/2026): estorno chega por e-mail
      // depois, nunca no documento de compra. Nota escaneada é compra VIVA.
      cancel_status: null,
      tracking_number: scannedPurchase.tracking_number || '',
      carrier: scannedPurchase.carrier || '',
      // A nota que acabou de ser escaneada é uma COMPRA, não uma entrega: quem
      // marca chegada é o robô do rastreio, nunca o scan. Dizer null aqui é uma
      // AFIRMAÇÃO ("ainda não chegou"), e é o que mantém o badge honesto.
      eta: null, delivered_at: null, last_event: null,
      // NATUREZA: o scan NÃO classifica, e o fornecedor também não decide — o mesmo
      // vendedor cobra peça, frete e imposto na MESMA nota (Texas Speed, Kramer).
      // Nasce null, aparece marcada A CLASSIFICAR e continua VIAJANDO até alguém
      // dizer o que é. Dizer null aqui é AFIRMAÇÃO, não esquecimento.
      nature: null,
    }))
    // Override: an official purchase replaces the matching quote estimate. Match by
    // part number (or item name when a line has no PN); drop those lines before adding
    // the official items. Their DB removal is STAGED into removedExpenseIds so the
    // SAVE deletes them reliably (awaited) — a replaced line must NOT reappear after a
    // save + reopen (the old fire-and-forget delete could silently not persist).
    const norm = (s: string | undefined | null) => (s || '').trim().toLowerCase()
    const scannedPNs = new Set(scannedPurchase.items.map(i => norm(i.part_number)).filter(Boolean))
    const scannedNames = new Set(scannedPurchase.items.map(i => norm(i.description)).filter(Boolean))
    const replaced = expenses.filter(e => {
      // Only an ESTIMATE (a line with no scanned-purchase group) may be replaced by an
      // official scan — never another already-scanned purchase. A second scan whose item
      // name matched a prior purchase's line was wiping that earlier purchase.
      if (e.purchase_group) return false
      const epn = norm(e.part_number)
      return epn ? scannedPNs.has(epn) : scannedNames.has(norm(e.item))
    })
    const replacedIds = replaced.map(e => e.id).filter((id): id is string => !!id)
    if (replacedIds.length) setRemovedExpenseIds(prev => Array.from(new Set([...prev, ...replacedIds])))
    setExpenses(prev => [...prev.filter(e => !replaced.includes(e)), ...newItems])
    setExpandedGroups(prev => new Set([...prev, groupId]))
    // Enroll the scanned items into the parts data bank (last purchase for parts,
    // cheapest for extras).
    // A PEÇA ENTRA NO CATÁLOGO COM TUDO QUE A NOTA TEM (Márcio, 08/set/2026:
    // *"se não existem estes itens no parts DB, tem que entrar, como SCANNED, com
    // TODAS as INFOS, todas"*). Faltavam duas coisas que a nota traz e o catálogo
    // guarda: o RECIBO (só 9 de 734 peças tinham) e a NATUREZA (sem ela o
    // enrollParts cai no regex, o fallback que deixou "Dodge PCM Services"
    // virar peça). O SKU da loja já vem dentro de part_number.
    void enrollParts(scannedPurchase.items.map(it => ({
      item: it.description,
      part_number: it.part_number,
      supplier: fornecedor,
      unit_price: it.amount,
      tax: it.tax,
      extra: it.extra,
      quantity: it.quantity,
      item_discount: it.item_discount,
      // Custo rateado nao vira custo de peca — o enrollOne recusa (lib/partsDb.ts).
      cost_derived: it.cost_derived,
      purchase_date: /^\d{4}-\d{2}-\d{2}$/.test(scannedPurchase.date) ? scannedPurchase.date : null,
      // MAP (printed List/Retail) + weight when the official-supplier invoice shows them.
      // Na AutoZone o MAP vem impresso como "List Price" — não precisa pesquisar na web.
      list_price: (it as any).list_price,
      weight_lbs: (it as any).weight_lbs,
      nature: (it as any).nature,
      receipt_url: scannedPurchase.receiptUrl,
      // moeda não vai: este app é USD, e o enrollParts já assume USD por padrão.
    })))
    setScannedPurchase(null)
  }

  function toggleGroup(groupId: string) {
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  function removePurchaseGroup(groupItems: { index: number; expense: Expense }[]) {
    const indicesToRemove = new Set(groupItems.map(({ index }) => index))
    const ids = groupItems.map(({ expense }) => expense.id).filter((id): id is string => !!id)
    if (ids.length) setRemovedExpenseIds(prev => [...prev, ...ids])
    setExpenses(prev => prev.filter((_, i) => !indicesToRemove.has(i)))
  }

  function startEditPurchase(groupId: string, groupItems: { expense: Expense }[]) {
    const first = groupItems[0].expense
    setEditingPurchaseGroupId(groupId)
    setEditingPurchaseSupplier(first.supplier)
    // A data da compra É a data em que foi paga (lei de 18/ago/2026).
    setEditingPurchaseDate(first.payment_date || '')
    // O PAID FROM do diálogo é o paid_from da linha (que já carrega o SOURCE legado quando o
    // campo novo está vazio). Antes lia só o SOURCE e caía em GZ28US: um pedido gravado
    // GZ28BR em paid_from abria como GZ28US e o SAVE o reescrevia calado. Vazio fica vazio.
    setEditingPurchaseSource(first.paid_from || '')
    setOpenedPurchasePayer(first.paid_from || '')
    setEditingPurchaseOrderNumber(first.order_number || '')
  }

  async function confirmEditPurchase() {
    // A data do diálogo é a data do PAGAMENTO da compra (uma compra = um pagamento):
    // com data, o grupo inteiro fica pago nela; sem data, o grupo inteiro fica devendo.
    const payDate = isValidDate(editingPurchaseDate) ? editingPurchaseDate : ''
    // Um pedido = um grupo: o ORDER NUMBER editado aqui vale pra TODAS as linhas.
    const orderNo = editingPurchaseOrderNumber.trim()
    // O seletor deste diálogo é o PAID FROM do grupo (uma compra = um pagador): grava
    // paid_from e espelha no SOURCE legado. Vazio = ninguém disse — não grava pagador
    // nenhum (fabricar GZ28US aqui era o app respondendo por ninguém, caso Drácula).
    const payer = editingPurchaseSource
    const groupExpenses = expenses.filter(e => e.purchase_group === editingPurchaseGroupId)
    // O pagador do diálogo abriu com o da 1ª linha. Só muda linha que estava com ESSE pagador ou vazia (revisão 14/set):
    // salvar só pra trocar o pedido não pode virar GZ28US uma linha GZ28BR do mesmo grupo.
    const openedPayer = openedPurchasePayer
    const takesPayer = (e: { paid_from?: string | null }) => !!payer && (!e.paid_from || String(e.paid_from) === openedPayer)
    // PAID TO escondido, linha a linha (hiddenPayers): nasce GZ28US quando este diálogo dá
    // o pagamento a uma linha que estava sem e o campo está vazio; linha ainda não salva
    // nasce com ele no insert. Calculado UMA vez e usado no banco E no estado da tela —
    // antes o banco recebia GZ28US e a tela seguia com '' até recarregar.
    const hiddenOf = new Map(groupExpenses.filter(e => e.id).map(e => [e.id!, hiddenPayers('invoice_expenses', { paid: isValidDate(e.payment_date), paid_to: e.paid_to }, !!payDate)] as const))
    setExpenses(prev => prev.map(e =>
      e.purchase_group === editingPurchaseGroupId
        ? { ...e, supplier: editingPurchaseSupplier, expense_date: payDate, payment_date: payDate, ...(takesPayer(e) ? { source: payer, paid_from: payer } : {}), ...((e.id && hiddenOf.get(e.id)) || {}), order_number: orderNo }
        : e
    ))
    for (const exp of groupExpenses) {
      if (exp.id) {
        await supabase.from('invoice_expenses').update({
          supplier: editingPurchaseSupplier || null,
          expense_date: payDate || null,
          payment_date: payDate || null,
          ...(takesPayer(exp) ? { source: payer, paid_from: payer } : {}),
          ...(hiddenOf.get(exp.id) || {}),
          order_number: orderNo || null,
        }).eq('id', exp.id)
      }
    }
    setEditingPurchaseGroupId(null)
  }

  function startEditGroupItem(expenseIndex: number, exp: Expense) {
    setEditingGroupItemIndex(expenseIndex)
    setEditingGroupItem({ description: exp.item, amount: exp.amount, quantity: exp.quantity || '1', tax: exp.tax || '0', extra: exp.extra || '0', item_discount: exp.item_discount || '0' })
  }

  async function saveEditGroupItem() {
    if (editingGroupItemIndex === null) return
    const exp = expenses[editingGroupItemIndex]
    if (exp.id) {
      await supabase.from('invoice_expenses').update({
        item: editingGroupItem.description,
        price: parseFloat(editingGroupItem.amount) || 0,
        tax: parseFloat(editingGroupItem.tax) || 0,
        extra: parseFloat(editingGroupItem.extra) || 0,
        quantity: parseFloat(editingGroupItem.quantity) || 1,
        item_discount: parseFloat(editingGroupItem.item_discount) || 0,
      }).eq('id', exp.id)
    }
    const updated = [...expenses]
    updated[editingGroupItemIndex] = { ...updated[editingGroupItemIndex], item: editingGroupItem.description, amount: editingGroupItem.amount, tax: editingGroupItem.tax, extra: editingGroupItem.extra, quantity: editingGroupItem.quantity, item_discount: editingGroupItem.item_discount }
    setExpenses(updated)
    setEditingGroupItemIndex(null)
  }

  // SEND TO confirmation handler. The destination is STOCK or GOODS.
  //  - STOCK: insert into the inputs table with DONATED/PURCHASED lineage. If
  //    the expense carried stock_source_type='DONATED' (i.e. it was pulled from
  //    stock as DONATED via FROM STOCK), we restore DONATED and the original
  //    stock_donor. Otherwise the item is recorded as PURCHASED.
  //  - GOODS: insert into the assets table (assets are always purchased, no
  //    lineage to track). Fields mirror what a manual GOODS entry looks like.
  // The original expense row is then reduced by qtyToSend (or removed if zero).
  async function confirmSendTo(item: { index: number; expense: Expense; qtyToSend: string }, target: 'STOCK' | 'GOODS') {
    const exp = item.expense
    const qtyToSend = parseFloat(item.qtyToSend) || 1
    const totalQty = parseFloat(exp.quantity) || 1
    if (qtyToSend <= 0) { alert('Quantity must be greater than zero.'); return }
    if (qtyToSend > totalQty) { alert(`Only ${totalQty} available.`); return }
    // Despesa espelho da travessia US ⇄ BR (14/set/2026): mandar para o estoque apagaria a linha ou mudaria a
    // quantidade — valor que é da origem no BR. Muda-se na origem.
    if (exp.id) {
      const t = await linhasDaTravessia('invoice_expenses', [exp.id])
      if (t.falha) { alert('Não deu para conferir se esta despesa é da travessia US ⇄ BR — nada foi enviado.\n' + t.falha); return }
      if (t.ids.length) { alert('Esta despesa é espelho da TRAVESSIA US ⇄ BR (a linha de origem mora no app do BR). Mandar para o estoque mexeria na quantidade de uma linha que é da origem — mude lá.'); return }
    }

    const receiptUrlsJson = exp.receipt_urls.length > 0 ? JSON.stringify(exp.receipt_urls) : null

    if (target === 'STOCK') {
      const camFromDonated = exp.stock_source_type === 'DONATED'
      const sourceType = camFromDonated ? 'DONATED' : 'PURCHASED'
      // Comprada guarda o rastro no notes; doada guarda a invoice no order_number.
      const note = camFromDonated ? null : `From ${invoiceCode}`
      const { error } = await supabase.from('inventory').insert([{
        description: exp.item,
        category: 'STOCK',
        quantity: qtyToSend,
        unit_price: parseFloat(exp.amount) || 0,
        purchase_date: isValidDate(exp.payment_date) ? exp.payment_date : null,
        // A origem volta pro MESMO campo: carro doador quando doada, fornecedor quando comprada.
        supplier: camFromDonated ? (exp.stock_donor || null) : (exp.supplier || null),
        // Doada: o documento que trouxe a peça é a INVOICE do carro (como sempre foi).
        // COMPRADA (29/ago/2026): o destino carrega o ORDER NUMBER REAL da expense
        // de origem — o pedido viaja com a peça; o "From US.xxx" segue no notes.
        order_number: camFromDonated ? invoiceCode : ((exp.order_number || '').trim() || null),
        // O RASTREIO VIAJA COM A PEÇA: mandar a peça pro estoque não a faz chegar
        // de novo — ela leva o rastreio que já tinha, e o badge se refaz sozinho
        // (o rastreador reencontra a entrega pelo mesmo número). Doada não é
        // compra: a derivação a corta pelo source_type.
        picked_up: camFromDonated ? false : !!exp.picked_up,
        tracking_number: camFromDonated ? null : ((exp.tracking_number || '').trim() || null),
        carrier: camFromDonated ? null : ((exp.carrier || '').trim() || null),
        notes: note,
        receipt_url: receiptUrlsJson,
        source_type: sourceType,
        // ESTOQUE não escolhe pagador (Márcio, 11/set): a linha NOVA comprada nasce com
        // PAID FROM e PAID TO GZ28US escondidos; doada não tem pagador (stockPayerTable).
        // Se a despesa de origem diz que a GZ28BR pagou, o GZ28US não é escrito por cima
        // dessa resposta: o PAID FROM fica vazio — pagador fora da régua é conversa com o
        // Márcio, não um default calado.
        ...(() => { const h = hiddenPayers(stockPayerTable(sourceType), null, false); if (isBR((exp.paid_from || '').toUpperCase())) delete h.paid_from; return h })(),
      }])
      if (error) { alert(error.message); return }
    } else {
      const { error } = await supabase.from('assets').insert([{
        description: exp.item,
        quantity: qtyToSend,
        unit_price: parseFloat(exp.amount) || 0,
        purchase_date: isValidDate(exp.payment_date) ? exp.payment_date : null,
        supplier: exp.supplier || null,
        receipt_url: receiptUrlsJson,
        // ORDER NUMBER sagrado (29/ago/2026): peça comprada que vira ASSET leva
        // o pedido REAL da expense de origem junto — e o RASTREIO junto com ele.
        order_number: (exp.order_number || '').trim() || null,
        picked_up: !!exp.picked_up,
        tracking_number: (exp.tracking_number || '').trim() || null,
        carrier: (exp.carrier || '').trim() || null,
        // ASSET escolhe quem pagou: o pagador da despesa de origem VIAJA com a peça (paid_from +
        // o SOURCE legado); sem resposta lá, fica sem resposta aqui. PAID TO nasce GZ28US
        // escondido (Márcio, 11/set).
        paid_from: exp.paid_from || null,
        source: exp.paid_from || null,
        ...hiddenPayers('assets', null, false),
      }])
      if (error) { alert(error.message); return }
    }

    const remainingQty = totalQty - qtyToSend
    if (remainingQty <= 0) {
      if (exp.id) await supabase.from('invoice_expenses').delete().eq('id', exp.id)
      setExpenses(prev => prev.filter((_, i) => i !== item.index))
    } else {
      if (exp.id) await supabase.from('invoice_expenses').update({ quantity: remainingQty }).eq('id', exp.id)
      const updated = [...expenses]
      updated[item.index] = { ...updated[item.index], quantity: String(remainingQty) }
      setExpenses(updated)
    }
    setSendToConfirm(null)
  }

  // Sets export_status on the given expense indices in LOCAL state only. The
  // change is persisted on SAVE CHANGES (see saveInvoice) — never written to the
  // DB immediately, so importing without saving leaves nothing behind on reload.
  function markExportStatus(indices: number[], status: string) {
    if (indices.length === 0) return
    const idxSet = new Set(indices)
    setExpenses(prev => prev.map((e, i) => idxSet.has(i) ? { ...e, export_status: status } : e))
  }

  function resetExportStatus(index: number) {
    markExportStatus([index], 'FRESH')
  }

  // Small status line shown on every expense item: FRESH (gray), EXPORTED
  // (green), or REMOVED (red), with a RESET link (back to FRESH) when not FRESH.
  function exportStatusLine(exp: Expense, index: number) {
    const st = exp.export_status || 'FRESH'
    const color = st === 'EXPORTED' ? 'text-green-400' : st === 'REMOVED' ? 'text-red-400' : 'text-gray-400'
    return (
      <p className="text-xs mt-0.5">
        <span className={`font-bold ${color}`}>{st}</span>
        {st !== 'FRESH' && (
          <button onClick={() => resetExportStatus(index)} className="ml-2 text-gray-400 underline hover:text-white">RESET</button>
        )}
      </p>
    )
  }

  function importIntuitiveParts() {
    // Import each FRESH expense row at its pre-margin landed cost per unit
    // (amount*qty + tax + extra)/qty, stored as base_cost. The displayed unit_price
    // is base_cost * (1 + MARGIN/100) and is kept live by the effect below, so
    // changing MARGIN later re-prices every imported part without re-importing.
    // Only FRESH items import; each imported item flips to EXPORTED.
    const margin = parseFloat(importMargin) || 0
    const factor = 1 + margin / 100
    const sourceMap = new Map<string, { description: string; base: number; fixedPrice?: number; quantity: number; kit_group?: string; kit_name?: string; source_item: string; payment_date: string | null }>()
    const importedIndices: number[] = []
    // ESTORNO (14/set/2026 — lib/estorno.ts): despesa estornada/cancelada não vira item — importá-la cobraria do cliente o que voltou.
    const foraImport = foraDoDinheiro(expenses, (x: Expense) => (parseFloat(x.amount) || 0) * (parseFloat(x.quantity) || 1) + (parseFloat(x.tax) || 0) + (parseFloat(x.extra) || 0), () => invoiceId)
    expenses.forEach((e, idx) => {
      if (isCostLine(e.item)) return
      if (foraImport.has(e)) return
      if (String((e as { nature?: string | null }).nature || '').toUpperCase() === 'MONEY') return   // QUOTE PORTAL §9 #1: a MONEY row (Stripe fee, dispute fee…) is never a part to bill
      if ((e.export_status || 'FRESH') !== 'FRESH') return
      const desc = (e.item || '').trim()
      if (!desc) return
      const amount = parseFloat(e.amount) || 0
      const qty = parseFloat(e.quantity) || 1
      const tax = parseFloat(e.tax) || 0
      const extra = parseFloat(e.extra) || 0
      // Sell-side base = the part's RETAIL (map_price + freight) matched by part number
      // in the Parts DB, as enrolled at hunt/scan/manual. If the part isn't known, fall
      // back to grossing the cost up to market by the supplier/item discount.
      const pn = normPN(e.part_number || '')
      // A DONATED stock part sells at its MSRP (read live from inventory) and costs us
      // nothing — the whole amount stays on THIS invoice (user law 22/aug/2026).
      if ((e.stock_source_type || '') === 'DONATED') {
        const msrp = stockMsrp.get(desc.toLowerCase()) || 0
        if (!(msrp > 0)) { alert(`"${desc}" came from stock as DONATED but has no MSRP on the inventory row — set it there first.`); return }
        const key = `|${desc.toLowerCase()}|msrp`
        const existing = sourceMap.get(key)
        if (existing) existing.quantity += qty
        else sourceMap.set(key, { description: desc, base: 0, fixedPrice: msrp, quantity: qty, source_item: desc, payment_date: isValidDate(e.payment_date || '') ? (e.payment_date as string) : null })
        importedIndices.push(idx)
        return
      }
      const mapFinal = ((pn ? (mapByPN.get(pn) || 0) : 0) || mapByName.get(desc.toLowerCase()) || 0)
      let marketBase: number
      if (mapFinal > 0) {
        marketBase = mapFinal
      } else {
        // No typed supplier % anymore — the discount is per ITEM (printed on the
        // real invoice / entered on the line), compared against open-market MAP.
        const disc = parseFloat(e.item_discount || '0') || 0
        const discFactor = (disc > 0 && disc < 100) ? (1 - disc / 100) : 1
        marketBase = amount / discFactor
      }
      // Tax and extras (shipping/handling) are real costs we paid — fold them into the
      // per-unit base so they ride into ITEMS and the client repays them. The purchase
      // tax is a cost (separate from the invoice's own Florida sales tax line).
      const unitBase = qty > 0 ? (marketBase * qty + tax + extra) / qty : marketBase
      // Carry the purchase's PAID status: a part imported from a paid expense is paid.
      const paid = isValidDate(e.payment_date || '') ? (e.payment_date as string) : null
      const key = `${e.kit_name ? (e.purchase_group || '') : ''}|${desc.toLowerCase()}|${unitBase.toFixed(4)}`
      const existing = sourceMap.get(key)
      if (existing) { existing.quantity += qty; if (!existing.payment_date && paid) existing.payment_date = paid }
      else sourceMap.set(key, { description: desc, base: unitBase, quantity: qty, kit_group: e.kit_name ? e.purchase_group : undefined, kit_name: e.kit_name, source_item: desc, payment_date: paid })
      importedIndices.push(idx)
    })

    if (importedIndices.length === 0) { alert('No FRESH parts to import.'); return }

    const toAdd: Part[] = []
    sourceMap.forEach(src => {
      toAdd.push({
        description: aliasMap.get(src.description.trim().toLowerCase()) || src.description,
        unit_price: src.fixedPrice != null ? src.fixedPrice.toFixed(2) : (src.base * factor).toFixed(2),
        quantity: String(src.quantity),
        base_cost: String(src.base),
        kit_group: src.kit_group,
        kit_name: src.kit_name,
        source_item: src.source_item,
        payment_date: src.payment_date,
      })
    })
    setParts(prev => [...prev, ...toAdd])
    setPartExpandedKits(prev => { const n = new Set(prev); toAdd.forEach(p => { if (p.kit_group) n.add(p.kit_group) }); return n })
    markExportStatus(importedIndices, 'EXPORTED')
  }

  function addPartToStock() {
    if (!newPartToStock.description || !newPartToStock.quantity) { alert('Please fill in the description and quantity'); return }
    // ZERO is a valid value (user order 22/aug/2026): donated / worthless items go in at $0.
    setPartsToStock(prev => [...prev, { ...newPartToStock, unit_price: newPartToStock.unit_price.trim() === '' ? '0' : newPartToStock.unit_price }])
    setNewPartToStock({ description: '', quantity: '1', unit_price: '', date: todayStr() })
  }

  function removePartToStock(index: number) {
    setPartsToStock(prev => prev.filter((_, i) => i !== index))
  }

  function isValidDate(d: string) { return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) }
  // Returns the registered discount (%) for a supplier name if it exists in the
  // suppliers database (case-insensitive match), otherwise null. Display only —
  // no math is applied to the prices.
  // Returns the registered supplier's discount config, or null if unregistered.
  function supplierInfo(name: string | undefined | null): { discount: number; type: 'FIXED' | 'VARIABLE' } | null {
    // Normalize away case, spaces and punctuation; match against the supplier's
    // name AND its aliases (one per line / comma) so variant spellings and
    // acronyms (e.g. "HHP Racing" vs "HighHorsePerformance Racing") unify.
    const norm = (s: string | undefined | null) => (s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')
    const target = norm(name)
    if (!target) return null
    const m = suppliers.find(s => {
      const variants = [s.name, ...(s.aliases || '').split(/[\n,]/)]
      return variants.some(v => norm(v) === target)
    })
    if (!m) return null
    return { discount: m.discount, type: m.discount_type === 'VARIABLE' ? 'VARIABLE' : 'FIXED' }
  }
  // The Parts-DB record for an expense (normalized PN match, suffix-tolerant; item-name fallback).
  function dbRefFor(pn?: string | null, item?: string | null) {
    const key = normPN(pn || '')
    if (key) {
      const hit = dbRef.find((p: any) => { const k = normPN(p.part_number || ''); if (!k) return false; const min = Math.min(k.length, key.length); return k === key || (min >= 6 && (k.endsWith(key) || key.endsWith(k))) })
      if (hit) return hit
    }
    const nm = String(item || '').trim().toLowerCase()
    return nm ? (dbRef.find((p: any) => String(p.item || '').trim().toLowerCase() === nm) || null) : null
  }
  // One-line DB reference: MAP · OUR COST · % · WEIGHT, shown in DOLLARS. A row recorded
  // in reais is projected at today's rate and flagged, so the number is never mistaken
  // for the figure printed on the Brazilian receipt.
  function dbRefLine(pn?: string | null, item?: string | null) {
    const di = dbRefFor(pn, item)
    if (!di) return null

    return (
      <p className="text-xs text-teal-300">
        DB: MAP {Number(di.map_price) > 0 ? `US$ ${Number(di.map_price).toFixed(2)}` : '—'}
        {' · '}OUR COST {Number(di.unit_price) > 0 ? `US$ ${Number(di.unit_price).toFixed(2)}` : '—'}
        {di.part_discount != null && Number(di.part_discount) !== 0 ? ` · ${Number(di.part_discount)}%` : ''}
        {Number(di.weight_lbs) > 0 ? ` · ${Number(di.weight_lbs)} lbs` : ''}
      </p>
    )
  }

  // MODELO DE DESCONTO (lei do usuário, 18/ago/2026): desconto é SEMPRE do ITEM, e só
  // existe pra fornecedor WHOLESALE. Três castas, lidas do banco de suppliers:
  //   FIXED com % > 0 (T1 Race 30, HallTech 20…)  -> todo item nasce CARIMBADO com o %;
  //   VARIABLE (High Horse, Titan…)               -> cada item marca o seu (da invoice);
  //   FIXED com 0 (varejo comum)                  -> desconto NÃO EXISTE, nunca, pra nada.
  function supplierRec(name: string | undefined | null) {
    const n = (name || '').trim().toLowerCase()
    if (!n) return null
    return suppliers.find(su => su.name.toLowerCase() === n || (su.aliases || '').toLowerCase().split(',').map(a => a.trim()).filter(Boolean).includes(n)) || null
  }
  function supplierIsVariable(name: string | undefined | null): boolean {
    return supplierRec(name)?.discount_type === 'VARIABLE'
  }
  function supplierDiscount(name: string | undefined | null): number | null {
    const r = supplierRec(name)
    return r && r.discount_type === 'FIXED' && r.discount > 0 ? r.discount : null
  }
  function supplierHasWholesale(name: string | undefined | null): boolean {
    return supplierIsVariable(name) || supplierDiscount(name) != null
  }
  // Normaliza o % de um item pela casta do fornecedor: carimbo fixo vence tudo,
  // variável mantém o que veio (invoice/mão), o resto é 0 — sem exceção.
  // O DESCONTO IMPRESSO NA NOTA NUNCA SE JOGA FORA (Márcio, 08/set/2026:
  // *"as invoices da AutoZone são as mais fáceis de ter o MAP, vem nelas!!!
  //   as infos das peças são sagradas"*).
  //
  // Como era: fornecedor não reconhecido caía no `: '0'` e o percentual que o
  // documento imprimiu era descartado. Aconteceu de verdade — a nota da AutoZone
  // trazia 40,2% e 38,7% na coluna List, o scanner leu certo, e a linha nasceu
  // com 0% porque o cadastro ainda não conhecia a grafia "Store #2484…".
  // Com 0% o app entende que o preço pago É o de tabela e a margem some.
  //
  // Regra agora: desconto FIXO cadastrado manda (é contrato, vale mais que a
  // folha); fora isso vale o que está IMPRESSO. Zero só quando a nota não
  // mostrou desconto nenhum.
  function normalizeItemDiscount(supplier: string | undefined | null, current: string | undefined | null): string {
    const fx = supplierDiscount(supplier)
    if (fx != null) return String(fx)
    return String(parseFloat(current || '0') || 0)
  }
  function formatMileage(value: string) {
    const clean = value.replace(/[^0-9.]/g, '')
    const partsArr = clean.split('.')
    const intPart = partsArr[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return partsArr.length > 1 ? `${intPart}.${partsArr[1]}` : intPart
  }
  function formatDate(d: string) {
    if (!isValidDate(d)) return '-'
    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  }
  function getPartTotal(part: Part) { return (parseFloat(part.unit_price) || 0) * (parseFloat(part.quantity) || 0) }
  // Display-only: shopping (client) invoices show the Full Project Labor row as
  // "HANDLING". The stored description stays FULL_PROJECT_LABOR so the auto-CALCULATE
  // lookup, labor index, and save logic keep matching on the real key.
  function serviceDisplayName(desc: string) { return isClient && desc === FULL_PROJECT_LABOR ? 'HANDLING' : desc }
  // The parts-database alias (if any) for an expense item, shown next to its name.
  function aliasFor(item: string): string { return aliasMap.get((item || '').trim().toLowerCase()) || '' }
  // Manufacturer part number for a part, matched from the parts DB by its source item
  // (the item it was imported from), else its description.
  function pnFor(part: Part): string { return pnByItem.get((part.source_item || part.description || '').trim().toLowerCase()) || '' }
  // SHOW PART NUMBERS toggle — persisted on the invoice so the VIEW + PRINT honor it.
  async function toggleShowPartNumbers() {
    const next = !showPartNumbers
    setShowPartNumbers(next)
    const { error } = await supabase.from('invoices').update({ show_part_numbers: next }).eq('id', invoiceId)
    if (error) alert('Shown here, but to carry it to the VIEW/PRINT pages run this once:\nALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_part_numbers boolean DEFAULT false;')
  }

  async function uploadReceiptsToEditing(files: FileList) {
    const urls: string[] = [...editingExpense.receipt_urls]
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()
      const path = `${ownerId}/${invoiceId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('expense-receipts').upload(path, file, { upsert: true })
      if (error) { alert(error.message); continue }
      const { data: urlData } = supabase.storage.from('expense-receipts').getPublicUrl(path)
      urls.push(urlData.publicUrl)
    }
    setEditingExpense({ ...editingExpense, receipt_urls: urls })
  }

  function removeReceiptFromEditing(urlIndex: number) {
    setEditingExpense({ ...editingExpense, receipt_urls: editingExpense.receipt_urls.filter((_, i) => i !== urlIndex) })
  }

  // ESTORNO (14/set/2026 — lib/estorno.ts): item e despesa que não contam dinheiro ficam nas listas, riscados, e saem de TODO
  // total desta tela — sub-total, FL tax, grand total, pending balance (a trava do ONLINE/CLOSED), custo, cash flow e markup.
  const expTotalOf = (e: Expense) => (parseFloat(e.amount) || 0) * (parseFloat(e.quantity) || 1) + (parseFloat(e.tax) || 0) + (parseFloat(e.extra) || 0)
  const partFora = foraDoDinheiro(parts, getPartTotal, () => invoiceId)
  const expFora = foraDoDinheiro(expenses, expTotalOf, () => invoiceId)
  const partsVivos = parts.filter(p => !partFora.has(p))
  const expensesVivas = expenses.filter(e => !expFora.has(e))
  const partsSubTotal = partsVivos.reduce((sum, p) => sum + getPartTotal(p), 0)
  const partsTotal = partsSubTotal
  const laborIndex = services.findIndex(s => s.description === FULL_PROJECT_LABOR)
  const otherServicesTotal = services.reduce((sum, s, i) => i === laborIndex ? sum : sum + (parseFloat(s.price) || 0), 0)
  const servicesTotal = services.reduce((sum, s) => sum + (parseFloat(s.price) || 0), 0)
  const partsAndServicesTotal = partsTotal + servicesTotal
  const globalDiscountPct = parseFloat(globalDiscount) || 0
  // FL SALES TAX PELA LEI (lib/flTax): status do carro/cliente + exceção; imposto sobre peça E mão de obra, depois do desconto.
  const flTaxStatusNow = flTaxStatus({ scope: taxScope, client: taxClient, override: (flTaxOverride || null) as FlTaxOverride, hasParts: partsSubTotal > 0 })
  const money = invoiceMoney({ partLines: partsVivos.map(getPartTotal), serviceLines: services.map(s => parseFloat(s.price) || 0), discountPct: globalDiscountPct, status: flTaxStatusNow })
  const floridaTaxesAmount = money.tax
  const globalDiscountAmount = money.discount
  const grandTotal = money.grand
  // The DONOR car does not take part in any stock sale (user law 22/aug/2026): it
  // donates the part and that's it — the money stays on the receiving car's invoice.
  const totalPaid = payments.filter(p => !!p.paid_at).reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
  // ALL income = every income record (paid + pending). Used by FINAL MARKUP.
  const totalIncomeAll = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
  const balance = totalPaid - grandTotal
  // Owed amount NOT covered by any listed payment (paid or pending): all listed
  // payments minus the grand total. Negative = still owed once pending clears.
  const pendingBalance = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0) - grandTotal
  // ONLINE is allowed only when there's no PENDING BALANCE still owed (>= 0).
  // While a pending balance is owed (negative), the invoice is locked OFFLINE.
  // Half-cent tolerance: floating-point sums can leave a residue like -2e-12,
  // which displays as $0.00 but would fail a bare >= 0 check and block CLOSED.
  const noPendingBalance = pendingBalance >= -0.005
  // CLOSED also requires every income to carry a date — either a valid payment_date
  // or a milestone label (ARRIVAL / CONCLUSION).
  const allIncomesDated = payments.every(p => isValidDate(p.payment_date) || !!p.date_label)
  // REPORT READY is automatic now: a non-quote invoice is report-ready whenever it is
  // ONLINE (stored 'REALTIME') or CLOSED — no manual feed toggle. A quote is never
  // report-ready (it has no live customer report).
  const feedOnline = !isQuote && (liveStatus === 'REALTIME' || liveStatus === 'CLOSED')
  const flTaxExpenseAmount = floridaTaxesAmount
  const flTaxExpensePaid = isValidDate(flTaxExpenseDate)
  const expensesTotalGlobal = flTaxExpenseAmount + expensesVivas.reduce((sum, e) => sum + expTotalOf(e), 0)
  const expensesTotalPaid = (flTaxExpensePaid ? flTaxExpenseAmount : 0) + expensesVivas.filter(e => isValidDate(e.payment_date)).reduce((sum, e) => sum + expTotalOf(e), 0)
  const expensesBalance = expensesTotalPaid - expensesTotalGlobal
  const currentProfit = totalPaid - expensesTotalPaid
  const currentProfitPct = expensesTotalPaid > 0 ? (currentProfit / expensesTotalPaid) * 100 : 0
  // When no income is recorded yet, the client still owes the grand total, so use it
  // as the income basis for the markup math.
  const markupIncome = totalIncomeAll > 0.005 ? totalIncomeAll : grandTotal
  // CUSTO DE STAFF: as horas PREVISTAS das duties desta invoice, à taxa do
  // membro fixo. Entra no FINAL MARKUP porque mão de obra é custo (Márcio,
  // 26/ago/2026: "MARKUP (grand total − expenses − staff cost)").
  //
  // Não entra no CURRENT CASH FLOW: aquele mede dinheiro que JÁ se moveu, e a
  // folha não é paga por esta invoice — sai da season, no dia 28.
  const staffCost = staffCostOf(sumEstimatedSeconds(duties), fixedMember)
  const finalCost = expensesTotalGlobal + staffCost
  const finalProfit = markupIncome - finalCost
  const finalProfitPct = finalCost > 0 ? (finalProfit / finalCost) * 100 : 0
  const profitColor = (val: number) => val < 0 ? 'text-red-500' : 'text-blue-400'

  // Live IMPORT MARGIN: whenever the margin changes, re-price every imported part
  // (those carrying a base_cost) as base_cost * (1 + margin/100). Manually-added
  // parts (no base_cost) are untouched. Depends only on importMargin, so it can't
  // loop. Persisted on SAVE CHANGES.
  useEffect(() => {
    if (loading) return
    const margin = parseFloat(importMargin) || 0
    const factor = 1 + margin / 100
    setParts(prev => {
      let changed = false
      const next = prev.map(p => {
        if (p.base_cost == null || p.base_cost === '') return p
        // Item espelho da travessia (14/set/2026): o US$ é o gravado na linha de origem do BR, nunca recalculado.
        if (p.mirror_src) return p
        const base = parseFloat(p.base_cost) || 0
        if (!(base > 0)) return p // donated stock (cost 0) is priced at MSRP, not by margin
        const newPrice = (base * factor).toFixed(2)
        if (newPrice === p.unit_price) return p
        changed = true
        return { ...p, unit_price: newPrice }
      })
      return changed ? next : prev
    })
  }, [importMargin, loading])

  // Auto-CALCULATE: keep Full Project Labor solved so the grand total hits the
  // saved TARGET GRAND TOTAL. Recomputes whenever any non-labor input that feeds
  // the grand total changes (parts, other services, discount, target). The labor
  // row is excluded from otherServicesTotal, so setting it here can't feed back
  // into this effect's inputs — no loop. Persisted on SAVE CHANGES.
  useEffect(() => {
    if (loading || portalLock) return   // QUOTE PORTAL M3: a SENT revision freezes the labor line — the solver stands still
    const target = parseFloat((targetGrandTotal || '').replace(/,/g, ''))
    if (!target || target <= 0) return
    const discountFactor = 1 - (globalDiscountPct / 100)
    if (discountFactor <= 0) return
    // O imposto pela lei também incide na mão de obra: itera até o GRAND TOTAL bater no alvo (converge em 2–3 voltas).
    let labor = (target / discountFactor) - partsTotal - otherServicesTotal
    const partLines = partsVivos.map(getPartTotal)
    for (let k = 0; k < 8; k++) {
      const lines = services.map((s, i) => i === laborIndex ? labor : (parseFloat(s.price) || 0)); if (laborIndex < 0) lines.push(labor)
      const diff = invoiceMoney({ partLines, serviceLines: lines, discountPct: globalDiscountPct, status: flTaxStatusNow }).grand - target
      if (Math.abs(diff) < 0.005) break
      labor -= diff / discountFactor
    }
    const laborStr = (labor < 0 ? 0 : labor).toFixed(2)
    setServices(prev => {
      const li = prev.findIndex(s => s.description === FULL_PROJECT_LABOR)
      if (li < 0) {
        // No labor line on this invoice yet — create one so the target is met.
        return [...prev, { description: FULL_PROJECT_LABOR, price: laborStr }]
      }
      if (prev[li].price === laborStr) return prev
      const updated = [...prev]
      updated[li] = { ...updated[li], price: laborStr }
      return updated
    })
  }, [targetGrandTotal, partsTotal, otherServicesTotal, globalDiscountPct, laborIndex, loading, flTaxStatusNow, portalLock])

  function addPart() {
    if (!newPart.description || !newPart.unit_price || !newPart.quantity) { alert('Please fill in all item fields'); return }
    // Capture a base_cost from the entered price at the current margin so the new
    // item scales with the live MARGIN re-pricer (price shown stays as typed at the
    // current margin). base = price / (1 + margin/100).
    const f = 1 + (parseFloat(importMargin) || 0) / 100
    const base = f !== 0 ? ((parseFloat(newPart.unit_price) || 0) / f).toFixed(2) : newPart.unit_price
    setParts([...parts, { ...newPart, base_cost: base }]); setNewPart({ description: '', unit_price: '', quantity: '1' })
  }
  // Reorder a PARTS row up (-1) or down (+1). Local only; the new order is
  // persisted (position column) on SAVE CHANGES. Editing is cancelled to avoid
  // an index mismatch with the edit form.
  // Build top-level reorder "units": each ungrouped row is its own unit; all rows
  // sharing a group key gather into one unit at the group's first appearance.
  // Flattening the units back yields the reordered array (also normalizes a kit's
  // members to be contiguous).
  function buildUnits<T>(rows: T[], keyOf: (r: T) => string | undefined) {
    const units: { key: string; grouped: boolean; items: T[] }[] = []
    const byKey = new Map<string, { key: string; grouped: boolean; items: T[] }>()
    rows.forEach((r, i) => {
      const k = keyOf(r)
      if (k) { const u = byKey.get(k); if (u) u.items.push(r); else { const nu = { key: k, grouped: true, items: [r] }; byKey.set(k, nu); units.push(nu) } }
      else units.push({ key: `__s${i}`, grouped: false, items: [r] })
    })
    return units
  }
  // Move a whole part-kit up/down among the top-level units (kits + single parts).
  function movePartKit(kitGroup: string, dir: -1 | 1) {
    const units = buildUnits(parts, (p: Part) => p.kit_group)
    const ui = units.findIndex(u => u.grouped && u.key === kitGroup); const uj = ui + dir
    if (ui < 0 || uj < 0 || uj >= units.length) return
    const t = units[ui]; units[ui] = units[uj]; units[uj] = t
    setParts(units.flatMap(u => u.items))
    if (editingPartIndex !== null) setEditingPartIndex(null)
  }
  // Move a single part: WITHIN its kit only (a part can't leave its kit); an ungrouped
  // part moves among the top-level units (past a whole adjacent kit). Persisted as
  // `position` on SAVE.
  function movePart(index: number, dir: -1 | 1) {
    const p = parts[index]
    if (p.kit_group) {
      const memberIdx = parts.map((x, i) => (x.kit_group === p.kit_group ? i : -1)).filter(i => i >= 0)
      const at = memberIdx.indexOf(index); const to = at + dir
      if (to < 0 || to >= memberIdx.length) return
      const a = memberIdx[at], b = memberIdx[to]
      const next = [...parts]; const tmp = next[a]; next[a] = next[b]; next[b] = tmp; setParts(next)
    } else {
      const units = buildUnits(parts, (x: Part) => x.kit_group)
      const ui = units.findIndex(u => !u.grouped && u.items[0] === p); const uj = ui + dir
      if (ui < 0 || uj < 0 || uj >= units.length) return
      const t = units[ui]; units[ui] = units[uj]; units[uj] = t; setParts(units.flatMap(u => u.items))
    }
    if (editingPartIndex !== null) setEditingPartIndex(null)
  }
  // Reorder a single (non-grouped) expense up/down — paid or unpaid — by swapping with
  // the nearest other non-grouped expense (kits move as a unit via moveExpenseKit).
  // Persisted as `position` on SAVE.
  function moveExpense(index: number, dir: -1 | 1) {
    const movable = (e: Expense | undefined) => !!e && !e.purchase_group
    let j = index + dir
    while (j >= 0 && j < expenses.length && !movable(expenses[j])) j += dir
    if (j < 0 || j >= expenses.length) return
    const next = [...expenses]
    const tmp = next[index]; next[index] = next[j]; next[j] = tmp
    setExpenses(next)
    if (editingExpenseIndex !== null) setEditingExpenseIndex(null)
  }
  // Move a whole expense purchase-group (kit) up/down among the top-level units.
  function moveExpenseKit(purchaseGroup: string, dir: -1 | 1) {
    const units = buildUnits(expenses, (e: Expense) => e.purchase_group)
    const ui = units.findIndex(u => u.grouped && u.key === purchaseGroup); const uj = ui + dir
    if (ui < 0 || uj < 0 || uj >= units.length) return
    const t = units[ui]; units[ui] = units[uj]; units[uj] = t
    setExpenses(units.flatMap(u => u.items))
    if (editingExpenseIndex !== null) setEditingExpenseIndex(null)
  }
  function removePart(index: number) {
    const part = parts[index]
    if (part.id) setRemovedPartIds(prev => [...prev, part.id!])
    setParts(parts.filter((_, i) => i !== index))
    // Any EXPORTED expense item that produced this part flips to REMOVED so the user
    // can see it was exported then pulled from PARTS. Match by source_item (the original
    // expense name stamped at import) so the link survives renames; fall back to the
    // current description for legacy parts that predate source_item.
    const desc = (part.source_item || part.description || '').trim().toLowerCase()
    if (desc) {
      const matchIdx: number[] = []
      expenses.forEach((e, i) => {
        if ((e.export_status || 'FRESH') === 'EXPORTED' && (e.item || '').trim().toLowerCase() === desc) matchIdx.push(i)
      })
      if (matchIdx.length) markExportStatus(matchIdx, 'REMOVED')
    }
  }
  function startEditPart(index: number) { setEditingPartIndex(index); setEditingPart({ ...parts[index] }) }
  async function saveEditPart() {
    if (!editingPart.description || !editingPart.unit_price || !editingPart.quantity) { alert('Please fill in all item fields'); return }
    const part = parts[editingPartIndex!]
    // Re-capture base_cost from the edited price at the current margin so the item
    // stays attached to the live MARGIN re-pricer (entered price shows as typed at
    // the current margin, then scales when MARGIN changes). base = price / (1 + margin/100).
    const f = 1 + (parseFloat(importMargin) || 0) / 100
    const base = f !== 0 ? ((parseFloat(editingPart.unit_price) || 0) / f).toFixed(2) : editingPart.unit_price
    if (part.id) {
      // cancel_status vai junto (14/set/2026): marcar CANCELLED/REFUNDED grava SÓ o carimbo — o preço fica como está, riscado na tela.
      // Item espelho da travessia (mirror_src): o preço é o gravado na origem — o SAVE daqui grava SÓ o carimbo (revisão 14/set: antes
      // reescrevia descrição/preço e recalculava base_cost pela margem viva, e o motor acusava base_cost divergente).
      const { error } = part.mirror_src
        ? await supabase.from('invoice_items').update({ cancel_status: normCancelStatus(editingPart.cancel_status) }).eq('id', part.id)
        : await supabase.from('invoice_items').update({ description: editingPart.description, unit_price: parseFloat(editingPart.unit_price), quantity: parseFloat(editingPart.quantity), base_cost: parseFloat(base) || 0, cancel_status: normCancelStatus(editingPart.cancel_status), image_url: (editingPart.image_url || '').trim() || null, price_tbc: !!editingPart.price_tbc && !(parseFloat(editingPart.unit_price) > 0) }).eq('id', part.id)
      if (error) { alert(error.message); return }
    }
    const updated = [...parts]; updated[editingPartIndex!] = part.mirror_src ? { ...part, cancel_status: normCancelStatus(editingPart.cancel_status) } : { ...editingPart, id: part.id, base_cost: base }; setParts(updated)
    setEditingPartIndex(null); setEditingPart({ description: '', unit_price: '', quantity: '1' })
  }
  function cancelEditPart() { setEditingPartIndex(null); setEditingPart({ description: '', unit_price: '', quantity: '1' }) }
  // Toggle a part's PAID status (payment_date = today / cleared). Persists immediately for saved parts.
  async function togglePartPaid(index: number) {
    const p = parts[index]
    const next = isValidDate(p.payment_date || '') ? null : todayStr()
    if (p.id) {
      const { error } = await supabase.from('invoice_items').update({ payment_date: next }).eq('id', p.id)
      if (error) { alert(error.message); return }
    }
    setParts(prev => prev.map((x, i) => i === index ? { ...x, payment_date: next } : x))
  }

  function addService() {
    if (!newService.description) { alert('Please enter a description'); return }
    setServices([...services, newService]); setNewService({ description: '', price: '' })
  }
  function removeService(index: number) {
    const svc = services[index]
    if (svc.id) setRemovedServiceIds(prev => [...prev, svc.id!])
    setServices(services.filter((_, i) => i !== index))
  }
  // HOURS on the service = 2× the real hours of its duties — display only (lib/serviceHours, 26/11/2026)
  const svcHoursMap = servicesHours(services, duties)
  const svcHoursOf = (id?: string | null) => id ? svcHoursMap.get(id) ?? null : null
  function startEditService(index: number) { setEditingServiceIndex(index); setEditingService({ ...services[index], duty_ids: duties.filter(d => d.id && services[index].id && d.service_id === services[index].id).map(d => d.id) }) }
  // Toggle a service's PAID status (payment_date = today / cleared). Persists immediately for saved services.
  async function toggleServicePaid(index: number) {
    const s = services[index]
    const next = isValidDate(s.payment_date || '') ? null : todayStr()
    if (s.id) {
      const { error } = await supabase.from('invoice_services').update({ payment_date: next }).eq('id', s.id)
      if (error) { alert(error.message); return }
    }
    setServices(prev => prev.map((x, i) => i === index ? { ...x, payment_date: next } : x))
  }
  async function saveEditService() {
    if (!editingService.description) { alert('Please enter a description'); return }
    const svc = services[editingServiceIndex!]
    if (svc.id) {
      const { error } = await supabase.from('invoice_services').update({ description: editingService.description, price: parseFloat(editingService.price) || 0, third_party: !!editingService.third_party }).eq('id', svc.id)
      if (error) { alert(error.message); return }
      // the duties of this service (the link lives on the duty): checked → point here, unchecked → let go
      const pick = new Set(editingService.duty_ids || [])
      const on = duties.filter(d => d.id && pick.has(d.id) && d.service_id !== svc.id).map(d => d.id)
      const off = duties.filter(d => d.id && !pick.has(d.id) && d.service_id === svc.id).map(d => d.id)
      if (on.length) { const { error: e1 } = await supabase.from('invoice_duties').update({ service_id: svc.id }).in('id', on); if (e1) { alert(e1.message); return } }
      if (off.length) { const { error: e2 } = await supabase.from('invoice_duties').update({ service_id: null }).in('id', off); if (e2) { alert(e2.message); return } }
      setDuties(prev => prev.map(d => on.includes(d.id) ? { ...d, service_id: svc.id! } : off.includes(d.id) ? { ...d, service_id: null } : d))
    }
    const { duty_ids: _drop, ...plainSvc } = editingService
    const updated = [...services]; updated[editingServiceIndex!] = { ...plainSvc, id: svc.id }; setServices(updated)
    setEditingServiceIndex(null); setEditingService({ description: '', price: '' })
  }
  function cancelEditService() { setEditingServiceIndex(null); setEditingService({ description: '', price: '' }) }

  function addPayment() {
    if (!newPayment.amount) { alert('Please enter an amount'); return }
    setPayments(sortByDateAsc([...payments, newPayment], incomeOrderDate)); setNewPayment({ amount: '', amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: '', date_label: '', paid_at: '' })
  }
  // Add the outstanding PENDING BALANCE (grand total − listed income) as a new income —
  // undated and unpaid, since it has no scheduled date or payment yet.
  function addPendingBalanceIncome(amount: number) {
    if (amount <= 0.005) return
    // Keep FULL precision (not toFixed(2)) so the listed income exactly matches the grand
    // total — rounding to cents would leave the balance fractionally negative.
    const row: Payment = { amount: String(amount), amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: 'Pending balance', date_label: '', paid_at: '' }
    setPayments(sortByDateAsc([...payments, row], incomeOrderDate))
  }
  function removePayment(index: number) {
    const payment = payments[index]
    if (payment.installment_id) { alert('This income is a PAYMENT PLAN row — record, settle or refund it in the QUOTE · CLIENT LINK panel of the quote screen.'); return }
    if (payment.id) setRemovedPaymentIds(prev => [...prev, payment.id!])
    setPayments(payments.filter((_, i) => i !== index))
  }
  function startEditPayment(index: number) { if (payments[index]?.installment_id) { alert('This income is a PAYMENT PLAN row — record, settle or refund it in the QUOTE · CLIENT LINK panel of the quote screen.'); return } setEditingPaymentIndex(index); setEditingPayment({ ...payments[index] }); setIncomeUploads([]) }
  async function saveEditPayment() {
    if (!editingPayment.amount) { alert('Please enter an amount'); return }
    const payment = payments[editingPaymentIndex!]
    const urls = urlsDoRecibo(editingPayment.receipt_url)
    const kinds = kindsFor(urls, editingPayment.receipt_kinds)
    if (receiptTypeRequired(editingPayment.paid_to) && incomeUploads.some(u => urls.includes(u) && !kinds[u])) {
      alert('Choose the TYPE of each new receipt: BR entry = the PIX/TED that landed in Brazil (provisional until the remittance reaches Regions); Regions entry = the wire/Zelle that landed at Regions (on a 006.N, only this one crosses to the covered incomes).')
      return
    }
    // O comprovante só vai pro banco se mudou NESTA edição: o cron da remessa troca o BR_ENTRY pelo REGIONS_ENTRY sozinho,
    // e uma tela aberta antes da troca não pode desfazê-la regravando o valor velho.
    const receiptChanged = (editingPayment.receipt_url || '') !== (payment.receipt_url || '')
      || JSON.stringify(kinds) !== JSON.stringify(kindsFor(urlsDoRecibo(payment.receipt_url), payment.receipt_kinds))
    if (payment.id) {
      const { error } = await supabase.from('invoice_incomes').update({ amount: parseFloat(editingPayment.amount), payment_date: isValidDate(editingPayment.payment_date) ? editingPayment.payment_date : null, source: editingPayment.source || null, paid_to: editingPayment.paid_to || 'GZ28US', amount_brl: isBR(editingPayment.paid_to) ? (parseFloat(editingPayment.amount_brl || '') || null) : null, description: editingPayment.description || null, date_label: editingPayment.date_label || null, ...(receiptChanged ? { receipt_url: editingPayment.receipt_url || null, receipt_kinds: kindsToDb(kinds) } : {}) }).eq('id', payment.id)
      if (error) { alert(error.message); return }
    }
    const updated = [...payments]; updated[editingPaymentIndex!] = { ...editingPayment, receipt_kinds: kinds, id: payment.id }; setPayments(sortByDateAsc(updated, incomeOrderDate))
    setEditingPaymentIndex(null); setEditingPayment({ amount: '', amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: '', date_label: '', paid_at: '' }); setIncomeUploads([])
  }
  function cancelEditPayment() { setEditingPaymentIndex(null); setEditingPayment({ amount: '', amount_brl: '', payment_date: '', source: '', paid_to: 'GZ28US', receipt_url: '', description: '', date_label: '', paid_at: '' }); setIncomeUploads([]) }

  // Comprovantes da renda em edição. Tirar o arquivo tira a chave dele do receipt_kinds; o arquivo fica no storage.
  async function uploadReceiptsToEditingPayment(files: FileList) {
    setUploadingIncomeReceipt(true)
    const added: string[] = []
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()
      const path = `${ownerId}/incomes/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('expense-receipts').upload(path, file, { upsert: true })
      if (error) { alert(error.message); continue }
      const { data: urlData } = supabase.storage.from('expense-receipts').getPublicUrl(path)
      added.push(urlData.publicUrl)
    }
    setEditingPayment(prev => ({ ...prev, receipt_url: receiptUrlLike(prev.receipt_url, [...urlsDoRecibo(prev.receipt_url), ...added]) }))
    setIncomeUploads(prev => [...prev, ...added])
    setUploadingIncomeReceipt(false)
  }
  function removeReceiptFromEditingPayment(urlIndex: number) {
    setEditingPayment(prev => {
      const urls = urlsDoRecibo(prev.receipt_url).filter((_, i) => i !== urlIndex)
      return { ...prev, receipt_url: receiptUrlLike(prev.receipt_url, urls), receipt_kinds: kindsFor(urls, prev.receipt_kinds) }
    })
  }
  function setEditingPaymentKind(url: string, kind: ReceiptKind | '') {
    setEditingPayment(prev => {
      const k = { ...(prev.receipt_kinds || {}) }
      if (kind) k[url] = kind; else delete k[url]
      return { ...prev, receipt_kinds: k }
    })
  }

  // REMIND — send the client a friendly reminder about a DELAYED (overdue,
  // still-unpaid) income. Delivered by the client's PREFERRED method — never
  // forced onto WhatsApp (e.g. an SMS-only client won't get a WhatsApp):
  //   WhatsApp -> automatic via UltraMsg (country-aware `to`)
  //   SMS / E-Mail -> opens the local composer pre-filled
  //   Instagram / Facebook -> copies the text + opens the client's DM
  function buildReminder(payment: Payment) {
    const amountStr = formatUSD(parseFloat(payment.amount) || 0)
    const dueStr = payment.date_label ? payment.date_label : (isValidDate(payment.payment_date) ? formatDate(payment.payment_date) : '')
    const vehicle = projectName || projectCode || ''
    const invLbl = invoiceCode ? ` (Invoice ${invoiceCode})` : ''
    const lines = [
      '*Payment Reminder — GZ28US*',
      '',
      `Hi${clientName ? ` ${clientName}` : ''}, this is a friendly reminder about a pending payment${vehicle ? ` on your ${vehicle}` : ''}${invLbl}.`,
      '',
      `Amount due: *${amountStr}*`,
    ]
    if (dueStr) lines.push(`Due: ${dueStr}`)
    if (payment.description) lines.push(`Ref: ${payment.description}`)
    lines.push('', 'Please reach out if you have any questions. Thank you!')
    return lines.join('\n')
  }

  async function remindClient(payment: Payment, index: number) {
    const method = clientMethod || 'WhatsApp'
    const waBody = buildReminder(payment)
    const plain = waBody.replace(/[*_]/g, '')
    const flashDone = () => { setRemindedIndex(index); setTimeout(() => setRemindedIndex(v => (v === index ? null : v)), 4000) }

    if (method === 'SMS') {
      if (!clientPhone) { alert('This client is SMS-preferred but has no phone on file.\nAdd a number first (client EDIT).'); return }
      window.location.href = `sms:${clientPhone}?&body=${encodeURIComponent(plain)}`
      flashDone(); return
    }
    if (method === 'E-Mail') {
      if (!clientEmail) { alert('This client is E-Mail-preferred but has no email on file.\nAdd an email first (client EDIT).'); return }
      const subject = `Payment Reminder — ${projectName || projectCode || invoiceCode || 'GZ28US'}`
      window.location.href = `mailto:${clientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`
      flashDone(); return
    }
    if (method === 'Instagram') {
      try { await navigator.clipboard.writeText(plain) } catch {}
      const handle = (clientInstagram || '').replace(/^@/, '').trim()
      window.open(handle ? `https://instagram.com/${handle}` : 'https://www.instagram.com/direct/inbox/', '_blank')
      alert('Reminder copied. Open the client’s Instagram DM and paste to send.')
      flashDone(); return
    }
    if (method === 'Facebook') {
      try { await navigator.clipboard.writeText(plain) } catch {}
      const fb = (clientFacebook || '').trim()
      let url = 'https://www.facebook.com/messages/'
      if (fb) {
        if (/^https?:\/\//i.test(fb)) url = fb
        else if (fb.includes('facebook.com')) url = `https://${fb.replace(/^\/+/, '')}`
        else url = `https://www.facebook.com/${fb.replace(/^@/, '').trim()}`
      }
      window.open(url, '_blank')
      alert('Reminder copied. Open the client’s Facebook / Messenger and paste to send.')
      flashDone(); return
    }

    // WhatsApp (default) — automatic via UltraMsg.
    const to = toWaNumber(clientPhone, clientCountry)
    if (!to) { alert('This client has no phone / WhatsApp number on file.\nAdd a number first (client EDIT).'); return }
    setRemindingIndex(index)
    try {
      const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
        method: 'POST', headers: await sessionHeaders(),
        body: JSON.stringify({ to, body: waBody }),
      })
      const data = await res.json().catch(() => ({}))
      const r = data?.result
      const trulySent = !!r && (r.sent === 'true' || r.sent === true)
      if (!data.ok || !trulySent) {
        const detail = !data.ok
          ? (typeof data?.detail?.error === 'object' ? JSON.stringify(data.detail.error) : String(data?.detail?.error || data?.error || `HTTP ${res.status}`))
          : `UltraMsg accepted but did NOT send (sent=${r?.sent}). ${r?.message || ''} raw=${JSON.stringify(r)}`
        alert(`Reminder NOT delivered.\nTo: ${to}\n\n${detail}`); return
      }
      flashDone()
    } catch (err) {
      alert('Could not send the reminder:\n' + String(err))
    } finally {
      setRemindingIndex(null)
    }
  }

  // ESTA INVOICE CRUZA COM O BR? (14/set/2026) — só então o save chama o motor da travessia: a 006.N
  // (cliente 6, GZ28 V8 SpeedShop BR Ltda), a invoice que já tem 085.N no BR, ou qualquer despesa PAID
  // FROM GZ28BR / renda PAID TO GZ28BR na tela. O resto é o cron que varre.
  const cruzaComBR = () =>
    !!brInvoiceId || clientNumber === 6 ||
    expenses.some(e => isBR((e.paid_from || e.source || '').toUpperCase())) ||
    payments.some(p => isBR((p.paid_to || '').toUpperCase()))

  // PAID / UNPAID gravado direto no banco, sem SAVE: o motor roda SOLTO para esta invoice (renda PAID TO
  // GZ28BR que virou paga atravessa; o Pending balance da shopping invoice se refaz). Nunca segura a tela;
  // `depois` é a escrita que tem de terminar antes (o espelho do PAID na 006.N).
  const travessiaSolta = (depois?: Promise<unknown>) => {
    if (isQuote || !cruzaComBR()) return
    void Promise.resolve(depois)
      .then(() => sincronizarTravessia(invoiceId))
      .then(r => { const aviso = avisoDaTravessia(r); if (aviso) console.warn('[travessia]', aviso) })
      .catch(e => console.error('[travessia]', brMirrorFailureCause(e)))
  }

  async function togglePaid(index: number) {
    const p = payments[index]
    if (p.paid_at) {
      // Unmark — clear paid_at, no box.
      if (p.id) {
        const { error } = await supabase.from('invoice_incomes').update({ paid_at: null }).eq('id', p.id)
        if (error) { alert(error.message); return }
        // On a GZ28BR shopping invoice (US.006), the bill is owed again in BR — unless
        // what's still marked paid covers the grand total on its own.
        const paidAfter = payments.reduce((s, x, i) => s + ((i !== index && x.paid_at) ? (parseFloat(x.amount) || 0) : 0), 0)
        travessiaSolta(paidAfter < grandTotal - 0.005 ? mirrorUsInvoicePaidToBR(invoiceId, null) : undefined)
      }
      const updated = [...payments]
      updated[index] = { ...updated[index], paid_at: '' }
      setPayments(updated)
    } else {
      // Mark paid — ask for the paid date (PAID IN?), default today.
      setPaidInConfirm({ kind: 'income', index, date: todayStr() })
    }
  }

  // Expense PAID toggle: marking paid records the date in payment_date (the paid signal);
  // unmarking clears it — e como não pago é UNDATED, o espelho expense_date zera junto.
  async function toggleExpensePaid(index: number) {
    const e = expenses[index]
    if (isValidDate(e.payment_date)) {
      if (e.id) {
        const { error } = await supabase.from('invoice_expenses').update({ payment_date: null, expense_date: null }).eq('id', e.id)
        if (error) { alert(error.message); return }
        travessiaSolta()
      }
      const updated = [...expenses]; updated[index] = { ...updated[index], payment_date: '', expense_date: '' }; setExpenses(updated)
    } else {
      setPaidInConfirm({ kind: 'expense', index, date: todayStr() })
    }
  }

  async function confirmPaidIn() {
    if (!paidInConfirm) return
    const { kind, index, date } = paidInConfirm
    if (kind === 'expense') {
      const e = expenses[index]
      const payDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr()
      // O pagamento NASCE aqui: o PAID TO escondido vem junto (GZ28US, só se vazio —
      // hiddenPayers). Quem pagou NÃO: o PAID IN? não pergunta, e fabricar GZ28US seria
      // o app respondendo por ninguém; a linha sem PAID FROM segue no «Quem pagou esta conta?».
      // Linha ainda não salva nasce com o PAID TO no insert.
      const hidden = e.id ? hiddenPayers('invoice_expenses', { paid: isValidDate(e.payment_date), paid_to: e.paid_to }, true) : {}
      if (e.id) {
        const { error } = await supabase.from('invoice_expenses').update({ payment_date: payDate, expense_date: payDate, ...hidden }).eq('id', e.id)
        if (error) { alert(error.message); return }
        travessiaSolta()
      }
      const updated = [...expenses]; updated[index] = { ...updated[index], payment_date: payDate, expense_date: payDate, ...hidden }; setExpenses(updated)
      setPaidInConfirm(null)
      // An expense's report goes out when it's PAID (user rule 2026-07-23): the
      // moment it flips to paid, offer the WhatsApp report for it.
      if (!isQuote) {
        setReportsExitAfter(false)
        setExpenseReports([{
          supplier: e.supplier,
          date: payDate,
          receipt_url: e.receipt_urls[0] || '',
          items: [{ item: e.item, amount: e.amount, quantity: e.quantity || '1', tax: e.tax || '0', extra: e.extra || '0' }],
          report: true,
          rowIds: e.id ? [e.id] : [],
        }])
      }
      return
    }
    const p = payments[index]
    const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(date + 'T12:00:00Z').toISOString()
      : new Date().toISOString()
    if (p.id) {
      const { error } = await supabase.from('invoice_incomes').update({ paid_at: paidAt }).eq('id', p.id)
      if (error) { alert(error.message); return }
      // GZ28BR shopping invoice (US.006): its BR expense lines only go PAID once GZ28BR
      // has settled the WHOLE bill — a PARTIAL payment leaves them owed, since an expense
      // line is paid or not, it can't be half paid. No-op on any non-mirrored invoice.
      const paidAfter = payments.reduce((s, x, i) => s + ((i === index || x.paid_at) ? (parseFloat(x.amount) || 0) : 0), 0)
      const settled = paidAfter >= grandTotal - 0.005
      travessiaSolta(mirrorUsInvoicePaidToBR(invoiceId, settled ? (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr()) : null))
    }
    const updated = [...payments]
    updated[index] = { ...updated[index], paid_at: paidAt }
    setPayments(updated)
    setPaidInConfirm(null)
    // An income's report goes out when it's PAID too (user rule 2026-07-24, same
    // as the expense toggle above): every financial movement offers its report.
    if (!isQuote) {
      setReportsExitAfter(false)
      setIncomeReports([{
        amount: p.amount,
        source: p.source,
        date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr(),
        receipt_url: urlsDoRecibo(p.receipt_url)[0] || '',
        description: p.description || '',
        report: true,
        rowIds: p.id ? [p.id] : [],
      }])
    }
  }

  // DUTIES — persisted immediately (independent from SAVE CHANGES).
  const staffName = (id: string | null) => staffList.find(s => s.id === id)?.name || '—'
  // Priority: 0 (highest, above P1) → 4, then StandBy. Drives the row color and sort order.
  const DUTY_PRIORITY_RANK: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, 'STANDBY': 5 }
  const dutyPriorityBadge = (p: string) => (
    p === 'STANDBY' ? { label: 'STANDBY', cls: 'bg-gray-700 text-gray-300' }
    : p === '4' ? { label: 'P4', cls: 'bg-blue-900 text-blue-300' }
    : p === '3' ? { label: 'P3', cls: 'bg-yellow-900 text-yellow-300' }
    : p === '2' ? { label: 'P2', cls: 'bg-orange-900 text-orange-300' }
    : p === '0' ? { label: 'P0', cls: 'bg-red-600 text-white' }
    : { label: 'P1', cls: 'bg-red-900 text-red-300' })
  const dutyTextColor = (p: string) => (
    p === 'STANDBY' ? 'text-gray-400'
    : p === '4' ? 'text-blue-300'
    : p === '3' ? 'text-yellow-200'
    : p === '2' ? 'text-orange-300'
    : p === '0' ? 'text-red-200'
    : 'text-red-300')
  // Keep each member's duties together (rows from different members are never
  // mixed); within the member: TO DO first, DONE after, each block in
  // ALPHANUMERICAL order by description (Márcio, 31/jul/2026).
  const sortDuties = (list: { id: string; staff_id: string | null; description: string; done: boolean; priority: string; estimated_seconds: number | null; tuning_log?: TEntry[]; tuning_promised?: string | null }[], staff: { id: string; name: string }[]) => {
    const rank = new Map<string, number>(staff.map((s, i) => [s.id, i]))
    return [...list].sort((a, b) => {
      const sa = a.staff_id && rank.has(a.staff_id) ? (rank.get(a.staff_id) as number) : 999
      const sb = b.staff_id && rank.has(b.staff_id) ? (rank.get(b.staff_id) as number) : 999
      if (sa !== sb) return sa - sb
      if (a.done !== b.done) return a.done ? 1 : -1
      return (a.description || '').localeCompare(b.description || '', undefined, { numeric: true, sensitivity: 'base' })
    })
  }
  // Ordem visual das duties (Márcio, 01/ago/2026): o dropdown 01–15 vira o
  // prefixo "NN. " da descrição — a ordenação alfanumérica existente faz o resto.
  const dutyOrderOf = (desc: string) => { const m = /^(\d{1,2})[.)]\s/.exec(desc || ''); return m ? m[1].padStart(2, '0') : '' }
  const stripDutyOrder = (desc: string) => (desc || '').replace(/^\d{1,2}[.)]\s*/, '')
  const withDutyOrder = (order: string, desc: string) => order ? `${order}. ${stripDutyOrder(desc).trim()}` : desc.trim()

  async function addDuty() {
    const heraldo = isHeraldoDuty(newDuty.staff_id)
    if (!heraldo && !newDuty.description.trim()) { alert('Enter the duty description'); return }
    if (!newDuty.staff_id) { alert('Pick the STAFF member who will execute it'); return }
    const desc = withDutyOrder(newDuty.order, newDuty.description.trim() || HERALDO_DUTY_TEXT)
    const { data, error } = await supabase.from('invoice_duties').insert([{ invoice_id: invoiceId, staff_id: newDuty.staff_id, description: desc, done: false, priority: newDuty.priority, estimated_seconds: dutyEstSeconds(newDuty.est), tuning_log: heraldo && newDuty.tuning_log?.length ? newDuty.tuning_log : null }]).select().single()
    if (error || !data) { alert(error?.message || 'Error adding duty'); return }
    setDuties(sortDuties([...duties, { id: data.id, staff_id: data.staff_id, description: data.description, done: false, priority: String(data.priority || '1'), estimated_seconds: Number(data.estimated_seconds) > 0 ? Math.round(Number(data.estimated_seconds)) : null, tuning_log: logOf(data.tuning_log), tuning_promised: data.tuning_promised ?? null }], staffList))
    if (!dutySuggestions.includes(data.description)) setDutySuggestions([...dutySuggestions, data.description].sort((a, b) => a.localeCompare(b)))
    setNewDuty({ order: '', description: '', staff_id: '', priority: '1', est: '' })
  }
  async function toggleDutyDone(index: number) {
    const d = duties[index]
    const { error } = await supabase.from('invoice_duties').update({ done: !d.done }).eq('id', d.id)
    if (error) { alert(error.message); return }
    const a = [...duties]; a[index] = { ...d, done: !d.done }
    // duty do Heraldo: o banco põe/tira o «Done» da história do status — relê para a tela mostrar o mesmo
    if (isHeraldoDuty(d.staff_id, d.description)) { const { data } = await supabase.from('invoice_duties').select('tuning_log').eq('id', d.id).single(); a[index].tuning_log = logOf(data?.tuning_log) }
    setDuties(sortDuties(a, staffList))
  }
  // Duty do Heraldo: a história do status da calibração (lib/tuningStatus). Status Done = duty DONE (o gatilho do banco faz o mesmo).
  async function setTuningLog(id: string, log: TEntry[]) {
    const before = logOf(duties.find(x => x.id === id)?.tuning_log), done = statusOf(log)?.s === 'DONE'
    const { error } = await supabase.from('invoice_duties').update({ tuning_log: log.length ? log : null }).eq('id', id)
    if (error) { alert(error.message); return }
    setDuties(prev => prev.map(x => x.id === id ? { ...x, tuning_log: log, done: done || (statusOf(before)?.s === 'DONE' ? false : x.done) } : x))
  }
  // a previsão do 1º crank vem do Tuning Console (a mesma conta, um lugar só)
  const [crank, setCrank] = useState<Crank | null>(null)
  const hasTuning = duties.some(d => isHeraldoDuty(d.staff_id, d.description))
  useEffect(() => {
    if (!hasTuning) return
    let on = true
    void (async () => {
      const r = await fetch(`${BASE_PATH}/api/tuning`, { headers: await sessionHeaders(), cache: 'no-store' }).then(x => x.json()).catch(() => null)
      if (on && r?.ok) setCrank(r.cars.find((c: { rideId: string; crank: Crank }) => c.rideId === ownerId)?.crank ?? null)
    })()
    return () => { on = false }
  }, [hasTuning, ownerId])
  async function setTuningPromised(id: string, tuning_promised: string | null) {
    const { error } = await supabase.from('invoice_duties').update({ tuning_promised }).eq('id', id)
    if (error) { alert(error.message); return }
    setDuties(prev => prev.map(x => x.id === id ? { ...x, tuning_promised } : x))
  }
  function startEditDuty(index: number) {
    const desc = duties[index].description
    const order = dutyOrderOf(desc)
    setEditingDutyIndex(index)
    setEditingDuty({ order, description: order ? stripDutyOrder(desc) : desc, staff_id: duties[index].staff_id || '', priority: duties[index].priority || '1', est: dutyEstHours(duties[index].estimated_seconds) })
  }
  async function saveEditDuty() {
    if (editingDutyIndex === null) return
    if (!isHeraldoDuty(editingDuty.staff_id, editingDuty.description) && !editingDuty.description.trim()) { alert('Enter the duty description'); return }
    if (!editingDuty.staff_id) { alert('Pick the STAFF member who will execute it'); return }
    const d = duties[editingDutyIndex]
    const desc = withDutyOrder(editingDuty.order, editingDuty.description.trim() || HERALDO_DUTY_TEXT)
    const { error } = await supabase.from('invoice_duties').update({ description: desc, staff_id: editingDuty.staff_id, priority: editingDuty.priority, estimated_seconds: dutyEstSeconds(editingDuty.est) }).eq('id', d.id)
    if (error) { alert(error.message); return }
    const a = [...duties]; a[editingDutyIndex] = { ...d, description: desc, staff_id: editingDuty.staff_id, priority: editingDuty.priority, estimated_seconds: dutyEstSeconds(editingDuty.est) }; setDuties(sortDuties(a, staffList))
    setEditingDutyIndex(null)
  }
  async function removeDuty(index: number) {
    const d = duties[index]
    const { error } = await supabase.from('invoice_duties').delete().eq('id', d.id)
    if (error) { alert(error.message); return }
    setDuties(duties.filter((_, i) => i !== index))
  }

  function addNote() {
    if (!newNote.trim()) { alert('Please enter a note'); return }
    setNotes([...notes, { note: newNote.trim() }]); setNewNote('')
  }
  function removeNote(index: number) {
    const n = notes[index]
    if (n.id) setRemovedNoteIds(prev => [...prev, n.id!])
    setNotes(notes.filter((_, i) => i !== index))
  }
  function startEditNote(index: number) { setEditingNoteIndex(index); setEditingNote(notes[index].note) }
  async function saveEditNote() {
    if (!editingNote.trim()) { alert('Please enter a note'); return }
    const n = notes[editingNoteIndex!]
    if (n.id) {
      const { error } = await supabase.from('invoice_notes').update({ note: editingNote.trim() }).eq('id', n.id)
      if (error) { alert(error.message); return }
    }
    const updated = [...notes]; updated[editingNoteIndex!] = { ...n, note: editingNote.trim() }; setNotes(updated)
    setEditingNoteIndex(null); setEditingNote('')
  }
  function cancelEditNote() { setEditingNoteIndex(null); setEditingNote('') }

  // True when `name` matches a supplier in the DB (by name or one of its aliases). The
  // expense SUPPLIER field must resolve to a real supplier — free-typed names are rejected.
  function supplierKnown(name: string) {
    const n = (name || '').trim().toLowerCase()
    if (!n) return false
    return suppliers.some(s =>
      s.name.trim().toLowerCase() === n ||
      (s.aliases || '').split(/[,;]/).map(a => a.trim().toLowerCase()).filter(Boolean).includes(n)
    )
  }
  // Register a typed-in supplier into the bank (suppliers table) the first time it's
  // used, and add it to the local list so it shows in the type-ahead. Supplier is
  // optional — an empty value is left as-is. Mirrored into the BR suppliers table.
  async function ensureSupplier(name: string) {
    const n = (name || '').trim()
    // GUARDA DO FORNECEDOR (Márcio, 30/ago/2026): "os carros, mesmo aparecendo
    // como SUPPLIER nas expenses quando doaram algo, JAMAIS podem ser cadastrados
    // como supplier no banco. Nao permita que isso aconteca, sem poluir o banco."
    // O carro CONTINUA no campo supplier da linha da expense (é o doador); o que
    // não pode é virar linha na tabela suppliers.
    // A guarda conhece o carro pelo CÓDIGO sozinha; para reconhecê-lo pelo NOME
    // COMERCIAL ("Dodge Charger Presidiário", que vazou pro banco BR em
    // 21/jun/2026) ela precisa da lista de rides. Uma leitura por sessão, em
    // cache — e se falhar, a guarda do código continua de pé.
    await primeCarRegistry(supabase)
    if (!supplierNameForRegistry(n)) return
    if (!n || supplierKnown(n)) return
    await supabase.from('suppliers').upsert([{ name: n }], { onConflict: 'name' })
    void mirrorEnsureSupplier(n)
    setSuppliers(prev => [...prev, { name: n, discount: 0, discount_type: 'FIXED', aliases: '', email: '', seller: '', ordering_method: '' }])
  }
  async function addExpense() {
    if (!newExpense.item || !newExpense.amount) { alert('Please enter at least item and amount'); return }
    await ensureSupplier(newExpense.supplier)
    // Universal rule (01/ago/2026): enrolling an expense means it's PAID by default —
    // payment_date = expense_date (today when no date was set). The PAID/UNPAID
    // toggle on the row unmarks it. Quotes stay forecast-only, never auto-paid.
    const row = { ...newExpense }
    if (!isQuote) {
      if (!isValidDate(row.payment_date)) row.payment_date = todayStr()
      row.expense_date = row.payment_date // espelho: a única data é a do pagamento
      row.item_discount = normalizeItemDiscount(row.supplier, row.item_discount)
    }
    setExpenses([...expenses, row]); setNewExpense({ supplier: '', item: '', amount: '', tax: '0', extra: '0', quantity: '1', expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: '0', source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US', order_number: '', ...FRESH_DELIVERY })
  }
  function removeExpense(index: number) {
    const exp = expenses[index]
    if (exp.id) setRemovedExpenseIds(prev => [...prev, exp.id!])
    setExpenses(expenses.filter((_, i) => i !== index))
  }
  function startEditExpense(index: number) { setEditingExpenseIndex(index); setEditingExpense({ ...expenses[index] }); setOpenReceiptsIndex(null) }
  async function saveEditExpense() {
    if (!editingExpense.item || !editingExpense.amount) { alert('Please enter at least item and amount'); return }
    const exp = expenses[editingExpenseIndex!]
    // A typed-in supplier (when changed) is registered into the bank rather than rejected.
    if ((editingExpense.supplier || '').trim() !== (exp?.supplier || '').trim()) {
      await ensureSupplier(editingExpense.supplier)
    }
    // Linha já salva: o PAID TO escondido só nasce se ESTA edição dá o pagamento a ela e
    // ele estiver vazio (hiddenPayers) — nunca por cima do que está gravado.
    const hidden = exp.id ? hiddenPayers('invoice_expenses', { paid: isValidDate(exp.payment_date), paid_to: exp.paid_to }, isValidDate(editingExpense.payment_date)) : {}
    if (exp.id) {
      const { error } = await supabase.from('invoice_expenses').update({
        // Espelho: a única data é a do pagamento; o formulário edita payment_date.
        expense_date: isValidDate(editingExpense.payment_date) ? editingExpense.payment_date : null,
        supplier: editingExpense.supplier || null,
        item: editingExpense.item, price: parseFloat(editingExpense.amount),
        tax: parseFloat(editingExpense.tax) || 0,
        extra: parseFloat(editingExpense.extra) || 0,
        quantity: parseFloat(editingExpense.quantity) || 1,
        item_discount: parseFloat(normalizeItemDiscount(editingExpense.supplier, editingExpense.item_discount)) || 0,
        payment_date: isValidDate(editingExpense.payment_date) ? editingExpense.payment_date : null,
        receipt_url: editingExpense.receipt_urls.length > 0 ? JSON.stringify(editingExpense.receipt_urls) : null,
        payment_method: editingExpense.payment_method || 'CASH',
        paid_from: editingExpense.paid_from || null,
        // PAID TO escondido (12/set/2026): só grava — GZ28US — quando esta edição registra o
        // pagamento de uma linha que estava sem e o campo está vazio; fora isso a chave nem vai
        // e o banco fica com o que tem. O `|| 'GZ28US'` de antes preenchia a linha velha a cada
        // salvamento, e com o campo fora da tela seria o app respondendo por ninguém.
        ...hidden,
        // PAID FOR sócio = paid_to; tirou o sócio = volta a ser da empresa (GZ28US).
        ...(editingExpense.paid_for ? { paid_to: editingExpense.paid_for } : isPartnerCode(editingExpense.paid_to) ? { paid_to: HOUSE_PAYER } : {}),
        // ORDER NUMBER sagrado: a edição da linha persiste o pedido também.
        order_number: (editingExpense.order_number || '').trim() || null,
        // PICKED UP / TRACKING / CARRIER: colunas desta linha. Linha não paga
        // continua sem badge — quem corta é a derivação lendo payment_date, não
        // um NULL escrito aqui (30/ago/2026).
        picked_up: !!editingExpense.picked_up,
        // CANCELAMENTO: grava SÓ o cancel_status — marcar CANCELLED/REFUNDED
        // não mexe em payment_date nem em nada (limpar o pagamento é o botão
        // PAID/UNPAID, decisão humana à parte).
        cancel_status: normCancelStatus(editingExpense.cancel_status),
        tracking_number: (editingExpense.tracking_number || '').trim() || null,
        carrier: (editingExpense.carrier || '').trim() || null,
        // A NATUREZA VOLTA COMO VEIO (ida e volta). Nunca um null fixo: editar o
        // preço de uma linha já classificada apagaria a classificação — é a mesma
        // classe de erro do delivered_at (30/ago/2026, 151 linhas erradas no US).
        // Só entra no payload QUANDO EXISTE: a coluna nasce na
        // MIGRATION_item_nature.sql, e um null explícito antes dela derrubaria o
        // save inteiro (PostgREST responde 400 para coluna inexistente).
        ...(editingExpense.nature ? { nature: editingExpense.nature } : {}),
        // Legacy write-through: `source` stays the who-paid marker = PAID FROM.
        // Sem resposta = NULL nos dois (caso Drácula) — fabricar aqui gravava
        // GZ28US como se fosse fato.
        source: editingExpense.paid_from || editingExpense.source || null,
      }).eq('id', exp.id)
      if (error) { alert(error.message); return }
    }
    const updated = [...expenses]; updated[editingExpenseIndex!] = { ...editingExpense, expense_date: isValidDate(editingExpense.payment_date) ? editingExpense.payment_date : '', source: editingExpense.paid_from || editingExpense.source || '', ...hidden, id: exp.id }; setExpenses(updated)
    setEditingExpenseIndex(null); setEditingExpense({ supplier: '', item: '', amount: '', tax: '0', extra: '0', quantity: '1', expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: '0', source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US', order_number: '', ...FRESH_DELIVERY })
  }
  function cancelEditExpense() { setEditingExpenseIndex(null); setEditingExpense({ supplier: '', item: '', amount: '', tax: '0', extra: '0', quantity: '1', expense_date: '', payment_date: '', receipt_urls: [], export_status: 'FRESH', item_discount: '0', source: DEFAULT_SOURCE, payment_method: 'CASH', paid_from: DEFAULT_SOURCE, paid_to: 'GZ28US', order_number: '', ...FRESH_DELIVERY }) }

  // Before a quote converts to an invoice, archive its full content exactly as
  // currently stored (invoice row + line items, payments, notes) into
  // quote_backups so the original quote is never lost. Reads from the DB, so the
  // snapshot is the pristine pre-conversion quote — this save's edits (including
  // the HIRING DATE that triggers the conversion) haven't been written yet.
  async function backupQuoteBeforeConversion() {
    const [invRes, partsRes, servicesRes, paymentsRes, notesRes, expensesRes] = await Promise.all([
      supabase.from('invoices').select('*').eq('id', invoiceId).single(),
      supabase.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
      supabase.from('invoice_services').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
      supabase.from('invoice_incomes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
      supabase.from('invoice_notes').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
      supabase.from('invoice_expenses').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: true }),
    ])
    const snapshot = {
      invoice: invRes.data || null,
      parts: partsRes.data || [],
      services: servicesRes.data || [],
      payments: paymentsRes.data || [],
      notes: notesRes.data || [],
      expenses: expensesRes.data || [],
    }
    const { error } = await supabase.from('quote_backups').insert([{
      invoice_id: invoiceId,
      invoice_code: invoiceCode,
      snapshot,
    }])
    if (error) alert('Note: the quote backup could not be saved (' + error.message + '). The invoice was still saved.')
  }

  // On quote -> invoice approval, migrate the still-quote ride & client to PROJECT:
  // flip their is_quote, assign FRESH project numbers, and re-code every invoice on
  // the ride to the new ride code. Entities already on the project side are untouched.
  async function migrateQuoteToProject() {
    if (isClient) {
      const { data: c } = await supabase.from('clients').select('client_number, is_quote').eq('id', ownerId).single()
      if (c?.is_quote) {
        const { data: mx } = await supabase.from('clients').select('client_number').eq('is_quote', false).order('client_number', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
        const newNum = (mx?.client_number ?? 0) + 1
        const oldPad = pad3(c.client_number ?? 0)
        const newPad = pad3(newNum)
        await supabase.from('clients').update({ client_number: newNum, is_quote: false }).eq('id', ownerId)
        // re-code this client's shopping invoices ("<oldnum>.<n>" -> "<newnum>.<n>")
        const { data: cinvs } = await supabase.from('invoices').select('id, invoice_code').eq('client_id', ownerId).is('ride_id', null)
        for (const inv of (cinvs || [])) {
          if (inv.invoice_code?.startsWith(oldPad + '.')) {
            await supabase.from('invoices').update({ invoice_code: newPad + inv.invoice_code.slice(oldPad.length) }).eq('id', inv.id)
          }
        }
      }
      return
    }
    const { data: ride } = await supabase.from('rides').select('id, project_code, project_name, is_quote, client_id').eq('id', ownerId).single()
    if (!ride?.is_quote) return
    const { data: pr } = await supabase.from('rides').select('project_code').eq('is_quote', false).not('project_code', 'is', null)
    // Lowest UNUSED number (not max+1), so a deliberately high / pinned code
    // (e.g. a themed US.170) doesn't drag converted quotes up behind it.
    // SÉRIES (27/set/2026, lib/rideCodes): US, SC e WV dividem a escala — PO, US.QT e SHP não.
    const newRideCode = nextFreeCode((pr || []).map((r: any) => r.project_code), CODE_PREFIX as 'US')
    const oldRideCode = ride.project_code || ''
    await supabase.from('rides').update({ project_code: newRideCode, is_quote: false }).eq('id', ride.id)
    // Dropbox folder sync: the freshly converted PROJECT gets its physical folder.
    try {
      await fetch(`${BASE_PATH}/api/ride-folder`, {
        method: 'POST',
        headers: await sessionHeaders(),
        body: JSON.stringify({ action: 'create', zone: 'US', code: newRideCode, name: ride.project_name || '' }),
      })
    } catch { /* non-blocking */ }
    // Cascade: re-code every invoice on this ride from the old ride code to the new one.
    const { data: invs } = await supabase.from('invoices').select('id, invoice_code, service').eq('ride_id', ride.id)
    for (const inv of (invs || [])) {
      if (oldRideCode && inv.invoice_code?.startsWith(oldRideCode + '.')) {
        const novoCod = newRideCode + inv.invoice_code.slice(oldRideCode.length)
        await supabase.from('invoices').update({ invoice_code: novoCod }).eq('id', inv.id)
        // A pasta da invoice carrega o código do carro no nome: renumerou o ride,
        // renomeia a pasta de CADA invoice dele. O código velho é quem a encontra.
        await syncInvoiceFolder(ride.id, novoCod, inv.service, inv.invoice_code)
        // O código também está no NOME de cada recibo — a rota renomeia por
        // conteúdo e apaga a versão com o nome velho.
        syncInvoiceReceipts(inv.id)
      }
    }
    // Migrate the ride's client too, if it was still a quote client.
    if (ride.client_id) {
      const { data: c } = await supabase.from('clients').select('is_quote').eq('id', ride.client_id).single()
      if (c?.is_quote) {
        const { data: mx } = await supabase.from('clients').select('client_number').eq('is_quote', false).order('client_number', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
        await supabase.from('clients').update({ client_number: (mx?.client_number ?? 0) + 1, is_quote: false }).eq('id', ride.client_id)
      }
    }
  }

  // The two SAVE buttons. `exit` decides where the save flow ends; the guard stops a
  // second click from re-running an in-flight save (easy to do now that SAVE keeps the
  // page open) and re-inserting every unsaved row.
  async function handleSave(exit: boolean) {
    if (savingInvoice) return
    exitAfterSaveRef.current = exit
    setSavingInvoice(true)
    try { await saveInvoice() } finally { setSavingInvoice(false) }
  }

  // End of the save flow: leave the editor, or stay and refresh state from the DB.
  async function leaveOrStay() {
    // Salvou: os recibos das expenses vão para a pasta da invoice com o nome de
    // agora. Roda solto — sair da tela não pode esperar por Dropbox.
    syncInvoiceReceipts(invoiceId)
    if (exitAfterSaveRef.current) { router.push(fromDoc ? `${basePath}/${invoiceId}` : basePath); return }
    await loadData(true)
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 2500)
  }

  async function saveInvoice() {
    if (flTaxOverride && !flTaxOverrideReason.trim()) { alert('FL SALES TAX exception needs a reason (why this invoice is charged / exempt against the law).'); return }
    // A CLOSED invoice can NEVER carry a pending balance. If one appeared after it was
    // closed (e.g. an income was removed), it can't stay CLOSED — drop it to ONLINE on
    // save. (The status button blocks the same transition; this also guards save.)
    let effectiveLive = liveStatus
    if (!isQuote && effectiveLive === 'CLOSED' && (!noPendingBalance || !allIncomesDated)) {
      effectiveLive = 'REALTIME'
      setLiveStatus('REALTIME')
      alert(!noPendingBalance
        ? 'There is a PENDING BALANCE, so this invoice cannot stay CLOSED.\nStatus set to ONLINE — settle the balance to close it.'
        : 'Every income must have a date to stay CLOSED.\nStatus set to ONLINE — date the incomes to close it.')
    }
    // Quote -> invoice transition: a quote with a valid HIRING DATE becomes an
    // invoice (one-way; an invoice never reverts to a quote). For a ride the
    // HIRING DATE is hiringDate; for a client shopping quote it's clientHiringDate
    // (its REQUEST DATE never converts it).
    const conversionDate = isClient ? clientHiringDate : hiringDate
    const nextIsQuote = isQuote && (portalLive || !isValidDate(conversionDate))   // portal live: only the deposit hires
    if (isQuote && portalLive && isValidDate(conversionDate)) alert('The quote portal is live: HIRING DATE no longer converts a quote.\nRecord the deposit on the quote screen (RECORD DEPOSIT) — that creates the project.')
    // A quote may carry CLOSED in quote-land ("quote done"); the newborn INVOICE must
    // come up ONLINE — it can never be born CLOSED (CLOSED requires zero balance).
    if (isQuote && !nextIsQuote && effectiveLive === 'CLOSED') {
      effectiveLive = 'REALTIME'
      setLiveStatus('REALTIME')
    }
    const effectiveFeedOnline = !nextIsQuote && (effectiveLive === 'REALTIME' || effectiveLive === 'CLOSED')
    // On that transition, archive the quote, then migrate its quote ride/client to project.
    if (isQuote && !nextIsQuote) { await backupQuoteBeforeConversion(); await migrateQuoteToProject() }
    const { error } = await supabase.from('invoices').update({
      hiring_date: isValidDate(hiringDate) ? hiringDate : null,
      client_hiring_date: isValidDate(clientHiringDate) ? clientHiringDate : null,
      entry_date: isValidDate(entryDate) ? entryDate : null,
      conclusion_date: isValidDate(conclusionDate) ? conclusionDate : null,
      delivery_date: isValidDate(deliveryDate) ? deliveryDate : null,
      expected_conclusion_date: isValidDate(expectedConclusionDate) ? expectedConclusionDate : null,
      mileage: mileage ? parseFloat(mileage.replace(/,/g, '')) : null,
      service: service || null,
      feed_status: effectiveFeedOnline ? 'REAL_TIME' : 'INCOMPLETE',
      live_status: effectiveLive,
      fl_tax_override: flTaxOverride || null,
      fl_tax_override_reason: flTaxOverride ? flTaxOverrideReason.trim() : null,
      global_discount: globalDiscount ? parseFloat(globalDiscount) : null,
      target_grand_total: targetGrandTotal ? parseFloat(targetGrandTotal.replace(/,/g, '')) : null,
      import_margin: parseFloat(importMargin) || 0,
      fl_tax_expense_date: isValidDate(flTaxExpenseDate) ? flTaxExpenseDate : null,
      is_quote: nextIsQuote,
      updated_at: new Date().toISOString(),
    }).eq('id', invoiceId)
    if (error) { alert(error.message); return }
    setIsQuote(nextIsQuote)
    // A QUOTE VIROU INVOICE (18/10/2026): pack GZ28 Shop LOCKED validado cria a performance do carro — BoneStock, o build do pack
    // e a Build Sheet dele (lib/packPerformance.server.ts). Idempotente; pack não validado ou carro que já tem o build = nada.
    if (isQuote && !nextIsQuote) await semearPerformance(invoiceId)

    // Persist parts in their current order: insert new ones with their position,
    // and for existing ones write position (always) plus refreshed margin-managed
    // unit_price/base_cost (which may have shifted with the live IMPORT MARGIN).
    // Build new-part inserts and existing-part updates, then run one bulk insert + the
    // updates concurrently — instead of a sequential network round-trip per row.
    const partInserts: any[] = []
    const partUpdates: any[] = []
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      if (!p.id) {
        partInserts.push({
          invoice_id: invoiceId,
          description: p.description,
          unit_price: parseFloat(p.unit_price) || 0,
          quantity: parseFloat(p.quantity) || 0,
          base_cost: (p.base_cost != null && p.base_cost !== '') ? parseFloat(p.base_cost) : null,
          payment_date: isValidDate(p.payment_date || '') ? p.payment_date : null,
          position: i,
          kit_group: p.kit_group || null,
          kit_name: p.kit_name || null,
          source_item: p.source_item || null,
          cancel_status: normCancelStatus(p.cancel_status),
          image_url: (p.image_url || '').trim() || null,
          price_tbc: !!p.price_tbc && !(parseFloat(p.unit_price) > 0),
        })
      } else {
        const upd: any = { position: i, payment_date: isValidDate(p.payment_date || '') ? p.payment_date : null }
        // Item espelho da travessia: o save só mexe na posição e na data — o valor é da origem.
        if (p.base_cost != null && p.base_cost !== '' && !p.mirror_src) {
          upd.unit_price = parseFloat(p.unit_price) || 0
          upd.base_cost = parseFloat(p.base_cost) || 0
        }
        partUpdates.push(supabase.from('invoice_items').update(upd).eq('id', p.id))
      }
    }
    if (partInserts.length > 0) {
      const { error: e } = await supabase.from('invoice_items').insert(partInserts)
      if (e) { alert(e.message); return }
    }
    if (partUpdates.length > 0) {
      const bad = (await Promise.all(partUpdates)).find((r: any) => r.error)
      if (bad?.error) { alert(bad.error.message); return }
    }
    const newServices = services.filter(s => !s.id)
    if (newServices.length > 0) {
      const { error: e } = await supabase.from('invoice_services').insert(newServices.map(s => ({ invoice_id: invoiceId, description: s.description, price: parseFloat(s.price) || 0, payment_date: isValidDate(s.payment_date || '') ? s.payment_date : null, third_party: !!s.third_party })))
      if (e) { alert(e.message); return }
    }
    // Persist the auto-calculated Full Project Labor on an existing row (the
    // CALCULATE button that used to write inline is gone).
    const laborSvc = services.find(s => s.id && s.description === FULL_PROJECT_LABOR)
    if (laborSvc && !portalLock) {   // QUOTE PORTAL M3: frozen in the sent revision — never re-saved from here
      const { error: e } = await supabase.from('invoice_services').update({ price: parseFloat(laborSvc.price) || 0 }).eq('id', laborSvc.id)
      if (e) { alert(e.message); return }
    }
    const newPayments = payments.filter(p => !p.id)
    if (newPayments.length > 0) {
      // .select('id') devolve as linhas na ordem do insert — os ids alimentam o
      // mute da report-net no diálogo de reports (o NÃO do usuário vale no cron).
      const { data: insPay, error: e } = await supabase.from('invoice_incomes').insert(newPayments.map(p => ({
        invoice_id: invoiceId,
        amount: parseFloat(p.amount),
        payment_date: isValidDate(p.payment_date) ? p.payment_date : null,
        source: p.source || null,
        // RENDA NÃO TEM PAID FROM (Márcio, 26/ago/2026): "it's always paid by the
        // client". Quem paga uma invoice é o cliente, sempre — o campo só criava
        // ruído (uma linha chegou a ficar com "MARTEZ TOMMIE" ali). O que importa
        // é PAID TO: em qual das duas casas o dinheiro caiu.
        paid_to: p.paid_to || 'GZ28US',
        amount_brl: isBR(p.paid_to) ? (parseFloat(p.amount_brl || '') || null) : null,
        receipt_url: p.receipt_url || null,
        receipt_kinds: kindsToDb(kindsFor(urlsDoRecibo(p.receipt_url), p.receipt_kinds)),
        description: p.description || null,
        date_label: p.date_label || null,
        paid_at: p.paid_at || null,
      }))).select('id')
      if (e) { alert(e.message); return }
      ;(insPay || []).forEach((row: any, i: number) => { if (newPayments[i]) newPayments[i].id = row.id })
    }
    const newNotes = notes.filter(n => !n.id)
    if (newNotes.length > 0) {
      const { error: e } = await supabase.from('invoice_notes').insert(newNotes.map(n => ({ invoice_id: invoiceId, note: n.note })))
      if (e) { alert(e.message); return }
    }
    const newExpenses = expenses.filter(e => !e.id)
    if (newExpenses.length > 0) {
      const { data: insExp, error: e } = await supabase.from('invoice_expenses').insert(newExpenses.map(ex => ({
        // Espelho garantido na persistência: expense_date = payment_date, sempre.
        invoice_id: invoiceId, expense_date: isValidDate(ex.payment_date) ? ex.payment_date : null,
        supplier: ex.supplier || null, item: ex.item,
        part_number: ex.part_number || null,
        price: parseFloat(ex.amount),
        tax: parseFloat(ex.tax) || 0,
        extra: parseFloat(ex.extra) || 0,
        quantity: parseFloat(ex.quantity) || 1,
        item_discount: parseFloat(ex.item_discount || '0') || 0,
        payment_date: isValidDate(ex.payment_date) ? ex.payment_date : null,
        receipt_url: ex.receipt_urls.length > 0 ? JSON.stringify(ex.receipt_urls) : null,
        purchase_group: ex.purchase_group || null,
        stock_source_type: ex.stock_source_type || null,
        stock_donor: ex.stock_donor || null,
        export_status: ex.export_status || 'FRESH',
        kit_name: ex.kit_name || null,
        payment_method: ex.payment_method || 'CASH',
        // Caso Drácula: salvar a invoice NÃO responde "quem pagou" por ninguém —
        // linha sem resposta continua NULL no banco.
        paid_from: ex.paid_from || null,
        // Linha NOVA: PAID TO nasce GZ28US, sempre, escondido (Márcio, 11/set: «deixe SEMPRE
        // como GZ28US, pra todas, só não mostre na tela»).
        paid_to: ex.paid_for || HOUSE_PAYER,   // PAID FOR sócio = paid_to
        // Legacy write-through: `source` stays the who-paid marker = PAID FROM.
        source: ex.paid_from || ex.source || null,
        // ORDER NUMBER é SAGRADO (29/ago/2026): toda linha nova persiste o
        // pedido — venha do scan (grupo inteiro), do form manual ou do stock.
        order_number: (ex.order_number || '').trim() || null,
        // O RASTREIO mora na linha. Sem pagamento e peça DOADA vinda do estoque
        // continuam sem badge — a derivação corta pelos dois (payment_date e
        // stock_source_type). Aqui só se grava o fato do balcão.
        picked_up: !!ex.picked_up,
        // CANCELAMENTO (30/ago/2026): fato próprio da linha — viaja no insert
        // como qualquer coluna, sem tocar em mais nada.
        cancel_status: normCancelStatus(ex.cancel_status),
        tracking_number: (ex.tracking_number || '').trim() || null,
        carrier: (ex.carrier || '').trim() || null,
        // A NATUREZA VOLTA COMO VEIO (ida e volta). Nunca um null fixo: editar o
        // preço de uma linha já classificada apagaria a classificação — é a mesma
        // classe de erro do delivered_at (30/ago/2026, 151 linhas erradas no US).
        // Só entra no payload QUANDO EXISTE: a coluna nasce na
        // MIGRATION_item_nature.sql, e um null explícito antes dela derrubaria o
        // save inteiro (PostgREST responde 400 para coluna inexistente).
        ...(ex.nature ? { nature: ex.nature } : {}),
        position: expenses.indexOf(ex),
      }))).select('id')
      if (e) { alert(e.message); return }
      ;(insExp || []).forEach((row: any, i: number) => { if (newExpenses[i]) newExpenses[i].id = row.id })
    }

    // Persist export_status changes (IMPORT -> EXPORTED, part removal -> REMOVED,
    // RESET -> FRESH) for already-saved expense rows. These are intentionally NOT
    // written until SAVE CHANGES, so importing without saving leaves no trace.
    const existingExpenses = expenses.filter(e => e.id)
    if (existingExpenses.length > 0) {
      await Promise.all(existingExpenses.map(ex =>
        supabase.from('invoice_expenses').update({ export_status: ex.export_status || 'FRESH', position: expenses.indexOf(ex) }).eq('id', ex.id)
      ))
    }

    // PARTS TO STOCK: these are always DONATED. The donor is the current
    // owner (ride or, if this section ever opens up to clients, the client).
    // Delete-then-reinsert is fine because partsToStock is the full intended
    // state of the "from this invoice" stock rows.
    const rideName = projectCode + (projectName ? ` — ${projectName}` : '')
    const donorLabel = ownerLabel()
    void rideName
    await supabase.from('inventory').delete().eq('category', 'STOCK').eq('source_type', 'DONATED').eq('order_number', invoiceCode)
    if (partsToStock.length > 0) {
      const { error: e } = await supabase.from('inventory').insert(partsToStock.map(p => ({
        description: p.description,
        category: 'STOCK',
        quantity: parseFloat(p.quantity) || 1,
        unit_price: parseFloat(p.unit_price) || 0,
        purchase_date: isValidDate(p.date) ? p.date : null,
        // UM CAMPO POR INFO (lei 22/ago/2026): quem entregou a peça é o `supplier` (aqui, o
        // carro doador) e o documento que a trouxe é o `order_number` (esta invoice).
        // NOTES não leva info de app — fica livre pro usuário.
        supplier: donorLabel,
        order_number: invoiceCode,
        source_type: 'DONATED',
      })))
      if (e) { alert(e.message); return }
    }

    // Commit staged REMOVEs now (not at click time) so CANCEL leaves them intact.
    // Batch each table's removals into one .in() delete, all run concurrently.
    // Linha da travessia US ⇄ BR não sai calada (14/set/2026 — ver linhasDaTravessia): pergunta antes,
    // e se a conferência no banco falhar, as remoções daquela tabela ficam para o próximo save.
    let partIdsToDelete = removedPartIds, paymentIdsToDelete = removedPaymentIds, expenseIdsToDelete = removedExpenseIds
    {
      const [lp, li, le] = await Promise.all([
        linhasDaTravessia('invoice_items', removedPartIds),
        linhasDaTravessia('invoice_incomes', removedPaymentIds),
        linhasDaTravessia('invoice_expenses', removedExpenseIds),
      ])
      const falhas = [lp, li, le].map(x => x.falha).filter(Boolean)
      // Falhou a conferência: aquela tabela não apaga, e a fila de remoção sai limpa como sempre — o reload traz as linhas de
      // volta à tela e quem removeu remove de novo. Manter a fila apagaria no save seguinte sem nada na tela dizendo (revisão 14/set).
      if (lp.falha) partIdsToDelete = []
      if (li.falha) paymentIdsToDelete = []
      if (le.falha) expenseIdsToDelete = []
      if (falhas.length) alert('Não deu para conferir se as linhas removidas são da travessia US ⇄ BR — elas NÃO foram apagadas (remova de novo e salve):\n' + falhas.join('\n'))
      const ligadas = new Set([...lp.ids, ...li.ids, ...le.ids])
      if (ligadas.size && !confirm(`${ligadas.size} linha(s) que você removeu são da TRAVESSIA US ⇄ BR — espelho de uma linha do app do BR, ou o Pending balance que o motor da travessia mantém.\n\nApagar aqui NÃO apaga a origem: enquanto a linha de origem existir no BR, o motor grava o espelho de novo.\n\nOK = apagar mesmo assim · Cancelar = manter essas linhas`)) {
        partIdsToDelete = partIdsToDelete.filter(id => !ligadas.has(id))
        paymentIdsToDelete = paymentIdsToDelete.filter(id => !ligadas.has(id))
        expenseIdsToDelete = expenseIdsToDelete.filter(id => !ligadas.has(id))
      }
    }
    await Promise.all([
      partIdsToDelete.length ? supabase.from('invoice_items').delete().in('id', partIdsToDelete) : null,
      removedServiceIds.length ? supabase.from('invoice_services').delete().in('id', removedServiceIds) : null,
      paymentIdsToDelete.length ? supabase.from('invoice_incomes').delete().in('id', paymentIdsToDelete) : null,
      removedNoteIds.length ? supabase.from('invoice_notes').delete().in('id', removedNoteIds) : null,
      expenseIdsToDelete.length ? supabase.from('invoice_expenses').delete().in('id', expenseIdsToDelete) : null,
    ].filter(Boolean))
    setRemovedPartIds([]); setRemovedServiceIds([]); setRemovedPaymentIds([]); setRemovedNoteIds([]); setRemovedExpenseIds([])

    // A TRAVESSIA US ⇄ BR (lei 25/ago/2026, sagrada desde 13/set; motor desde 14/set/2026): despesa
    // PAID FROM GZ28BR e renda PAID TO GZ28BR viram a SHOPPING INVOICE do cliente BR.085 no app
    // brasileiro — e a 006.N aberta aqui é o espelho do que o GZ28US pagou pelo BR. Quem escreve é o
    // MOTOR (lib/crossing.server.ts), só para a chave desta invoice: grava o que falta, carimba câmbio
    // uma vez, refaz o Pending balance, e nunca apaga nem recria linha espelhada. O ponteiro
    // br_invoice_id também é dele — a tela não grava mais (o reload do leaveOrStay traz o novo).
    if (!nextIsQuote && cruzaComBR()) {
      try {
        const aviso = avisoDaTravessia(await sincronizarTravessia(invoiceId))
        if (aviso) alert('A invoice do GZ28US foi salva.\n\n' + aviso)
      } catch (err) {
        alert('A invoice do GZ28US foi salva, mas a TRAVESSIA para o BR (shopping invoice do cliente BR.085) NÃO rodou.\n\nCausa — ' + brMirrorFailureCause(err) + '\n\nSalvar de novo tenta outra vez; o cron da travessia também tenta de hora em hora.')
      }
    }

    // Quotes/invoices never write back to the Packs DB — edits stay local to this
    // doc; the pack template is never affected. Go straight to the post-save flow.
    await finishSave(newPayments, newExpenses, nextIsQuote)
  }

  async function finishSave(newPayments: Payment[], newExpenses: Expense[], stillQuote: boolean) {
    // Quotes don't generate WhatsApp income/expense reports — just save & return.
    if (stillQuote) { await leaveOrStay(); return }
    const pendingIncomes: IncomeReport[] = newPayments
      .filter(p => !!p.paid_at)
      .map(p => ({
        amount: p.amount,
        source: p.source,
        date: p.payment_date,
        receipt_url: urlsDoRecibo(p.receipt_url)[0] || '',
        description: p.description || '',
        report: true,
        rowIds: p.id ? [p.id] : [],
      }))

    const groupMap = new Map<string, ExpenseReport>()
    const pendingExpenses: ExpenseReport[] = []
    // Only PAID expenses are reportable — an unpaid line (no payment_date) is a
    // forecast, not news; its report goes out when it's marked PAID.
    newExpenses.filter(ex => isValidDate(ex.payment_date)).forEach(ex => {
      const item: ExpenseReportItem = { item: ex.item, amount: ex.amount, quantity: ex.quantity || '1', tax: ex.tax || '0', extra: ex.extra || '0' }
      if (ex.purchase_group) {
        const existing = groupMap.get(ex.purchase_group)
        if (existing) {
          existing.items.push(item)
          if (ex.id) existing.rowIds!.push(ex.id)
        } else {
          const rep: ExpenseReport = {
            supplier: ex.supplier,
            date: ex.payment_date,
            receipt_url: ex.receipt_urls[0] || '',
            items: [item],
            report: true,
            rowIds: ex.id ? [ex.id] : [],
          }
          groupMap.set(ex.purchase_group, rep)
          pendingExpenses.push(rep)
        }
      } else {
        pendingExpenses.push({
          supplier: ex.supplier,
          date: ex.payment_date,
          receipt_url: ex.receipt_urls[0] || '',
          items: [item],
          report: true,
          rowIds: ex.id ? [ex.id] : [],
        })
      }
    })

    if (pendingIncomes.length > 0) {
      if (pendingExpenses.length > 0) setExpenseReports(pendingExpenses)
      setIncomeReports(pendingIncomes)
      return
    }
    if (pendingExpenses.length > 0) {
      setExpenseReports(pendingExpenses)
      return
    }

    await leaveOrStay()
  }

  // EXPECTED CONCLUSION without CONCLUSION DATE = the PROMISED TO date — carried on
  // every report and update, always.
  function promisedLine(): string {
    return isValidDate(expectedConclusionDate) && !isValidDate(conclusionDate) ? `🗓 PROMISED TO: ${formatDate(expectedConclusionDate)}` : ''
  }
  function buildIncomeCaption(inc: IncomeReport) {
    const dateStr = isValidDate(inc.date) ? formatDate(inc.date) : '—'
    const amountStr = formatUSD(parseFloat(inc.amount) || 0)
    const ownerLbl = isClient ? clientName : projectName
    const lines: string[] = [
      '*INCOME*',
      `${invoiceCode}${ownerLbl ? ` — ${ownerLbl}` : ''}`,
      `${dateStr} — *${amountStr}*`,
      ...(promisedLine() ? [promisedLine()] : []),
    ]
    if (inc.description && inc.description.trim()) lines.push(inc.description.trim())

    if (feedOnline) {
      const due = balance < 0 ? -balance : 0
      lines.push('')
      lines.push(`DUE: ${formatUSD(due)}`)
      lines.push(`*Cash FLOW: ${formatUSD(currentProfit)} / ${currentProfitPct.toFixed(1)}%*`)
      lines.push(`FINAL MarkUp: ${formatUSD(finalProfit)} / ${finalProfitPct.toFixed(1)}%`)
    }
    return lines.join('\n') + '\n\nSent by GZ28 Control App'
  }

  function buildExpenseCaption(exp: ExpenseReport) {
    // No per-item list — the items live on the attached receipt PDF. The caption is
    // just the summary: header + total + what the client owes + profit.
    const dateStr = isValidDate(exp.date) ? formatDate(exp.date) : '—'
    const total = exp.items.reduce((s, i) => s + (parseFloat(i.amount) || 0) * (parseFloat(i.quantity) || 1) + (parseFloat(i.tax) || 0) + (parseFloat(i.extra) || 0), 0)
    const amountStr = formatUSD(total)
    const ownerLbl = isClient ? clientName : projectName
    const lines: string[] = [
      '*EXPENSE*',
      `${invoiceCode}${ownerLbl ? ` — ${ownerLbl}` : ''}`,
      `${dateStr} — *${amountStr}*`,
      ...(promisedLine() ? [promisedLine()] : []),
    ]
    if (exp.supplier && exp.supplier.trim()) lines.push(exp.supplier.trim())
    if (!isClient && feedOnline) {
      const due = balance < 0 ? -balance : 0
      lines.push('', `DUE by Client: ${formatUSD(due)}`, `*Cash FLOW: ${formatUSD(currentProfit)} / ${currentProfitPct.toFixed(1)}%*`, `FINAL MarkUp: ${formatUSD(finalProfit)} / ${finalProfitPct.toFixed(1)}%`)
    }
    return lines.join('\n') + '\n\nSent by GZ28 Control App'
  }

  // Fechou o diálogo (enviando ou recusando) = TODAS as linhas listadas foram
  // tratadas pela UI — a rede de segurança (expenseReportNet) não pode reenviar
  // nem "corrigir" um NÃO do usuário.
  // REPORTED NA LINHA (16/set/2026, lib/reportMark.ts): a tela RESERVA as linhas antes de mandar (reported_at).
  // Balão cujas linhas já tinham data NÃO sai — a rede de 5 minutos pode ter mandado enquanto o diálogo estava
  // aberto, e o app não reporta o que já reportou. Balão sem linha salva (sem id) segue saindo como antes.
  async function reservarDoDialogo<R extends { report: boolean; rowIds?: string[] }>(kind: 'ie' | 'ip', reports: R[] | null) {
    const todas = reports || []
    const reservadas = await reservarReport(kind, todas.flatMap(r => r.rowIds || []))
    const pode = (r: R) => !(r.rowIds || []).length || (r.rowIds || []).some(id => reservadas.has(id))
    return { chosen: todas.filter(r => r.report && pode(r)), jaSairam: todas.filter(r => r.report && !pode(r)).length }
  }

  async function sendIncomeReports() {
    setSendingReports(true)
    const { chosen, jaSairam } = await reservarDoDialogo('ip', incomeReports)
    let failures = 0
    const errors: string[] = []
    for (const inc of chosen) {
      const caption = buildIncomeCaption(inc)
      const payload: any = { body: caption }
      if (inc.receipt_url) { payload.documentUrl = inc.receipt_url; payload.filename = `income-${invoiceCode}.${inc.receipt_url.split('.').pop()?.split('?')[0] || 'pdf'}` }
      try {
        const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
          method: 'POST',
          headers: await sessionHeaders(),
          body: JSON.stringify(payload),
        })
        const data = await res.json()
        if (!data.ok) {
          failures++
          const detailErr = data?.detail?.error
          errors.push(typeof detailErr === 'object' ? JSON.stringify(detailErr) : String(detailErr || data?.error || data?.raw || `HTTP ${res.status}`))
        }
      } catch (err) {
        failures++
        errors.push(String(err))
      }
    }
    setSendingReports(false)
    if (failures > 0) alert(`${failures} income report(s) failed to send. The income was still saved.\n\nReason: ${errors.join(' | ')}`)
    if (jaSairam > 0) alert(`${jaSairam} income report(s) were already REPORTED — not sent again.`)
    setIncomeReports(null)
    // Leave the editor only on the post-save flow; a PAID-toggle report keeps
    // the user editing (mirrors sendExpenseReports).
    if (!expenseReports) {
      if (reportsExitAfter) void leaveOrStay()
      else setReportsExitAfter(true)
    }
  }

  async function sendExpenseReports() {
    setSendingReports(true)
    const { chosen, jaSairam } = await reservarDoDialogo('ie', expenseReports)
    let failures = 0
    const errors: string[] = []
    for (const exp of chosen) {
      const caption = buildExpenseCaption(exp)
      const payload: any = { body: caption }
      if (exp.receipt_url) { payload.documentUrl = exp.receipt_url; payload.filename = `expense-${invoiceCode}.${exp.receipt_url.split('.').pop()?.split('?')[0] || 'pdf'}` }
      try {
        const res = await fetch(`${BASE_PATH}/api/whatsapp`, {
          method: 'POST',
          headers: await sessionHeaders(),
          body: JSON.stringify(payload),
        })
        const data = await res.json()
        if (!data.ok) {
          failures++
          const detailErr = data?.detail?.error
          errors.push(typeof detailErr === 'object' ? JSON.stringify(detailErr) : String(detailErr || data?.error || data?.raw || `HTTP ${res.status}`))
        }
      } catch (err) {
        failures++
        errors.push(String(err))
      }
    }
    setSendingReports(false)
    if (failures > 0) alert(`${failures} expense report(s) failed to send. The expense was still saved.\n\nReason: ${errors.join(' | ')}`)
    if (jaSairam > 0) alert(`${jaSairam} expense report(s) were already REPORTED — not sent again.`)
    setExpenseReports(null)
    // Leave the editor only on the post-save flow; a PAID-toggle report keeps
    // the user editing.
    if (reportsExitAfter) void leaveOrStay()
    else setReportsExitAfter(true)
  }

  const expenseRows: { type: 'single' | 'group'; index?: number; groupId?: string; groupExpenses?: { index: number; expense: Expense }[]; expense?: Expense }[] = []
  const seenGroups = new Set<string>()
  expenses.forEach((exp, index) => {
    if (exp.purchase_group) {
      if (!seenGroups.has(exp.purchase_group)) {
        seenGroups.add(exp.purchase_group)
        const groupExpenses = expenses.map((e, i) => ({ index: i, expense: e })).filter(({ expense: e }) => e.purchase_group === exp.purchase_group)
        expenseRows.push({ type: 'group', groupId: exp.purchase_group, groupExpenses })
      }
    } else {
      expenseRows.push({ type: 'single', index, expense: exp })
    }
  })
  // PAGOS PRIMEIRO (ordem do usuário, 18/ago/2026): o que já saiu do caixa abre a lista;
  // o que ainda deve, fecha. Grupo segue a MAIORIA dos itens (compra é um pagamento só —
  // um item divergente é exceção de estorno, não muda a classe do grupo). O sort é estável:
  // a ordem manual (▲▼) continua valendo dentro de cada classe.
  const rowIsPaid = (row: (typeof expenseRows)[number]): boolean => {
    if (row.type === 'single') return isValidDate(row.expense?.payment_date || '')
    const items = row.groupExpenses || []
    if (items.length === 0) return false
    const paid = items.filter(({ expense: e }) => isValidDate(e.payment_date)).length
    return paid * 2 >= items.length
  }
  expenseRows.sort((a, b) => (rowIsPaid(a) ? 0 : 1) - (rowIsPaid(b) ? 0 : 1))

  const inputClass = 'w-full bg-gray-900 border border-gray-700 rounded-2xl px-5 py-4 text-xl'
  const smallInputClass = 'bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg'
  const selectClass = 'bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg'

  if (loading) return (
    <main className="min-h-screen bg-black text-white p-8"><Header /><p className="text-2xl text-gray-400">Loading...</p></main>
  )

  // $0 line: INCLUDED in a package, COURTESY only outside one (lib/packageRule, same rule as the paper — Márcio 10/11)
  const ZERO = isPackageInvoice({ service }, parts, services) ? 'INCLUDED' : 'COURTESY'
  const ZERO_SVC = laborIncluded(services) ? 'INCLUDED' : ZERO   // priced whole-labor line → $0 services are INCLUDED (Márcio 13/12)
  return (
    <main className="min-h-screen bg-black text-white p-8 pb-32">
      <Header />
      {portalLock && (
        <div className="mb-4 rounded-xl border border-red-700 bg-red-950/60 p-3 text-sm text-red-100">
          <b>SENT rev {portalLock.seq} — prices locked (C-16).</b> Add lines freely; to change a price, discount or FL tax tap NEW REVISION in{' '}
          <a href={`${BASE_PATH}${basePath}/${invoiceId}`} className="underline font-semibold">quote screen →</a>
          {(portalLock.approved || portalLock.open) && <div className="mt-1">Approved online — the deposit converts this quote: leave HIRING DATE empty and use RECORD DEPOSIT on the quote screen.</div>}
        </div>
      )}

      {showStockModal && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold">FROM STOCK</h2>
              <button onClick={() => setShowStockModal(false)} className="text-gray-400 hover:text-white text-2xl font-bold">✕</button>
            </div>
            {/* Busca por PALAVRAS em qualquer ordem (partMatches, a mesma da Parts DB):
                varre a peça, quem entregou (fornecedor ou carro doador) e o documento. */}
            {stockItems.length > 0 && (
              <input
                type="text"
                autoFocus
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Search stock — part, donor car or supplier…"
                className="bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-base w-full mb-3 shrink-0"
              />
            )}
            {stockItems.length === 0 ? (
              <p className="text-gray-400 text-lg">No stock items available.</p>
            ) : (
              <div className="overflow-y-auto space-y-3 flex-1">
                {(() => {
                  const list = groupStock(stockItems.filter(item => partMatches(stockSearch, item.description, item.supplier, item.order_number)))
                  if (list.length === 0) return <p className="text-gray-400 text-lg">No matches.</p>
                  return list.map(item => (
                  <div key={item.key} className="bg-gray-800 border border-gray-700 rounded-2xl p-4 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-bold truncate" title={item.description}>{item.description}</p>
                      {item.source_type === 'DONATED' && item.supplier && <p className="text-sm text-orange-400">DONATED by {item.supplier}</p>}
                      {item.supplier && item.source_type !== 'DONATED' && <p className="text-sm text-gray-400">{item.supplier}</p>}
                      <p className="text-sm text-gray-400">
                        Available: {item.quantity} — {item.source_type === 'DONATED' ? `MSRP ${formatUSD(item.unit_price)} · our cost $0` : `${formatUSD(item.unit_price)} each`}
                        {item.lots.length > 1 ? ` · ${item.lots.length} lotes` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input type="text" inputMode="decimal" placeholder="Qty" value={stockQtyInput[item.key] || ''} onChange={(e) => setStockQtyInput(prev => ({ ...prev, [item.key]: e.target.value }))} className="bg-gray-700 border border-gray-600 rounded-xl px-3 py-2 text-base w-20 text-center" />
                      <button onClick={() => applyStockItem(item)} className="bg-green-700 hover:bg-green-600 px-4 py-2 rounded-xl font-bold text-sm">USE</button>
                    </div>
                  </div>
                  ))
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {scannedPayments && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">REVIEW INCOME</h2>
              <button onClick={() => setScannedPayments(null)} className="text-gray-400 hover:text-white text-2xl font-bold">✕</button>
            </div>
            <div className="overflow-y-auto flex-1 space-y-3">
              {scannedPayments.map((p, i) => (
                <div key={i} className="border border-gray-700 rounded-2xl p-3 space-y-2">
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="block mb-1 text-sm text-gray-400">AMOUNT</label>
                      <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                        <input type="text" inputMode="decimal" value={p.amount} onChange={(e) => { if (isNumeric(e.target.value)) { const a = [...scannedPayments]; a[i] = { ...a[i], amount: e.target.value }; setScannedPayments(a) } }} className={`${smallInputClass} w-full pl-8`} placeholder="0.00" />
                      </div>
                    </div>
                    <button onClick={() => setScannedPayments(scannedPayments.filter((_, j) => j !== i))} className="text-red-400 hover:text-red-300 font-bold text-lg px-2 self-end pb-3">✕</button>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="block mb-1 text-sm text-gray-400">PAYMENT METHOD</label>
                      <select value={p.source} onChange={(e) => { const a = [...scannedPayments]; a[i] = { ...a[i], source: e.target.value }; setScannedPayments(a) }} className={`${selectClass} w-full`}>
                        {['', ...methodsFor(p.paid_to)].map(s => <option key={s} value={s}>{s}</option>)}
                        {p.source && !methodsFor(p.paid_to).includes(p.source) && <option value={p.source}>{p.source}</option>}
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="block mb-1 text-sm text-gray-400">PAID TO</label>
                      <select value={p.paid_to || 'GZ28US'} onChange={(e) => { const a = [...scannedPayments]; a[i] = { ...a[i], paid_to: e.target.value }; setScannedPayments(a) }} className={`${selectClass} w-full`}>
                        {PAID_TO_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                        {p.paid_to && !(PAID_TO_OPTIONS as readonly string[]).includes(p.paid_to) && <option value={p.paid_to}>{p.paid_to}</option>}
                      </select>
                    </div>
                  </div>
                  {isBR(p.paid_to) && (
                    <div className="flex gap-3 items-end">
                      <div className="flex-1">
                        <label className="block mb-1 text-sm text-gray-400">AMOUNT (R$)</label>
                        <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">R$</span>
                          <input type="text" inputMode="decimal" placeholder="0.00" value={p.amount_brl || ''} onChange={(e) => { if (isNumeric(e.target.value)) { const a = [...scannedPayments]; a[i] = { ...a[i], amount_brl: e.target.value }; setScannedPayments(a) } }} className={`${smallInputClass} w-full pl-12`} />
                        </div>
                      </div>
                      <p className="text-sm text-gray-400 pb-3 whitespace-nowrap">{brlRate(p.amount, p.amount_brl || '')}</p>
                    </div>
                  )}
                  {p.receipt_url && (
                    <div>
                      <label className={`block mb-1 text-sm ${receiptTypeRequired(p.paid_to) && !p.receipt_kind ? 'text-amber-300 font-bold' : 'text-gray-400'}`}>RECEIPT TYPE{receiptTypeRequired(p.paid_to) ? ` — required ${isShoppingInvoice ? 'on a 006.N' : 'for ' + p.paid_to}` : ''}</label>
                      <select value={p.receipt_kind || ''} onChange={(e) => { const a = [...scannedPayments]; a[i] = { ...a[i], receipt_kind: e.target.value as ReceiptKind | '' }; setScannedPayments(a) }} className={`${selectClass} w-full ${receiptTypeRequired(p.paid_to) && !p.receipt_kind ? 'border-amber-500' : ''}`}>
                        <option value="">{receiptTypeRequired(p.paid_to) ? 'TYPE?' : '— no type —'}</option>
                        {RECEIPT_KINDS.map(k => <option key={k} value={k}>{RECEIPT_KIND_LABEL[k]}</option>)}
                      </select>
                    </div>
                  )}
                  <DatePicker label="DATE" value={p.date} onChange={(v) => { const a = [...scannedPayments]; a[i] = { ...a[i], date: v }; setScannedPayments(a) }} />
                  <div>
                    <label className="block mb-1 text-sm text-gray-400">DESCRIPTION</label>
                    <input type="text" value={p.description} onChange={(e) => { const a = [...scannedPayments]; a[i] = { ...a[i], description: e.target.value }; setScannedPayments(a) }} className={`${smallInputClass} w-full`} placeholder="Optional note" />
                  </div>
                </div>
              ))}
              <button onClick={() => setScannedPayments([...scannedPayments, { amount: '', source: '', paid_to: 'GZ28US', date: '', receipt_url: '', description: '' }])} className="text-gray-400 hover:text-white text-sm font-bold">+ ADD INCOME</button>
            </div>
            <div className="flex gap-3 pt-2 border-t border-gray-700">
              <div className="flex-1 text-right text-gray-400 font-bold self-center">
                TOTAL: {formatUSD(scannedPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0))}
              </div>
              <button onClick={confirmScannedPayments} className="bg-green-700 hover:bg-green-600 px-6 py-3 rounded-2xl font-bold text-lg">CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      {incomeReports && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">REPORT ON WHATSAPP?</h2>
            </div>
            <p className="text-gray-400 text-base">Choose which new incomes to report to the WhatsApp group.</p>
            <div className="overflow-y-auto flex-1 space-y-3">
              {incomeReports.map((inc, i) => (
                <div key={i} className="border border-gray-700 rounded-2xl p-4 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-bold">INCOME — {formatUSD(parseFloat(inc.amount) || 0)}</p>
                    <p className="text-sm text-gray-400">{inc.source ? `${inc.source} — ` : ''}{isValidDate(inc.date) ? formatDate(inc.date) : 'No date'}</p>
                    {inc.description && <p className="text-sm text-gray-400 truncate" title={inc.description}>{inc.description}</p>}
                    <p className="text-sm text-gray-500">{inc.receipt_url ? '📎 Document attached' : 'No document (text only)'}</p>
                  </div>
                  <button
                    onClick={() => { const a = [...incomeReports]; a[i] = { ...a[i], report: !a[i].report }; setIncomeReports(a) }}
                    className={`px-5 py-3 rounded-2xl font-bold text-base whitespace-nowrap ${inc.report ? 'bg-green-700 hover:bg-green-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
                  >
                    {inc.report ? 'REPORT: YES' : 'REPORT: NO'}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-3 pt-2 border-t border-gray-700">
              <div className="flex-1 text-gray-400 font-bold self-center">
                {incomeReports.filter(r => r.report).length} of {incomeReports.length} will be reported
              </div>
              <button onClick={sendIncomeReports} disabled={sendingReports} className={`px-6 py-3 rounded-2xl font-bold text-lg ${sendingReports ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-700 hover:bg-green-600'}`}>
                {sendingReports ? 'SENDING...' : (expenseReports ? 'NEXT' : 'DONE')}
              </button>
            </div>
          </div>
        </div>
      )}

      {!incomeReports && expenseReports && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">REPORT ON WHATSAPP?</h2>
            </div>
            <p className="text-gray-400 text-base">Choose which new expenses to report to the WhatsApp group. Grouped purchases (scanned receipts) are reported as a single message listing all items.</p>
            <div className="overflow-y-auto flex-1 space-y-3">
              {expenseReports.map((exp, i) => {
                const total = exp.items.reduce((s, it) => s + (parseFloat(it.amount) || 0) * (parseFloat(it.quantity) || 1) + (parseFloat(it.tax) || 0) + (parseFloat(it.extra) || 0), 0)
                const isGroup = exp.items.length > 1
                const titleText = isGroup
                  ? `${exp.supplier || 'Purchase'} — ${exp.items.length} items`
                  : `${exp.items[0].item}${exp.supplier ? ` — ${exp.supplier}` : ''}`
                return (
                  <div key={i} className="border border-gray-700 rounded-2xl p-4 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-bold">EXPENSE — {formatUSD(total)}</p>
                      <p className="text-sm text-gray-400 truncate" title={titleText}>{titleText}</p>
                      <p className="text-sm text-gray-400">{isValidDate(exp.date) ? formatDate(exp.date) : 'No date'}</p>
                      <p className="text-sm text-gray-500">{exp.receipt_url ? '📎 Receipt attached' : 'No receipt (text only)'}</p>
                    </div>
                    <button
                      onClick={() => { const a = [...expenseReports]; a[i] = { ...a[i], report: !a[i].report }; setExpenseReports(a) }}
                      className={`px-5 py-3 rounded-2xl font-bold text-base whitespace-nowrap ${exp.report ? 'bg-green-700 hover:bg-green-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
                    >
                      {exp.report ? 'REPORT: YES' : 'REPORT: NO'}
                    </button>
                  </div>
                )
              })}
            </div>
            <div className="flex gap-3 pt-2 border-t border-gray-700">
              <div className="flex-1 text-gray-400 font-bold self-center">
                {expenseReports.filter(r => r.report).length} of {expenseReports.length} will be reported
              </div>
              <button onClick={sendExpenseReports} disabled={sendingReports} className={`px-6 py-3 rounded-2xl font-bold text-lg ${sendingReports ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-700 hover:bg-green-600'}`}>
                {sendingReports ? 'SENDING...' : 'DONE'}
              </button>
            </div>
          </div>
        </div>
      )}

      {scannedPurchase && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">REVIEW PURCHASE</h2>
              <button onClick={() => setScannedPurchase(null)} className="text-gray-400 hover:text-white text-2xl font-bold">✕</button>
            </div>
            <div className="flex gap-4">
              <div className="flex-1">
                <label className="block mb-1 text-sm text-gray-400">SUPPLIER</label>
                <input type="text" value={scannedPurchase.supplier} onChange={(e) => setScannedPurchase({ ...scannedPurchase, supplier: e.target.value })} className={inputClass} />
                {supplierIsVariable(scannedPurchase.supplier)
                  ? <p className="text-sm font-bold text-yellow-300 mt-1">★ Wholesale account — item discounts come from the invoice, per item</p>
                  : supplierDiscount(scannedPurchase.supplier) != null && <p className="text-sm font-bold text-yellow-300 mt-1">★ Wholesale account — every item stamped {supplierDiscount(scannedPurchase.supplier)}%</p>}
              </div>
              <div className="flex-1">
                <DatePicker label="DATE" value={scannedPurchase.date} onChange={(v) => setScannedPurchase({ ...scannedPurchase, date: v })} />
              </div>
            </div>
            <div>
              <label className="block mb-1 text-sm text-gray-400">PAID BY</label>
              {/* O único pagador do pedido escaneado: vira paid_from (e o SOURCE legado) de toda linha. */}
              <PaidFromSelect value={scannedPurchase.source || DEFAULT_SOURCE} onChange={(v) => setScannedPurchase({ ...scannedPurchase, source: v })} className={inputClass} />
            </div>
            <div className="overflow-y-auto flex-1 space-y-2">
              {scannedPurchase.items.some(it => it.cost_derived) && (
                // ── DESCONTO EM BLOCO (09/set/2026) ────────────────────────
                // A EXPENSE continua certa: o total da nota e verdade. O que
                // nao e verdade e o preco POR PECA, que teve de ser rateado —
                // e loja nao da desconto uniforme (HHP #384734: 8/16/6/10%,
                // erro de +33,33 e -30,92 em duas linhas, ZERO no total).
                // Por isso a linha ambar nao leva custo para o Parts DB.
                <div className="rounded-lg border border-amber-500 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <b>DESCONTO EM BLOCO — custo rateado.</b> A nota deu o desconto numa linha só; o preço por item foi <u>calculado</u> para fechar o total.
                  A despesa está certa, mas as linhas em âmbar <b>não gravam OUR COST no Parts DB</b>. Corrija o preço de cada uma para que valha.
                </div>
              )}
              {scannedPurchase.items.map((item, i) => (
                <div key={i} className="border border-gray-700 rounded-2xl p-2 space-y-2">
                  <div className="flex gap-2 items-center">
                    <input type="text" value={item.description} onChange={(e) => { const items = [...scannedPurchase.items]; items[i] = { ...items[i], description: e.target.value }; setScannedPurchase({ ...scannedPurchase, items }) }} className={`${smallInputClass} flex-1 min-w-0`} placeholder="Description" />
                    <button onClick={() => setScannedPurchase({ ...scannedPurchase, items: scannedPurchase.items.filter((_, j) => j !== i) })} className="text-red-400 hover:text-red-300 font-bold text-lg px-2 shrink-0">✕</button>
                  </div>
                  <div className="flex gap-2 items-center flex-wrap">
                    <div className="w-16">
                      <input type="text" inputMode="decimal" value={item.quantity} onChange={(e) => { const items = [...scannedPurchase.items]; items[i] = { ...items[i], quantity: e.target.value }; setScannedPurchase({ ...scannedPurchase, items }) }} className={`${smallInputClass} w-full text-center`} placeholder="Qty" />
                    </div>
                    <div className="relative w-28">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                      <input type="text" value={item.amount} onChange={(e) => { const items = [...scannedPurchase.items]; items[i] = { ...items[i], amount: e.target.value, cost_derived: false }; setScannedPurchase({ ...scannedPurchase, items }) }} className={`${smallInputClass} w-full pl-8 ${item.cost_derived ? 'border-amber-500 text-amber-300' : ''}`} placeholder="0.00" title={item.cost_derived ? 'Rateado — custo calculado, não impresso. Não entra no Parts DB até você corrigir.' : undefined} />
                    </div>
                    <div className="relative w-28">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">Tax $</span>
                      <input type="text" inputMode="decimal" value={item.tax} onChange={(e) => { if (isNumeric(e.target.value)) { const items = [...scannedPurchase.items]; items[i] = { ...items[i], tax: e.target.value }; setScannedPurchase({ ...scannedPurchase, items }) } }} className={`${smallInputClass} w-full pl-12`} placeholder="0.00" />
                    </div>
                    <div className="relative w-32">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">Extra $</span>
                      <input type="text" inputMode="decimal" value={item.extra} onChange={(e) => { if (isNumeric(e.target.value)) { const items = [...scannedPurchase.items]; items[i] = { ...items[i], extra: e.target.value }; setScannedPurchase({ ...scannedPurchase, items }) } }} className={`${smallInputClass} w-full pl-14`} placeholder="0.00" />
                    </div>
                    {supplierHasWholesale(scannedPurchase.supplier) && (
                      <div className="relative w-24">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-yellow-300 text-sm">Disc</span>
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                        <input type="text" inputMode="decimal" value={item.item_discount} onChange={(e) => { if (isNumeric(e.target.value)) { const items = [...scannedPurchase.items]; items[i] = { ...items[i], item_discount: e.target.value }; setScannedPurchase({ ...scannedPurchase, items }) } }} className={`${smallInputClass} w-full pl-11 pr-6`} placeholder="0" />
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <button onClick={() => setScannedPurchase({ ...scannedPurchase, items: [...scannedPurchase.items, { description: '', amount: '', quantity: '1', tax: '0', extra: '0', item_discount: '0' }] })} className="text-gray-400 hover:text-white text-sm font-bold">+ ADD ITEM</button>
            </div>
            <div className="flex gap-3 pt-2 border-t border-gray-700">
              <div className="flex-1 text-right text-gray-400 font-bold self-center">
                TOTAL: {formatUSD(scannedPurchase.items.reduce((s, i) => s + (parseFloat(i.amount) || 0) * (parseFloat(i.quantity) || 1) + (parseFloat(i.tax) || 0) + (parseFloat(i.extra) || 0), 0))}
              </div>
              <button onClick={confirmScannedPurchase} className="bg-green-700 hover:bg-green-600 px-6 py-3 rounded-2xl font-bold text-lg">CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      {editingPurchaseGroupId && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-lg flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">EDIT PURCHASE</h2>
              <button onClick={() => setEditingPurchaseGroupId(null)} className="text-gray-400 hover:text-white text-2xl font-bold">✕</button>
            </div>
            <div>
              <label className="block mb-1 text-sm text-gray-400">SUPPLIER</label>
              <input type="text" list="edit-purchase-suppliers" placeholder="Supplier — type to search" value={editingPurchaseSupplier} onChange={(e) => setEditingPurchaseSupplier(e.target.value)} className={inputClass} />
              <datalist id="edit-purchase-suppliers">{suppliers.map(s => <option key={s.name} value={s.name} />)}</datalist>
            </div>
            <div>
              {/* ORDER NUMBER é da COMPRA: editado aqui, propaga pra todas as linhas do grupo. */}
              <label className="block mb-1 text-sm text-gray-400">ORDER NUMBER</label>
              <input type="text" value={editingPurchaseOrderNumber} onChange={(e) => setEditingPurchaseOrderNumber(e.target.value)} placeholder="e.g. 2000149-80525197" className={inputClass} />
            </div>
            <div>
              <label className="block mb-1 text-sm text-gray-400">PAID BY</label>
              <PaidFromSelect value={editingPurchaseSource} onChange={setEditingPurchaseSource} className={inputClass} />
            </div>
            <DatePicker label="PAID DATE" value={editingPurchaseDate} onChange={setEditingPurchaseDate} />
            <button onClick={confirmEditPurchase} className="bg-green-700 hover:bg-green-600 px-6 py-3 rounded-2xl font-bold text-lg">SAVE</button>
          </div>
        </div>
      )}

      {/* SEND TO modal: one qty input, three actions. STOCK applies DONATED/PURCHASED
          lineage, GOODS just inserts a fresh row into the goods table. */}
      {sendToConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-sm w-full">
            <h2 className="text-2xl font-bold mb-2">Send To</h2>
            <p className="text-gray-400 text-lg mb-4">
              <span className="text-white font-bold">{sendToConfirm.expense.item}</span><br />
              Available qty: {sendToConfirm.expense.quantity}
            </p>
            <div className="mb-6">
              <label className="block mb-1 text-sm text-gray-400">QTY TO SEND</label>
              <input
                type="text"
                inputMode="decimal"
                value={sendToConfirm.qtyToSend}
                onChange={(e) => { if (isNumeric(e.target.value)) setSendToConfirm({ ...sendToConfirm, qtyToSend: e.target.value }) }}
                className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-5 py-4 text-xl text-center"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <button onClick={() => setSendToConfirm(null)} className="bg-gray-700 hover:bg-gray-600 px-4 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={() => confirmSendTo(sendToConfirm, 'GOODS')} className="bg-blue-700 hover:bg-blue-600 px-4 py-4 rounded-2xl font-bold text-lg">GOODS</button>
              <button onClick={() => confirmSendTo(sendToConfirm, 'STOCK')} className="bg-orange-700 hover:bg-orange-600 px-4 py-4 rounded-2xl font-bold text-lg">STOCK</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation gate for removing a single expense row OR an individual
          item inside an expanded grouped purchase. Both call removeExpense by
          index; the only difference is the click site that set the state. */}
      {confirmRemoveExpenseIndex !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-sm w-full">
            <h2 className="text-2xl font-bold mb-2">Remove Expense</h2>
            <p className="text-gray-400 text-lg mb-8">Are you sure you want to remove this expense? This action cannot be undone.</p>
            <div className="flex gap-4">
              <button onClick={() => setConfirmRemoveExpenseIndex(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-xl">CANCEL</button>
              <button onClick={() => { const i = confirmRemoveExpenseIndex; setConfirmRemoveExpenseIndex(null); if (i !== null) removeExpense(i) }} className="flex-1 bg-red-700 hover:bg-red-600 px-5 py-4 rounded-2xl font-bold text-xl">REMOVE</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation gate for the REMOVE PURCHASE button — wipes every item in
          a scanned group at once. We recompute the groupItems from the current
          expenses at confirm time so the index references are still accurate. */}
      {confirmRemovePurchaseGroupId && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-sm w-full">
            <h2 className="text-2xl font-bold mb-2">Remove Purchase</h2>
            <p className="text-gray-400 text-lg mb-8">This will remove ALL items in this purchase. This action cannot be undone.</p>
            <div className="flex gap-4">
              <button onClick={() => setConfirmRemovePurchaseGroupId(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-xl">CANCEL</button>
              <button onClick={() => {
                const gid = confirmRemovePurchaseGroupId
                setConfirmRemovePurchaseGroupId(null)
                if (!gid) return
                const groupItems = expenses.map((e, i) => ({ index: i, expense: e })).filter(({ expense: e }) => e.purchase_group === gid)
                removePurchaseGroup(groupItems)
              }} className="flex-1 bg-red-700 hover:bg-red-600 px-5 py-4 rounded-2xl font-bold text-xl">REMOVE</button>
            </div>
          </div>
        </div>
      )}

      {paidInConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-5 max-w-sm w-full">
            <h2 className="text-lg font-bold mb-1">PAID IN?</h2>
            <p className="text-gray-400 text-sm mb-3">Enter the date this payment was received.</p>
            <DatePicker label="PAID DATE" value={paidInConfirm.date} onChange={(v) => setPaidInConfirm({ ...paidInConfirm, date: v })} compact />
            <div className="flex gap-3 pt-3">
              <button onClick={() => setPaidInConfirm(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-xl font-bold text-sm">CANCEL</button>
              <button onClick={confirmPaidIn} className="flex-1 bg-green-700 hover:bg-green-600 px-4 py-2 rounded-xl font-bold text-sm">CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      {duplicateWarning && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-yellow-700 rounded-3xl p-6 w-full max-w-lg flex flex-col gap-4">
            <h2 className="text-2xl font-bold text-yellow-400">⚠ {duplicateWarning.title}</h2>
            <p className="text-gray-300 whitespace-pre-wrap text-base">{duplicateWarning.details}</p>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setDuplicateWarning(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={() => { const p = duplicateWarning.proceed; setDuplicateWarning(null); p() }} className="flex-1 bg-yellow-700 hover:bg-yellow-600 px-5 py-3 rounded-2xl font-bold text-lg">REGISTER ANYWAY</button>
            </div>
          </div>
        </div>
      )}


      {showDbModal && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-teal-700 rounded-3xl p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold text-teal-300">IMPORT FROM DATABASE</h2>
              <button onClick={() => setShowDbModal(false)} className="text-gray-400 hover:text-white text-2xl font-bold px-1">✕</button>
            </div>
            <input value={dbSearch} onChange={(e) => setDbSearch(e.target.value)} placeholder="Search item, alias or part number..." className={inputClass} />
            {(() => {
              const t = dbSearch.trim()
              const list = t ? dbItems.filter((d: any) => partMatches(t, d.item, d.alias, d.part_number)) : dbItems
              if (list.length === 0) return <p className="text-gray-400">No items in the database.</p>
              return list.map((d: any) => {
                const isKit = !!d.is_kit
                const cost = isKit ? kitOurTotal(d) : dbOurCost(d)
                const badge = partStatusBadge(d)
                return (
                <div key={d.id} className="flex items-center justify-between gap-4 border-b border-gray-800 py-2">
                  <div className="min-w-0">
                    {/* ALIAS is the big title; the full description goes smaller below. */}
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badge.cls}`}>{badge.label}</span>
                      <p className="font-bold truncate" title={d.alias || d.item}>{d.alias || d.item}{d.is_extra ? ' — EXTRA' : ''}</p>
                    </div>
                    {d.alias && <p className="text-sm text-gray-400 truncate" title={d.item}>{d.item}</p>}
                    <p className="text-sm text-gray-400">{formatUSD(Number(cost) || 0)}{isKit ? ` · ${(d.kit_items || []).length} parts` : ''}{d.supplier ? ` · ${d.supplier}` : ''}</p>
                  </div>
                  <button onClick={() => addDbItem(d)} className="bg-teal-700 hover:bg-teal-600 px-4 py-2 rounded-2xl font-bold text-sm shrink-0">ADD</button>
                </div>
                )})
            })()}
          </div>
        </div>
      )}

      {(scanningPurchase || scanningPayment) && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 text-center">
            <p className="text-2xl font-bold mb-2">{scanningPayment ? 'Scanning Income...' : 'Scanning Receipt...'}</p>
            <p className="text-gray-400">Claude is reading your {scanningPayment ? 'income' : 'receipt'}</p>
          </div>
        </div>
      )}

      <h1 className="text-4xl font-bold mb-2">EDIT {isQuote ? 'QUOTE' : 'INVOICE'}</h1>
      <p className="text-gray-400 text-xl mb-8">{isClient ? `${clientNumber ?? ''}${clientName ? ` — ${clientName}` : ''}` : `${projectCode}${projectName ? ` — ${projectName}` : ''}`}</p>

      <div className="grid grid-cols-1 gap-5 max-w-2xl">

        <div>
          <label className="block mb-2 text-lg font-bold">{isQuote ? 'QUOTE' : 'INVOICE'} CODE</label>
          {/* A quote on a PROJECT car gets .QT before the invoice number (US.033.QT.1). A quote on a
              QUOTE car already carries .QT in the ride code (US.QT.033.1), so it's left as-is. Drops on conversion. */}
          <input value={isQuote && invoiceCode && !invoiceCode.includes('.QT.') ? invoiceCode.replace(/\.(\d+)$/, '.QT.$1') : invoiceCode} readOnly className={`${inputClass} opacity-50 cursor-not-allowed`} />
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-lg font-bold">STATUS</p>
            <p className="text-sm text-gray-400">{isQuote ? 'Cycle this quote: INCOMPLETE → CLOSED.' : 'Cycle this invoice: INCOMPLETE → ONLINE → CLOSED. ONLINE and CLOSED are REPORT READY; CLOSED needs no pending balance.'}</p>
          </div>
          <button
            onClick={() => {
              if (isQuote) {
                // Quotes: only INCOMPLETE <-> CLOSED. No ONLINE, no balance lock
                // (a quote has no income/balance).
                if (liveStatus === 'CLOSED') setLiveStatus('INCOMPLETE')
                else setLiveStatus('CLOSED')
                return
              }
              if (liveStatus === 'INCOMPLETE') { setLiveStatus('REALTIME'); return }
              if (liveStatus === 'REALTIME') {
                // ONLINE -> CLOSED requires no pending balance owed AND every income dated.
                // When CLOSED isn't allowed the cycle SKIPS it and lands on INCOMPLETE,
                // so the button can never dead-end at ONLINE.
                if (!noPendingBalance) { alert('CLOSED requires no PENDING BALANCE owed — skipped to INCOMPLETE.'); setLiveStatus('INCOMPLETE'); return }
                if (!allIncomesDated) { alert('CLOSED requires every income to have a date — skipped to INCOMPLETE.'); setLiveStatus('INCOMPLETE'); return }
                // CLOSED = nunca mais muda — então a data de conclusão TEM que
                // existir (é ela que diz o mês do resultado na DRE). Job em
                // andamento não tem data mesmo; ela nasce aqui, no fechamento.
                if (!isValidDate(conclusionDate)) {
                  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
                  if (confirm('CLOSED requires a CONCLUSION DATE (the day work finished). Use TODAY (' + today + ')? Cancel to set the real date first.')) {
                    setConclusionDate(today); setLiveStatus('CLOSED')
                  } else {
                    alert('Set the CONCLUSION DATE, then close — skipped to INCOMPLETE.'); setLiveStatus('INCOMPLETE')
                  }
                  return
                }
                setLiveStatus('CLOSED'); return
              }
              setLiveStatus('INCOMPLETE')
            }}
            className={`px-5 py-3 rounded-2xl font-bold text-base whitespace-nowrap text-white ${liveStatus === 'CLOSED' ? 'bg-green-700 hover:bg-green-600' : liveStatus === 'REALTIME' ? 'bg-blue-700 hover:bg-blue-600' : 'bg-gray-600 hover:bg-gray-500'}`}
          >
            {liveStatus === 'CLOSED' ? 'CLOSED' : liveStatus === 'REALTIME' ? 'ONLINE' : 'INCOMPLETE'}
          </button>
        </div>

        {isQuote && (portalLive || (portalLock && (portalLock.approved || portalLock.open)))
          ? <div><label className="block mb-2 text-lg font-bold">HIRING DATE</label><div className="text-sm text-amber-300 bg-amber-950 border border-amber-800 rounded-2xl px-4 py-3">{portalLock && (portalLock.approved || portalLock.open) ? 'Approved online — ' : 'Quote portal live — '}the DEPOSIT converts this quote (RECORD DEPOSIT on the quote screen). Leave it empty here.</div></div>
          : <DatePicker label={isClient ? 'REQUEST DATE' : 'HIRING DATE'} value={hiringDate} onChange={setHiringDate} />}
        {isClient && (
          <div>
            <DatePicker label="HIRING DATE" value={clientHiringDate} onChange={setClientHiringDate} />
            {isQuote && <p className="text-sm text-yellow-400 mt-1">{portalLive ? 'Quote portal live: the DEPOSIT turns this quote into an invoice (RECORD DEPOSIT on the quote screen).' : 'Setting a HIRING DATE turns this shopping quote into an invoice on save.'}</p>}
          </div>
        )}
        {!isClient && isValidDate(hiringDate) && <DatePicker label="ENTRY DATE" value={entryDate} onChange={setEntryDate} />}

        {!isClient && (
          <div>
            <label className="block mb-2 text-lg font-bold">MILEAGE</label>
            <input type="text" value={mileage} onChange={(e) => setMileage(formatMileage(e.target.value))} className={inputClass} placeholder="0" />
          </div>
        )}

        <div>
          <label className="block mb-2 text-lg font-bold">SERVICE</label>
          <input type="text" value={service} onChange={(e) => setService(e.target.value)} className={inputClass} placeholder="Service description" />
        </div>

        <div>
          <label className="block mb-3 text-lg font-bold">EXPENSES</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <label className="flex items-center justify-center gap-2 w-full bg-indigo-700 hover:bg-indigo-600 px-5 py-3 rounded-2xl font-bold text-lg cursor-pointer">
              🧾 SCAN EXPENSE
              <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleAddPurchase(e.target.files[0]) }} />
            </label>
            <button onClick={openDbModal} className="flex items-center justify-center gap-2 w-full bg-teal-700 hover:bg-teal-600 px-5 py-3 rounded-2xl font-bold text-lg">📚 IMPORT FROM DATABASE</button>
            <div className="flex gap-2 items-end flex-wrap">
              <div className="flex-1 min-w-[10rem]">
                <label className="block mb-1 text-xs text-gray-400">SUPPLIER</label>
                <input type="text" list="supplier-options" placeholder="Supplier — type to search" value={newExpense.supplier} onChange={(e) => setNewExpense({ ...newExpense, supplier: e.target.value })} className={smallInputClass + ' w-full'} />
                <datalist id="supplier-options">{suppliers.map(s => <option key={s.name} value={s.name} />)}</datalist>
              </div>
              <div className="flex-1 min-w-[10rem]">
                <label className="block mb-1 text-xs text-gray-400">ITEM</label>
                <input type="text" placeholder="Item description" value={newExpense.item} onChange={(e) => setNewExpense({ ...newExpense, item: e.target.value })} className={smallInputClass + ' w-full'} />
              </div>
              {/* ORDER NUMBER na primeira fileira: é dado da COMPRA (identifica o
                  pedido na loja), não do dinheiro — por isso vive ao lado de
                  SUPPLIER/ITEM e nunca no bloco de pagamento. */}
              <div className="flex-1 min-w-[8rem]">
                <label className="block mb-1 text-xs text-gray-400">ORDER NUMBER</label>
                <input type="text" placeholder="e.g. 2000149-80525197" value={newExpense.order_number || ''} onChange={(e) => setNewExpense({ ...newExpense, order_number: e.target.value })} className={smallInputClass + ' w-full'} />
              </div>
              {/* PICKED UP / TRACKING / CARRIER na mesma fileira da COMPRA: são
                  dados do item comprado, não do dinheiro. Marcar "peguei na loja"
                  é o que diz "não rastreie esta linha". */}
              <DeliverFields size="sm" className="flex-[2] min-w-[18rem]" pickedUp={!!newExpense.picked_up} cancelStatus={normCancelStatus(newExpense.cancel_status)} tracking={newExpense.tracking_number || ''} carrier={newExpense.carrier || ''}
                onPickedUp={(v) => setNewExpense({ ...newExpense, picked_up: v })}
                onCancelStatus={(v) => setNewExpense({ ...newExpense, cancel_status: v })}
                onTracking={(v) => setNewExpense({ ...newExpense, tracking_number: v })}
                onCarrier={(v) => setNewExpense({ ...newExpense, carrier: v })} />
              <button onClick={() => openStockModal('new')} className="bg-green-800 hover:bg-green-700 px-3 py-3 rounded-2xl font-bold text-sm shrink-0 whitespace-nowrap">📦 FROM STOCK</button>
            </div>
            {/* Universal payment block: PAYMENT METHOD / PAID FROM (who paid). O PAID TO saiu
                da tela em 12/set/2026 — em despesa de invoice ele é «SEMPRE como GZ28US, pra
                todas, só não mostre na tela» (Márcio, 11/set); a linha nova nasce com ele no insert. */}
            <div className="flex gap-2 flex-wrap">
              <div className="flex-1 min-w-[8rem]">
                <label className="block mb-1 text-xs text-gray-400">PAYMENT METHOD</label>
                <select value={newExpense.payment_method} onChange={(e) => setNewExpense({ ...newExpense, payment_method: e.target.value })} className={`${smallInputClass} w-full`}>
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                  {newExpense.payment_method && !(PAYMENT_METHODS as readonly string[]).includes(newExpense.payment_method) && <option value={newExpense.payment_method}>{newExpense.payment_method}</option>}
                </select>
              </div>
              <div className="flex-1 min-w-[8rem]">
                <label className="block mb-1 text-xs text-gray-400">PAID BY</label>
                <select value={newExpense.paid_from} onChange={(e) => setNewExpense({ ...newExpense, paid_from: e.target.value })} className={`${smallInputClass} w-full`}>
                  {PAID_FROM_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  {newExpense.paid_from && !(PAID_FROM_OPTIONS as readonly string[]).includes(newExpense.paid_from) && <option value={newExpense.paid_from}>{newExpense.paid_from}</option>}
                </select>
              </div>
              <div className="flex-1 min-w-[8rem]">
                <label className="block mb-1 text-xs text-gray-400">PAID TO</label>
                <select value={newExpense.paid_for || ''} onChange={(e) => setNewExpense({ ...newExpense, paid_for: e.target.value })} className={`${smallInputClass} w-full${newExpense.paid_for ? ' border-yellow-500 text-yellow-300' : ''}`}>
                  <option value="">GZ28US</option>
                  {PARTNERS.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}
                </select>
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              <div className="flex-1 min-w-[5rem]"><label className="block mb-1 text-xs text-gray-400">AMOUNT</label>
                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newExpense.amount} onChange={(e) => { if (isSignedNumeric(e.target.value)) setNewExpense({ ...newExpense, amount: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                </div>
              </div>
              <div className="w-14"><label className="block mb-1 text-xs text-gray-400">QTY</label>
                <input type="text" inputMode="decimal" placeholder="1" value={newExpense.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setNewExpense({ ...newExpense, quantity: e.target.value }) }} className={smallInputClass + ' w-full text-center'} />
              </div>
              <div className="w-20"><label className="block mb-1 text-xs text-gray-400">TAX</label>
                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newExpense.tax} onChange={(e) => { if (isNumeric(e.target.value)) setNewExpense({ ...newExpense, tax: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                </div>
              </div>
              <div className="w-20"><label className="block mb-1 text-xs text-gray-400">EXTRA</label>
                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newExpense.extra} onChange={(e) => { if (isNumeric(e.target.value)) setNewExpense({ ...newExpense, extra: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                </div>
              </div>
              {supplierHasWholesale(newExpense.supplier) && (
                <div className="w-16"><label className="block mb-1 text-xs text-yellow-300">DISC</label>
                  <div className="relative">
                    <input type="text" inputMode="decimal" placeholder="0" value={newExpense.item_discount} onChange={(e) => { if (isNumeric(e.target.value)) setNewExpense({ ...newExpense, item_discount: e.target.value }) }} className={`${smallInputClass} w-full pr-6`} />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                  </div>
                </div>
              )}
            </div>
            <button onClick={addExpense} className="bg-gray-600 hover:bg-gray-500 px-5 py-2 rounded-2xl font-bold">+ ADD EXPENSE</button>

            {floridaTaxesAmount > 0 && (
            <div className="border border-gray-700 rounded-2xl overflow-visible mt-2 bg-gray-800">
              <div className="px-4 py-3 space-y-2">
                <div className="min-w-0">
                  <p className={`text-base font-bold truncate ${flTaxExpensePaid ? 'text-blue-400' : 'text-red-400'}`} title="Florida State Taxes">Florida State Taxes</p>
                  <p className={`text-sm ${flTaxExpensePaid ? 'text-blue-400' : 'text-red-400'}`}>{formatUSD(flTaxExpenseAmount)}</p>
                  {!isQuote && <p className="text-sm text-gray-500">{flTaxExpensePaid ? `Paid: ${formatDate(flTaxExpenseDate)}` : 'Not paid yet'}</p>}
                </div>
                {!isQuote && <DatePicker label="PAYMENT DATE" value={flTaxExpenseDate} onChange={setFlTaxExpenseDate} />}
              </div>
            </div>
            )}

            {expenseRows.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-visible mt-2">
                {expenseRows.map((row, rowIdx) => {
                  if (row.type === 'group' && row.groupExpenses && row.groupId) {
                    const groupId = row.groupId
                    const groupItems = row.groupExpenses
                    // Extras (shipping, handling, insurance, tax, etc.) always render
                    // AFTER all parts, regardless of stored order. Stable sort keeps
                    // parts in their existing order and pushes extras to the bottom.
                    const orderedItems = [...groupItems].sort((a, b) =>
                      (isCostLine(a.expense.item) ? 1 : 0) - (isCostLine(b.expense.item) ? 1 : 0)
                    )
                    const firstItem = groupItems[0].expense
                    const groupTotal = groupItems.filter(({ expense: e }) => !expFora.has(e)).reduce((s, { expense: e }) => s + expTotalOf(e), 0)
                    const isExpanded = expandedGroups.has(groupId)
                    const receiptUrl = firstItem.receipt_urls[0]
                    // O status de pagamento é DA COMPRA (ordem do usuário, 18/ago/2026): um
                    // grupo = um pagamento, então ele vive no título. A maioria define o
                    // grupo; item divergente (estorno/devolução) mostra o próprio status.
                    const paidGroupItems = groupItems.filter(({ expense: e }) => isValidDate(e.payment_date))
                    const groupPaid = groupItems.length > 0 && paidGroupItems.length * 2 >= groupItems.length
                    // A data do grupo é a MODA das datas pagas — a data em que a compra foi
                    // paga de verdade, não a compensação tardia de um item fora da curva.
                    const groupPaidDate = (() => {
                      const freq = new Map<string, number>()
                      for (const { expense: e } of paidGroupItems) freq.set(e.payment_date, (freq.get(e.payment_date) || 0) + 1)
                      return [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || ''
                    })()
                    const groupColor = groupPaid ? 'text-blue-400' : 'text-red-400'
                    // LEI (Márcio, 29/ago/2026): "os badges de order number, tracking ou
                    // BOUGHT/SHIPPED/DELIVERED devem ser nos ITENS, nao nos titulos das
                    // compras, MESMO QUE SEJA REPETIDO EM TODOS. Este controle e
                    // gerenciamento e pros itens, nao pra compra, uma vez que podem gerar
                    // order numbers e tracking diferentes." O molde commonOf (chip sobe
                    // pro título quando todos compartilham) MORREU aqui: ORDER NUMBER e
                    // semáforo do STREAM renderizam na linha de CADA item, sempre.
                    return (
                      <div key={groupId} className={rowIdx < expenseRows.length - 1 ? 'border-b border-gray-700' : ''}>
                        <div className="px-4 py-3 bg-gray-800 flex items-center justify-between gap-4 cursor-pointer" onClick={() => toggleGroup(groupId)}>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-lg">{isExpanded ? '▾' : '▸'}</span>
                              <p className={`text-base font-bold ${groupColor}`}>{firstItem.kit_name ? `📦 ${firstItem.kit_name}` : firstItem.supplier} — {groupItems.length} items</p>
                            </div>
                            <p className="text-sm text-gray-400 ml-6">{formatUSD(groupTotal)}{!isQuote && <span className={`font-bold ${groupColor}`}>{groupPaid ? ` — Paid: ${formatDate(groupPaidDate)}` : ' — Not paid yet'}</span>}</p>
                          </div>
                          <div className="flex gap-2 shrink-0 items-start" onClick={e => e.stopPropagation()}>
                            <div className="flex flex-col gap-1">
                              <button onClick={() => moveExpenseKit(groupId, -1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm" title="Move kit up">▲</button>
                              <button onClick={() => moveExpenseKit(groupId, 1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm" title="Move kit down">▼</button>
                            </div>
                            <div className="flex flex-col gap-1">
                              {receiptUrl && <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="bg-purple-700 hover:bg-purple-600 px-3 py-1 rounded-xl font-bold text-sm text-center">RECEIPT</a>}
                              <button onClick={() => startEditPurchase(groupId, groupItems)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                            </div>
                            <button onClick={() => setConfirmRemovePurchaseGroupId(groupId)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE PURCHASE</button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="border-t border-gray-700">
                            {orderedItems.map(({ index, expense: exp }, gi) => (
                              <div key={index} className={`px-4 py-2 pl-10 ${gi < orderedItems.length - 1 ? 'border-b border-gray-700' : ''}`}>
                                {editingGroupItemIndex === index ? (
                                  <div className="flex flex-col gap-2">
                                    {/* Line 1: full-width description. Line 2: smaller number fields + actions. */}
                                    <input type="text" value={editingGroupItem.description} onChange={(e) => setEditingGroupItem({ ...editingGroupItem, description: e.target.value })} className={`${smallInputClass} w-full`} placeholder="Description" />
                                    <div className="flex gap-2 items-center flex-wrap">
                                      <input type="text" inputMode="decimal" value={editingGroupItem.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setEditingGroupItem({ ...editingGroupItem, quantity: e.target.value }) }} className={`${smallInputClass} w-12 text-center`} placeholder="Qty" />
                                      <div className="relative w-20">
                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                                        <input type="text" inputMode="decimal" value={editingGroupItem.amount} onChange={(e) => { if (isSignedNumeric(e.target.value)) setEditingGroupItem({ ...editingGroupItem, amount: e.target.value }) }} className={`${smallInputClass} w-full pl-6`} placeholder="0.00" />
                                      </div>
                                      <div className="relative w-20">
                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">Tax$</span>
                                        <input type="text" inputMode="decimal" value={editingGroupItem.tax} onChange={(e) => { if (isNumeric(e.target.value)) setEditingGroupItem({ ...editingGroupItem, tax: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} placeholder="0.00" />
                                      </div>
                                      <div className="relative w-24">
                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">Extra$</span>
                                        <input type="text" inputMode="decimal" value={editingGroupItem.extra} onChange={(e) => { if (isNumeric(e.target.value)) setEditingGroupItem({ ...editingGroupItem, extra: e.target.value }) }} className={`${smallInputClass} w-full pl-11`} placeholder="0.00" />
                                      </div>
                                      {supplierHasWholesale(exp.supplier) && (
                                        <div className="relative w-20">
                                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-yellow-300 text-xs">Disc</span>
                                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                                          <input type="text" inputMode="decimal" value={editingGroupItem.item_discount} onChange={(e) => { if (isNumeric(e.target.value)) setEditingGroupItem({ ...editingGroupItem, item_discount: e.target.value }) }} className={`${smallInputClass} w-full pl-9 pr-5`} placeholder="0" />
                                        </div>
                                      )}
                                      <button onClick={saveEditGroupItem} className="bg-green-700 hover:bg-green-600 px-4 py-2 rounded-xl font-bold text-sm">SAVE</button>
                                      <button onClick={() => setEditingGroupItemIndex(null)} className="bg-gray-600 hover:bg-gray-500 px-3 py-2 rounded-xl font-bold text-sm">✕</button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                      {/* Fornecedor é do TÍTULO da compra; na linha só quando DIVERGE (kit misto). */}
                                      {exp.supplier && exp.supplier !== firstItem.supplier && <p className="text-sm font-bold truncate text-amber-300" title={exp.supplier}>{exp.supplier}</p>}
                                      {(parseFloat(exp.item_discount || '0') || 0) > 0 && <p className="text-xs font-bold text-yellow-300">★ {parseFloat(exp.item_discount || '0')}%</p>}
                                      {/* A cor conta o status (azul pago / vermelho devendo); o TEXTO de status só
                                          aparece no item que DIVERGE do grupo — estorno/devolução, a exceção. */}
                                      <p className={`text-sm font-bold truncate ${isValidDate(exp.payment_date) ? 'text-blue-300' : 'text-red-400'}`} title={exp.item}>{exp.item}{aliasFor(exp.item) ? ` (${aliasFor(exp.item)})` : ''}</p>
                                      {dbRefLine(exp.part_number, exp.item)}
                                      {(() => { const on = orderNowFor(exp); return on ? <a href={on.url} {...(on.kind === 'ONLINE' ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-block text-sm font-bold text-amber-400 hover:text-amber-300">🛒 ORDER NOW {on.kind === 'ONLINE' ? '↗' : '✉️'}</a> : null })()}
                                      <p className={`text-sm ${expFora.has(exp) ? 'text-gray-500 line-through' : isValidDate(exp.payment_date) ? 'text-blue-300' : 'text-red-400'}`}>Qty: {exp.quantity || '1'} × {formatUSD(parseFloat(exp.amount))} = {formatUSD((parseFloat(exp.amount) || 0) * (parseFloat(exp.quantity) || 1))}{(parseFloat(exp.tax) || 0) > 0 ? ` · Tax: ${formatUSD(parseFloat(exp.tax))}` : ''}{(parseFloat(exp.extra) || 0) > 0 ? ` · Extra Costs: ${formatUSD(parseFloat(exp.extra))}` : ''}</p>
                                      {!isQuote && isValidDate(exp.payment_date) !== groupPaid && <p className={`text-xs font-bold ${isValidDate(exp.payment_date) ? 'text-blue-400' : 'text-red-400'}`}>{isValidDate(exp.payment_date) ? `Paid: ${formatDate(exp.payment_date)}` : 'Not paid yet'}</p>}
                                      {/* LEI 29/ago/2026: chip do pedido + badge de entrega SEMPRE na
                                          linha do item — repetir em todos os itens da compra é o certo.
                                          A CASCATA (30/ago/2026) é LIDA, não gravada: peguei no balcão?
                                          PICKUP / entregou? DELIVERED / tem rastreio? SHIPPED / pagou?
                                          BOUGHT. Linha não paga e peça DOADA vinda do estoque não
                                          acendem — a derivação as corta no degrau 1. */}
                                      {((exp.order_number || '').trim() || hasDeliverChip(exp) || expFora.has(exp)) && exp.stock_source_type !== 'DONATED' && (
                                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                                          {(exp.order_number || '').trim() ? <OrderChip order={(exp.order_number || '').trim()} /> : null}
                                          {hasDeliverChip(exp) ? <DeliverChip row={exp} /> : expFora.has(exp) ? <CancelChip status={exp.cancel_status} /> : null}
                                          {expFora.has(exp) && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}
                                        </div>
                                      )}
                                      {exportStatusLine(exp, index)}
                                    </div>
                                    <div className="flex gap-2 shrink-0 items-start">
                                      <div className="flex flex-col gap-1">
                                        {!isQuote && <button onClick={() => toggleExpensePaid(index)} className={`px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap ${isValidDate(exp.payment_date) ? 'bg-green-700 hover:bg-green-600' : 'bg-gray-600 hover:bg-gray-500'}`}>{isValidDate(exp.payment_date) ? 'PAID' : 'UNPAID'}</button>}
                                        <button onClick={() => setSendToConfirm({ index, expense: exp, qtyToSend: '1' })} className="bg-orange-700 hover:bg-orange-600 px-3 py-1 rounded-xl font-bold text-sm">SEND TO</button>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        <button onClick={() => startEditGroupItem(index, exp)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                                        <button onClick={() => setConfirmRemoveExpenseIndex(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  } else if (row.type === 'single' && row.index !== undefined && row.expense) {
                    const index = row.index
                    const exp = row.expense
                    const isPaid = isValidDate(exp.payment_date)
                    const expOut = expFora.has(exp)
                    const rowColor = expOut ? 'text-gray-500' : isPaid ? 'text-blue-400' : 'text-red-400'
                    return (
                      <div key={index} className={rowIdx < expenseRows.length - 1 ? 'border-b border-gray-700' : ''}>
                        {editingExpenseIndex === index ? (
                          <div className="p-3 space-y-2 bg-gray-800 border-l-4 border-blue-600 rounded-2xl">
                            <div className="flex gap-2 items-end flex-wrap">
                              <div className="flex-1 min-w-[10rem]">
                                <label className="block mb-1 text-xs text-gray-400">SUPPLIER</label>
                                <input type="text" list="supplier-options" placeholder="Supplier — type to search" value={editingExpense.supplier} onChange={(e) => setEditingExpense({ ...editingExpense, supplier: e.target.value })} className={smallInputClass + ' w-full'} />
                              </div>
                              <div className="flex-1 min-w-[10rem]">
                                <label className="block mb-1 text-xs text-gray-400">ITEM</label>
                                <input type="text" value={editingExpense.item} onChange={(e) => setEditingExpense({ ...editingExpense, item: e.target.value })} className={smallInputClass + ' w-full'} />
                              </div>
                              {/* ORDER NUMBER: dado da COMPRA, mora na primeira fileira (nunca no bloco de pagamento). */}
                              <div className="flex-1 min-w-[8rem]">
                                <label className="block mb-1 text-xs text-gray-400">ORDER NUMBER</label>
                                <input type="text" placeholder="e.g. 2000149-80525197" value={editingExpense.order_number || ''} onChange={(e) => setEditingExpense({ ...editingExpense, order_number: e.target.value })} className={smallInputClass + ' w-full'} />
                              </div>
                              {/* PICKED UP / TRACKING / CARRIER da linha em edição. */}
                              <DeliverFields size="sm" className="flex-[2] min-w-[18rem]" pickedUp={!!editingExpense.picked_up} cancelStatus={normCancelStatus(editingExpense.cancel_status)} tracking={editingExpense.tracking_number || ''} carrier={editingExpense.carrier || ''}
                                onPickedUp={(v) => setEditingExpense({ ...editingExpense, picked_up: v })}
                                onCancelStatus={(v) => setEditingExpense({ ...editingExpense, cancel_status: v })}
                                onTracking={(v) => setEditingExpense({ ...editingExpense, tracking_number: v })}
                                onCarrier={(v) => setEditingExpense({ ...editingExpense, carrier: v })} />
                              <button onClick={() => openStockModal(index)} className="bg-green-800 hover:bg-green-700 px-3 py-3 rounded-2xl font-bold text-sm shrink-0 whitespace-nowrap">📦 FROM STOCK</button>
                            </div>
                            <div className="flex gap-2 flex-wrap">
                              <div className="flex-1 min-w-[5rem]"><label className="block mb-1 text-xs text-gray-400">AMOUNT</label>
                                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                                  <input type="text" inputMode="decimal" value={editingExpense.amount} onChange={(e) => { if (isSignedNumeric(e.target.value)) setEditingExpense({ ...editingExpense, amount: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                                </div>
                              </div>
                              <div className="w-14"><label className="block mb-1 text-xs text-gray-400">QTY</label>
                                <input type="text" inputMode="decimal" value={editingExpense.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setEditingExpense({ ...editingExpense, quantity: e.target.value }) }} className={smallInputClass + ' w-full text-center'} />
                              </div>
                              <div className="w-20"><label className="block mb-1 text-xs text-gray-400">TAX</label>
                                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                                  <input type="text" inputMode="decimal" value={editingExpense.tax} onChange={(e) => { if (isNumeric(e.target.value)) setEditingExpense({ ...editingExpense, tax: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                                </div>
                              </div>
                              <div className="w-20"><label className="block mb-1 text-xs text-gray-400">EXTRA</label>
                                <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                                  <input type="text" inputMode="decimal" value={editingExpense.extra} onChange={(e) => { if (isNumeric(e.target.value)) setEditingExpense({ ...editingExpense, extra: e.target.value }) }} className={`${smallInputClass} w-full pl-9`} />
                                </div>
                              </div>
                              {supplierHasWholesale(editingExpense.supplier) && (
                                <div className="w-16"><label className="block mb-1 text-xs text-yellow-300">DISC</label>
                                  <div className="relative">
                                    <input type="text" inputMode="decimal" value={editingExpense.item_discount} onChange={(e) => { if (isNumeric(e.target.value)) setEditingExpense({ ...editingExpense, item_discount: e.target.value }) }} className={`${smallInputClass} w-full pr-6`} placeholder="0" />
                                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                                  </div>
                                </div>
                              )}
                            </div>
                            {/* Universal payment block: PAYMENT METHOD / PAID FROM (who paid). PAID TO fora
                                da tela desde 12/set/2026 (sempre GZ28US, escondido — Márcio, 11/set). */}
                            <div className="flex gap-2 flex-wrap">
                              <div className="flex-1 min-w-[8rem]">
                                <label className="block mb-1 text-xs text-gray-400">PAYMENT METHOD</label>
                                <select value={editingExpense.payment_method} onChange={(e) => setEditingExpense({ ...editingExpense, payment_method: e.target.value })} className={`${smallInputClass} w-full`}>
                                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                                  {editingExpense.payment_method && !(PAYMENT_METHODS as readonly string[]).includes(editingExpense.payment_method) && <option value={editingExpense.payment_method}>{editingExpense.payment_method}</option>}
                                </select>
                              </div>
                              <div className="flex-1 min-w-[8rem]">
                                <label className="block mb-1 text-xs text-gray-400">PAID BY</label>
                                <select value={editingExpense.paid_from} onChange={(e) => setEditingExpense({ ...editingExpense, paid_from: e.target.value })} className={`${smallInputClass} w-full${editingExpense.paid_from ? '' : ' border-amber-500 text-amber-300'}`}>
                                  {!editingExpense.paid_from && <option value="">— quem pagou? —</option>}
                                  {PAID_FROM_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                                  {editingExpense.paid_from && !(PAID_FROM_OPTIONS as readonly string[]).includes(editingExpense.paid_from) && <option value={editingExpense.paid_from}>{editingExpense.paid_from}</option>}
                                </select>
                              </div>
                              <div className="flex-1 min-w-[8rem]">
                                <label className="block mb-1 text-xs text-gray-400">PAID TO</label>
                                <select value={editingExpense.paid_for || ''} onChange={(e) => setEditingExpense({ ...editingExpense, paid_for: e.target.value })} className={`${smallInputClass} w-full${editingExpense.paid_for ? ' border-yellow-500 text-yellow-300' : ''}`}>
                                  <option value="">GZ28US</option>
                                  {PARTNERS.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}
                                </select>
                              </div>
                              {/* A tela nunca esconde o que está gravado FORA da régua: PAID TO diferente
                                  de GZ28US (e não vazio) aparece como aviso. Salvar não o troca — o
                                  escondido só preenche vazio (hiddenPayers). */}
                              {editingExpense.paid_to && editingExpense.paid_to !== HOUSE_PAYER && (
                                <p className="basis-full text-xs text-amber-300">PAID TO gravado nesta linha: {editingExpense.paid_to} — fora da régua (despesa de invoice é sempre {HOUSE_PAYER}). O campo não aparece e salvar não o muda.</p>
                              )}
                            </div>
                            <div className="flex gap-4 items-start flex-wrap">
                              <div className="flex-1 min-w-[14rem]">
                                {/* A única data da expense é a do PAGAMENTO — vazia = devendo. */}
                                <DatePicker label="PAID DATE" value={editingExpense.payment_date} onChange={(v) => setEditingExpense({ ...editingExpense, payment_date: v, expense_date: v })} compact />
                              </div>
                            </div>
                            <div className="flex gap-4 items-start flex-wrap">
                              <div className="flex-1 min-w-[14rem]">
                                <DatePicker label="PAYMENT DATE" value={editingExpense.payment_date} onChange={(v) => setEditingExpense({ ...editingExpense, payment_date: v })} compact />
                              </div>
                              <div>
                                <label className="block mb-1 text-xs text-gray-400">RECEIPTS</label>
                                <label className="inline-flex items-center gap-2 bg-gray-600 hover:bg-gray-500 px-3 py-2 rounded-xl font-bold text-sm cursor-pointer">
                                  📎 ADD FILES
                                  <input type="file" accept="image/*,.pdf" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) uploadReceiptsToEditing(e.target.files) }} />
                                </label>
                                {editingExpense.receipt_urls.length > 0 && (
                                  <div className="mt-2 space-y-1">
                                    {editingExpense.receipt_urls.map((url, ui) => (
                                      <div key={ui} className="flex items-center gap-2">
                                        <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 text-sm flex-1 truncate" title={`File ${ui + 1}`}>File {ui + 1}</a>
                                        <button onClick={() => removeReceiptFromEditing(ui)} className="text-red-400 hover:text-red-300 text-xs font-bold px-2">✕</button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-3">
                              <button onClick={saveEditExpense} className="bg-green-700 hover:bg-green-600 px-5 py-2 rounded-2xl font-bold">SAVE</button>
                              <button onClick={cancelEditExpense} className="bg-gray-600 hover:bg-gray-500 px-5 py-2 rounded-2xl font-bold">CANCEL</button>
                            </div>
                          </div>
                        ) : (
                          <div className="px-4 py-3">
                            <div className="flex items-center justify-between gap-4">
                              <div className="flex-1 min-w-0">
                                <p className={`text-base font-bold truncate ${rowColor}`} title={exp.item}>{exp.item}{aliasFor(exp.item) ? ` (${aliasFor(exp.item)})` : ''}{exp.supplier ? ` — ${exp.supplier}` : ''}</p>
                                {(() => { const on = orderNowFor(exp); return on ? <a href={on.url} {...(on.kind === 'ONLINE' ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-block text-sm font-bold text-amber-400 hover:text-amber-300">🛒 ORDER NOW {on.kind === 'ONLINE' ? '↗' : '✉️'}</a> : null })()}
                                <p className={`text-sm ${rowColor} ${expOut ? 'line-through' : ''}`}>Qty: {exp.quantity || '1'} × {formatUSD(parseFloat(exp.amount))} = {formatUSD((parseFloat(exp.amount) || 0) * (parseFloat(exp.quantity) || 1))}{(parseFloat(exp.tax) || 0) > 0 ? ` · Tax: ${formatUSD(parseFloat(exp.tax))}` : ''}{(parseFloat(exp.extra) || 0) > 0 ? ` · Extra Costs: ${formatUSD(parseFloat(exp.extra))}` : ''}</p>
                                {!isQuote && <p className={`text-sm font-bold ${rowColor}`}>{isPaid ? `Paid: ${formatDate(exp.payment_date)}` : 'Not paid yet'}</p>}
                                {/* ORDER NUMBER sagrado + BADGE DE ENTREGA — os dois lidos da
                                    PRÓPRIA linha. Linha não paga não acende porque a derivação
                                    começa no "pagou"; peça DOADA vinda do estoque também não.
                                    Nenhum status é lido do banco: não existe mais. */}
                                {((exp.order_number || '').trim() || hasDeliverChip(exp) || expOut) && exp.stock_source_type !== 'DONATED' && (
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    {(exp.order_number || '').trim() ? <OrderChip order={(exp.order_number || '').trim()} /> : null}
                                    {hasDeliverChip(exp) ? <DeliverChip row={exp} /> : expOut ? <CancelChip status={exp.cancel_status} /> : null}
                                    {expOut && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}
                                  </div>
                                )}
                                {exportStatusLine(exp, index)}
                                {(parseFloat(exp.item_discount || '0') || 0) > 0 && <p className="text-sm font-bold text-yellow-300">★ Item discount: {parseFloat(exp.item_discount || '0')}%</p>}
                                {exp.stock_source_type === 'DONATED' && exp.stock_donor && <p className="text-sm text-orange-400">From stock — DONATED by {exp.stock_donor}</p>}
                              </div>
                              <div className="flex gap-2 shrink-0 items-start">
                                {exp.receipt_urls.length > 0 && (
                                  <div className="relative">
                                    <button onClick={() => setOpenReceiptsIndex(openReceiptsIndex === index ? null : index)} className="bg-purple-700 hover:bg-purple-600 px-3 py-1 rounded-xl font-bold text-sm">
                                      RECEIPTS{exp.receipt_urls.length > 1 ? ` (${exp.receipt_urls.length})` : ''}
                                    </button>
                                    {openReceiptsIndex === index && (
                                      <div className="absolute right-0 top-9 bg-gray-800 border border-gray-600 rounded-xl p-3 z-50 min-w-48 shadow-xl space-y-2">
                                        {exp.receipt_urls.map((url, ui) => (
                                          <a key={ui} href={url} target="_blank" rel="noopener noreferrer" className="block text-blue-400 hover:text-blue-300 text-sm truncate" title={`File ${ui + 1}`}>File {ui + 1}</a>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                                <div className="flex flex-col gap-1">
                                  <button onClick={() => moveExpense(index, -1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm" title="Move up">▲</button>
                                  <button onClick={() => moveExpense(index, 1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm" title="Move down">▼</button>
                                </div>
                                <div className="flex flex-col gap-1">
                                  {!isQuote && <button onClick={() => toggleExpensePaid(index)} className={`px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap ${isPaid ? 'bg-green-700 hover:bg-green-600' : 'bg-gray-600 hover:bg-gray-500'}`}>{isPaid ? 'PAID' : 'UNPAID'}</button>}
                                  <button onClick={() => setSendToConfirm({ index, expense: exp, qtyToSend: '1' })} className="bg-orange-700 hover:bg-orange-600 px-3 py-1 rounded-xl font-bold text-sm">SEND TO</button>
                                </div>
                                <div className="flex flex-col gap-1">
                                  <button onClick={() => startEditExpense(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                                  <button onClick={() => setConfirmRemoveExpenseIndex(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  }
                  return null
                })}
              </div>
            )}

            <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
              <span className="text-gray-400 font-bold">TOTAL GLOBAL</span>
              <span className="text-xl font-bold">{formatUSD(expensesTotalGlobal)}</span>
            </div>
            {!isQuote && (<>
            <div className="flex justify-between items-center">
              <span className="text-gray-400 font-bold">TOTAL PAID</span>
              <span className="text-xl font-bold">{formatUSD(expensesTotalPaid)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="font-bold text-lg">BALANCE</span>
              <span className={`text-2xl font-bold ${expensesBalance < 0 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(expensesBalance)}</span>
            </div>
            </>)}
          </div>
        </div>

        <div>
          <label className="block mb-3 text-lg font-bold">ITEMS</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <input type="text" placeholder="Description" value={newPart.description} onChange={(e) => setNewPart({ ...newPart, description: e.target.value })} className={inputClass} />
            <div className="flex gap-3">
              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">UNIT PRICE</label>
                <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newPart.unit_price} onChange={(e) => { if (isNumeric(e.target.value)) setNewPart({ ...newPart, unit_price: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                </div>
              </div>
              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">QUANTITY</label>
                <input type="text" inputMode="decimal" placeholder="1" value={newPart.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setNewPart({ ...newPart, quantity: e.target.value }) }} className={`${smallInputClass} w-full`} />
              </div>
              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">TOTAL</label>
                <div className={`${smallInputClass} w-full opacity-50`}>{newPart.unit_price && newPart.quantity ? formatUSD(parseFloat(newPart.unit_price || '0') * parseFloat(newPart.quantity || '0')) : '$0.00'}</div>
              </div>
            </div>
            <div className="flex gap-3 items-center flex-wrap">
              <button onClick={addPart} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">+ ADD ITEM</button>
              <button onClick={importIntuitiveParts} className="bg-purple-700 hover:bg-purple-600 px-5 py-3 rounded-2xl font-bold text-lg">⬆ IMPORT INTUITIVE PARTS</button>
              <button onClick={toggleShowPartNumbers} className={`${showPartNumbers ? 'bg-teal-700 hover:bg-teal-600' : 'bg-gray-600 hover:bg-gray-500'} px-5 py-3 rounded-2xl font-bold text-lg`}>🔢 {showPartNumbers ? 'HIDE' : 'SHOW'} PART NUMBERS</button>
              <div className="flex items-center gap-2">
                <span className="text-gray-400 font-bold text-sm">MARGIN</span>
                <div className="relative w-24">
                  <input type="text" inputMode="decimal" value={importMargin} onChange={(e) => { if (isNumeric(e.target.value)) setImportMargin(e.target.value) }} className={`${smallInputClass} w-full pr-7`} placeholder="0" />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">%</span>
                </div>
              </div>
            </div>
            {parts.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {parts.map((part, index) => {
                  const firstOfKit = !!part.kit_group && parts.findIndex(x => x.kit_group === part.kit_group) === index
                  const collapsed = !!part.kit_group && !partExpandedKits.has(part.kit_group)
                  // Row move arrows: within a kit a part can't pass its first/last member;
                  // an ungrouped part stops at the very ends of the list.
                  const kitMembers = part.kit_group ? parts.map((x, i) => (x.kit_group === part.kit_group ? i : -1)).filter(i => i >= 0) : null
                  const upDisabled = kitMembers ? index === kitMembers[0] : index === 0
                  const downDisabled = kitMembers ? index === kitMembers[kitMembers.length - 1] : index === parts.length - 1
                  return (
                  <div key={index}>
                    {firstOfKit && (() => { const members = parts.filter(x => x.kit_group === part.kit_group); const total = members.filter(x => !partFora.has(x)).reduce((s, x) => s + getPartTotal(x), 0); return (
                      <div className="flex items-center gap-2 px-4 py-3 bg-gray-800/50 border-b border-gray-700">
                        <button onClick={() => togglePartKit(part.kit_group!)} className="flex items-center gap-2 flex-1 min-w-0 text-left">
                          <span className="text-gray-300">{partExpandedKits.has(part.kit_group!) ? '▾' : '▸'}</span>
                          <span className="text-base font-bold truncate" title={`📦 ${part.kit_name || 'Kit'}`}>📦 {part.kit_name || 'Kit'}</span>
                          <span className="text-xs text-gray-400">({members.length} parts)</span>
                        </button>
                        <span className="text-base font-bold shrink-0">{formatUSD(total)}</span>
                        <button onClick={() => movePartKit(part.kit_group!, -1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm shrink-0" title="Move kit up">▲</button>
                        <button onClick={() => movePartKit(part.kit_group!, 1)} className="bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded-xl font-bold text-sm shrink-0" title="Move kit down">▼</button>
                        <button onClick={() => removePartGroup(part.kit_group!)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm shrink-0">REMOVE</button>
                      </div>
                    ) })()}
                    {!collapsed && (
                      <div className={part.kit_group ? 'pl-5 border-l-2 border-teal-800 ml-3' : ''}>
                    {editingPartIndex === index ? (
                      <div className="p-4 space-y-3 bg-gray-800 border-l-4 border-blue-600">
                        <input type="text" value={editingPart.description} onChange={(e) => setEditingPart({ ...editingPart, description: e.target.value })} className={inputClass} />
                        <div className="flex gap-3">
                          <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">UNIT PRICE</label>
                            <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                              <input type="text" inputMode="decimal" value={editingPart.unit_price} onChange={(e) => { if (isNumeric(e.target.value)) setEditingPart({ ...editingPart, unit_price: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                            </div>
                          </div>
                          <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">QUANTITY</label>
                            <input type="text" inputMode="decimal" value={editingPart.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setEditingPart({ ...editingPart, quantity: e.target.value }) }} className={`${smallInputClass} w-full`} />
                          </div>
                          <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">TOTAL</label>
                            <div className={`${smallInputClass} w-full opacity-50`}>{formatUSD((parseFloat(editingPart.unit_price || '0')) * (parseFloat(editingPart.quantity || '0')))}</div>
                          </div>
                        </div>
                        {/* FOTO DO ITEM (Márcio 13/12/2026): URL pública da foto; vira miniatura na quote do cliente e aqui. */}
                        <div><label className="block mb-1 text-sm text-gray-400">PHOTO URL</label>
                          <input type="url" placeholder="https://…" value={editingPart.image_url || ''} onChange={(e) => setEditingPart({ ...editingPart, image_url: e.target.value })} className={`${smallInputClass} w-full`} />
                        </div>
                        {/* PREÇO A CONFIRMAR (Márcio 13/12/2026): linha de US$ 0 que NÃO é cortesia — o papel diz TO BE CONFIRMED. */}
                        {!(parseFloat(editingPart.unit_price) > 0) && <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={!!editingPart.price_tbc} onChange={(e) => setEditingPart({ ...editingPart, price_tbc: e.target.checked })} /> PRICE TO BE CONFIRMED (the $0 line prints «TO BE CONFIRMED», not COURTESY)</label>}
                        {/* ESTORNO DO ITEM (14/set/2026): o mesmo seletor da despesa. Marcar grava SÓ cancel_status — o
                            item fica na invoice, riscado, e sai do sub-total, do grand total e do pending balance. */}
                        <div className="flex gap-3 max-w-md">
                          <CancelSelect value={editingPart.cancel_status || null} onChange={(v) => setEditingPart({ ...editingPart, cancel_status: v })} />
                        </div>
                        <div className="flex gap-3">
                          <button onClick={saveEditPart} className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-2xl font-bold text-lg">SAVE</button>
                          <button onClick={cancelEditPart} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
                        </div>
                      </div>
                    ) : (
                      <div className={`flex items-center justify-between gap-4 px-4 py-3 ${index < parts.length - 1 ? 'border-b border-gray-700' : ''}`}>
                        {part.image_url && <a href={part.image_url} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Open photo in a new tab"><img src={part.image_url} alt="" loading="lazy" className="w-12 h-12 object-cover rounded-lg border border-gray-600 bg-white" /></a>}
                        <div className="flex-1 min-w-0">
                          <p className={`text-base font-bold truncate ${partFora.has(part) ? 'text-gray-500' : (isQuote || isValidDate(part.payment_date || '')) ? '' : 'text-yellow-400'}`} title={part.description}>{part.description}{partFora.has(part) || isQuote || isValidDate(part.payment_date || '') ? '' : ' — PENDING'}</p>
                          {showPartNumbers && pnFor(part) && <p className="text-xs text-gray-500">PN: {pnFor(part)}</p>}
                          <p className={`text-sm text-gray-400 ${partFora.has(part) ? 'line-through' : ''}`}>{part.price_tbc && !(parseFloat(part.unit_price) > 0) ? 'TO BE CONFIRMED' : <>{formatUSD(parseFloat(part.unit_price))} × {part.quantity} = {formatUSD(getPartTotal(part))}</>}</p>
                          {(partFora.has(part) || !!part.cancel_status) && <div className="flex items-center gap-2 mt-1 flex-wrap"><CancelChip status={part.cancel_status} />{partFora.has(part) && <span className="text-xs text-gray-500 font-bold">OUT OF TOTALS</span>}</div>}
                        </div>
                        <div className="flex gap-2 shrink-0">
                          {!isQuote && <button onClick={() => togglePartPaid(index)} className={`${isValidDate(part.payment_date || '') ? 'bg-green-700 hover:bg-green-600' : 'bg-yellow-700 hover:bg-yellow-600'} px-3 py-1 rounded-xl font-bold text-sm`} title="Toggle paid">{isValidDate(part.payment_date || '') ? 'PAID' : 'PENDING'}</button>}
                          <button onClick={() => movePart(index, -1)} disabled={upDisabled} className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 disabled:cursor-not-allowed px-3 py-1 rounded-xl font-bold text-sm" title="Move up">▲</button>
                          <button onClick={() => movePart(index, 1)} disabled={downDisabled} className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 disabled:cursor-not-allowed px-3 py-1 rounded-xl font-bold text-sm" title="Move down">▼</button>
                          <button onClick={() => startEditPart(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                          <button onClick={() => removePart(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        </div>
                      </div>
                    )}
                      </div>
                    )}
                  </div>
                  )
                })}
              </div>
            )}
            <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
              <span className="text-gray-400 font-bold">ITEMS SUB-TOTAL</span>
              <span className="text-xl font-bold">{formatUSD(partsSubTotal)}</span>
            </div>
            <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
              <span className="font-bold text-lg">ITEMS TOTAL</span>
              <span className="text-2xl font-bold">{formatUSD(partsTotal)}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block mb-3 text-lg font-bold">SERVICES</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <input type="text" placeholder="Description" value={newService.description} onChange={(e) => setNewService({ ...newService, description: e.target.value })} className={inputClass} />
            <div className="flex gap-3 flex-wrap">
              <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">AMOUNT</label>
                <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newService.price} onChange={(e) => { if (isNumeric(e.target.value)) setNewService({ ...newService, price: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                </div>
              </div>
            </div>
            <div className="flex items-end gap-3">
              <button onClick={addService} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg shrink-0">+ ADD SERVICE</button>
            </div>
            {services.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {services.map((svc, index) => (
                  <div key={index}>
                    {editingServiceIndex === index ? (
                      <div className="p-4 space-y-3 bg-gray-800 border-l-4 border-blue-600">
                        <input type="text" value={editingService.description} onChange={(e) => setEditingService({ ...editingService, description: e.target.value })} className={inputClass} />
                        <div className="flex gap-3">
                          <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">AMOUNT</label>
                            <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                              <input type="text" inputMode="decimal" value={editingService.price} onChange={(e) => { if (isNumeric(e.target.value)) setEditingService({ ...editingService, price: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                            </div>
                          </div>
                        </div>
                        {/* TERCEIROS (Márcio 13/12/2026): serviço a US$ 0 feito por fora — o papel diz THIRD PARTY / TERCEIROS no lugar do tempo. */}
                        {!(parseFloat(editingService.price) > 0) && <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={!!editingService.third_party} onChange={(e) => setEditingService({ ...editingService, third_party: e.target.checked })} /> THIRD PARTY (the $0 line prints «THIRD PARTY» instead of the hours)</label>}
                        {duties.some(d => d.id) && (editingService.id ? <div><label className="block mb-1 text-sm text-gray-400">DUTIES OF THIS SERVICE — the client sees 2× their real hours here (display only, never in the price){editingService.duty_ids?.length ? ` · shows ${fmtServiceHours(Math.round(duties.filter(d => editingService.duty_ids!.includes(d.id)).reduce((t, d) => t + (d.estimated_seconds || 0), 0) / 3600 * 2 * 100) / 100)}` : ''}</label>
                          <div className="max-h-56 overflow-y-auto border border-gray-700 rounded-xl p-2 space-y-1">
                            {duties.filter(d => d.id).map(d => { const other = d.service_id && d.service_id !== editingService.id ? services.find(x => x.id === d.service_id) : null; return (
                              <label key={d.id} className="flex items-start gap-2 text-sm cursor-pointer">
                                <input type="checkbox" className="mt-1" checked={(editingService.duty_ids || []).includes(d.id)} onChange={(e) => setEditingService({ ...editingService, duty_ids: e.target.checked ? [...(editingService.duty_ids || []), d.id] : (editingService.duty_ids || []).filter(x => x !== d.id) })} />
                                <span>{d.description}<span className="text-gray-500">{d.estimated_seconds ? ` · ${dutyEstHours(d.estimated_seconds)} h` : ' · no estimate'}{other ? ` · now on «${other.description}»` : ''}</span></span>
                              </label>) })}
                          </div></div> : <p className="text-sm text-gray-500">Save the invoice first, then EDIT this service to pick its duties (hours shown = 2× the duties).</p>)}
                        <div className="flex gap-3">
                          <button onClick={saveEditService} className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-2xl font-bold text-lg">SAVE</button>
                          <button onClick={cancelEditService} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
                        </div>
                      </div>
                    ) : (
                      <div className={`flex items-center justify-between gap-4 px-4 py-3 ${index < services.length - 1 ? 'border-b border-gray-700' : ''}`}>
                        <div className="flex-1 min-w-0">
                          <p className={`text-base font-bold truncate ${(isQuote || isValidDate(svc.payment_date || '')) ? '' : 'text-yellow-400'}`} title={serviceDisplayName(svc.description)}>{serviceDisplayName(svc.description)}{(isQuote || isValidDate(svc.payment_date || '')) ? '' : ' — PENDING'}</p>
                          <p className="text-sm text-gray-400">{!svc.price || parseFloat(svc.price) === 0 ? (svc.third_party ? 'THIRD PARTY' : ZERO_SVC) : formatUSD(parseFloat(svc.price))}{svcHoursOf(svc.id) != null ? ` · ${fmtServiceHours(svcHoursOf(svc.id))} (2× the duties)` : ''}</p>
                          {!isQuote && <p className="text-sm text-gray-500">{isValidDate(svc.payment_date || '') ? `Paid: ${formatDate(svc.payment_date || '')}` : 'Not paid yet'}</p>}
                        </div>
                        <div className="flex gap-2 shrink-0">
                          {!isQuote && <button onClick={() => toggleServicePaid(index)} className={`${isValidDate(svc.payment_date || '') ? 'bg-green-700 hover:bg-green-600' : 'bg-yellow-700 hover:bg-yellow-600'} px-3 py-1 rounded-xl font-bold text-sm`} title="Toggle paid">{isValidDate(svc.payment_date || '') ? 'PAID' : 'PENDING'}</button>}
                          <button onClick={() => startEditService(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                          <button onClick={() => removeService(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
              <span className="font-bold text-lg">SERVICES TOTAL</span>
              <span className="text-2xl font-bold">{formatUSD(servicesTotal)}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block mb-2 text-lg font-bold">TARGET GRAND TOTAL</label>
          <div className="relative"><span className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400">$</span>
            <input type="text" inputMode="decimal" placeholder="0.00" value={targetGrandTotal} disabled={!!portalLock} title={portalLock ? 'locked by the sent revision — NEW REVISION on the quote screen' : undefined} onChange={(e) => { if (isNumeric(e.target.value)) setTargetGrandTotal(e.target.value) }} className={`${inputClass} pl-10`} />
          </div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-gray-400 font-bold">ITEMS + SERVICES TOTAL</span>
            <span className="text-xl font-bold">{formatUSD(partsAndServicesTotal)}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-gray-400 font-bold whitespace-nowrap">GLOBAL DISCOUNT</span>
            <div className="relative w-28">
              <input type="text" inputMode="decimal" value={globalDiscount} disabled={!!portalLock} title={portalLock ? 'locked by the sent revision — NEW REVISION on the quote screen' : undefined} onChange={(e) => { if (isNumeric(e.target.value)) setGlobalDiscount(e.target.value) }} className={`${smallInputClass} w-full pr-6`} placeholder="0.00" />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">%</span>
            </div>
            <span className="text-xl font-bold ml-auto text-red-400">- {formatUSD(globalDiscountAmount)}</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-gray-400 font-bold whitespace-nowrap">FL SALES TAX</span>
            <select value={flTaxOverride} disabled={!!portalLock} onChange={(e) => setFlTaxOverride(e.target.value)} className={`${smallInputClass} w-52`} title="By law: the car's OWNER & DESTINATION (or the client's address) decides. Exception: override with a written reason.">
              <option value="">BY LAW</option>
              <option value="TAXABLE">EXCEPTION · CHARGE</option>
              <option value="EXEMPT">EXCEPTION · EXEMPT</option>
            </select>
            {flTaxOverride && <input type="text" value={flTaxOverrideReason} onChange={(e) => setFlTaxOverrideReason(e.target.value)} className={`${smallInputClass} flex-1 min-w-[14rem]`} placeholder="Reason (required)" />}
            <span className={`text-xl font-bold ml-auto ${money.taxable ? '' : 'text-gray-500'}`}>{money.taxable ? formatUSD(floridaTaxesAmount) : 'EXEMPT'}</span>
          </div>
          <p className="text-sm text-gray-500 -mt-1">{FL_TAX_STATUS_LABEL[money.status]}{money.taxable ? ` · ${FL_TAX_RATE_LABEL} (6% Florida + 0.5% Orange County on the first $5,000 of each line) on ${formatUSD(money.taxBase)}` : ''}</p>
          <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
            <span className="font-bold text-xl">GRAND TOTAL</span>
            <span className="text-3xl font-bold">{formatUSD(grandTotal)}</span>
          </div>
        </div>

        {!isQuote && (
        <div>
          <label className="block mb-3 text-lg font-bold">INCOME</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <label className="flex items-center justify-center gap-2 w-full bg-indigo-700 hover:bg-indigo-600 px-5 py-3 rounded-2xl font-bold text-lg cursor-pointer">
              🧾 SCAN INCOME
              <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleScanPayment(e.target.files[0]) }} />
            </label>
            <div className="flex gap-3 flex-wrap">
              <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">AMOUNT</label>
                <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newPayment.amount} onChange={(e) => { if (isNumeric(e.target.value)) setNewPayment({ ...newPayment, amount: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                </div>
              </div>
            </div>
            <div className="flex gap-3 flex-wrap">
              <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">PAYMENT METHOD</label>
                <select value={newPayment.source} onChange={(e) => setNewPayment({ ...newPayment, source: e.target.value })} className={`${selectClass} w-full`}>
                  {['', ...methodsFor(newPayment.paid_to)].map(s => <option key={s} value={s}>{s}</option>)}
                  {newPayment.source && !methodsFor(newPayment.paid_to).includes(newPayment.source) && <option value={newPayment.source}>{newPayment.source}</option>}
                </select>
              </div>
              <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">PAID TO</label>
                <select value={newPayment.paid_to || 'GZ28US'} onChange={(e) => setNewPayment({ ...newPayment, paid_to: e.target.value })} className={`${selectClass} w-full`}>
                  {PAID_TO_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  {newPayment.paid_to && !(PAID_TO_OPTIONS as readonly string[]).includes(newPayment.paid_to) && <option value={newPayment.paid_to}>{newPayment.paid_to}</option>}
                </select>
              </div>
            </div>
            {isBR(newPayment.paid_to) && (
              <div className="flex gap-3 items-end">
                <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">AMOUNT (R$)</label>
                  <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">R$</span>
                    <input type="text" inputMode="decimal" placeholder="0.00" value={newPayment.amount_brl || ''} onChange={(e) => { if (isNumeric(e.target.value)) setNewPayment({ ...newPayment, amount_brl: e.target.value }) }} className={`${smallInputClass} w-full pl-12`} />
                  </div>
                </div>
                <p className="text-sm text-gray-400 pb-3 whitespace-nowrap">{brlRate(newPayment.amount, newPayment.amount_brl || '')}</p>
              </div>
            )}
            <div>
              <label className="block mb-1 text-sm text-gray-400">WHEN</label>
              <select value={newPayment.date_label || 'DATE'} onChange={(e) => { const v = e.target.value; if (v === 'DATE') setNewPayment({ ...newPayment, date_label: '' }); else setNewPayment({ ...newPayment, date_label: v, payment_date: '' }) }} className={`${selectClass} w-full`}>
                <option value="DATE">DATE</option>
                <option value="ARRIVAL">ARRIVAL</option>
                <option value="CONCLUSION">CONCLUSION</option>
              </select>
              {!newPayment.date_label && <div className="mt-2"><DatePicker label="DATE" value={newPayment.payment_date} onChange={(v) => setNewPayment({ ...newPayment, payment_date: v })} /></div>}
            </div>
            <div>
              <label className="block mb-1 text-sm text-gray-400">DESCRIPTION</label>
              <input type="text" value={newPayment.description} onChange={(e) => setNewPayment({ ...newPayment, description: e.target.value })} className={inputClass} placeholder="Optional note" />
            </div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={addPayment} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">+ ADD INCOME</button>
              {/* Sempre visível: cinza quando os incomes já cobrem o grand
                  total — botão que some parece botão que sumiu (Márcio, 20/ago). */}
              <button onClick={() => addPendingBalanceIncome(-pendingBalance)} disabled={pendingBalance >= -0.005}
                title={pendingBalance >= -0.005 ? 'Incomes já cobrem o grand total — nada pendente a adicionar' : undefined}
                className={pendingBalance < -0.005
                  ? 'bg-amber-700 hover:bg-amber-600 px-5 py-3 rounded-2xl font-bold text-lg'
                  : 'bg-gray-800 text-gray-500 border border-gray-700 px-5 py-3 rounded-2xl font-bold text-lg cursor-not-allowed'}>
                {pendingBalance < -0.005 ? `ADD PENDING BALANCE (${formatUSD(-pendingBalance)})` : 'ADD PENDING BALANCE — NADA PENDENTE'}
              </button>
            </div>
            {payments.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {payments.map((payment, index) => {
                  const status = paymentStatus(payment)
                  const statusColor = status === 'PAID' ? 'text-green-400' : status === 'DELAYED' ? 'text-red-400' : 'text-yellow-400'
                  const isPaid = status === 'PAID'
                  return (
                    <div key={index}>
                      {editingPaymentIndex === index ? (
                        <div className="p-4 space-y-3 bg-gray-800 border-l-4 border-blue-600">
                          <div className="flex gap-3">
                            <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">AMOUNT</label>
                              <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                                <input type="text" inputMode="decimal" value={editingPayment.amount} onChange={(e) => { if (isNumeric(e.target.value)) setEditingPayment({ ...editingPayment, amount: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                              </div>
                            </div>
                          </div>
                          <div className="flex gap-3 flex-wrap">
                            <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">PAYMENT METHOD</label>
                              <select value={editingPayment.source} onChange={(e) => setEditingPayment({ ...editingPayment, source: e.target.value })} className={`${selectClass} w-full`}>
                                {['', ...methodsFor(editingPayment.paid_to)].map(s => <option key={s} value={s}>{s}</option>)}
                                {editingPayment.source && !methodsFor(editingPayment.paid_to).includes(editingPayment.source) && <option value={editingPayment.source}>{editingPayment.source}</option>}
                              </select>
                            </div>
                            <div className="flex-1 min-w-[8rem]"><label className="block mb-1 text-sm text-gray-400">PAID TO</label>
                              <select value={editingPayment.paid_to || 'GZ28US'} onChange={(e) => setEditingPayment({ ...editingPayment, paid_to: e.target.value })} className={`${selectClass} w-full`}>
                                {PAID_TO_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                                {editingPayment.paid_to && !(PAID_TO_OPTIONS as readonly string[]).includes(editingPayment.paid_to) && <option value={editingPayment.paid_to}>{editingPayment.paid_to}</option>}
                              </select>
                            </div>
                          </div>
                          {isBR(editingPayment.paid_to) && (
                            <div className="flex gap-3 items-end">
                              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">AMOUNT (R$)</label>
                                <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">R$</span>
                                  <input type="text" inputMode="decimal" placeholder="0.00" value={editingPayment.amount_brl || ''} onChange={(e) => { if (isNumeric(e.target.value)) setEditingPayment({ ...editingPayment, amount_brl: e.target.value }) }} className={`${smallInputClass} w-full pl-12`} />
                                </div>
                              </div>
                              <p className="text-sm text-gray-400 pb-3 whitespace-nowrap">{brlRate(editingPayment.amount, editingPayment.amount_brl || '')}</p>
                            </div>
                          )}
                          <div>
                            <label className="block mb-1 text-sm text-gray-400">WHEN</label>
                            <select value={editingPayment.date_label || 'DATE'} onChange={(e) => { const v = e.target.value; if (v === 'DATE') setEditingPayment({ ...editingPayment, date_label: '' }); else setEditingPayment({ ...editingPayment, date_label: v, payment_date: '' }) }} className={`${selectClass} w-full`}>
                              <option value="DATE">DATE</option>
                              <option value="ARRIVAL">ARRIVAL</option>
                              <option value="CONCLUSION">CONCLUSION</option>
                            </select>
                            {!editingPayment.date_label && <div className="mt-2"><DatePicker label="DATE" value={editingPayment.payment_date} onChange={(v) => setEditingPayment({ ...editingPayment, payment_date: v })} /></div>}
                          </div>
                          <div>
                            <label className="block mb-1 text-sm text-gray-400">DESCRIPTION</label>
                            <input type="text" value={editingPayment.description} onChange={(e) => setEditingPayment({ ...editingPayment, description: e.target.value })} className={`${smallInputClass} w-full`} placeholder="Optional note" />
                          </div>
                          <div>
                            <label className="block mb-1 text-sm text-gray-400">RECEIPTS</label>
                            <label className={`inline-flex items-center gap-2 bg-gray-600 hover:bg-gray-500 px-3 py-2 rounded-xl font-bold text-sm ${uploadingIncomeReceipt ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}>
                              {uploadingIncomeReceipt ? 'UPLOADING…' : '📎 ADD FILES'}
                              <input type="file" accept="image/*,.pdf" multiple className="hidden" disabled={uploadingIncomeReceipt} onChange={(e) => { if (e.target.files?.length) uploadReceiptsToEditingPayment(e.target.files); e.target.value = '' }} />
                            </label>
                            {urlsDoRecibo(editingPayment.receipt_url).length > 0 && (
                              <div className="mt-2 space-y-1">
                                {urlsDoRecibo(editingPayment.receipt_url).map((url, ui) => {
                                  const kind = editingPayment.receipt_kinds?.[url]
                                  const ask = receiptTypeRequired(editingPayment.paid_to) && incomeUploads.includes(url) && !kind
                                  return (
                                    <div key={ui} className="flex items-center gap-2">
                                      <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 text-sm flex-1 truncate" title={nomeDoArquivo(url)}>File {ui + 1}</a>
                                      <select value={kind || ''} onChange={(e) => setEditingPaymentKind(url, e.target.value as ReceiptKind | '')}
                                        className={`bg-gray-900 border rounded-xl px-2 py-1 text-sm ${ask ? 'border-amber-500 text-amber-300' : 'border-gray-600'}`}>
                                        <option value="">{ask ? 'TYPE?' : '— no type —'}</option>
                                        {RECEIPT_KINDS.map(k => <option key={k} value={k}>{RECEIPT_KIND_LABEL[k]}</option>)}
                                      </select>
                                      <button onClick={() => removeReceiptFromEditingPayment(ui)} className="text-red-400 hover:text-red-300 text-xs font-bold px-2">✕</button>
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                            {isBR(editingPayment.paid_to) && <p className="mt-1 text-xs text-amber-300">PAID TO {editingPayment.paid_to}: tag the PIX/TED that landed in Brazil as BR entry — the app copies it to the BR mirror and swaps it for the Regions entry when the remittance arrives.</p>}
                            {isShoppingInvoice && <p className="mt-1 text-xs text-amber-300">006.N: tag the wire/Zelle that landed at Regions as Regions entry — on a remittance piece only that file crosses to the covered incomes; untyped files never cross.</p>}
                          </div>
                          <div className="flex gap-3">
                            <button onClick={saveEditPayment} className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-2xl font-bold text-lg">SAVE</button>
                            <button onClick={cancelEditPayment} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
                          </div>
                        </div>
                      ) : (
                        <div className={`flex items-center justify-between gap-4 px-4 py-3 ${index < payments.length - 1 ? 'border-b border-gray-700' : ''}`}>
                          <div className="flex-1 min-w-0">
                            <p className={`text-base font-bold ${statusColor}`}>{formatUSD(parseFloat(payment.amount))} — {status}</p>
                            <p className="text-sm text-gray-400">{[payment.source, isBR(payment.paid_to) ? `→ PAID TO ${payment.paid_to}` : ''].filter(Boolean).join(' · ')}{isBR(payment.paid_to) && payment.amount_brl ? ` · R$ ${(parseFloat(payment.amount_brl) || 0).toFixed(2)}` : ''}{payment.date_label ? ` — ${payment.date_label}` : payment.payment_date ? ` — ${formatDate(payment.payment_date)}` : ''}</p>
                            {isPaid && <p className="text-sm text-green-400">Paid: {formatTsDate(payment.paid_at)}</p>}
                            {payment.description && <p className="text-sm text-gray-500 truncate" title={payment.description}>{payment.description}</p>}
                            {payment.id && !isQuote && !isClient && <IncomeStripe invoiceId={invoiceId} incomeId={payment.id} isPaid={isPaid} />}
                          </div>
                          <div className="flex gap-2 shrink-0">
                            {urlsDoRecibo(payment.receipt_url).map((url, ui, all) => {
                              const k = payment.receipt_kinds?.[url]
                              const color = k === 'BR_ENTRY' ? 'bg-amber-700 hover:bg-amber-600' : k === 'REGIONS_ENTRY' ? 'bg-emerald-700 hover:bg-emerald-600' : 'bg-purple-700 hover:bg-purple-600'
                              return <a key={ui} href={url} target="_blank" rel="noopener noreferrer" title={k ? RECEIPT_KIND_LABEL[k] : 'Receipt with no type'} className={`${color} px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap`}>{k ? RECEIPT_KIND_CHIP[k] : all.length > 1 ? `DOC ${ui + 1}` : 'DOC'}</a>
                            })}
                            {status === 'DELAYED' && (
                              <button
                                onClick={() => remindClient(payment, index)}
                                disabled={remindingIndex === index}
                                title="Send the client a payment reminder by their preferred method"
                                className={`px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap disabled:opacity-60 ${remindedIndex === index ? 'bg-green-600' : 'bg-amber-600 hover:bg-amber-500'}`}
                              >
                                {remindingIndex === index ? '…' : remindedIndex === index ? '✓ SENT' : 'REMIND'}
                              </button>
                            )}
                            <button
                              onClick={() => togglePaid(index)}
                              className={`px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap ${isPaid ? 'bg-green-700 hover:bg-green-600' : 'bg-gray-600 hover:bg-gray-500'}`}
                            >
                              {isPaid ? 'PAID' : 'UNPAID'}
                            </button>
                            <button onClick={() => startEditPayment(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                            <button onClick={() => removePayment(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            <div className="border-t border-gray-700 pt-3 flex justify-between items-center">
              <span className="text-gray-400 font-bold">TOTAL PAID</span>
              <span className="text-xl font-bold">{formatUSD(totalPaid)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400 font-bold">PENDING BALANCE</span>
              <span className={`text-xl font-bold ${pendingBalance < -0.005 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(pendingBalance)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="font-bold text-lg">BALANCE</span>
              <span className={`text-2xl font-bold ${balance < -0.005 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(balance)}</span>
            </div>
          </div>
        </div>
        )}

        <div>
          <label className="block mb-3 text-lg font-bold">NOTES</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <textarea placeholder="Enter a note..." value={newNote} onChange={(e) => setNewNote(e.target.value)} rows={3} className="w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-3 text-lg resize-none" />
            <button onClick={addNote} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">+ ADD NOTE</button>
            {notes.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {notes.map((n, index) => (
                  <div key={index}>
                    {editingNoteIndex === index ? (
                      <div className="p-4 space-y-3 bg-gray-800 border-l-4 border-blue-600">
                        <textarea value={editingNote} onChange={(e) => setEditingNote(e.target.value)} rows={3} className="w-full bg-gray-900 border border-gray-600 rounded-2xl px-4 py-3 text-lg resize-none" />
                        <div className="flex gap-3">
                          <button onClick={saveEditNote} className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-2xl font-bold text-lg">SAVE</button>
                          <button onClick={cancelEditNote} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
                        </div>
                      </div>
                    ) : (
                      <div className={`flex items-start justify-between gap-4 px-4 py-3 ${index < notes.length - 1 ? 'border-b border-gray-700' : ''}`}>
                        <p className="flex-1 text-base text-gray-300 whitespace-pre-wrap">{n.note}</p>
                        <div className="flex gap-2 shrink-0">
                          <button onClick={() => startEditNote(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                          <button onClick={() => removeNote(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {!isClient && !isQuote && <DatePicker label="EXPECTED CONCLUSION (previsão)" value={expectedConclusionDate} onChange={setExpectedConclusionDate} />}
        {!isClient && isValidDate(entryDate) && <DatePicker label="CONCLUSION DATE" value={conclusionDate} onChange={setConclusionDate} />}
        {!isClient && !isQuote && <DatePicker label="DELIVERY DATE" value={deliveryDate} onChange={setDeliveryDate} />}

        {!isClient && (
        <div>
          <label className="block mb-3 text-lg font-bold">ITEMS TO INVENTORY</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <p className="text-sm text-gray-400">Items removed from this car that go into our inventory as DONATED — at ZERO cost, listed at their MSRP (the price another car sells it at when it pulls the part from stock).</p>
            <input type="text" placeholder="Description" value={newPartToStock.description} onChange={(e) => setNewPartToStock({ ...newPartToStock, description: e.target.value })} className={inputClass} />
            <div className="flex gap-3">
              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">MSRP</label>
                <div className="relative"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input type="text" inputMode="decimal" placeholder="0.00" value={newPartToStock.unit_price} onChange={(e) => { if (isNumeric(e.target.value)) setNewPartToStock({ ...newPartToStock, unit_price: e.target.value }) }} className={`${smallInputClass} w-full pl-8`} />
                </div>
              </div>
              <div className="flex-1"><label className="block mb-1 text-sm text-gray-400">QUANTITY</label>
                <input type="text" inputMode="decimal" placeholder="1" value={newPartToStock.quantity} onChange={(e) => { if (isNumeric(e.target.value)) setNewPartToStock({ ...newPartToStock, quantity: e.target.value }) }} className={`${smallInputClass} w-full`} />
              </div>
            </div>
            <DatePicker label="DATE" value={newPartToStock.date} onChange={(v) => setNewPartToStock({ ...newPartToStock, date: v })} />
            <button onClick={addPartToStock} className="bg-orange-700 hover:bg-orange-600 px-5 py-3 rounded-2xl font-bold text-lg">+ ADD TO INVENTORY</button>

            {partsToStock.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {partsToStock.map((p, index) => (
                  <div key={index} className={`flex items-center justify-between gap-4 px-4 py-3 ${index < partsToStock.length - 1 ? 'border-b border-gray-700' : ''}`}>
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-bold truncate text-orange-400" title={p.description}>{p.description}</p>
                      <p className="text-sm text-orange-400">Qty: {p.quantity} × {formatUSD(parseFloat(p.unit_price) || 0)} — {formatDate(p.date)}</p>
                    </div>
                    <button onClick={() => removePartToStock(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm shrink-0">REMOVE</button>
                  </div>
                ))}
              </div>
            )}

            {savedPartsToStock.length > 0 && (
              <div className="border-t border-gray-700 pt-3">
                <p className="text-sm text-gray-500 mb-2">Actual TRACKING of PARTS</p>
                <div className="border border-gray-700 rounded-2xl overflow-hidden">
                  {savedPartsToStock.map((p, index) => {
                    return (
                    <div key={index} className={`flex items-center gap-4 px-4 py-3 ${index < savedPartsToStock.length - 1 ? 'border-b border-gray-700' : ''}`}>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-bold truncate text-orange-300" title={p.description}>{p.description}</p>
                        <p className="text-sm text-orange-300">Qty: {p.quantity} × MSRP {formatUSD(parseFloat(p.unit_price) || 0)} — {formatDate(p.date)}</p>
                        <p className="text-sm font-bold text-sky-300">📦 DONATED TO STOCK — at zero cost</p>
                      </div>
                    </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {/* DUTIES — tasks on this invoice matched to the STAFF member who executes them. */}
        <div>
          <label className="block mb-3 text-lg font-bold">DUTIES</label>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            <p className="text-sm text-gray-400">Duties to be done on this invoice, each matched to the STAFF member who will execute it.</p>
            <div className="flex gap-3 flex-wrap">
              <select value={newDuty.order} onChange={(e) => setNewDuty({ ...newDuty, order: e.target.value })} className={selectClass} title="Order (01–15)">
                <option value="">—</option>
                {Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
              {isHeraldoDuty(newDuty.staff_id)
                ? <TuningStatusField log={newDuty.tuning_log || []} onChange={(tuning_log) => setNewDuty({ ...newDuty, tuning_log })} />
                : <input type="text" list="duty-options" placeholder="Duty description — type to search" value={newDuty.description} onChange={(e) => setNewDuty({ ...newDuty, description: e.target.value })} className={`${smallInputClass} flex-1 min-w-[14rem]`} />}
              <input type="text" inputMode="decimal" placeholder="Est. h" value={newDuty.est} onChange={(e) => setNewDuty({ ...newDuty, est: e.target.value })} className={`${smallInputClass} w-24`} title="Estimated hours for this duty" />
              <datalist id="duty-options">{dutySuggestions.map(d => <option key={d} value={d} />)}</datalist>
              <select value={newDuty.staff_id} onChange={(e) => setNewDuty({ ...newDuty, staff_id: e.target.value })} className={`${selectClass} min-w-[12rem]`}>
                <option value="">— STAFF —</option>
                {staffList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={newDuty.priority} onChange={(e) => setNewDuty({ ...newDuty, priority: e.target.value })} className={selectClass} title="Priority">
                <option value="0">Block Priority 0</option>
                <option value="1">Block Priority 1</option>
                <option value="2">Block Priority 2</option>
                <option value="3">Block Priority 3</option>
                <option value="4">Block Priority 4</option>
                <option value="STANDBY">Block StandBy</option>
              </select>
            </div>
            <button onClick={addDuty} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">+ ADD DUTY</button>
            {duties.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-hidden mt-2">
                {duties.map((d, index) => (
                  <div key={d.id}>
                    {editingDutyIndex === index ? (
                      <div className="p-4 space-y-3 bg-gray-800 border-l-4 border-blue-600">
                        <div className="flex gap-3">
                          <select value={editingDuty.order} onChange={(e) => setEditingDuty({ ...editingDuty, order: e.target.value })} className={`${selectClass} shrink-0`} title="Order (01–15)">
                            <option value="">—</option>
                            {Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')).map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                          {isHeraldoDuty(editingDuty.staff_id, editingDuty.description) ? <div className="flex-1 self-center"><TuningStatusField log={d.tuning_log || []} onChange={(log) => void setTuningLog(d.id, log)} title={d.description} /></div> : <input type="text" list="duty-options" value={editingDuty.description} onChange={(e) => setEditingDuty({ ...editingDuty, description: e.target.value })} className={`${smallInputClass} flex-1`} />}
                          <input type="text" inputMode="decimal" placeholder="Est. h" value={editingDuty.est} onChange={(e) => setEditingDuty({ ...editingDuty, est: e.target.value })} className={`${smallInputClass} w-24 shrink-0`} title="Estimated hours for this duty" />
                        </div>
                        <div className="flex gap-3">
                          <select value={editingDuty.staff_id} onChange={(e) => setEditingDuty({ ...editingDuty, staff_id: e.target.value })} className={`${selectClass} flex-1 min-w-0`}>
                            <option value="">— STAFF —</option>
                            {staffList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                          <select value={editingDuty.priority} onChange={(e) => setEditingDuty({ ...editingDuty, priority: e.target.value })} className={`${selectClass} shrink-0`}>
                            <option value="0">Block Priority 0</option>
                            <option value="1">Block Priority 1</option>
                            <option value="2">Block Priority 2</option>
                            <option value="3">Block Priority 3</option>
                            <option value="4">Block Priority 4</option>
                            <option value="STANDBY">Block StandBy</option>
                          </select>
                        </div>
                        <div className="flex gap-3">
                          <button onClick={saveEditDuty} className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-2xl font-bold text-lg">SAVE</button>
                          <button onClick={() => setEditingDutyIndex(null)} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
                        </div>
                      </div>
                    ) : (
                      <div className={`flex items-center justify-between gap-4 px-4 py-3 ${isHeraldoDuty(d.staff_id, d.description) ? 'flex-wrap' : ''} ${index < duties.length - 1 ? 'border-b border-gray-700' : ''}`}>
                        <div className={isHeraldoDuty(d.staff_id, d.description) ? 'flex-1 min-w-[22rem]' : 'flex-1 min-w-0'}>
                          <div className={`flex items-center gap-2 min-w-0 ${isHeraldoDuty(d.staff_id, d.description) ? 'flex-wrap mb-1' : ''}`}>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${dutyPriorityBadge(d.priority).cls}`}>{dutyPriorityBadge(d.priority).label}</span>
                            {isHeraldoDuty(d.staff_id, d.description) ? <TuningStatusField log={d.tuning_log || []} onChange={(log) => void setTuningLog(d.id, log)} title={d.description} />
                            : <p className={`text-base font-bold truncate ${d.done ? 'text-green-400 line-through' : dutyTextColor(d.priority)}`} title={d.description}>{d.description}</p>}
                          </div>
                          <p className="text-sm text-purple-300">👤 {staffName(d.staff_id)}{isHeraldoDuty(d.staff_id, d.description) ? <span className="text-gray-400"> · {d.description}</span> : null}</p>
                        </div>
                        {/* Coluna do TEMPO PREVISTO, igual à do pack. */}
                        <span className="w-20 shrink-0 text-right text-sm font-bold text-gray-200 tabular-nums" title="Estimated time">{fmtDutyEst(d.estimated_seconds)}</span>
                        <div className="flex gap-2 shrink-0">
                          <button onClick={() => toggleDutyDone(index)} className={`px-3 py-1 rounded-xl font-bold text-sm whitespace-nowrap ${d.done ? 'bg-green-700 hover:bg-green-600' : 'bg-yellow-700 hover:bg-yellow-600'}`}>{d.done ? 'DONE' : 'TO DO'}</button>
                          <button onClick={() => startEditDuty(index)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                          <button onClick={() => removeDuty(index)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        </div>
                        {isHeraldoDuty(d.staff_id, d.description) && <div className="w-full"><TuningTimeline log={d.tuning_log || []} hours={(d.estimated_seconds || 0) / 3600} promised={d.tuning_promised ?? null} invoicePromised={expectedConclusionDate || deliveryDate || null} crank={crank} onLog={(log) => void setTuningLog(d.id, log)} onPromised={(p) => void setTuningPromised(d.id, p)} /></div>}
                      </div>
                    )}
                  </div>
                ))}
                {duties.some(d => d.estimated_seconds) && (
                  <div className="flex items-center justify-between gap-4 px-4 py-3 border-t-2 border-gray-600 bg-gray-800/60">
                    <span className="text-sm font-bold text-gray-400 uppercase tracking-wide flex-1">⏱ Estimated Total</span>
                    <span className="w-20 shrink-0 text-right text-base font-bold text-gray-100 tabular-nums">{fmtDutyEst(duties.reduce((t, d) => t + (Number(d.estimated_seconds) || 0), 0))}</span>
                    <span className="shrink-0 w-[13.5rem]" />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Fixed action bar — keeps both SAVE buttons reachable without scrolling the
          whole invoice. z-40 is below the modal layer (z-50) so dialogs cover
          it when open. The page itself uses pb-32 so the last visible section
          doesn't slip under this bar. */}
      <div className="fixed bottom-0 left-0 right-0 bg-black/95 backdrop-blur border-t border-gray-800 p-4 z-40">
        <div className="max-w-2xl mx-auto px-8 flex items-center gap-4">
          <div className="shrink-0 text-xs leading-tight">
            <div className="flex justify-between items-baseline gap-3"><span className="text-sm text-gray-400 font-bold">GRAND TOTAL</span><span className="text-xl font-bold">{formatUSD(grandTotal)}</span></div>
            {!isQuote && <div className="flex justify-between gap-3"><span className="text-gray-400 font-bold">CURRENT CASH FLOW</span><span className={`font-bold ${profitColor(currentProfit)}`}>{formatUSD(currentProfit)} / {currentProfitPct.toFixed(1)}%</span></div>}
            <div className="flex justify-between items-baseline gap-3">
              <span className="text-sm text-gray-400 font-bold" title={staffCost > 0 ? `grand total − expenses − staff cost (${fmtDutyEst(sumEstimatedSeconds(duties))} at ${formatUSD(fixedMember?.hourly || 0)}/h = ${formatUSD(staffCost)})` : 'grand total − expenses'}>FINAL MARKUP</span>
              <span className={`text-xl font-bold ${profitColor(finalProfit)}`}>{formatUSD(finalProfit)} / {finalProfitPct.toFixed(1)}%</span>
            </div>
          </div>
          <button type="button" onClick={() => window.history.back()} className="text-gray-400 text-xl">Cancel</button>
          {/* SAVE keeps you in the editor (the row above confirms it landed);
              SAVE & EXIT is the old SAVE CHANGES — it writes and goes back. */}
          <button
            onClick={() => handleSave(false)}
            disabled={savingInvoice}
            className={`flex-1 px-6 py-4 rounded-2xl text-xl font-bold disabled:opacity-50 ${savedFlash ? 'bg-green-600' : 'bg-gray-700 hover:bg-gray-600'}`}
          >
            {savingInvoice ? 'SAVING…' : savedFlash ? '✓ SAVED' : 'SAVE'}
          </button>
          <button
            onClick={() => handleSave(true)}
            disabled={savingInvoice}
            className="flex-1 bg-green-700 hover:bg-green-600 disabled:opacity-50 px-6 py-4 rounded-2xl text-xl font-bold"
          >
            SAVE &amp; EXIT
          </button>
        </div>
      </div>
    </main>
  )
}
