// /ca/api/staff-hr/self — o formulário PÚBLICO de contratação (/staff/self/<staffId>) lê e grava por aqui (Márcio 06/12/2026).
// A chave é a mesma do link que já existia: o id do staff, que só vai no link mandado a ele.
//   GET  ?id=  → dados do staff + ficha (staff_hr) + só "on file" para SSN/ITIN/conta. Segredo NUNCA volta para o navegador.
//   POST       → grava staff (campos que já existiam lá), staff_hr (o resto) e staff_hr_secret (SSN/ITIN/conta, só se veio valor).
// O servidor recalcula o que falta (lib/staffHr) e o status: COMPLETE quando não falta nada.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { hrMissing, visaBlocked } from '@/lib/staffHr'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STAFF_FIELDS = ['email', 'phone', 'birth_date', 'address', 'city', 'state', 'zip', 'passport', 'passport_expiry'] as const
const HR_FIELDS = ['work_auth', 'legal_first', 'legal_middle', 'legal_last', 'other_last_names', 'apt', 'emergency_name', 'emergency_relationship', 'emergency_phone',
  'ssn_status', 'w4_filing_status', 'w4_multiple_jobs', 'w4_dependents', 'w4_other_income', 'w4_deductions', 'w4_extra_withholding', 'w4_exempt',
  'w9_tax_classification', 'w9_business_name', 'pay_method', 'bank_name', 'bank_account_type', 'zelle_contact', 'shirt_size', 'dl_number', 'dl_state', 'dl_expiry',
  'i9_doc_choice', 'list_c_type', 'citizenship_country', 'passport_country', 'passport_issue_date', 'a_number', 'green_card_number', 'green_card_expiry',
  'visa_type', 'visa_type_other', 'visa_number', 'visa_issue_date', 'visa_expiry', 'i94_number', 'i94_class', 'i94_admit_until', 'i94_ds',
  'ead_number', 'ead_category', 'ead_expiry', 'petitioner'] as const
const BOOL = new Set(['w4_multiple_jobs', 'w4_exempt', 'i94_ds'])
const NUM = new Set(['w4_dependents', 'w4_other_income', 'w4_deductions', 'w4_extra_withholding'])
const DATE = new Set(['birth_date', 'passport_expiry', 'dl_expiry', 'passport_issue_date', 'green_card_expiry', 'visa_issue_date', 'visa_expiry', 'i94_admit_until', 'ead_expiry'])

const clean = (k: string, v: unknown) => {
  if (BOOL.has(k)) return !!v
  if (v == null || String(v).trim() === '') return null
  if (NUM.has(k)) { const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : null }
  if (DATE.has(k)) return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null
  return String(v).trim().slice(0, 300)
}
// ABA routing checksum
const routingOk = (r: string) => /^\d{9}$/.test(r) && [...r].reduce((s, d, i) => s + Number(d) * [3, 7, 1][i % 3], 0) % 10 === 0

async function load(db: ReturnType<typeof serviceDb>, id: string) {
  const [{ data: staff }, { data: hr }, { data: sec }] = await Promise.all([
    db.from('staff').select('id, name, email, phone, birth_date, address, city, state, zip, passport, passport_expiry').eq('id', id).maybeSingle(),
    db.from('staff_hr').select('*').eq('staff_id', id).maybeSingle(),
    db.from('staff_hr_secret').select('ssn, itin, bank_routing, bank_account').eq('staff_id', id).maybeSingle(),
  ])
  const has = { ssn: !!sec?.ssn, itin: !!sec?.itin, bank_routing: !!sec?.bank_routing, bank_account: !!sec?.bank_account }
  return { staff, hr: hr || { employment_type: 'W2', docs: {} }, has }
}

