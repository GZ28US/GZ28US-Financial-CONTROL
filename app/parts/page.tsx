'use client'

import { useEffect, useState } from 'react'
import Header from '@/components/Header'
import DatePicker from '@/components/DatePicker'
import { supabase } from '@/lib/supabase'
import { formatUSD, BASE_PATH, partMatches, partStatusBadge, isLockedPart } from '@/lib/utils'
import { sessionHeaders } from '@/components/BankReconcileCard'
import { enrollParts, enrollOne, normPN } from '@/lib/partsDb'
import { fileForScan, scanCurrencyFx } from '@/lib/scanFile'
import { matchSupplier, supplierDirectoryFrom } from '@/lib/supplierMatch'
import { ShopImagePicker, ShopThumb } from '@/components/PackBits'
import { carData, yearsForSpec } from '@/lib/carData'
import { fitCars, fitCarLabel, hasFitment, isUniversal, fitmentSearchText, type FitCar, type FitEntry } from '@/lib/fitment'

type Part = {
  id: string
  // GZ28 SHOP LOCKED (04/10/2026): peça da vitrine da loja — só a sessão Parts & Packs mexe; aqui não tem EDIT, REMOVE nem cadeado.
  shop_locked?: boolean | null
  // FOTO da peça (07/10/2026): cópia da foto do fornecedor no bucket público shop-images/parts/ — a loja e os packs leem daqui.
  image_url?: string | null
  item: string
  part_number: string | null
  alias: string | null
  supplier: string | null
  // MARKET this row belongs to. This app is the DOLLAR market and filters BRL rows out
  // at the query — reais rows are GZ28BR's (BRL features live only in the BR app).
  currency: string | null
  unit_price: number | null
  tax: number | null
  extra: number | null
  quantity: number | null
  purchase_date: string | null
  is_extra: boolean
  category: string | null
  source_type: string | null
  donor: string | null
  notes: string | null
  map_price: number | null
  shipping: number | null
  handling: number | null
  part_discount: number | null
  // MÃO DE OBRA DA PEÇA (17/11/2026): horas para instalar UMA unidade e o que o cliente paga por isso (USD). Nulo = não cadastrada.
  labor_hours?: number | null
  labor_price?: number | null
  // FITMENT (06/12/2026): carros em que a peça serve — lib/fitment.ts. [] = sem fitment ainda.
  fitment?: FitEntry[] | null
  weight_lbs: number | null
  dealer_supplier: string | null
  is_kit?: boolean
  kit_items?: { part_number?: string | null; item?: string; quantity: number }[]
  // ORIGEM é source_type (SCAN/HUNT/MANUAL/INVOICE); cadeado é locked_at; kit é is_kit (untangle 24/ago).
  // LOCKED = purchase-validated catalog: frozen, not editable/removable in the
  // app, and enrollOne NEVER touches it (user law 05/aug/2026).
}

