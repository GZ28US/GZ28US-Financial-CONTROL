// SERVER-ONLY — STAFF POR HORA: a linha da semana nasce e anda com o cronômetro (Márcio 06/12/2026). Conta em lib/staffHours.ts.
//
//   • Season HOURLY ativa: a semana corrente tem UMA linha em staff_expenses (type 'HOURLY', expense_date = dia de pagamento,
//     payment_date vazio) com o ACUMULADO ATÉ AGORA — é o que o Future Flow mostra. Sem nenhum minuto, a linha não nasce
//     (nada de valor inventado; semana futura não existe).
//   • A semana fecha na meia-noite antes do dia de pagamento: a conta final é gravada e a linha CONGELA (hours_frozen_at).
//     Linha congelada ou paga nunca é recalculada. Pagamento = PAID com comprovante, igual às outras linhas de folha.
//   • Ajuste manual (staff_hour_adjustments) numa semana já fechada e ainda não paga descongela e recalcula aquela semana.
// Roda no cron (mail-poll → runStaffPayroll), na abertura do Future Flow e na tela da season.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hiddenPayers } from './payerRule'
import { computeWeek, payDateFor, todayET, weekOf, addDays, dm, type DutyEvent, type RunningDuty, type Adjustment, type WeekCalc } from './staffHours'

type HSeason = { id: string; season_code: string | null; staff_id: string; date_entry: string | null; date_conclusion: string | null; pay_rate: number | null; pay_day: number | null; pay_currency: string | null }

// Regular e hora extra SEPARADOS (FLSA): «40.00 h × US$ 17.00 = US$ 680.00 + 5.00 h overtime × US$ 25.50 = US$ 127.50 → US$ 807.50»
function describe(w: WeekCalc): string {
  const reg = `${w.regular_hours.toFixed(2)} h × US$ ${w.rate.toFixed(2)} = US$ ${w.regular_amount.toFixed(2)}`
  const ot = w.overtime_hours > 0 ? ` + ${w.overtime_hours.toFixed(2)} h overtime × US$ ${w.overtime_rate.toFixed(2)} = US$ ${w.overtime_amount.toFixed(2)}` : ''
  return `Hourly — week ${dm(w.from)}–${dm(w.to)}: ${reg}${ot} → US$ ${w.amount.toFixed(2)} — ${w.closed ? 'week closed' : 'in progress (accrued so far)'}`
}
const snapshot = (w: WeekCalc) => ({ from: w.from, to: w.to, rate: w.rate, timer_seconds: w.timer_seconds, adj_seconds: w.adj_seconds, seconds: w.seconds,
  regular_hours: w.regular_hours, overtime_hours: w.overtime_hours, overtime_rate: w.overtime_rate, regular_amount: w.regular_amount, overtime_amount: w.overtime_amount,
  days: w.days, duties: w.duties, adjustments: w.adjustments, review: w.review })

const EV_COLS = 'duty_id, staff_id, action, at, seconds_banked, description, car_label, invoice_code'
async function pageAll<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

// O seconds_banked é ACUMULADO por duty: a base de cada PAUSED é o banco anterior DAQUELA duty — inclusive se quem bancou antes
// foi outra pessoa (duty compartilhada / passada adiante). Por isso vem a história inteira das duties que a pessoa tocou.
export async function loadInputs(db: SupabaseClient, staffId: string, sinceDay: string) {
  const mine = await pageAll<DutyEvent>((a, b) => db.from('duty_events').select(EV_COLS).eq('staff_id', staffId).order('at').range(a, b))
  const ids = [...new Set(mine.map(e => e.duty_id).filter(Boolean) as string[])]
  const others: DutyEvent[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    others.push(...await pageAll<DutyEvent>((a, b) => db.from('duty_events').select(EV_COLS).in('duty_id', chunk).or(`staff_id.is.null,staff_id.neq.${staffId}`).order('at').range(a, b)))
  }
  const events = [...mine, ...others].sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
  const [{ data: run }, { data: adj }] = await Promise.all([
    db.from('invoice_duties').select('id, description, time_started_at').eq('staff_id', staffId).eq('done', false).not('time_started_at', 'is', null),
    db.from('staff_hour_adjustments').select('id, work_date, seconds, reason, by_email, created_at').eq('staff_id', staffId).is('voided_at', null).gte('work_date', sinceDay),
  ])
  return { events, running: (run || []) as RunningDuty[], adjustments: (adj || []) as Adjustment[] }
}