export async function GET(req: NextRequest) {
  const id = String(req.nextUrl.searchParams.get('id') || '')
  if (!UUID.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const db = serviceDb()
  const r = await load(db, id)
  if (!r.staff) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null)
  const id = String(b?.id || '')
  if (!UUID.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const db = serviceDb()
  const cur = await load(db, id)
  if (!cur.staff) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const staffPatch: Record<string, unknown> = {}
  for (const k of STAFF_FIELDS) if (b.staff && k in b.staff) staffPatch[k] = clean(k, b.staff[k])
  const hrPatch: Record<string, unknown> = {}
  for (const k of HR_FIELDS) if (b.hr && k in b.hr) hrPatch[k] = clean(k, b.hr[k])
  // nome do staff = nome legal (um nome só, sem campo paralelo)
  const legal = [hrPatch.legal_first ?? cur.hr.legal_first, hrPatch.legal_middle ?? cur.hr.legal_middle, hrPatch.legal_last ?? cur.hr.legal_last].filter(Boolean).join(' ')
  if (legal) staffPatch.name = legal

  const merged = { ...cur.hr, ...hrPatch }
  if (visaBlocked(merged)) return NextResponse.json({ error: 'This visa type does not allow work in the United States (B-1/B-2 visitor or ESTA/Visa Waiver). We cannot hire on this status. Please contact GZ28.' }, { status: 400 })

  // segredos: só grava o que veio preenchido (reenviar o formulário não apaga o que já está guardado)
  const s = b.secret || {}
  const secPatch: Record<string, string> = {}
  const ssn = String(s.ssn || '').replace(/\D/g, ''), itin = String(s.itin || '').replace(/\D/g, '')
  const routing = String(s.bank_routing || '').replace(/\D/g, ''), account = String(s.bank_account || '').replace(/\D/g, '')
  if (ssn) { if (ssn.length !== 9) return NextResponse.json({ error: 'The SSN must have 9 digits.' }, { status: 400 }); secPatch.ssn = ssn }
  if (itin) { if (itin.length !== 9 || itin[0] !== '9') return NextResponse.json({ error: 'The ITIN must have 9 digits and start with 9.' }, { status: 400 }); secPatch.itin = itin }
  if (routing) { if (!routingOk(routing)) return NextResponse.json({ error: 'The routing number is not valid (9 digits).' }, { status: 400 }); secPatch.bank_routing = routing }
  if (account) { if (account.length < 4 || account.length > 17) return NextResponse.json({ error: 'The account number is not valid.' }, { status: 400 }); secPatch.bank_account = account }

  // assinatura: o nome digitado vem do formulário; a data/hora e o IP saem do servidor
  if (b.attest_name && String(b.attest_name).trim()) {
    merged.attest_name = String(b.attest_name).trim().slice(0, 200)
    merged.attested_at = new Date().toISOString()
    merged.attest_ip = String(req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 60) || null
  }
  const has = { ssn: cur.has.ssn || !!secPatch.ssn, itin: cur.has.itin || !!secPatch.itin, bank_routing: cur.has.bank_routing || !!secPatch.bank_routing, bank_account: cur.has.bank_account || !!secPatch.bank_account }
  const staffAfter = { ...cur.staff, ...staffPatch }
  const missing = hrMissing({ staff: staffAfter, hr: merged, has })
  const status = missing.length === 0 ? 'COMPLETE' : merged.attested_at ? 'SUBMITTED' : 'PENDING'
  const now = new Date().toISOString()

  if (Object.keys(staffPatch).length) {
    const { error } = await db.from('staff').update({ ...staffPatch, updated_at: now }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const hrRow: Record<string, unknown> = { ...hrPatch, staff_id: id, missing, status, updated_at: now }
  for (const k of ['attest_name', 'attested_at', 'attest_ip'] as const) if (merged[k] !== cur.hr[k]) hrRow[k] = merged[k]
  if (status !== 'PENDING' && !cur.hr.submitted_at) hrRow.submitted_at = now
  const { error: hErr } = await db.from('staff_hr').upsert(hrRow, { onConflict: 'staff_id' })
  if (hErr) return NextResponse.json({ error: hErr.message }, { status: 500 })
  if (Object.keys(secPatch).length) {
    const { error: sErr } = await db.from('staff_hr_secret').upsert({ staff_id: id, ...secPatch, updated_at: now }, { onConflict: 'staff_id' })
    if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, status, missing })
}
