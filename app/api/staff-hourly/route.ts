// /ca/api/staff-hourly — STAFF POR HORA (Márcio 06/12/2026). Horas de staff não são públicas: só login.
//   GET ?season_id=          → sincroniza a season e devolve as semanas (corrente ao vivo + as linhas HOURLY gravadas, com extrato)
//   POST {action:'sync'}     → sincroniza todas as seasons HOURLY (o Future Flow chama ao abrir)
//   POST {action:'adjust', staff_id, work_date, minutes, reason}  → ajuste manual de tempo — só login de staff (view-only não)
//   POST {action:'void', id, reason}                               → anula um ajuste (nunca apaga; fica a trilha)
// Ajuste numa semana já PAGA é recusado (o valor pago não muda); numa semana fechada e não paga, a linha descongela e recalcula.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff, requireUser, requireUserRole } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { syncHourly, syncHourlySeason } from '@/lib/staffHourly.server'
import { payDateFor } from '@/lib/staffHours'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const YMD = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: NextRequest) {
  if (!(await requireUser(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const id = String(req.nextUrl.searchParams.get('season_id') || '')
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad season_id' }, { status: 400 })
  const db = serviceDb()
  const { data: s } = await db.from('seasons').select('id, season_code, staff_id, date_entry, date_conclusion, pay_type, pay_rate, pay_day, pay_currency').eq('id', id).maybeSingle()
  if (!s) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (s.pay_type !== 'HOURLY') return NextResponse.json({ season: s, weeks: [], lines: [] })
  // view-only lê o que está gravado; quem é staff também sincroniza antes de ler
  const role = await requireUserRole(req)
  const live = role === 'staff' ? await syncHourlySeason(db, s as any) : { weeks: [], log: [] }
  const { data: lines } = await db.from('staff_expenses').select('id, amount, expense_date, payment_date, payment_method, hours, hours_detail, hours_frozen_at, description')
    .eq('season_id', id).eq('type', 'HOURLY').order('expense_date', { ascending: false }).limit(12)
  return NextResponse.json({ season: s, weeks: live.weeks, lines: lines || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null)
  const db = serviceDb()
  if (b?.action === 'sync') {
    if ((await requireUserRole(req)) !== 'staff') return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    return NextResponse.json({ ok: true, log: await syncHourly(db) })
  }
  const who = await requireStaff(req)
  if (!who || (await requireUserRole(req)) !== 'staff') return NextResponse.json({ error: 'staff only' }, { status: 403 })

  // a semana (season HOURLY da pessoa que cobre o dia) e a linha dela, para saber se já foi paga
  async function weekLine(staffId: string, day: string) {
    const { data: ss } = await db.from('seasons').select('id, season_code, staff_id, date_entry, date_conclusion, pay_rate, pay_day, pay_currency').eq('staff_id', staffId).eq('pay_type', 'HOURLY')
    const s = (ss || []).find((x: any) => (!x.date_entry || x.date_entry <= day) && (!x.date_conclusion || x.date_conclusion >= day))
    if (!s) return { s: null, line: null }
    const P = payDateFor(day, s.pay_day)
    const { data: line } = await db.from('staff_expenses').select('id, payment_date').eq('season_id', s.id).eq('type', 'HOURLY').eq('expense_date', P).maybeSingle()
    return { s, line }
  }

  if (b?.action === 'adjust') {
    const staffId = String(b.staff_id || ''), day = String(b.work_date || ''), reason = String(b.reason || '').trim().slice(0, 500)
    const minutes = Math.round(Number(b.minutes))
    if (!UUID.test(staffId) || !YMD.test(day) || !reason || !Number.isFinite(minutes) || minutes === 0 || Math.abs(minutes) > 24 * 60)
      return NextResponse.json({ error: 'staff, date, minutes (≠ 0, up to ±24h) and a reason are required' }, { status: 400 })
    const { s, line } = await weekLine(staffId, day)
    if (!s) return NextResponse.json({ error: 'no HOURLY season covers that day' }, { status: 400 })
    if (line?.payment_date) return NextResponse.json({ error: 'that week is already PAID — adjust the current week instead' }, { status: 409 })
    const { error } = await db.from('staff_hour_adjustments').insert({ staff_id: staffId, work_date: day, seconds: minutes * 60, reason, by_email: who.email })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (line) await db.from('staff_expenses').update({ hours_frozen_at: null }).eq('id', line.id).is('payment_date', null)
    const r = await syncHourlySeason(db, s as any)
    return NextResponse.json({ ok: true, log: r.log })
  }

  if (b?.action === 'void') {
    const id = String(b.id || ''), reason = String(b.reason || '').trim().slice(0, 500)
    if (!UUID.test(id) || !reason) return NextResponse.json({ error: 'id and a reason are required' }, { status: 400 })
    const { data: a } = await db.from('staff_hour_adjustments').select('id, staff_id, work_date, voided_at').eq('id', id).maybeSingle()
    if (!a || a.voided_at) return NextResponse.json({ error: 'adjustment not found or already voided' }, { status: 404 })
    const { s, line } = await weekLine(a.staff_id, a.work_date)
    if (line?.payment_date) return NextResponse.json({ error: 'that week is already PAID — the adjustment stays' }, { status: 409 })
    const { error } = await db.from('staff_hour_adjustments').update({ voided_at: new Date().toISOString(), voided_by: who.email, void_reason: reason }).eq('id', id).is('voided_at', null)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (line) await db.from('staff_expenses').update({ hours_frozen_at: null }).eq('id', line.id).is('payment_date', null)
    const r = s ? await syncHourlySeason(db, s as any) : { log: [] }
    return NextResponse.json({ ok: true, log: r.log })
  }
  return NextResponse.json({ error: 'bad action' }, { status: 400 })
}
