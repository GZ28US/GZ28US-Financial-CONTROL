// The app's base path (Next.js basePath). Prefix raw <a href>, fetch('/api/...')
// and <img src> with this; next/link and next/router already include it.
export const BASE_PATH = '/ca'

// PAID VIA options for income everywhere in the app. GZ28BR = paid through the
// Brazil entity (an extra R$ amount is recorded alongside the USD).
export const PAID_VIA_OPTIONS = ['CASH', 'ACH', 'ZELLE', 'CHECK', 'GZ28LEGACY', 'GZ28BR']

export function formatUSD(amount: number): string {
  // A value that rounds to zero at 2 decimals must never render as "-$0.00" — that minus
  // is just floating-point residue from subtractions (e.g. a pending balance). Snap to 0.
  const v = Math.abs(amount) < 0.005 ? 0 : amount
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(v)
}

// Universal short date format. US is month-first: MM/DD/YY. Input is an ISO
// 'YYYY-MM-DD' (extra time part tolerated); anything else returns ''.
export function formatShortDate(d: string | null | undefined): string {
  if (typeof d !== 'string') return ''
  const m = d.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[2]}/${m[3]}/${m[1].slice(2)}` : ''
}

// Order income payments by their payment_date (ascending); rows with no valid
// date always sort LAST. Returns a new array. Used by every INCOME list/box.
export function orderIncomes<T extends { payment_date?: string | null }>(arr: T[]): T[] {
  const valid = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  return [...arr].sort((a, b) => {
    const av = valid(a.payment_date) ? a.payment_date : ''
    const bv = valid(b.payment_date) ? b.payment_date : ''
    if (av && bv) return av.localeCompare(bv)
    if (av) return -1
    if (bv) return 1
    return 0
  })
}

// Entity-code prefix for this app (US.### projects, US.QT.### quotes).
export const CODE_PREFIX = 'US'

export function pad3(n: number): string { return String(n).padStart(3, '0') }

// Display code for a client: US.### (project) / US.QT.### (quote) / SHP.### (shop).
export function clientCode(c: { is_quote?: boolean | null; client_number: number | null; origin?: string | null }): string {
  const num = c.client_number != null ? pad3(c.client_number) : '—'
  if (c.origin === 'SHOP') return `SHP.${num}`
  return `${CODE_PREFIX}.${c.is_quote ? 'QT.' : ''}${num}`
}

// Countries a client address can use, in dropdown order. ENGLAND uses UK postcodes
// (letters + digits, "SW1A 1AA") and the 9 English REGIONS in the state field.
// ANGOLA has no postal-code lookup or mask (the field stays optional free text) and
// uses its 21 PROVINCES in the state field.
export const CLIENT_COUNTRIES = ['USA', 'BRAZIL', 'ENGLAND', 'ANGOLA']

// The 9 regions of England — exactly the strings postcodes.io returns as `region`,
// so a postcode lookup always lands on one of these.
export const ENGLAND_REGIONS = [
  'East Midlands', 'East of England', 'London', 'North East', 'North West',
  'South East', 'South West', 'West Midlands', 'Yorkshire and The Humber',
]

// The 21 provinces of Angola (political-administrative division of 2024), in the order
// of that division's list.
export const ANGOLA_PROVINCES = [
  'Bengo', 'Benguela', 'Bié', 'Cabinda', 'Cuando', 'Cubango', 'Cuanza Norte',
  'Cuanza Sul', 'Cunene', 'Huambo', 'Huíla', 'Icolo e Bengo', 'Luanda', 'Lunda Norte',
  'Lunda Sul', 'Malanje', 'Moxico', 'Moxico Leste', 'Namibe', 'Uíge', 'Zaire',
]

// PROVINCE options for an ANGOLA client. A <select> whose value isn't among its options
// SHOWS the first one while the form still holds (and saves) the stored value — so a
// stored province outside the list (typed elsewhere, an old spelling, or blank) goes on
// top as-is instead of looking silently replaced.
export function angolaProvinceOptions(current: string): string[] {
  return ANGOLA_PROVINCES.includes(current) ? ANGOLA_PROVINCES : [current, ...ANGOLA_PROVINCES]
}

// The PHONE prefix and the STATE a country starts with when the COUNTRY select changes
// (whether the prefix is written over the phone: phoneOnCountryChange, below).
export function countryDefaults(country: string): { phone: string; state: string } {
  if (country === 'BRAZIL') return { phone: '+55 ', state: 'SP' }
  if (country === 'ENGLAND') return { phone: '+44 ', state: 'London' }
  if (country === 'ANGOLA') return { phone: '+244 ', state: 'Luanda' }
  return { phone: '+1 ', state: 'FL' }
}

// The PHONE after the COUNTRY select changes. ANGOLA writes '+244 ' only into a phone
// with no number yet — empty, or just a country prefix (+1 / +55 / +44 / +244: what the
// form starts with, or what an earlier switch left) — so a number already typed or
// stored survives the switch. USA / BRAZIL / ENGLAND keep their original behavior: the
// prefix always replaces the field.
export function phoneOnCountryChange(country: string, current: string | null | undefined): string {
  const seed = countryDefaults(country).phone
  if (country !== 'ANGOLA') return seed
  const digits = (current || '').replace(/\D/g, '')
  return ['', '1', '55', '44', '244'].includes(digits) ? seed : (current || '')
}

// Client-facing text (self-service forms, e-mails and WhatsApp texts to the client, the
// printed invoice) is in PORTUGUESE for a Portuguese-speaking country: BRAZIL and
// ANGOLA. Language ONLY — CPF, Brazilian states, the CEP lookup and anything else
// Brazil-specific stay keyed on country === 'BRAZIL'.
export function clientSpeaksPortuguese(country: string | null | undefined): boolean {
  return country === 'BRAZIL' || country === 'ANGOLA'
}

// Mask a UK postcode as the user types: OUTWARD + space + INWARD (the inward half is
// always the last 3 chars) — "sw1a1aa" -> "SW1A 1AA". Letters/digits only, max 7.
export function formatUKPostcode(raw: string): string {
  const s = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7)
  return s.length > 3 ? `${s.slice(0, -3)} ${s.slice(-3)}` : s
}

// True once a UK postcode is complete (outward + inward) — the point where the
// postcodes.io lookup is worth firing.
export function isUKPostcode(raw: string): boolean {
  return /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/.test((raw || '').toUpperCase().trim())
}

// Normalize a stored phone into the digits-only form UltraMsg expects as `to` for
// an individual WhatsApp chat, BY the client's country (both apps have clients from
// several countries). Brazil -> +55 (DDD + number; a 10/11-digit "55…" is a DDD, not
// the country code, so it still gets +55). England -> +44 (the national trunk "0" is
// dropped: 07911 123456 -> 447911123456). Angola -> +244 (9 national digits, typed with
// or without 244 / 00244: 923 456 789 -> 244923456789). USA (default) -> +1.
export function toWaNumber(phone: string | null | undefined, country?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (country === 'BRAZIL') {
    if (digits.startsWith('55') && digits.length >= 12) return digits
    if (digits.length === 10 || digits.length === 11) return '55' + digits
    return digits
  }
  if (country === 'ENGLAND') {
    const rest = digits.startsWith('44') && digits.length >= 12 ? digits.slice(2) : digits
    const local = rest.replace(/^0/, '')
    return local.length === 9 || local.length === 10 ? '44' + local : digits
  }
  if (country === 'ANGOLA') {
    const local = angolaNational(digits)
    return local.length === 9 ? '244' + local : digits
  }
  if (digits.startsWith('1') && digits.length === 11) return digits
  if (digits.length === 10) return '1' + digits
  return digits
}

// Mask a CPF as the user types: 000.000.000-00 (keeps at most 11 digits).
export function formatCPF(raw: string): string {
  const d = (raw || '').replace(/\D/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

// Angola's 9 national digits out of a phone typed as "+244 923456789", "244923456789",
// "00244 923 456 789" or "923 456 789". The 244 / 00244 prefix is dropped only when the
// length says it is one (12 / 14 digits); any other shape comes back as-is.
function angolaNational(digits: string): string {
  if (digits.length === 14 && digits.startsWith('00244')) return digits.slice(5)
  if (digits.length === 12 && digits.startsWith('244')) return digits.slice(3)
  return digits
}

// Display a phone number in its country's format:
//   BR  +55 (11) 98121.5678  (mobile)  /  +55 (11) 3121.5678  (landline)
//   UK  +44 7911 123456      (mobile)  /  +44 20 7946 0958    (London/2-digit area)
//   AO  +244 923 456 789     (mobile 9…  /  landline 2… — always 3-3-3)
//   US  +1 (321) 315.0973
// `country` ('BRAZIL' | 'ENGLAND' | 'ANGOLA' | 'USA') forces the format; otherwise it's
// inferred from the digits (leading 55/44 with 12-13 digits => Brazil/England; exactly
// 12 digits "244…" or 14 digits "00244…" => Angola; else US).
// Unknown shapes return the original string untouched.
export function formatPhone(phone: string | null | undefined, country?: string | null): string {
  if (!phone) return ''
  const digits = String(phone).replace(/\D/g, '')
  if (!digits) return String(phone)
  const isAO = country === 'ANGOLA' || (!country && (
    (digits.length === 12 && digits.startsWith('244')) || (digits.length === 14 && digits.startsWith('00244'))
  ))
  if (isAO) {
    const local = angolaNational(digits)
    if (local.length === 9) return `+244 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
    return String(phone)
  }
  const isUK = country === 'ENGLAND' || (!country && digits.startsWith('44') && digits.length > 11)
  if (isUK) {
    // After +44 the national trunk "0" is dropped: 020 7946 0958 -> +44 20 7946 0958.
    const rest = digits.startsWith('44') && digits.length > 11 ? digits.slice(2) : digits
    const local = rest.replace(/^0/, '')
    if (local.length === 10) {
      // The area code is 2 digits for 02x (London 20, Coventry 24, Cardiff 29…) and 3 for
      // the big-city "11x"/"1x1" codes (Manchester 161, Birmingham 121…). Everything else
      // — including 07### mobiles — reads as 4 + 6.
      if (local.startsWith('2')) return `+44 ${local.slice(0, 2)} ${local.slice(2, 6)} ${local.slice(6)}`
      if (/^(11\d|1[1-9]1)/.test(local)) return `+44 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
    }
    if (local.length === 10 || local.length === 9) return `+44 ${local.slice(0, 4)} ${local.slice(4)}`
    return String(phone)
  }
  const isBR = country === 'BRAZIL' || (!country && digits.startsWith('55') && digits.length > 11)
  if (isBR) {
    const local = digits.startsWith('55') ? digits.slice(2) : digits
    if (local.length === 11) return `+55 (${local.slice(0, 2)}) ${local.slice(2, 7)}.${local.slice(7)}`
    if (local.length === 10) return `+55 (${local.slice(0, 2)}) ${local.slice(2, 6)}.${local.slice(6)}`
    return String(phone)
  }
  // US (default)
  const local = (digits.startsWith('1') && digits.length === 11) ? digits.slice(1) : digits
  if (local.length === 10) return `+1 (${local.slice(0, 3)}) ${local.slice(3, 6)}.${local.slice(6)}`
  return String(phone)
}

// BASELINE packs (user law 17/aug/2026): "BoneStock" is the factory baseline; "Stock" is
// the same thing FOR THAT CAR ONLY — identical behavior everywhere (scan-only, loss deduced
// from the factory rating, purple pinned row, Build.01 always), with ONE difference:
// a Stock pull is never offered to other cars as an importable reference; BoneStock is.
export const isBaselineName = (name: string | null | undefined) => {
  const n = String(name || '').trim().toLowerCase()
  return n === 'bonestock' || n === 'stock' || n === BASELINE_PREDICTION.toLowerCase()
}

// O RÓTULO DO BUILD NA TELA (Márcio, 09/10/2026): «in the BoneStock Builds, don't call it Build, show ONLY BoneStock, and the
// Builds should start in 1». A linha de base (BoneStock/Stock) mora no build_no 1 do banco — por isso, num carro que tem a base,
// o build_no 2 aparece como «Build.01». Só a EXIBIÇÃO muda: build_no, links /performance/N e puxadas continuam iguais.
// `baselineNo` = o build_no da base deste carro (null quando o carro não tem uma).
export function buildDisplayLabel(buildNo: number, buildName: string | null | undefined, baselineNo: number | null | undefined): string {
  if (isBaselineName(buildName)) return String(buildName || '').trim() || 'BoneStock'
  const n = baselineNo != null && baselineNo < buildNo ? buildNo - 1 : buildNo
  return `Build.${String(n).padStart(2, '0')}`
}

// A SUBPASTA DO BUILD em «HB Tuning» (Márcio, 09/10/2026): «each build should create a subfolder inside HB Tuning, with the
// number then the name of the pack… The bonestock should be the folder 00 - BoneStock». O número é o mesmo do rótulo (Build.01 →
// «01 - <pack>»); a base é «00 - BoneStock» (ou «00 - Stock», a base própria do carro). A Build Sheet mora na pasta do build; a
// base NÃO tem Build Sheet nas pastas, só o tune de fábrica.
export function buildFolderName(buildNo: number, buildName: string | null | undefined, baselineNo: number | null | undefined): string {
  const limpo = (s: string) => s.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()
  if (isBaselineName(buildName)) return String(buildName || '').trim().toLowerCase() === 'stock' ? '00 - Stock' : '00 - BoneStock'
  const nn = buildDisplayLabel(buildNo, buildName, baselineNo).replace(/^Build\./, '')
  return `${nn} - ${limpo(String(buildName || '')) || 'Unnamed'}`
}

// A BASELINE PREVISTA (ordem do usuário, 17/ago/2026): carro que nunca passou no dinamômetro
// não tem linha de base — e sem ela não há meta, nem ganho, nem perda calculada. Então o
// usuário CHUTA a perda e o app deriva a baseline da potência de fábrica. Ela se comporta
// como baseline em tudo (define a perda, fixa no topo, aparece emprestada nos outros packs),
// menos numa coisa: NUNCA é oferecida a outro carro. Previsão não é prova — só a BoneStock
// escaneada (isTrueBoneStock) atravessa de um carro pro outro.
export const BASELINE_PREDICTION = 'BoneStock Prediction'
export const isPredictedBaseline = (name: string | null | undefined) =>
  String(name || '').trim().toLowerCase() === BASELINE_PREDICTION.toLowerCase()

// A BUILD's pack name states the goal in CRANK bhp: "Z1250sc Alpha170 Pack" = 1250 bhp.
// (Z = the house prefix, the number, then the aspiration: sc / na / tt.) Returns null for
// a name outside that pattern — no invented target. Shared by the builds list and the
// dyno tab so both read the same goal from the same string.
export function packTargetBhp(packName: string | null | undefined): number | null {
  const m = String(packName || '').trim().match(/^Z\s*(\d{3,4})\s*(sc|na|tt)?\b/i)
  const n = m ? parseInt(m[1], 10) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

// Punctuation-insensitive, word-order-tolerant search match. Splits the query into
// tokens (letters/digits only) and matches only when EVERY token appears across the
// given fields — so "DragPack Setup Welds" finds "…DragPack Setup - Welds…".
export function partMatches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')
  const q = norm(query).trim()
  if (!q) return true
  const hay = fields.map(norm).join(' ')
  return q.split(' ').filter(Boolean).every((tok) => hay.includes(tok))
}

// Part STATUS — exactly ONE per part (user law 05/aug/2026: "it can't be both").
// LOCKED lives in source_type at the same level as SCAN / HUNT / MANUAL: locking a
// part SETS its status to LOCKED, replacing the provenance status. Null/legacy
// source_type reads as SCANNED (rows that predate source tagging).
// Untangle (24/ago): cadeado mora em locked_at (source_type LOCKED é legado
// tolerado até a MIGRATION_parts_untangle rodar); kit mora em is_kit; o
// source_type volta a ser só ORIGEM (SCAN/HUNT/MANUAL/INVOICE).
export const isLockedPart = (p: { source_type?: string | null; locked_at?: string | null } | null | undefined) => !!p && (p.locked_at != null || p.source_type === 'LOCKED')
export function partStatusBadge(p: { source_type?: string | null; is_kit?: boolean | null; locked_at?: string | null }): { label: string; cls: string } {
  if (isLockedPart(p)) return { label: '🔒 LOCKED', cls: 'bg-purple-800 text-purple-100' }
  if (p?.is_kit || p?.source_type === 'KIT') return { label: '📦 KIT', cls: 'bg-teal-600 text-white' }
  if (p?.source_type === 'HUNT') return { label: '🎯 HUNTED', cls: 'bg-yellow-600 text-black' }
  if (p?.source_type === 'INVOICE') return { label: '🧾 FROM INVOICE', cls: 'bg-emerald-700 text-white' }
  if (p?.source_type === 'MANUAL') return { label: '✍️ MANUALLY ENTERED', cls: 'bg-sky-700 text-white' }
  return { label: '🧾 SCANNED', cls: 'bg-purple-700 text-white' }
}

// Validate a Brazilian CPF (the two check digits). Accepts any punctuation; only
// the 11 digits matter. Rejects all-equal sequences (000.../111... are invalid).
export function isValidCPF(raw: string): boolean {
  const cpf = (raw || '').replace(/\D/g, '')
  if (cpf.length !== 11) return false
  if (/^(\d)\1{10}$/.test(cpf)) return false
  let sum = 0
  for (let i = 0; i < 9; i++) sum += parseInt(cpf[i], 10) * (10 - i)
  let d1 = (sum * 10) % 11
  if (d1 === 10) d1 = 0
  if (d1 !== parseInt(cpf[9], 10)) return false
  sum = 0
  for (let i = 0; i < 10; i++) sum += parseInt(cpf[i], 10) * (11 - i)
  let d2 = (sum * 10) % 11
  if (d2 === 10) d2 = 0
  return d2 === parseInt(cpf[10], 10)
}

// Money-flow rows name the two GZ28 units by their SHORT CODE — GZ28BR / GZ28US — rather
// than the full legal name ("GZ28 V8 SpeedShop BR Ltda"), so an inter-company payment
// reads at a glance and both apps label it the same way. Display-only: invoices, reports
// and documents keep the legal name.
export function flowClientLabel(name: string | null | undefined): string {
  const n = String(name || "").trim()
  if (/gz28.*speed\s*shop.*\bbr\b/i.test(n)) return "GZ28LEGACY"   // a «GZ28 V8 SpeedShop BR Ltda» das 006.N é o livro LEGACY (30/11/2026)
  if (/gz28.*speed\s*shop.*\bus\b/i.test(n)) return "GZ28US"
  return n
}

// ── OWNER & DESTINATION (rides.title_scope) ──────────────────────────────────
// One field answers two questions at once: WHO OWNS the car, and WHERE IT GOES.
// Ownership is what the financial statements run on — a client's car parked in
// our name is never our asset, no matter whose name is on the title — while the
// docs flag is what drives the plate and insurance watches.
//
// Renamed from CAR DESTINY to OWNER & DESTINATION on 27/set/2026 (pedido da
// AutoBook GZ28US, aprovado pelo Márcio: «everything»), with two new values:
//
//   USA           CLIENT · FLORIDA — client's car that stays in Florida
//   OUT_OF_STATE  CLIENT · OUT OF STATE — client's car, leaves FL by carrier (NEW)
//   CLIENT        EXPORT · BOUGHT BY EXPORTER — titled to the exporter, they ship it
//   EXPORT        EXPORT · BOUGHT BY GZ28US — we bought it, the endorsed title goes
//                 to the exporter. The ONLY case where the LLC holds title to a car
//                 that isn't ours.
//   Export law: BOTH export kinds require DELIVERY MILES — admission_mileage
//   under 100 mi. A used car cannot legally enter Brazil.
//   OWN           GZ28US · SHOWCASE — our showcase & marketing car (code SC.###)
//   TOOL          GZ28US · WORK VEHICLE — our service truck, trailer or rig (WV.###)
//   PART_OUT      PART-OUT — scrap car, no title, parted out for sale (PO.###, NEW;
//                 replaces the DONOR value eliminated on 27/ago/2026)
//
// Where each one lives: USA / OUT_OF_STATE / CLIENT / EXPORT in RIDES; OWN and
// TOOL in the FLEET (inside ASSETS); PART_OUT in INVENTORY (PART-OUT section).
// A ride with no destination stays in RIDES — a new quote is born that way.
// A legacy 'DEALER' value still exists on one ride and renders as OWNER HANDLES.
// The code series that follow the destination live in lib/rideCodes.ts.
export const CAR_DESTINY = [
  { value: 'USA',          badge: 'CLIENT · FLORIDA',            cls: 'bg-blue-900 text-blue-300',
    option: "CLIENT · FLORIDA — Client's car that stays in Florida" },
  { value: 'OUT_OF_STATE', badge: 'CLIENT · OUT OF STATE',       cls: 'bg-sky-900 text-sky-300',
    option: "CLIENT · OUT OF STATE — Client's car, leaves Florida by carrier" },
  { value: 'CLIENT',       badge: 'EXPORT · BOUGHT BY EXPORTER', cls: 'bg-fuchsia-900 text-fuchsia-300',
    option: 'EXPORT · BOUGHT BY EXPORTER — Titled to the exporter, they ship it' },
  { value: 'EXPORT',       badge: 'EXPORT · BOUGHT BY GZ28US',   cls: 'bg-purple-900 text-purple-300',
    option: 'EXPORT · BOUGHT BY GZ28US — We bought it, the endorsed title goes to the exporter' },
  { value: 'OWN',          badge: 'GZ28US · SHOWCASE',           cls: 'bg-amber-900 text-amber-300',
    option: 'GZ28US · SHOWCASE — Our showcase & marketing car' },
  { value: 'TOOL',         badge: 'GZ28US · WORK VEHICLE',       cls: 'bg-emerald-900 text-emerald-300',
    option: 'GZ28US · WORK VEHICLE — Our service truck, trailer or rig' },
  { value: 'PART_OUT',     badge: 'PART-OUT',                    cls: 'bg-stone-700 text-stone-200',
    option: 'PART-OUT — Scrap car, no title, parted out for sale' },
] as const

export function carDestiny(scope: string | null | undefined) {
  return CAR_DESTINY.find(d => d.value === scope) || null
}

// Ours, therefore off the client ledgers (no A/R, no advances, no FL tax): OWN as
// a marketing-fleet asset, TOOL as depreciable equipment, PART_OUT as a carcass
// that becomes parts inventory. Everything else belongs to a client.
export const isOurCar = (scope: string | null | undefined) => scope === 'OWN' || scope === 'TOOL' || scope === 'PART_OUT'

// FLEET = the cars we keep and drive: showcase + work vehicle. PART_OUT is ours
// but lives in INVENTORY, never in the FLEET.
export const isFleetCar = (scope: string | null | undefined) => scope === 'OWN' || scope === 'TOOL'

// Where the car shows up in the app.
export const carHome = (scope: string | null | undefined): 'RIDES' | 'FLEET' | 'INVENTORY' =>
  scope === 'PART_OUT' ? 'INVENTORY' : isFleetCar(scope) ? 'FLEET' : 'RIDES'

// Client destinations that are never in our name (the title stays the client's).
export const isClientTitledCar = (scope: string | null | undefined) => scope === 'USA' || scope === 'OUT_OF_STATE' || scope === 'CLIENT'

// Cars on OUR policy — only the ones we actually own AND drive. Client cars carry
// the client's insurance, EXPORT has no FL title or registration (the endorsed
// title just ships to the exporter), and a PART_OUT carcass has no title at all.
export const insuresCar = (scope: string | null | undefined) => scope === 'OWN' || scope === 'TOOL'

// Selo de prioridade de uma DUTY: 0 (mais alta) → 4, depois StandBy. Vive aqui
// porque agora três telas mostram duty — a invoice, o quadro /duties e o PACK
// (Márcio, 26/ago/2026) — e cor divergente entre elas seria mentira visual.
export const DUTY_PRIORITY_RANK: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, 'STANDBY': 5 }
// A FILA DITADA (Márcio, 19/10/2026: «fix it»): duty com «· FILA DO <NOME>: Nº» (ou, em inglês, «· <NAME>'S QUEUE: N») segue o Nº da
// fila dela, por cima do carro. Uma regra só para /duties e para a página pessoal do homem (Márcio, 16/12/2026: «na ordem que eu falei»).
export const dutyQueueOf = (desc: string): { nome: string; n: number } | null => {
  const m = /(?:FILA DO ([^:]+)|·\s*([^·:]+?)(?:['’]S)? QUEUE):\s*(\d+)/i.exec(desc || '')
  return m ? { nome: (m[1] || m[2]).trim().toUpperCase(), n: parseInt(m[3], 10) } : null
}
// PRIORITY first (P0 → StandBy); na mesma prioridade as de fila vêm primeiro, agrupadas por nome e na ordem do Nº; o resto fica junto
// por carro e depois por descrição (ordem total, sem ciclo).
export function dutyOrder(a: { priority: string; carLabel: string; description: string }, b: { priority: string; carLabel: string; description: string }): number {
  const pr = (DUTY_PRIORITY_RANK[a.priority] ?? 0) - (DUTY_PRIORITY_RANK[b.priority] ?? 0)
  if (pr !== 0) return pr
  const fa = dutyQueueOf(a.description), fb = dutyQueueOf(b.description)
  if (fa && !fb) return -1
  if (!fa && fb) return 1
  if (fa && fb) { const nome = fa.nome.localeCompare(fb.nome); if (nome !== 0) return nome; if (fa.n !== fb.n) return fa.n - fb.n }
  const car = (a.carLabel || '').localeCompare(b.carLabel || '')
  if (car !== 0) return car
  return (a.description || '').localeCompare(b.description || '')
}
// O CARRO DA DUTY, um formato só em tela e relatório (Márcio, 23/12/2026): «US.037.3 — HellMonster» = código da INVOICE — nome do carro.
// car_label guarda «US.037 — HellMonster» (código do ride); daqui sai só o nome. Sem invoice (duty genérica) fica o rótulo como veio.
export function dutyCarLabel(invoiceCode: string | null | undefined, carLabel: string | null | undefined): string {
  const inv = String(invoiceCode || '').trim(), car = String(carLabel || '').trim()
  const nome = car && car !== '—' ? (car.split(' — ').pop() || '').trim() : ''
  if (!inv || inv === '—') return car === '—' ? '' : car
  return nome && nome !== inv ? `${inv} — ${nome}` : inv
}
export const dutyPriorityBadge = (p: string) => (
  p === 'STANDBY' ? { label: 'STANDBY', cls: 'bg-gray-700 text-gray-300' }
  : p === '4' ? { label: 'P4', cls: 'bg-blue-900 text-blue-300' }
  : p === '3' ? { label: 'P3', cls: 'bg-yellow-900 text-yellow-300' }
  : p === '2' ? { label: 'P2', cls: 'bg-orange-900 text-orange-300' }
  : p === '0' ? { label: 'P0', cls: 'bg-red-600 text-white' }
  : { label: 'P1', cls: 'bg-red-900 text-red-300' })
export const dutyTextColor = (p: string) => (
  p === 'STANDBY' ? 'text-gray-400'
  : p === '4' ? 'text-blue-300'
  : p === '3' ? 'text-yellow-200'
  : p === '2' ? 'text-orange-300'
  : p === '0' ? 'text-red-200'
  : 'text-red-300')

// A ordem visual de uma duty mora no prefixo "NN. " da própria descrição — um
// campo só, sem coluna de ordem duplicando a informação.
export const dutyOrderOf = (desc: string) => { const m = /^(\d{1,2})[.)]\s/.exec(desc || ''); return m ? m[1].padStart(2, '0') : '' }
export const stripDutyOrder = (desc: string) => (desc || '').replace(/^\d{1,2}[.)]\s*/, '')
export const withDutyOrder = (order: string, desc: string) => order ? `${order}. ${stripDutyOrder(desc).trim()}` : desc.trim()

// TEMPO PREVISTO da duty (Márcio, 26/ago/2026: "jamais texto, crie uma coluna
// nova pro tempo previsto"). Guardado em SEGUNDOS — em packs.duties[].estimated_seconds
// e em invoice_duties.estimated_seconds — pra ficar par com time_seconds, que
// é o REALIZADO do cronômetro. Na tela se digita em HORAS, que é como o Guí fala.
export const dutyEstSeconds = (hours: string) => { const h = parseFloat(String(hours ?? '').replace(',', '.')); return h > 0 ? Math.round(h * 3600) : null }
export const dutyEstHours = (secs: number | null | undefined) => { const s = Number(secs) || 0; return s > 0 ? String(Math.round((s / 3600) * 100) / 100) : '' }
export const fmtDutyEst = (secs: number | null | undefined) => { const s = Math.round(Number(secs) || 0); if (s <= 0) return ''; const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? (m ? `${h}h${m}m` : `${h}h`) : `${m}m` }

// CUSTO POR HORA de um staff, tirado da season (Márcio, 26/ago/2026: "o Jeff
// trabalha 9h/dia de 2a a Sab"). A season guarda a TAXA (pay_type/pay_rate) e
// agora a JORNADA (hours_per_day/days_per_week) — o custo/hora nasce das duas.
// 52/12 = 4,3333 semanas por mês é a média anual real; 4 semanas cravadas
// inflaria o custo/hora em 8%. Sem jornada gravada devolve null: melhor não
// mostrar do que mostrar um número inventado.
export type SeasonPay = { pay_type?: string | null; pay_rate?: number | null; pay_currency?: string | null; hours_per_day?: number | null; days_per_week?: number | null }
export function seasonHourlyRate(s: SeasonPay | null | undefined): number | null {
  const rate = Number(s?.pay_rate) || 0
  const hpd = Number(s?.hours_per_day) || 0
  const dpw = Number(s?.days_per_week) || 0
  if (s?.pay_type === 'HOURLY') return rate > 0 ? rate : null   // por hora: a taxa É o custo/hora
  if (rate <= 0 || hpd <= 0) return null
  if (s?.pay_type === 'DAILY') return rate / hpd
  if (dpw <= 0) return null
  if (s?.pay_type === 'WEEKLY') return rate / (hpd * dpw)
  if (s?.pay_type === 'MONTHLY') return rate / (hpd * dpw * 52 / 12)
  return null
}
export const formatBRL = (n: number) => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatMoney = (n: number, currency?: string | null) => (currency === 'BRL' ? formatBRL(n) : formatUSD(n))

// SPECIAL EDITION that is really one (09/11/2026): 'None' / 'null' / 'n/a' / '-' / blank never print (US.QT.028.1 printed
// «Trackhawk 6.2 SC None»). Use it wherever ride.special_edition is SHOWN.
export function realEdition(v: unknown): string {
  const s = String(v ?? '').trim()
  return s && !/^(none|null|undefined|n\/?a|-+)$/i.test(s) ? s : ''
}

// TEXTO DA DUTY PARA O GRUPO (Márcio via Staff Duties, 23/12/2026): o sufixo interno da fila — «· ED'S QUEUE: 3», «· FILA DO GUÍ: 2º» —
// não vai para mensagem nenhuma. Só exibição: a description no banco fica como está (a fila depende dela).
export function dutyTextClean(description: string | null | undefined): string {
  return String(description || '').replace(/\s*·\s*(?:[^·:]*'S QUEUE|FILA D[OAE]S? [^·:]*)\s*:\s*\d+\s*[ºª°]?\s*$/i, '').trim()
}
