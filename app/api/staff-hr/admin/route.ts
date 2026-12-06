// /ca/api/staff-hr/admin — a ficha de contratação vista de DENTRO do app (Márcio 06/12/2026). Só login humano de staff.
//   GET ?id=            → ficha + SSN/ITIN/conta MASCARADOS (últimos 4)
//   GET ?id=&reveal=ssn|itin|bank → o valor inteiro de UM campo; cada revelação fica em staff_hr_access_log (quem, quando)
//   POST {id, employment_type} → W-2 x 1099 é decisão do Márcio, não do candidato; recalcula o que falta
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff, requireUserRole } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { hrMissing, mask, hrExpirations, expiryLevel } from '@/lib/staffHr'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function gate(req: NextRequest) {
  const who = await requireStaff(req)
  if (!who) return null
  return (await requireUserRole(req)) === 'staff' ? who : null   // conta view-only nunca vê segredo
}

export async function GET(req: NextRequest) {
  const who = await gate(req)
  if (!who) return NextResponse.json({ error: 'staff only' }, { status: 403 })
  const db = serviceDb()
  // ?expiring=1 → todo documento de quem tem ficha que vence em ≤ 90 dias ou já venceu (faixa da tela /staff)
  if (req.nextUrl.searchParams.get('expiring')) {
    const { data: rows } = await db.from('staff_hr').select('*, staff:staff_id(id, name, passport_expiry)')
    const items: { staff_id: string; name: string; label: string; date: string; level: string }[] = []
    for (const r of rows || []) {
      const st = (r as any).staff
      if (!st) continue
      for (const e of hrExpirations(st, r)) {
        const level = expiryLevel(e.date)
        if (level) items.push({ staff_id: st.id, name: st.name, label: e.label, date: e.date, level })
      }
    }
    items.sort((a, b) => a.date.localeCompare(b.date))
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const id = String(req.nextUrl.searchParams.get('id') || '')
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad id' }, { status: 400 })
  const { data: sec } = await db.from('staff_hr_secret').select('ssn, itin, bank_routing, bank_account').eq('staff_id', id).maybeSingle()
  const reveal = String(req.nextUrl.searchParams.get('reveal') || '')
  if (reveal) {
    const val = reveal === 'ssn' ? sec?.ssn : reveal === 'itin' ? sec?.itin : reveal === 'bank' ? (sec ? `routing ${sec.bank_routing || '—'} · account ${sec.bank_account || '—'}` : null) : undefined
    if (val === undefined) return NextResponse.json({ error: 'bad field' }, { status: 400 })
    await db.from('staff_hr_access_log').insert({ staff_id: id, field: reveal, by_email: who.email })
    return NextResponse.json({ value: val || null }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const { data: hr } = await db.from('staff_hr').select('*').eq('staff_id', id).maybeSingle()
  return NextResponse.json({
    hr: hr || null,
    masked: { ssn: mask(sec?.ssn), itin: mask(sec?.itin), bank_routing: mask(sec?.bank_routing), bank_account: mask(sec?.bank_account) },
  }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const who = await gate(req)
  if (!who) return NextResponse.json({ error: 'staff only' }, { status: 403 })
  const b = await req.json().catch(() => null)
  const id = String(b?.id || '')
  const et = String(b?.employment_type || '')
  if (!UUID.test(id) || !['W2', '1099'].includes(et)) return NextResponse.json({ error: 'bad request' }, { status: 400 })
  const db = serviceDb()
  const [{ data: staff }, { data: hr }, { data: sec }] = await Promise.all([
    db.from('staff').select('name, email, phone, birth_date, address, city, state, zip, passport, passport_expiry').eq('id', id).maybeSingle(),
    db.from('staff_hr').select('*').eq('staff_id', id).maybeSingle(),
    db.from('staff_hr_secret').select('ssn, itin, bank_routing, bank_account').eq('staff_id', id).maybeSingle(),
  ])
  if (!staff) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const merged = { ...(hr || { docs: {} }), employment_type: et }
  const missing = hrMissing({ staff, hr: merged, has: { ssn: !!sec?.ssn, itin: !!sec?.itin, bank_routing: !!sec?.bank_routing, bank_account: !!sec?.bank_account } })
  const status = missing.length === 0 ? 'COMPLETE' : merged.attested_at ? 'SUBMITTED' : 'PENDING'
  const { error } = await db.from('staff_hr').upsert({ staff_id: id, employment_type: et, missing, status, updated_at: new Date().toISOString() }, { onConflict: 'staff_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, status, missing })
}
