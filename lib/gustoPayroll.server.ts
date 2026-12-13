// SERVER-ONLY — FOLHA PROCESSADA NO GUSTO → SEMANA DO STAFF POR HORA (Márcio 13/12/2026: «tudo com imposto», «sim, pode implementar»).
//
// O Gusto não tem API para cliente comum: quem lê a folha processada é a tarefa agendada do Claude (conector Gusto) e ela
// entrega os números AQUI. Esta função é a única que grava — a tarefa não escreve no banco por fora.
//
// AS LINHAS SEGUEM O DINHEIRO (o Bank Link casa 1 débito = 1 linha, valor exato):
//   • a linha HOURLY da semana vira o LÍQUIDO pago ao funcionário (descrição guarda horas × taxa = bruto − retido = líquido);
//     o holerite inteiro fica em hours_detail.gusto (bruto, líquido, cada imposto) — um lugar só.
//   • líquido pago em mais de uma vez (adiantamento + saldo) → a HOURLY fica com o 1º pagamento e cada outro vira uma SINGLE.
//   • UMA linha SINGLE «Payroll taxes» = retido do funcionário + parte da empresa = o débito de impostos que o Gusto faz na
//     conta. Fica ABERTA (sem payment_date): o Bank Link dá a baixa quando o débito cair.
//   Soma das linhas = líquido + impostos = bruto + parte da empresa = custo real da folha. Nada conta em dobro.
// Idempotente pelo payroll_uuid: chamar de novo com a mesma folha não muda nem duplica nada.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hiddenPayers } from './payerRule'
import { dm } from './staffHours'

export type GustoTax = { name: string; amount: number }
export type GustoPayment = { amount: number; date: string; method: string; reference?: string | null }
export type GustoPayrollInput = {
  staff_id: string
  week_from: string                 // segunda-feira da semana (YYYY-MM-DD) = hours_detail.from da linha HOURLY
  payroll_uuid: string
  check_date: string                // dia do pagamento no Gusto
  gross: number
  net: number
  employee_taxes: GustoTax[]        // retidos do funcionário (federal income tax, Social Security, Medicare…)
  employer_taxes: GustoTax[]        // parte da empresa (Social Security, Medicare, FUTA, FL reemployment…)
  employee_deductions?: number      // outros descontos do holerite (benefícios, penhora…); 0 hoje
  payments: GustoPayment[]          // como o LÍQUIDO chegou ao funcionário; soma = net
  dry?: boolean
}

const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100
const usd = (v: number) => 'US$ ' + r2(v).toFixed(2)
const isDay = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const sum = (a: { amount: number }[]) => r2(a.reduce((t, x) => t + (Number(x.amount) || 0), 0))
const list = (a: GustoTax[]) => a.filter(t => r2(t.amount) !== 0).map(t => `${t.name} ${r2(t.amount).toFixed(2)}`).join(' + ')

// Conta e conferência, sem banco — o que a rota grava sai inteiro daqui.
export function planGustoPayroll(i: GustoPayrollInput) {
  const errs: string[] = []
  if (!i.staff_id) errs.push('staff_id')
  if (!isDay(i.week_from)) errs.push('week_from (YYYY-MM-DD)')
  if (!isDay(i.check_date)) errs.push('check_date (YYYY-MM-DD)')
  if (!i.payroll_uuid || String(i.payroll_uuid).length < 8) errs.push('payroll_uuid')
  if (!Array.isArray(i.employee_taxes) || !Array.isArray(i.employer_taxes)) errs.push('employee_taxes / employer_taxes')
  if (!Array.isArray(i.payments) || !i.payments.length) errs.push('payments')
  if (errs.length) return { ok: false as const, error: 'missing or invalid: ' + errs.join(', ') }
  const gross = r2(i.gross), net = r2(i.net), withheld = sum(i.employee_taxes), employer = sum(i.employer_taxes), ded = r2(i.employee_deductions || 0)
  if (gross <= 0 || net <= 0) return { ok: false as const, error: 'gross and net must be positive' }
  if (Math.abs(r2(gross - withheld - ded) - net) > 0.011) return { ok: false as const, error: `gross ${gross} − withheld ${withheld} − deductions ${ded} = ${r2(gross - withheld - ded)}, but net is ${net}` }
  for (const p of i.payments) if (!(r2(p.amount) > 0) || !isDay(p.date) || !p.method) return { ok: false as const, error: 'each payment needs amount > 0, date (YYYY-MM-DD) and method' }
  const paid = sum(i.payments)
  if (Math.abs(paid - net) > 0.011) return { ok: false as const, error: `payments add up to ${paid}, but net is ${net}` }
  return { ok: true as const, gross, net, withheld, employer, ded, taxDebit: r2(withheld + employer), cost: r2(gross + employer) }
}