const numOf = (s: string) => { const n = parseFloat(String(s).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0 }

export default function PartsPage() {
  const [parts, setParts] = useState<Part[]>([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  // REVIEW SCANNED ITEMS — every item read off the document, editable before
  // anything is enrolled into the parts database.
  const [scannedItems, setScannedItems] = useState<{
    supplier: string
    date: string
    // cost_derived: o preco desta linha saiu de RATEIO, nao do papel. Some no
    // instante em que ele digita o valor certo — corrigido a mao passa a valer.
    items: { item: string; part_number: string; alias: string; unit_price: string; quantity: string; tax: string; extra: string; item_discount: string; list_price: string; weight_lbs: string; cost_derived?: boolean }[]
  } | null>(null)
  const [enrolling, setEnrolling] = useState(false)
  const [search, setSearch] = useState('')
  const [costFilter, setCostFilter] = useState(false)
  // The part whose OUR cost is being filled, plus its editor fields.
  const [editPart, setEditPart] = useState<Part | null>(null)
  const [ecOur, setEcOur] = useState('')
  const [ecShip, setEcShip] = useState('')
  const [ecHand, setEcHand] = useState('')
  // LABOR modal — a mão de obra de instalação da peça (parts_database.labor_hours / labor_price).
  const [laborPart, setLaborPart] = useState<Part | null>(null)
  // FITMENT: editor de carros da peça + filtro «sem fitment» + quais linhas mostram a lista inteira.
  const [fitPart, setFitPart] = useState<Part | null>(null)
  const [fitDraft, setFitDraft] = useState<FitEntry[]>([])
  const [fitPick, setFitPick] = useState<{ m: string; b: string; mo: string; v: string; ys: number[] }>({ m: '', b: '', mo: '', v: '', ys: [] })
  const [noFitFilter, setNoFitFilter] = useState(false)
  const [fitOpen, setFitOpen] = useState<Set<string>>(new Set())
  const [lbHours, setLbHours] = useState('')
  const [lbPrice, setLbPrice] = useState('')
  // Manual ADD PART modal (source_type = MANUAL).
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [naItem, setNaItem] = useState('')
  const [naPn, setNaPn] = useState('')
  const [naSupplier, setNaSupplier] = useState('')
  // Suppliers DB for the SUPPLIER typeahead (must resolve to an existing supplier).
  const [naSuppliers, setNaSuppliers] = useState<{ name: string; aliases: string }[]>([])
  const [naPrice, setNaPrice] = useState('')
  const [naQty, setNaQty] = useState('1')
  const [naDate, setNaDate] = useState('')
  const [naAlias, setNaAlias] = useState('')
  const [naNotes, setNaNotes] = useState('')
  // ADD/EDIT KIT modal — a kit bundles member parts (by part number) + quantities.
  const [showKit, setShowKit] = useState(false)
  const [kitId, setKitId] = useState<string | null>(null)
  const [kitName, setKitName] = useState('')
  const [kitMembers, setKitMembers] = useState<{ part_number: string | null; item: string; quantity: string }[]>([])
  const [kitSearch, setKitSearch] = useState('')
  const [kitAddQty, setKitAddQty] = useState<Record<string, string>>({})
  const [expandedKits, setExpandedKits] = useState<Set<string>>(new Set())
  // When arriving from a supplier's PARTS button (?supplierId=…) we restrict the
  // list to that supplier's parts, matching its name + aliases (normalized).
  const [supplierFilter, setSupplierFilter] = useState<{ name: string; variants: Set<string> } | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sid = new URLSearchParams(window.location.search).get('supplierId')
      if (sid) loadSupplierFilter(sid)
    }
    load()
  }, [])

  async function loadSupplierFilter(id: string) {
    const { data } = await supabase.from('suppliers').select('name, aliases').eq('id', id).maybeSingle()
    if (!data) return
    const norm = (s: any) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const variants = new Set<string>()
    if (norm(data.name)) variants.add(norm(data.name))
    ;(data.aliases || '').split(/[\n,]/).forEach((a: string) => { const n = norm(a); if (n) variants.add(n) })
    setSupplierFilter({ name: data.name || '', variants })
  }

  async function load() {
    const { data } = await supabase.from('parts_database').select('*').neq('currency', 'BRL').order('created_at', { ascending: false, nullsFirst: false })
    setParts((data || []) as Part[])
    const { data: sup } = await supabase.from('suppliers').select('name, aliases')
    setNaSuppliers((sup || []).map((s: any) => ({ name: s.name || '', aliases: s.aliases || '' })))
    setLoading(false)
  }

  // True when `name` matches a supplier in the DB (by name or alias). The SUPPLIER
  // field must resolve to a real supplier — free-typed names are rejected (empty is ok).
  function supplierKnown(name: string) {
    const n = (name || '').trim().toLowerCase()
    if (!n) return false
    return naSuppliers.some(s =>
      s.name.trim().toLowerCase() === n ||
      (s.aliases || '').split(/[,;\n]/).map(a => a.trim().toLowerCase()).filter(Boolean).includes(n)
    )
  }

  function setAlias(id: string, value: string) {
    setParts(prev => prev.map(p => p.id === id ? { ...p, alias: value } : p))
  }

  async function saveAlias(p: Part) {
    const { error } = await supabase.from('parts_database').update({ alias: (p.alias || '').trim() || null, updated_at: new Date().toISOString() }).eq('id', p.id)
    if (error) { alert(error.message); return }
  }

  // Troca a foto: a imagem nova já está no bucket (ShopImagePicker → /api/shop-images); aqui só a peça passa a apontar para ela.
  // Peça GZ28 SHOP LOCKED ou 🔒 TRAVADA não chega aqui (sem botão) — e o banco recusaria a travada da loja de qualquer jeito.
  async function savePhoto(p: Part, url: string) {
    const { error } = await supabase.from('parts_database').update({ image_url: url, updated_at: new Date().toISOString() }).eq('id', p.id)
    if (error) { alert(error.message); return }
    setParts(prev => prev.map(x => x.id === p.id ? { ...x, image_url: url } : x))
  }

  async function removePart(p: Part) {
    if (!window.confirm(`Remove "${p.item}" from the parts database?`)) return
    const { error } = await supabase.from('parts_database').delete().eq('id', p.id)
    if (error) { alert(error.message); return }
    setParts(prev => prev.filter(x => x.id !== p.id))
  }

  // HUNT parts carry MAP/cost pricing; "pending" = hunted but OUR cost not yet filled.
  const isHunt = (p: Part) => p.source_type === 'HUNT'
  const isPending = (p: Part) => isHunt(p) && p.unit_price == null

  // DERIVED projections, never stored (one field per info, user law 18/aug/2026):
  // an ordinary buyer pays MAP + the same freight + 6.5% FL tax; we pay cost + freight.
  const huntDelivered = (p: Part) => {
    const sh = (Number(p.shipping) || 0) + (Number(p.handling) || 0)
    const mapDel = Math.round(((Number(p.map_price) || 0) + sh) * 1.065 * 100) / 100
    const costDel = p.unit_price != null ? Math.round((Number(p.unit_price) + sh) * 100) / 100 : null
    const off = mapDel > 0 && costDel != null && costDel > 0 ? Math.round((1 - costDel / mapDel) * 1000) / 10 : 0
    return { mapDel, costDel, off }
  }
  // DERIVED landed unit cost: unit price + this unit's share of tax + extras.
  const landedOf = (p: Part) => {
    const u = Number(p.unit_price) || 0, q = Number(p.quantity) || 1
    return Math.round((u + (q > 0 ? ((Number(p.tax) || 0) + (Number(p.extra) || 0)) / q : 0)) * 100) / 100
  }

  // Provenance badge — how the part got into the database. Legacy rows (null)
  // predate source tagging and were all built by scanning, so they read SCANNED.
  // Cadeado com recibo (24/ago): TRAVAR = conferi, congela (source_type LOCKED +
  // locked_at/locked_by); DESTRAVAR = confirmação + trilha — editar peça travada
  // exige destravar primeiro. Inventado pelo Márcio pra se proteger dele mesmo.
  async function toggleLock(p: Part) {
    const locking = !isLockedPart(p)
    if (!locking && !confirm(`Destravar "${p.alias || p.item}"? A edição libera e o destravamento fica na trilha.`)) return
    if (locking && !confirm(`Travar "${p.alias || p.item}"? Você está dizendo: os dados desta peça estão CONFERIDOS. Ela congela até alguém destravar.`)) return
    const { data: u } = await supabase.auth.getUser()
    const who = u?.user?.email || 'app'
    // Pós-untangle o cadeado só toca locked_at/locked_by; linha legada (source_type
    // LOCKED) recebe a origem MANUAL de volta ao destravar.
    const { error } = await supabase.from('parts_database').update(locking
      ? { locked_at: new Date().toISOString(), locked_by: who, updated_at: new Date().toISOString() }
      : { locked_at: null, locked_by: null, updated_at: new Date().toISOString(), ...(p.source_type === 'LOCKED' ? { source_type: 'MANUAL' } : {}) }).eq('id', p.id)
    if (error) { alert(error.message); return }
    await supabase.from('data_fixes').insert({
      check_key: 'parts-lock', table_name: 'parts_database', row_id: p.id, field: 'locked_at',
      old_value: isLockedPart(p) ? 'LOCKED' : null, new_value: locking ? 'LOCKED' : 'UNLOCKED',
      label: `${locking ? '🔒 TRAVADA' : '🔓 DESTRAVADA'} · ${p.alias || p.item} · por ${who}`.slice(0, 200),
    }).then(() => undefined, () => undefined)
    void load()
  }

  // The part's ONE status — shared definition in lib/utils (LOCKED/HUNT/MANUAL/SCAN).
  const sourceBadge = (p: Part) => partStatusBadge(p)

  // MÃO DE OBRA DA PEÇA (Márcio, 17/11/2026: «a m.o das peças deve morar no parts db também, sem campo duplicado»).
  // Dois fatos, nenhum cópia do outro: as HORAS para instalar uma unidade e o PREÇO que o cliente paga pela instalação.
  // A peça importada sozinha numa quote/invoice chega com os dois (uma linha de serviço e uma duty). Os packs seguem com a
  // mão de obra própria deles — é preço de pacote, não soma de peças.
  function openFitment(p: Part) {
    setFitPart(p); setFitDraft(Array.isArray(p.fitment) ? p.fitment : []); setFitPick({ m: '', b: '', mo: '', v: '', ys: [] })
  }
  function addFitCar() {
    const { m, b, mo, v, ys } = fitPick
    if (!m || !b || !mo) return
    const car: FitCar = { manufacturer: m, brand: b, model: mo, version: v, years: [...ys].sort((x, y) => x - y) }
    setFitDraft(prev => [...prev.filter((e: any) => !e.universal && !(e.brand === b && e.model === mo && (e.version || '') === v)), car])
    setFitPick({ m, b, mo, v: '', ys: [] })
  }
  async function saveFitment() {
    if (!fitPart) return
    const { data, error } = await supabase.from('parts_database').update({ fitment: fitDraft, updated_at: new Date().toISOString() })
      .eq('id', fitPart.id).eq('shop_locked', false).select('id')
    if (error) { alert(error.message); return }
    if (!data?.length) { alert('Not saved: this part is GZ28 SHOP LOCKED.'); return }
    setFitPart(null)
    load()
  }
  function openLabor(p: Part) {
    setLaborPart(p)
    setLbHours(p.labor_hours != null ? String(p.labor_hours) : '')
    setLbPrice(p.labor_price != null ? String(p.labor_price) : '')
  }
  async function saveLabor() {
    if (!laborPart) return
    const h = numOf(lbHours), pr = numOf(lbPrice)
    // shop_locked = false na própria gravação: peça GZ28 SHOP LOCKED só muda pela sessão Parts & Packs.
    const { data, error } = await supabase.from('parts_database').update({ labor_hours: h > 0 ? h : null, labor_price: pr > 0 ? pr : null, updated_at: new Date().toISOString() })
      .eq('id', laborPart.id).eq('shop_locked', false).select('id')
    if (error) { alert(error.message); return }
    if (!data?.length) { alert('Not saved: this part is GZ28 SHOP LOCKED.'); return }
    setLaborPart(null)
    load()
  }
  // US$/h do serviço pela regra dele: (lucro da peça + mão de obra) ÷ horas. O lucro aqui é MAP − nosso custo (o preço
  // de venda real é decidido na quote); sem MAP ou sem custo, conta só a mão de obra.
  const laborPerHour = (p: Part, hours: number, price: number): number | null => {
    if (!(hours > 0)) return null
    const map = Number(p.map_price) || 0, our = Number(p.unit_price) || 0
    const lucro = map > 0 && our > 0 ? Math.max(0, map - our) : 0
    return (lucro + price) / hours
  }

  function openCostEditor(p: Part) {
    setEditPart(p)
    setEcOur(p.unit_price != null ? String(p.unit_price) : '')
    setEcShip(p.shipping != null ? String(p.shipping) : '')
    setEcHand(p.handling != null ? String(p.handling) : '')
  }

  // Write OUR cost back to a hunted part — ONE field, unit_price — and recompute THE
  // discount against the stored MAP. Delivered projections derive on screen now.
  // This is the surface the assistant drives to clear the PENDING COST queue.
  async function saveCost() {
    if (!editPart) return
    const map = Number(editPart.map_price) || 0
    const our = numOf(ecOur), ship = numOf(ecShip), hand = numOf(ecHand)
    const { error } = await supabase.from('parts_database').update({
      unit_price: our || null,
      shipping: ship || null,
      handling: hand || null,
      part_discount: (map > 0 && our > 0) ? Math.round((1 - our / map) * 1000) / 10 : null,
      updated_at: new Date().toISOString(),
    }).eq('id', editPart.id)
    if (error) { alert(error.message); return }
    setEditPart(null)
    load()
  }

  function openAdd() {
    setNaItem(''); setNaPn(''); setNaSupplier(''); setNaPrice(''); setNaQty('1'); setNaDate(''); setNaAlias(''); setNaNotes('')
    setShowAdd(true)
  }

  // Hand-enter a part. Tagged MANUALLY ENTERED so its provenance is clear, and it
  // sorts to the top (created_at default).
  async function saveNewPart() {
    const item = naItem.trim()
    if (!item) { alert('Please enter the part name.'); return }
    if (naSupplier.trim() && !supplierKnown(naSupplier)) { alert('Choose an existing supplier from the list (or leave it blank). Add new suppliers in the SUPPLIERS section first.'); return }
    setSaving(true)
    const price = numOf(naPrice)
    // One row per part number, keeping the lowest OUR COST (MAP held constant).
    const { status, error } = await enrollOne({
      item,
      part_number: naPn.trim() || null,
      alias: naAlias.trim() || null,
      supplier: naSupplier.trim() || null,
      unit_price: price,
      quantity: Number(naQty) || 1,
      purchase_date: /^\d{4}-\d{2}-\d{2}$/.test(naDate) ? naDate : null,
      is_extra: false,
      notes: naNotes.trim() || null,
      source_type: 'MANUAL',
      updated_at: new Date().toISOString(),
    })
    setSaving(false)
    if (error) { alert(error.message); return }
    if (status === 'kept') alert('A cheaper entry for this part number already exists — kept that one (lowest OUR COST wins).')
    setShowAdd(false)
    load()
  }

  // ---- KITS: a kit bundles member parts; its total is the live sum of members ----
  function toggleKit(id: string) {
    setExpandedKits(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  // Resolve a kit member to its current Parts DB row (normalized PN, else item name).
  function resolveMember(m: { part_number?: string | null; item?: string }): Part | undefined {
    if (m.part_number) { const k = normPN(m.part_number); return parts.find(p => !p.is_kit && p.part_number && normPN(p.part_number) === k) }
    const nm = (m.item || '').trim().toLowerCase()
    return parts.find(p => !p.is_kit && !p.part_number && (p.item || '').trim().toLowerCase() === nm)
  }
  // A member's per-unit RETAIL + OUR cost (delivered for hunt parts, unit price else),
  // always projected into DOLLARS: a kit can mix a reais-recorded member with dollar
  // ones, and only a single-currency total means anything.
  function memberPrices(p?: Part): { retail: number; cost: number } {
    if (!p) return { retail: 0, cost: 0 }
    if (p.source_type === 'HUNT') { const d = huntDelivered(p); return { retail: d.mapDel, cost: d.costDel ?? d.mapDel } }
    // RETAIL É O MAP, NÃO O CUSTO (Márcio, 08/set/2026). A peça de caçada já lia
    // `map_price` acima; a peça de scan lia `unit_price` nos dois lados — e
    // unit_price É O CUSTO, e map_price é o MAP. O kit das duas sondas
    // nasceu mostrando RETAIL 201,44 (a soma dos custos) e "0% off" em vez de
    // MAP 332,26. Sem MAP conhecido a peça entra pelo próprio custo: markup que
    // não se sabe é markup zero, nunca um retail inventado nem uma linha zerada.
    const cost = landedOf(p) || (Number(p.unit_price) || 0)
    const map = Number(p.map_price) || 0
    return { retail: map > 0 ? map : cost, cost }
  }
  function kitTotals(kit: Part): { retail: number; cost: number } {
    return (kit.kit_items || []).reduce((a, m) => {
      const pr = memberPrices(resolveMember(m)); const q = Number(m.quantity) || 1
      return { retail: a.retail + pr.retail * q, cost: a.cost + pr.cost * q }
    }, { retail: 0, cost: 0 })
  }
  const membersTotal = kitMembers.reduce((a, m) => {
    const pr = memberPrices(resolveMember(m)); const q = Number(m.quantity) || 1
    return { retail: a.retail + pr.retail * q, cost: a.cost + pr.cost * q }
  }, { retail: 0, cost: 0 })

  function openKitNew() { setKitId(null); setKitName(''); setKitMembers([]); setKitSearch(''); setShowKit(true) }
  function openKitEdit(kit: Part) {
    setKitId(kit.id); setKitName(kit.item || '')
    setKitMembers((kit.kit_items || []).map(m => ({ part_number: m.part_number ?? null, item: m.item || (resolveMember(m)?.item ?? ''), quantity: String(m.quantity || 1) })))
    setKitSearch(''); setShowKit(true)
  }
  function addKitMember(p: Part, qty?: string) {
    const q = (qty != null && qty.trim() !== '' && (Number(qty) || 0) > 0) ? qty.trim() : '1'
    setKitMembers(prev => [...prev, { part_number: p.part_number || null, item: p.item, quantity: q }])
    if (p.id) setKitAddQty(prev => ({ ...prev, [p.id!]: '1' }))
  }
  function removeKitMember(i: number) { setKitMembers(prev => prev.filter((_, j) => j !== i)) }

  async function saveKit() {
    const name = kitName.trim()
    if (!name) { alert('Give the kit a name.'); return }
    if (kitMembers.length === 0) { alert('Add at least one part to the kit.'); return }
    setSaving(true)
    const row: any = {
      item: name, is_kit: true, source_type: 'MANUAL',
      kit_items: kitMembers.map(m => ({ part_number: m.part_number || null, item: m.item, quantity: Number(m.quantity) || 1 })),
      // KIT NÃO TEM FORNECEDOR (Márcio, 30/ago/2026): "supplier é no item,
      // justamente por isso, um kit pode ter mais de um supplier, o item, nunca".
      // O Mopar CAT Crank Pinning Kit é o caso: pino da HHP, fluidos da AutoZone.
      // Gravado como null de propósito — assim editar um kit antigo que tenha
      // fornecedor também o limpa, em vez de só não mexer.
      supplier: null, dealer_supplier: null,
      updated_at: new Date().toISOString(),
    }
    const res = kitId
      ? await supabase.from('parts_database').update(row).eq('id', kitId)
      : await supabase.from('parts_database').insert([row]).select('id')
    setSaving(false)
    if (res.error) { alert(res.error.message); return }
    // Nasce classificada (DC 1.42.0): a rota lê a IA e, se LIGADO e os leitores concordarem, grava a categoria.
    if (!kitId) { const nid = (res.data as any)?.[0]?.id; if (nid) fetch(`${BASE_PATH}/api/parts/link`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ action: 'classify_categories', ids: [nid], max: 1 }) }).catch(() => undefined) }
    setShowKit(false)
    load()
  }

  // SCAN ITEMS — scan any receipt/invoice and enroll its items into the data bank
  // (same dedupe rules as invoice expense scans). No invoice is created.
  async function handleScanItems(file: File) {
    setScanning(true)
    try {
      const { base64, mediaType } = await fileForScan(file)
      const res = await fetch(`${BASE_PATH}/api/scan-receipt`, {
        method: 'POST',
        headers: await sessionHeaders(),
        body: JSON.stringify({ base64, mediaType, separateExtras: true }),
      })
      const data = await res.json()
      if (data.error) { alert(`Scan error: ${data.error}\n${data.detail || ''}`); setScanning(false); return }
      const text = data.content?.map((c: any) => c.text || '').join('') || ''
      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      // This is the US app: it scans DOLLAR documents and enrols in dollars. Recording a
      // receipt in its own currency is a BR-app feature (user, 13/aug/2026: "BRL features
      // only BR app"), so a foreign document here is still converted at scan time — BRL
      // at today's rate after the user confirms, anything else refused.
      // NOTE: this only governs what THIS app WRITES. Reading is a different matter — the
      // parts bank is shared with GZ28BR, which now enrols Brazilian receipts in reais,
      // and every screen below projects those rows into USD instead of reading R$ as $.
      const fx = await scanCurrencyFx(parsed.currency)
      if (fx == null) { setScanning(false); return }
      const money = (v: any) => (((parseFloat(v) || 0) * fx)).toFixed(2)
      // O nome ja entra CURADO no popup: o enrollParts grava o nome do cadastro
      // (partsDb: "if (sup) row.supplier = sup.name"), entao mostrar o cru aqui
      // fazia a tela prometer "AutoZone Store 02484" e salvar "AutoZone". Sem
      // cadastro que case, matchSupplier devolve null e fica o cru — igual ao
      // que o banco vai gravar. O campo continua editavel.
      const cru = String(parsed.supplier || '').trim()
      const supplier = matchSupplier(cru, supplierDirectoryFrom(naSuppliers))?.name || cru
      const date = String(parsed.date || '')
      const items = (parsed.items || []).map((i: any) => ({
        item: String(i.description || ''),
        part_number: String(i.part_number || ''),
        alias: '',
        unit_price: money(i.amount),
        quantity: String(i.quantity || '1'),
        tax: money(i.tax),
        extra: money(i.extra),
        item_discount: String(i.item_discount || '0'),
        list_price: (parseFloat(i.list_price) || 0) > 0 ? money(i.list_price) : '0',
        weight_lbs: String(i.weight_lbs || '0'),
        cost_derived: !!i.cost_derived,
      }))
      if (items.length === 0) { alert('No items found on that document.'); setScanning(false); return }
      // Open the review popup — nothing is enrolled until CONFIRM.
      setScannedItems({ supplier, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', items })
    } catch (err) {
      console.error(err)
      alert('Failed to scan. Please try again.')
    }
    setScanning(false)
  }

  // CONFIRM on the review popup — enrolls the (possibly edited) items.
  async function confirmScannedItems() {
    if (!scannedItems) return
    const valid = scannedItems.items.filter(i => (i.item || '').trim() || (i.part_number || '').trim())
    if (valid.length === 0) { alert('Nothing to enroll — every item is empty.'); return }
    setEnrolling(true)
    const n = await enrollParts(valid.map(i => ({
      ...i,
      supplier: scannedItems.supplier,
      purchase_date: /^\d{4}-\d{2}-\d{2}$/.test(scannedItems.date) ? scannedItems.date : null,
      // This app enrols in dollars only — a foreign document was already converted at
      // scan time (scanCurrencyFx). Recording a receipt in its own currency is the BR
      // app's job; here the column stays 'USD'.
      currency: 'USD',
    })))
    setEnrolling(false)
    setScannedItems(null)
    await load()
    const kept = valid.length - n
    alert(`${valid.length} item(s) confirmed — ${n} added/updated in the parts database.${kept > 0 ? `\n${kept} item(s) already existed with an equal or lower cost and were kept unchanged (a part number lives in the database only once — different part numbers always enroll separately).` : ''}`)
  }

  const normSup = (s: any) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const term = search.trim().toLowerCase()
  const filtered = parts.filter(p => {
    if (supplierFilter && !supplierFilter.variants.has(normSup(p.supplier))) return false
    if (costFilter && !isPending(p)) return false
    if (noFitFilter && hasFitment(p.fitment)) return false
    if (term && !partMatches(term, p.item, p.alias, p.part_number) && !fitmentSearchText(p.fitment).includes(term)) return false
    return true
  })
  const pendingCount = parts.filter(isPending).length
  const noFitCount = parts.filter(p => !hasFitment(p.fitment)).length

  function formatDate(d: string | null) {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return '—'
    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  }

  const inputClass = 'bg-gray-900 border border-gray-700 rounded-2xl px-5 py-3 text-lg'
  // Compact style for the REVIEW SCANNED ITEMS rows so a full line of fields fits the screen.
  const scanInput = 'bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-xs'
  const chip = (active: boolean) => `px-4 py-2 rounded-2xl font-bold text-sm ${active ? 'bg-white text-black' : 'bg-gray-700 hover:bg-gray-600 text-gray-200'}`

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />

      {fitPart && (() => {
        const { m, b, mo, v, ys } = fitPick
        const brands = m ? Object.keys(carData[m] || {}) : [], models = m && b ? Object.keys(carData[m]?.[b] || {}) : []
        const versions = m && b && mo ? (carData[m]?.[b]?.[mo] || []) : []
        const yearOpts = m && b && mo ? (v ? yearsForSpec(m, b, mo, v) : [...new Set((carData[m]?.[b]?.[mo] || []).flatMap(x => yearsForSpec(m, b, mo, x)))].sort((x, y) => x - y)) : []
        const sel = 'bg-gray-800 border border-gray-600 rounded-xl px-3 py-2 text-sm'
        const cars = fitCars(fitDraft), universal = isUniversal(fitDraft)
        return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-bold mb-1">FITMENT</h2>
            <p className="text-gray-400 mb-4">{fitPart.alias || fitPart.item}{fitPart.part_number ? ` · ${fitPart.part_number}` : ''}</p>
            <label className="flex items-center gap-2 mb-4 font-bold"><input type="checkbox" checked={universal} onChange={(e) => setFitDraft(e.target.checked ? [{ universal: true }] : [])} /> 🌐 UNIVERSAL (fits any car)</label>
            {!universal && (<>
              <div className="space-y-1 mb-4">
                {cars.length === 0 && <p className="text-red-300 text-sm">No cars yet.</p>}
                {cars.map((c, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 bg-gray-800 rounded-xl px-3 py-2 text-sm">
                    <span>{fitCarLabel(c)}</span>
                    <button onClick={() => setFitDraft(prev => prev.filter((e: any) => !(e.brand === c.brand && e.model === c.model && (e.version || '') === c.version)))} className="text-red-400 hover:text-red-300 font-bold">✕</button>
                  </div>
                ))}
              </div>
              <div className="border border-gray-700 rounded-2xl p-4 space-y-3 mb-4">
                <p className="text-sm font-bold text-gray-400">ADD A CAR <span className="font-normal text-gray-500">(version empty = every version · no year ticked = every year)</span></p>
                <div className="flex flex-wrap gap-2">
                  <select className={sel} value={m} onChange={(e) => setFitPick({ m: e.target.value, b: '', mo: '', v: '', ys: [] })}><option value="">MANUFACTURER</option>{Object.keys(carData).map(x => <option key={x}>{x}</option>)}</select>
                  <select className={sel} value={b} disabled={!m} onChange={(e) => setFitPick({ m, b: e.target.value, mo: '', v: '', ys: [] })}><option value="">BRAND</option>{brands.map(x => <option key={x}>{x}</option>)}</select>
                  <select className={sel} value={mo} disabled={!b} onChange={(e) => setFitPick({ m, b, mo: e.target.value, v: '', ys: [] })}><option value="">MODEL</option>{models.map(x => <option key={x}>{x}</option>)}</select>
                  <select className={sel} value={v} disabled={!mo} onChange={(e) => setFitPick({ m, b, mo, v: e.target.value, ys: [] })}><option value="">ALL VERSIONS</option>{versions.map(x => <option key={x}>{x}</option>)}</select>
                </div>
                {yearOpts.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {yearOpts.map(y => <button key={y} type="button" onClick={() => setFitPick({ m, b, mo, v, ys: ys.includes(y) ? ys.filter(x => x !== y) : [...ys, y] })} className={`px-2 py-1 rounded-lg text-xs font-bold ${ys.includes(y) ? 'bg-indigo-700 text-white' : 'bg-gray-800 text-gray-400'}`}>{y}</button>)}
                  </div>
                )}
                <button onClick={addFitCar} disabled={!mo} className="bg-indigo-700 hover:bg-indigo-600 disabled:opacity-40 px-4 py-2 rounded-xl font-bold text-sm">+ ADD CAR</button>
              </div>
            </>)}
            <div className="flex gap-4">
              <button onClick={() => setFitPart(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={saveFitment} className="flex-1 bg-green-700 hover:bg-green-600 px-5 py-4 rounded-2xl font-bold text-lg">SAVE FITMENT</button>
            </div>
          </div>
        </div>
        )
      })()}

      {laborPart && (() => {
        const h = numOf(lbHours), pr = numOf(lbPrice), ph = laborPerHour(laborPart, h, pr)
        return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-md w-full">
            <h2 className="text-2xl font-bold mb-1">INSTALL LABOR</h2>
            <p className="text-gray-400">{laborPart.alias || laborPart.item}{laborPart.part_number ? ` · ${laborPart.part_number}` : ''}</p>
            <p className="text-gray-500 text-sm mb-6">For ONE unit. Imported on its own into a quote or invoice, the part brings this labor with it.</p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div><label className="block mb-1 text-sm font-bold text-gray-400">INSTALL HOURS</label><input value={lbHours} onChange={(e) => setLbHours(e.target.value)} className={`${inputClass} w-full`} placeholder="0" autoFocus /></div>
              <div><label className="block mb-1 text-sm font-bold text-gray-400">LABOR PRICE (USD)</label><input value={lbPrice} onChange={(e) => setLbPrice(e.target.value)} className={`${inputClass} w-full`} placeholder="0" /></div>
            </div>
            <p className="text-sm text-gray-400 mb-6">
              {ph != null
                ? <>Job rate: <span className="text-teal-300 font-bold">{formatUSD(ph)}/h</span> <span className="text-gray-500">= (part profit at MAP {formatUSD(Math.max(0, (Number(laborPart.map_price) || 0) - (Number(laborPart.unit_price) || 0)))} + labor {formatUSD(pr)}) ÷ {h} h</span></>
                : 'Enter the hours to see the job rate per hour.'}
            </p>
            <div className="flex gap-4">
              <button onClick={() => setLaborPart(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={saveLabor} className="flex-1 bg-green-700 hover:bg-green-600 px-5 py-4 rounded-2xl font-bold text-lg">SAVE LABOR</button>
            </div>
          </div>
        </div>
        )
      })()}

      {editPart && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-md w-full">
            <h2 className="text-2xl font-bold mb-1">OUR COST</h2>
            <p className="text-gray-400">{editPart.item}{editPart.part_number ? ` · ${editPart.part_number}` : ''}</p>
            <p className="text-gray-500 text-sm mb-6">RETAIL {formatUSD(Number(editPart.map_price) || 0)}{editPart.dealer_supplier ? ` · ${editPart.dealer_supplier}` : ''}</p>
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div><label className="block mb-1 text-sm font-bold text-gray-400">DEALER NET</label><input value={ecOur} onChange={(e) => setEcOur(e.target.value)} className={`${inputClass} w-full`} placeholder="0" autoFocus /></div>
              <div><label className="block mb-1 text-sm font-bold text-gray-400">SHIPPING</label><input value={ecShip} onChange={(e) => setEcShip(e.target.value)} className={`${inputClass} w-full`} placeholder="0" /></div>
              <div><label className="block mb-1 text-sm font-bold text-gray-400">HANDLING</label><input value={ecHand} onChange={(e) => setEcHand(e.target.value)} className={`${inputClass} w-full`} placeholder="0" /></div>
            </div>
            <div className="flex gap-4">
              <button onClick={() => setEditPart(null)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={saveCost} className="flex-1 bg-green-700 hover:bg-green-600 px-5 py-4 rounded-2xl font-bold text-lg">SAVE COST</button>
            </div>
          </div>
        </div>
      )}

      {/* REVIEW SCANNED ITEMS — everything read off the document, editable before enrolling */}
      {scannedItems && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-4 w-full max-w-4xl max-h-[90vh] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">REVIEW SCANNED ITEMS ({scannedItems.items.length})</h2>
              <button onClick={() => setScannedItems(null)} className="text-gray-400 hover:text-white text-xl font-bold">✕</button>
            </div>
            <div className="overflow-y-auto flex-1 space-y-2">
              <div className="flex gap-3 flex-wrap">
                <div className="flex-1 min-w-[12rem]">
                  <label className="block mb-1 text-xs text-gray-400">SUPPLIER</label>
                  <input type="text" value={scannedItems.supplier} onChange={(e) => setScannedItems({ ...scannedItems, supplier: e.target.value })} className={`${scanInput} w-full`} />
                </div>
                <div className="flex-1 min-w-[14rem]">
                  <DatePicker label="PURCHASE DATE" value={scannedItems.date} onChange={(v) => setScannedItems({ ...scannedItems, date: v })} compact />
                </div>
              </div>
              {scannedItems.items.some(i => i.cost_derived) && (
                // ── O AVISO QUE FALTAVA (09/set/2026) ──────────────────────
                // A nota trouxe o desconto numa linha so, entao o leitor teve
                // de ratear para fechar o total. Rateio nao e o preco da peca:
                // na HHP #384734 erraria +33,33 numa linha e -30,92 na outra,
                // COM ZERO de erro no total. O catalogo recusa custo rateado; a peca
                // entra sem custo, a menos que ele digite o valor certo aqui.
                <div className="rounded-lg border border-amber-500 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <b>DESCONTO EM BLOCO — custo rateado.</b> Esta nota deu o desconto numa linha só, então o preço por item foi <u>calculado</u>, não lido.
                  As linhas em âmbar entram no catálogo <b>sem OUR COST</b>. Digite o preço real de cada uma para que valha.
                </div>
              )}
              <div className="hidden md:flex gap-1.5 text-[10px] font-bold text-gray-500 uppercase px-1">
                <span className="flex-1">Item</span>
                <span className="w-28">Part #</span>
                <span className="w-24">Alias</span>
                <span className="w-10">Qty</span>
                <span className="w-20">Unit Price</span>
                <span className="w-16">Tax</span>
                <span className="w-16">Extra</span>
                <span className="w-20">MAP</span>
                <span className="w-12">Lbs</span>
                <span className="w-5"></span>
              </div>
              {scannedItems.items.map((it, i) => (
                <div key={i} className="flex gap-1.5 items-center flex-wrap md:flex-nowrap">
                  <input type="text" value={it.item} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], item: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} flex-1 min-w-[8rem]`} placeholder="Item description" />
                  <input type="text" value={it.part_number} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], part_number: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-28`} placeholder="Part #" />
                  <input type="text" title="Alias (optional nickname for this part)" value={it.alias} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], alias: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-24`} placeholder="Alias" />
                  <input type="text" inputMode="decimal" value={it.quantity} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], quantity: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-10`} placeholder="1" />
                  <div className="relative w-20">
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs">$</span>
                    <input type="text" inputMode="decimal" value={it.unit_price} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], unit_price: e.target.value, cost_derived: false }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-full pl-4 ${it.cost_derived ? 'border-amber-500 text-amber-300' : ''}`} placeholder="0.00" title={it.cost_derived ? 'Rateado — este custo foi calculado, não impresso. Corrija para que ele entre no catálogo.' : undefined} />
                  </div>
                  <div className="relative w-16">
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs">$</span>
                    <input type="text" inputMode="decimal" value={it.tax} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], tax: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-full pl-4`} placeholder="0" />
                  </div>
                  <div className="relative w-16">
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs">$</span>
                    <input type="text" inputMode="decimal" value={it.extra} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], extra: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-full pl-4`} placeholder="0" />
                  </div>
                  <div className="relative w-20" title="MAP / List price from the document">
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs">$</span>
                    <input type="text" inputMode="decimal" value={it.list_price} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], list_price: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-full pl-4`} placeholder="MAP" />
                  </div>
                  <input type="text" inputMode="decimal" title="Weight (lbs) from the document" value={it.weight_lbs} onChange={(e) => { const items = [...scannedItems.items]; items[i] = { ...items[i], weight_lbs: e.target.value }; setScannedItems({ ...scannedItems, items }) }} className={`${scanInput} w-12`} placeholder="lbs" />
                  <button onClick={() => setScannedItems({ ...scannedItems, items: scannedItems.items.filter((_, j) => j !== i) })} className="text-red-400 hover:text-red-300 font-bold text-sm px-0.5">✕</button>
                </div>
              ))}
              <button onClick={() => setScannedItems({ ...scannedItems, items: [...scannedItems.items, { item: '', part_number: '', alias: '', unit_price: '', quantity: '1', tax: '0', extra: '0', item_discount: '0', list_price: '0', weight_lbs: '0' }] })} className="text-gray-400 hover:text-white text-xs font-bold">+ ADD ITEM</button>
            </div>
            <div className="flex gap-3 pt-2 border-t border-gray-700 items-center">
              <div className="flex-1 text-right text-gray-400 font-bold text-sm">
                TOTAL: {formatUSD(scannedItems.items.reduce((s, i) => s + (parseFloat(i.unit_price) || 0) * (parseFloat(i.quantity) || 1) + (parseFloat(i.tax) || 0) + (parseFloat(i.extra) || 0), 0))}
              </div>
              <button onClick={confirmScannedItems} disabled={enrolling} className="bg-green-700 hover:bg-green-600 disabled:opacity-60 px-4 py-2 rounded-xl font-bold text-sm">{enrolling ? 'ENROLLING…' : 'CONFIRM'}</button>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-8 max-w-lg w-full">
            <h2 className="text-2xl font-bold mb-1">ADD PART</h2>
            <p className="text-gray-500 text-sm mb-6">Hand-entered — saved as <span className="text-sky-400 font-bold">MANUALLY ENTERED</span>.</p>
            <div className="grid grid-cols-1 gap-4 mb-6">
              <div><label className="block mb-1 text-sm font-bold text-gray-400">ITEM *</label><input value={naItem} onChange={(e) => setNaItem(e.target.value)} className={`${inputClass} w-full`} placeholder="Part name" autoFocus /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-bold text-gray-400">PART NUMBER</label><input value={naPn} onChange={(e) => setNaPn(e.target.value)} className={`${inputClass} w-full`} placeholder="optional" /></div>
                <div><label className="block mb-1 text-sm font-bold text-gray-400">SUPPLIER</label><input list="na-supplier-options" value={naSupplier} onChange={(e) => setNaSupplier(e.target.value)} className={`${inputClass} w-full`} placeholder="optional — type to search" /><datalist id="na-supplier-options">{naSuppliers.map(s => <option key={s.name} value={s.name} />)}</datalist></div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div><label className="block mb-1 text-sm font-bold text-gray-400">UNIT PRICE</label><input value={naPrice} onChange={(e) => setNaPrice(e.target.value)} className={`${inputClass} w-full`} placeholder="0" /></div>
                <div><label className="block mb-1 text-sm font-bold text-gray-400">QTY</label><input value={naQty} onChange={(e) => setNaQty(e.target.value)} className={`${inputClass} w-full`} placeholder="1" /></div>
                <div><label className="block mb-1 text-sm font-bold text-gray-400">DATE</label><input type="date" value={naDate} onChange={(e) => setNaDate(e.target.value)} className={`${inputClass} w-full`} /></div>
              </div>
              <div><label className="block mb-1 text-sm font-bold text-gray-400">ALIAS</label><input value={naAlias} onChange={(e) => setNaAlias(e.target.value)} className={`${inputClass} w-full`} placeholder="Display name (optional)" /></div>
              <div><label className="block mb-1 text-sm font-bold text-gray-400">NOTES</label><input value={naNotes} onChange={(e) => setNaNotes(e.target.value)} className={`${inputClass} w-full`} placeholder="optional" /></div>
            </div>
            <div className="flex gap-4">
              <button onClick={() => setShowAdd(false)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={saveNewPart} disabled={saving} className={`flex-1 px-5 py-4 rounded-2xl font-bold text-lg ${saving ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-700 hover:bg-green-600'}`}>{saving ? 'SAVING…' : 'SAVE PART'}</button>
            </div>
          </div>
        </div>
      )}

      {showKit && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-teal-700 rounded-3xl p-6 max-w-2xl w-full max-h-[90vh] flex flex-col gap-4 overflow-hidden">
            <h2 className="text-2xl font-bold text-teal-300">{kitId ? 'EDIT KIT' : 'ADD KIT'} <span className="text-base font-normal text-gray-400">📦 a bundle of parts</span></h2>
            <div><label className="block mb-1 text-sm font-bold text-gray-400">KIT NAME *</label>
              <input value={kitName} onChange={(e) => setKitName(e.target.value)} className={`${inputClass} w-full`} placeholder="e.g. GT500 Cam Kit" autoFocus /></div>

            {kitMembers.length > 0 && (
              <div className="border border-gray-700 rounded-2xl overflow-y-auto shrink-0 max-h-[30vh]">
                {kitMembers.map((m, i) => { const pr = memberPrices(resolveMember(m)); const q = Number(m.quantity) || 1; return (
                  <div key={i} className="flex items-center gap-3 px-3 py-2 border-b border-gray-800 last:border-b-0">
                    <span className="flex-1 min-w-0 truncate text-sm" title={m.item}>{m.item}{m.part_number ? <span className="text-xs text-gray-500"> · {m.part_number}</span> : ''}</span>
                    <input value={m.quantity} onChange={(e) => { if (/^\d*\.?\d*$/.test(e.target.value)) setKitMembers(prev => prev.map((x, j) => j === i ? { ...x, quantity: e.target.value } : x)) }} className="bg-gray-800 border border-gray-600 rounded-xl px-2 py-1 w-14 text-center text-sm" />
                    <span className="text-xs text-gray-400 w-36 text-right">{formatUSD(pr.retail * q)} / {formatUSD(pr.cost * q)}</span>
                    <button onClick={() => removeKitMember(i)} className="text-red-400 hover:text-red-300 font-bold">✕</button>
                  </div>
                )})}
                <div className="flex justify-between px-3 py-2 bg-gray-800 font-bold text-sm">
                  <span>TOTAL — retail / cost</span>
                  <span>{formatUSD(membersTotal.retail)} / {formatUSD(membersTotal.cost)}</span>
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0 flex flex-col">
              <label className="block mb-1 text-sm font-bold text-gray-400">ADD PARTS</label>
              <input value={kitSearch} onChange={(e) => setKitSearch(e.target.value)} className={`${inputClass} w-full mb-2 shrink-0`} placeholder="Search the Parts DB…" />
              <div className="flex-1 min-h-0 overflow-y-auto border border-gray-700 rounded-2xl divide-y divide-gray-800">
                {parts.filter(p => !p.is_kit && (kitSearch.trim() ? partMatches(kitSearch, p.item, p.part_number) : true)).slice(0, 50).map(p => { const pr = memberPrices(p); return (
                  <div key={p.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="flex-1 min-w-0 truncate text-sm" title={p.item}>{p.item}{p.part_number ? <span className="text-xs text-gray-500"> · {p.part_number}</span> : ''}</span>
                    <span className="text-xs text-gray-400 shrink-0">{formatUSD(pr.retail)} / {formatUSD(pr.cost)}</span>
                    <input value={kitAddQty[String(p.id)] ?? '1'} onChange={(e) => { if (/^\d*\.?\d*$/.test(e.target.value)) setKitAddQty(prev => ({ ...prev, [String(p.id)]: e.target.value })) }} className="bg-gray-800 border border-gray-600 rounded-xl px-2 py-1 w-14 text-center text-sm shrink-0" title="Quantity to add" />
                    <button onClick={() => addKitMember(p, kitAddQty[String(p.id)])} className="bg-teal-700 hover:bg-teal-600 px-3 py-1 rounded-xl font-bold text-sm shrink-0">ADD</button>
                  </div>
                )})}
              </div>
            </div>

            <div className="flex gap-4 shrink-0">
              <button onClick={() => setShowKit(false)} className="flex-1 bg-gray-700 hover:bg-gray-600 px-5 py-4 rounded-2xl font-bold text-lg">CANCEL</button>
              <button onClick={saveKit} disabled={saving} className={`flex-1 px-5 py-4 rounded-2xl font-bold text-lg ${saving ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-700 hover:bg-green-600'}`}>{saving ? 'SAVING…' : 'SAVE KIT'}</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-8 gap-4 flex-wrap">
        <h1 className="text-4xl font-bold">PARTS DATABASE ({filtered.length})</h1>
        <div className="flex gap-3 flex-wrap">
          <label className={`px-6 py-4 rounded-2xl text-xl font-bold cursor-pointer ${scanning ? 'bg-gray-600 cursor-not-allowed' : 'bg-purple-700 hover:bg-purple-600'}`}>
            {scanning ? 'SCANNING…' : '🧾 SCAN ITEMS'}
            <input type="file" accept="image/*,.pdf" className="hidden" disabled={scanning} onChange={(e) => { if (e.target.files?.[0]) handleScanItems(e.target.files[0]); e.currentTarget.value = '' }} />
          </label>
          <button onClick={openAdd} className="px-6 py-4 rounded-2xl text-xl font-bold bg-sky-700 hover:bg-sky-600">➕ ADD PART</button>
          <button onClick={openKitNew} className="px-6 py-4 rounded-2xl text-xl font-bold bg-teal-700 hover:bg-teal-600">📦 ADD KIT</button>
        </div>
      </div>

      {supplierFilter && (
        <div className="mb-4 flex items-center gap-3 flex-wrap">
          <span className="px-4 py-2 rounded-2xl bg-gray-800 text-base font-bold">Supplier: {supplierFilter.name}</span>
          <a href={`${BASE_PATH}/parts`} className="text-blue-400 hover:text-blue-300 font-bold">show all parts</a>
        </div>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search item, alias or car (fitment)..."
        className={`${inputClass} w-full max-w-2xl mb-4`}
      />

      <div className="flex gap-3 mb-6 flex-wrap">
        <button onClick={() => setCostFilter(false)} className={chip(!costFilter)}>ALL</button>
        <button onClick={() => setCostFilter(true)} className={chip(costFilter)}>💲 OUR COST PENDING ({pendingCount})</button>
        <button onClick={() => setNoFitFilter(v => !v)} className={chip(noFitFilter)}>🚗 NO FITMENT ({noFitCount})</button>
      </div>

      {loading ? (
        <p className="text-2xl text-gray-400">Loading...</p>
      ) : filtered.length === 0 ? (
        <p className="text-2xl text-gray-400">{parts.length === 0 ? 'No parts yet. Scan a document or scan expenses on an invoice to build the database.' : 'No matches.'}</p>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => p.is_kit ? (
            <div key={p.id} className="bg-gray-900 border border-teal-800 rounded-3xl p-5">
              <div className="flex items-center justify-between gap-6 flex-wrap">
                <ShopThumb url={p.image_url} size={72} title={p.alias || p.item} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1 flex-wrap">
                    <button onClick={() => toggleKit(p.id)} className="text-lg text-gray-300">{expandedKits.has(p.id) ? '▾' : '▸'}</button>
                    <h2 className="text-xl font-bold">{p.alias || p.item}</h2>
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-700 text-white">📦 KIT</span>
                    {isLockedPart(p) && <span className="px-3 py-1 rounded-full text-xs font-bold bg-purple-800 text-purple-100">🔒 LOCKED</span>}
                    <span className="text-sm text-gray-400">{(p.kit_items || []).length} parts</span>
                  </div>
                  {p.alias && <p className="text-sm text-gray-400 mb-1 pl-7">{p.item}</p>}
                  {(() => { const cars = fitCars(p.fitment); const open = fitOpen.has(p.id); return (
                    <div className="flex items-center gap-2 flex-wrap mt-1 text-xs">
                      <span className="text-gray-500 font-bold">FITS:</span>
                      {isUniversal(p.fitment) ? <span className="px-2 py-0.5 rounded-full font-bold bg-indigo-800 text-indigo-100">🌐 UNIVERSAL</span>
                        : !cars.length ? <span className="px-2 py-0.5 rounded-full font-bold bg-red-900 text-red-200">NO FITMENT</span>
                        : <>{(open ? cars : cars.slice(0, 3)).map((c, i) => <span key={i} className="px-2 py-0.5 rounded-full bg-gray-800 text-gray-200">{fitCarLabel(c)}</span>)}
                            {cars.length > 3 && <button onClick={() => setFitOpen(prev => { const n = new Set(prev); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })} className="text-blue-400 hover:text-blue-300 font-bold">{open ? 'less' : `+${cars.length - 3} more`}</button>}</>}
                    </div>
                  ) })()}
                  {(() => { const t = kitTotals(p); const pct = t.retail > 0 ? Math.round((1 - t.cost / t.retail) * 1000) / 10 : 0; return (
                    <p className="text-sm text-gray-400">RETAIL del: <span className="text-gray-200 font-bold">{formatUSD(t.retail)}</span> · OUR del: <span className="text-green-400 font-bold">{formatUSD(t.cost)}</span>{t.retail > 0 ? ` (${pct}% off)` : ''}</p>
                  ) })()}
                </div>
                <div className="flex items-end gap-3 shrink-0">
                  {p.shop_locked ? (
                    <span className="px-4 py-2 rounded-2xl text-sm font-bold bg-red-900 text-red-200" title="edited only through the Parts & Packs session">🔒 GZ28 SHOP LOCKED</span>
                  ) : isLockedPart(p) ? (
                    <button onClick={() => toggleLock(p)} className="bg-purple-900 hover:bg-purple-800 border border-purple-700 px-4 py-2 rounded-2xl font-bold text-sm" title="editar exige destravar — fica na trilha">🔓 DESTRAVAR</button>
                  ) : (
                    <>
                      <ShopImagePicker kind="parts" name={p.part_number || p.alias || p.item} label={p.image_url ? 'PHOTO' : 'ADD PHOTO'} onDone={(u) => savePhoto(p, u)} />
                      <button onClick={() => openKitEdit(p)} className="bg-blue-700 hover:bg-blue-600 px-4 py-2 rounded-2xl font-bold text-sm">EDIT</button>
                      <button onClick={() => openFitment(p)} className={`px-4 py-2 rounded-2xl font-bold text-sm ${hasFitment(p.fitment) ? 'bg-indigo-800 hover:bg-indigo-700' : 'bg-red-800 hover:bg-red-700'}`} title="cars this part fits">FITMENT</button>
                      <button onClick={() => removePart(p)} className="bg-red-700 hover:bg-red-600 px-4 py-2 rounded-2xl font-bold text-sm">REMOVE</button>
                      <button onClick={() => toggleLock(p)} className="bg-purple-950 hover:bg-purple-900 border border-purple-800 px-4 py-2 rounded-2xl font-bold text-sm" title="dados conferidos? trava e congela">🔒 TRAVAR</button>
                    </>
                  )}
                </div>
              </div>
              {expandedKits.has(p.id) && (
                <div className="mt-3 border-t border-gray-800 pt-3 space-y-1">
                  {(p.kit_items || []).map((m, i) => { const mp = resolveMember(m); const pr = memberPrices(mp); const q = Number(m.quantity) || 1; return (
                    <p key={i} className="text-sm text-gray-300 pl-7">{q}× {mp?.item || m.item || m.part_number || '—'}{(mp?.part_number || m.part_number) ? <span className="text-xs text-gray-500"> · {mp?.part_number || m.part_number}</span> : ''} — <span className="text-gray-200">{formatUSD(pr.retail * q)}</span> / <span className="text-green-400">{formatUSD(pr.cost * q)}</span>{!mp ? <span className="text-red-400"> · not found</span> : ''}</p>
                  )})}
                </div>
              )}
            </div>
          ) : (
            <div key={p.id} className="bg-gray-900 border border-gray-800 rounded-3xl p-5 flex items-center justify-between gap-6 flex-wrap">
              <ShopThumb url={p.image_url} size={72} title={p.alias || p.item} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-1 flex-wrap">
                  {/* The BIG TITLE is the ALIAS; the full description goes smaller below it. */}
                  <h2 className="text-xl font-bold">{p.alias || p.item}</h2>
                  {(() => { const b = sourceBadge(p); return <span className={`px-3 py-1 rounded-full text-xs font-bold ${b.cls}`}>{b.label}</span> })()}
                  {p.part_number && <span className="px-3 py-1 rounded-full text-xs font-bold bg-gray-700 text-gray-200">PN: {p.part_number}</span>}
                  {p.is_extra && <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-600 text-black">EXTRA</span>}
                  {/* SUPPLIER = anyone we bought from. OFFICIAL SUPPLIER = dealership/wholesale
                      contract (dealer_supplier). Never show one as if it were the other. */}
                  {(p.dealer_supplier || p.supplier) && (
                    <span className="flex items-center gap-2 text-sm text-gray-400">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.dealer_supplier ? 'bg-yellow-600 text-black' : 'bg-gray-700 text-gray-200'}`}>
                        {p.dealer_supplier ? 'OFFICIAL SUPPLIER' : 'SUPPLIER'}
                      </span>
                      {p.dealer_supplier || p.supplier}
                    </span>
                  )}
                </div>
                {p.alias && <p className="text-sm text-gray-400 mb-1">{p.item}</p>}
                {(() => { const cars = fitCars(p.fitment); const open = fitOpen.has(p.id); return (
                    <div className="flex items-center gap-2 flex-wrap mt-1 text-xs">
                      <span className="text-gray-500 font-bold">FITS:</span>
                      {isUniversal(p.fitment) ? <span className="px-2 py-0.5 rounded-full font-bold bg-indigo-800 text-indigo-100">🌐 UNIVERSAL</span>
                        : !cars.length ? <span className="px-2 py-0.5 rounded-full font-bold bg-red-900 text-red-200">NO FITMENT</span>
                        : <>{(open ? cars : cars.slice(0, 3)).map((c, i) => <span key={i} className="px-2 py-0.5 rounded-full bg-gray-800 text-gray-200">{fitCarLabel(c)}</span>)}
                            {cars.length > 3 && <button onClick={() => setFitOpen(prev => { const n = new Set(prev); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })} className="text-blue-400 hover:text-blue-300 font-bold">{open ? 'less' : `+${cars.length - 3} more`}</button>}</>}
                    </div>
                  ) })()}
                {isHunt(p) ? (
                  <p className="text-sm text-gray-400">
                    RETAIL del: <span className="text-gray-200 font-bold">{formatUSD(huntDelivered(p).mapDel)}</span>
                    {p.unit_price != null
                      ? <> · OUR del: <span className="text-green-400 font-bold">{formatUSD(huntDelivered(p).costDel || 0)}</span> ({huntDelivered(p).off}% off)</>
                      : <span className="text-amber-400 font-bold"> · OUR COST PENDING</span>}
                    {p.dealer_supplier ? ` · ${p.dealer_supplier}` : ''}
                  </p>
                ) : (
                  <>
                    {/* One line, no redundancy: MAP / OUR COST / DISCOUNT (+ weight), then only
                        the extras that add information — tax, shipping/handling, the LANDED cost
                        when it differs from the unit price, and the purchase date. */}
                    <p className="text-sm text-gray-400">
                      MAP: <span className="text-gray-200 font-bold">{Number(p.map_price) > 0 ? formatUSD(Number(p.map_price) || 0) : '—'}</span>
                      {' · '}OUR COST: <span className="text-green-400 font-bold">{formatUSD(Number(p.unit_price) || 0)}</span>
                      {' · '}DISCOUNT: <span className="text-yellow-300 font-bold">{Number(p.part_discount) > 0 ? `${Number(p.part_discount)}%` : '—'}</span>
                      {Number(p.weight_lbs) > 0 ? <> · {Number(p.weight_lbs)} lbs</> : null}
                      {(Number(p.tax) || 0) > 0 ? ` · Tax ${formatUSD(Number(p.tax) || 0)}` : ''}
                      {(Number(p.extra) || 0) > 0 ? ` · Extra ${formatUSD(Number(p.extra) || 0)}` : ''}
                      {Math.abs(landedOf(p) - (Number(p.unit_price) || 0)) >= 0.01 && landedOf(p) > 0 ? ` · Landed ${formatUSD(landedOf(p))}` : ''}
                      {` · ${p.is_extra ? 'cheapest' : 'last'}: ${formatDate(p.purchase_date)}`}
                      {(Number(p.labor_price) > 0 || Number(p.labor_hours) > 0) && (
                        <> · LABOR: <span className="text-teal-300 font-bold">{Number(p.labor_price) > 0 ? formatUSD(Number(p.labor_price)) : '—'}</span>{Number(p.labor_hours) > 0 ? ` · ${Number(p.labor_hours)} h` : ''}{laborPerHour(p, Number(p.labor_hours) || 0, Number(p.labor_price) || 0) != null ? ` · ${formatUSD(laborPerHour(p, Number(p.labor_hours) || 0, Number(p.labor_price) || 0) || 0)}/h` : ''}</>
                      )}
                    </p>
                    {(p.category || p.donor || p.notes) && (
                      <p className="text-xs text-gray-500">
                        {[p.category && `Cat: ${p.category}`, p.donor && `Donor: ${p.donor}`, p.notes].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
              {p.shop_locked ? (
              <div className="flex items-end gap-3 shrink-0"><span className="px-4 py-2 rounded-2xl text-sm font-bold bg-red-900 text-red-200" title="edited only through the Parts & Packs session">🔒 GZ28 SHOP LOCKED</span></div>
              ) : isLockedPart(p) ? (
              <div className="flex items-end gap-3 shrink-0"><button onClick={() => toggleLock(p)} className="bg-purple-900 hover:bg-purple-800 border border-purple-700 px-4 py-2 rounded-2xl font-bold text-sm" title="editar exige destravar — fica na trilha">🔓 DESTRAVAR</button></div>
              ) : (
              <div className="flex items-end gap-3 shrink-0 flex-wrap">
                <div className="self-end"><ShopImagePicker kind="parts" name={p.part_number || p.alias || p.item} label={p.image_url ? 'PHOTO' : 'ADD PHOTO'} onDone={(u) => savePhoto(p, u)} /></div>
                <div className="self-end"><button onClick={() => toggleLock(p)} className="bg-purple-950 hover:bg-purple-900 border border-purple-800 px-4 py-2 rounded-2xl font-bold text-sm" title="dados conferidos? trava e congela">🔒 TRAVAR</button></div>
                <div>
                  <label className="block mb-1 text-xs text-gray-400 font-bold">ALIAS</label>
                  <input
                    value={p.alias || ''}
                    onChange={(e) => setAlias(p.id, e.target.value)}
                    placeholder="Display name"
                    className="bg-gray-900 border border-gray-700 rounded-2xl px-4 py-2 text-base w-56"
                  />
                </div>
                <button onClick={() => saveAlias(p)} className="bg-blue-700 hover:bg-blue-600 px-4 py-2 rounded-2xl font-bold text-sm">SAVE</button>
                <button onClick={() => openFitment(p)} className={`px-4 py-2 rounded-2xl font-bold text-sm ${hasFitment(p.fitment) ? 'bg-indigo-800 hover:bg-indigo-700' : 'bg-red-800 hover:bg-red-700'}`} title="cars this part fits">FITMENT</button>
                <button onClick={() => openLabor(p)} className={`px-4 py-2 rounded-2xl font-bold text-sm ${Number(p.labor_price) > 0 || Number(p.labor_hours) > 0 ? 'bg-teal-800 hover:bg-teal-700' : 'bg-gray-600 hover:bg-gray-500'}`} title="install hours and labor price of this part">LABOR</button>
                {isHunt(p) && <button onClick={() => openCostEditor(p)} className={`px-4 py-2 rounded-2xl font-bold text-sm ${isPending(p) ? 'bg-yellow-600 hover:bg-yellow-500 text-black' : 'bg-gray-600 hover:bg-gray-500'}`}>{isPending(p) ? 'FILL COST' : 'EDIT COST'}</button>}
                <button onClick={() => removePart(p)} className="bg-red-700 hover:bg-red-600 px-4 py-2 rounded-2xl font-bold text-sm">REMOVE</button>
              </div>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