// Uma season: semana corrente + a anterior + qualquer linha HOURLY ainda aberta e não congelada. Devolve as semanas calculadas.
export async function syncHourlySeason(db: SupabaseClient, s: HSeason, nowMs = Date.now()): Promise<{ weeks: WeekCalc[]; log: string[] }> {
  const log: string[] = []
  const rate = Number(s.pay_rate) || 0
  if (rate <= 0) return { weeks: [], log }
  const hoje = todayET(new Date(nowMs))
  const atual = payDateFor(hoje, s.pay_day)
  const { data: lines } = await db.from('staff_expenses').select('id, amount, expense_date, payment_date, hours_frozen_at, hours_detail').eq('season_id', s.id).eq('type', 'HOURLY')
  // TROCA DE SEMANA (07/12/2026, sexta–quinta → segunda–domingo): linha ABERTA (não paga, não congelada) nascida na semana antiga
  // muda para o dia de pagamento da semana nova que contém o trabalho dela — a MESMA linha, nada é apagado nem duplicado.
  for (const l of (lines || []) as any[]) {
    if (l.payment_date || l.hours_frozen_at || !l.hours_detail?.from) continue
    if (l.hours_detail.from === weekOf(String(l.expense_date)).from) continue
    const worked = (Array.isArray(l.hours_detail.days) ? l.hours_detail.days : []).filter((d: any) => Number(d.seconds) > 0).map((d: any) => String(d.date)).sort()
    const base = worked[0] || (s.date_entry && s.date_entry > l.hours_detail.from ? s.date_entry : l.hours_detail.from)
    const novo = payDateFor(base, s.pay_day)
    if (novo === String(l.expense_date) || (lines || []).some((x: any) => x.id !== l.id && String(x.expense_date) === novo)) continue
    const { error } = await db.from('staff_expenses').update({ expense_date: novo }).eq('id', l.id).is('payment_date', null)
    if (error) log.push(`${s.season_code} troca de semana erro: ${error.message}`)
    else { log.push(`${s.season_code} linha ${l.expense_date} → ${novo} (semana segunda–domingo)`); l.expense_date = novo }
  }
  const byDate = new Map<string, any>((lines || []).map((l: any) => [String(l.expense_date), l]))
  const datas = new Set<string>([atual, addDays(atual, -7)])
  for (const l of lines || []) if (!l.payment_date && !l.hours_frozen_at) datas.add(String(l.expense_date))
  const ordered = [...datas].sort()
  const { events, running, adjustments } = await loadInputs(db, s.staff_id, weekOf(ordered[0]).from)
  const weeks: WeekCalc[] = []
  for (const P of ordered) {
    const w = computeWeek({ payDate: P, rate, staffId: s.staff_id, events, running, adjustments, dateEntry: s.date_entry, dateConclusion: s.date_conclusion, nowMs })
    weeks.push(w)
    const line = byDate.get(P)
    if (line && (line.payment_date || line.hours_frozen_at)) continue          // paga ou congelada: não mexe
    if (s.date_entry && w.to < s.date_entry) continue                          // semana antes da season começar
    const row = { amount: w.amount, hours: Math.round(w.seconds / 36) / 100, hours_detail: snapshot(w), description: describe(w), hours_frozen_at: w.closed ? new Date(nowMs).toISOString() : null, updated_at: new Date(nowMs).toISOString() }
    if (line) {
      const { error } = await db.from('staff_expenses').update(row).eq('id', line.id).is('payment_date', null)
      if (error) log.push(`${s.season_code} ${P} erro: ${error.message}`)
      else if (Number(line.amount) !== w.amount || w.closed) log.push(`${s.season_code} ${P} $${w.amount}${w.closed ? ' (fechada)' : ''}`)
    } else if (w.seconds > 0) {
      const { error } = await db.from('staff_expenses').insert({ season_id: s.id, type: 'HOURLY', expense_date: P, payment_date: null, ...row, ...hiddenPayers('staff_expenses', null, false) })
      log.push(error ? `${s.season_code} ${P} erro: ${error.message}` : `${s.season_code} ${P} nova $${w.amount}`)
    }
  }
  return { weeks, log }
}

export async function syncHourly(db: SupabaseClient, seasonId?: string): Promise<string[]> {
  const hoje = todayET()
  let q = db.from('seasons').select('id, season_code, staff_id, date_entry, date_conclusion, pay_rate, pay_day, pay_currency').eq('pay_type', 'HOURLY')
  // A season que acabou há pouco ainda fecha a última semana dela.
  q = seasonId ? q.eq('id', seasonId) : q.or(`date_conclusion.is.null,date_conclusion.gte.${addDays(hoje, -14)}`)
  const { data } = await q
  const out: string[] = []
  for (const s of (data || []) as HSeason[]) {
    if ((s.pay_currency || 'USD') !== 'USD') { out.push(`${s.season_code}: HOURLY só em US$`); continue }
    if (s.date_entry && s.date_entry > hoje) continue
    const r = await syncHourlySeason(db, s)
    out.push(...r.log)
  }
  return out
}