export async function recordGustoPayroll(db: SupabaseClient, i: GustoPayrollInput) {
  const plan0 = planGustoPayroll(i)
  if (!plan0.ok) return { ok: false, status: 422, error: plan0.error }
  const { ok: _ok, ...p } = plan0; void _ok
  const { data: seasons, error: e1 } = await db.from('seasons').select('id, season_code, pay_rate').eq('staff_id', i.staff_id).eq('pay_type', 'HOURLY')
  if (e1) return { ok: false, status: 500, error: e1.message }
  const ids = (seasons || []).map(s => s.id)
  if (!ids.length) return { ok: false, status: 404, error: 'no HOURLY season for this staff' }
  const { data: lines, error: e2 } = await db.from('staff_expenses').select('id, season_id, amount, hours, description, payment_date, hours_frozen_at, hours_detail').in('season_id', ids).eq('type', 'HOURLY')
  if (e2) return { ok: false, status: 500, error: e2.message }
  const line = (lines || []).find((l: any) => l.hours_detail?.from === i.week_from)
  if (!line) return { ok: false, status: 404, error: `no HOURLY line for the week starting ${i.week_from}` }
  const season = (seasons || []).find(s => s.id === line.season_id)!
  const d: any = line.hours_detail || {}

  // Já gravada com esta mesma folha: nada a fazer.
  if (d.gusto?.payroll_uuid === i.payroll_uuid) return { ok: true, status: 200, already: true, line_id: line.id, ...p }
  if (d.gusto?.payroll_uuid) return { ok: false, status: 409, error: `this week is already recorded with another Gusto payroll (${d.gusto.payroll_uuid})` }
  if (line.payment_date) return { ok: false, status: 409, error: 'this week is already marked PAID by hand — nothing written' }
  // O bruto do Gusto tem de ser o do cronômetro (horas em 2 casas × taxa). Diferente = alguém mudou horas num dos lados.
  const appGross = r2(r2(Number(line.hours) || 0) * (Number(season.pay_rate) || 0))
  const lineGross = r2(Number(line.amount) || 0)
  if (Math.abs(p.gross - appGross) > 0.021 && Math.abs(p.gross - lineGross) > 0.021) return { ok: false, status: 409, error: `Gusto gross ${p.gross} ≠ app ${appGross} (${line.hours} h × ${season.pay_rate}) — fix the hours before recording` }

  const week = `${dm(d.from)}–${dm(d.to)}`
  const tag = `Gusto payroll ${String(i.payroll_uuid).slice(0, 8)}`
  const [first, ...rest] = i.payments
  const gusto = { payroll_uuid: i.payroll_uuid, check_date: i.check_date, gross: p.gross, net: p.net, employee_taxes: i.employee_taxes, employer_taxes: i.employer_taxes, employee_deductions: p.ded, payments: i.payments, recorded_at: new Date().toISOString() }
  const payCols = (x: GustoPayment) => ({ payment_date: x.date, payment_method: x.method, paid_from: 'GZ28US', payment_reference: x.reference || null, source: 'Gusto' })
  const wageDesc = `Hourly — week ${week}: ${r2(Number(line.hours)).toFixed(2)} h × ${usd(Number(season.pay_rate))} = ${usd(p.gross)} gross − ${usd(r2(p.withheld + p.ded))} withheld = ${usd(p.net)} net (${tag})`
    + (rest.length ? ` — payment 1 of ${i.payments.length}: ${usd(first.amount)}` : '')
  const taxDesc = `Payroll taxes — week ${week} (${tag}): withheld from employee ${usd(p.withheld)} (${list(i.employee_taxes)}) + employer ${usd(p.employer)} (${list(i.employer_taxes)}) = ${usd(p.taxDebit)}, debited by Gusto`
  const plan = {
    wage: { id: line.id, amount: r2(first.amount), description: wageDesc, ...payCols(first) },
    extra: rest.map((x, k) => ({ amount: r2(x.amount), description: `Hourly — week ${week}: net pay, payment ${k + 2} of ${i.payments.length} (${tag})`, expense_date: x.date, ...payCols(x) })),
    tax: p.taxDebit > 0 ? { amount: p.taxDebit, description: taxDesc, expense_date: i.check_date } : null,
  }
  if (i.dry) return { ok: true, status: 200, dry: true, plan, ...p }

  // Linhas novas primeiro (cada uma se acha pelo payroll_uuid em hours_detail.gusto_ref → repetir não duplica); a HOURLY por
  // último, com a trava de não paga: se alguém pagou no meio do caminho, o update não pega e a rota avisa.
  const base = { season_id: line.season_id, type: 'SINGLE', origin: 'GZ28US', supplier: 'Gusto', ...hiddenPayers('staff_expenses', null, false) }
  const ensure = async (kind: string, row: Record<string, unknown>) => {
    const { data: ex } = await db.from('staff_expenses').select('id').eq('season_id', line.season_id).eq('hours_detail->gusto_ref->>payroll_uuid', i.payroll_uuid).eq('hours_detail->gusto_ref->>kind', kind).limit(1)
    if (ex?.length) return ex[0].id as string
    const { data, error } = await db.from('staff_expenses').insert({ ...base, ...row, hours_detail: { gusto_ref: { payroll_uuid: i.payroll_uuid, kind, wage_line: line.id } } }).select('id').single()
    if (error || !data) throw new Error(`${kind}: ${error?.message || 'insert failed'}`)
    return data.id as string
  }
  const made: Record<string, string> = {}
  try {
    for (let k = 0; k < plan.extra.length; k++) made['net' + (k + 2)] = await ensure('net' + (k + 2), plan.extra[k])
    if (plan.tax) made.tax = await ensure('tax', { ...plan.tax, payment_date: null })
  } catch (e) { return { ok: false, status: 500, error: String((e as Error).message || e), made } }
  const { data: upd, error: e3 } = await db.from('staff_expenses').update({
    amount: plan.wage.amount, description: plan.wage.description, payment_date: plan.wage.payment_date, payment_method: plan.wage.payment_method,
    paid_from: plan.wage.paid_from, payment_reference: plan.wage.payment_reference, source: plan.wage.source,
    hours_detail: { ...d, gusto }, hours_frozen_at: line.hours_frozen_at || new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('id', line.id).is('payment_date', null).select('id')
  if (e3 || !upd?.length) return { ok: false, status: 409, error: e3?.message || 'the HOURLY line changed while recording (paid meanwhile?)', made }
  return { ok: true, status: 200, line_id: line.id, made, season: season.season_code, ...p }
}
