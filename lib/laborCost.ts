/* eslint-disable @typescript-eslint/no-explicit-any */
// ── CUSTO DA HORA DA CASA — CALCULADO, NUNCA DIGITADO ───────────────────────
//
// LEI (Márcio, 25/12/2026): «use o custo real médio de staff… este valor não deve ser mais um valor entrado por nós, e sim o real,
// médio, por homem do staff, que atualmente é um só». Substitui a hora fixa de US$ 15 (31/08/2026).
//
//   STAFF — por homem com season ABERTA e remunerada: o custo PAGO por semana (líquido + impostos da folha), na média das últimas 4
//   semanas fechadas e pagas, ÷ 40 h — nunca pelas horas pagas, que levam hora extra (Márcio, 25/12/2026: «o cálculo tem que ser
//   baseado em 40h/semana mesmo»); mensalista = salário × 12 ÷ 52 ÷ 40. A hora da casa é a média entre os homens.
//   CUSTO FIXO — equivalente mensal dos fornecedores ativos ÷ 166,67 h úteis. Cadastro (mensal, semestral ÷ 6, anual ÷ 12) completado
//   pelas parcelas que se repetem nos 3 meses cheios à frente; combustível e tarifas do
//   banco, que não têm valor no cadastro, pela média paga dos 6 últimos meses fechados. Ficam fora: MARKETING/SEMA, ASSET, SINGLE, encerrados.
//
// Sem dado para calcular → null, e a tela AVISA. Nunca vira zero: o zero silencioso de 30/08/2026 inflou o markup de todos os packs.
import { supabase } from './supabase'

export const HOURS_PER_MONTH = 166.67
export const HOURS_PER_WEEK = 40
export type FixedMember = { name: string; hourly: number; fixedHourly: number | null }

type Season = { id: string; staff_id: string; pay_type: string | null; pay_rate: number | string | null }
type StaffRow = { id: string; season_id: string; amount: number | string; hours: number | string | null; payment_date: string | null; hours_detail: unknown; cancel_status?: string | null }
type Supplier = { id: string; cost_type: string | null; periodicity: string | null; date_conclusion: string | null; amount_1: number | string | null; amount_2: number | string | null }
type FixedRow = { supplier_id: string; amount: number | string; expense_date: string | null; payment_date: string | null }

const n = (v: unknown) => Number(v) || 0
const obj = (v: unknown): any => { if (typeof v === 'string') { try { return JSON.parse(v) } catch { return {} } } return v || {} }
/** 'YYYY-MM' deslocado de k meses */
const monthPlus = (today: string, k: number) => { const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7) }

/** hora REAL média por homem, ou null se ninguém tem semana paga */
export function staffHourly(seasons: Season[], rows: StaffRow[], today: string): number | null {
  const byMan = new Map<string, number[]>()
  for (const s of seasons) {
    if (!(n(s.pay_rate) > 0)) continue
    const mine = rows.filter(r => r.season_id === s.id && !r.cancel_status)
    const weeks = mine.filter(r => n(r.hours) > 0 && r.payment_date && String(obj(r.hours_detail).to || '9999') < today)
      .map(w => {
        const linked = mine.filter(r => r.id !== w.id && obj(r.hours_detail).gusto_ref?.wage_line === w.id)
        return { to: String(obj(w.hours_detail).to), paid: n(w.amount) + linked.reduce((t, r) => t + n(r.amount), 0), taxed: linked.some(r => obj(r.hours_detail).gusto_ref?.kind === 'tax') }
      })
    // semana da folha sem a linha dos impostos ainda está incompleta: só conta se nenhuma tiver
    const ok = (weeks.some(w => w.taxed) ? weeks.filter(w => w.taxed) : weeks).sort((a, b) => b.to.localeCompare(a.to)).slice(0, 4)
    const rate = ok.length ? ok.reduce((t, w) => t + w.paid, 0) / ok.length / HOURS_PER_WEEK
      : (s.pay_type || '').toUpperCase() === 'MONTHLY' ? n(s.pay_rate) * 12 / 52 / HOURS_PER_WEEK : 0
    if (rate > 0) byMan.set(s.staff_id, [...(byMan.get(s.staff_id) || []), rate])
  }
  const men = [...byMan.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length)
  return men.length ? men.reduce((a, b) => a + b, 0) / men.length : null
}

const active = (s: Supplier, today: string) => (!s.date_conclusion || s.date_conclusion >= today) && !['MARKETING', 'ASSET', 'MERCHANDISE'].includes((s.cost_type || '').toUpperCase())
/** sem valor no cadastro: vale a média paga (tarifas do banco, combustível da frota) */
const byAverage = (s: Supplier) => !(n(s.amount_1) + n(s.amount_2) > 0) && s.amount_1 == null && ((s.periodicity || '').toUpperCase() === 'MONTHLY' || (s.cost_type || '').toUpperCase() === 'FLEET')

/** custo fixo por mês, fornecedor a fornecedor */
export function fixedMonthly(suppliers: Supplier[], rows: FixedRow[], today: string): { total: number; bySupplier: Map<string, number> } {
  const ahead = [1, 2, 3].map(k => monthPlus(today, k)), back = [-6, -5, -4, -3, -2, -1].map(k => monthPlus(today, k))
  const bySupplier = new Map<string, number>()
  for (const s of suppliers) {
    if (!active(s, today)) continue
    const mine = rows.filter(r => r.supplier_id === s.id)
    const p = (s.periodicity || '').toUpperCase(), full = n(s.amount_1) + n(s.amount_2)
    let v = 0
    if (byAverage(s)) v = mine.filter(r => r.payment_date && back.includes(r.payment_date.slice(0, 7))).reduce((t, r) => t + n(r.amount), 0) / 6
    else {
      // o que se repete nos 3 meses à frente: a mediana ignora a parcela única e o mês fora da curva
      const next = ahead.map(m => mine.filter(r => !r.payment_date && String(r.expense_date || '').startsWith(m)).reduce((t, r) => t + n(r.amount), 0)).sort((a, b) => a - b)[1]
      if (p === 'MONTHLY') v = Math.max(full, next)
      else if (p === 'SEMIANNUAL') v = full / 6 + next
      else if (p === 'ANNUAL') v = full / 12 + next
      else if (p === 'WEEKLY') v = full * 52 / 12
      else if (p === 'DAILY') v = full * 365 / 12
    }
    if (v) bySupplier.set(s.id, v)
  }
  return { total: [...bySupplier.values()].reduce((a, b) => a + b, 0), bySupplier }
}

/** A hora da casa, lida do banco a cada abertura de tela. null = não deu para calcular (a tela avisa). */
export async function loadFixedMember(): Promise<FixedMember | null> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
  const [se, su] = await Promise.all([
    supabase.from('seasons').select('id, staff_id, pay_type, pay_rate').is('date_conclusion', null).gt('pay_rate', 0),
    supabase.from('fixed_cost_suppliers').select('id, cost_type, periodicity, date_conclusion, amount_1, amount_2'),
  ])
  const seasons = (se.data || []) as Season[], sups = ((su.data || []) as Supplier[]).filter(s => active(s, today))
  const avgIds = sups.filter(byAverage).map(s => s.id), ids = sups.map(s => s.id)
  const none = Promise.resolve({ data: [], error: null })
  const [st, nx, pd] = await Promise.all([
    seasons.length ? supabase.from('staff_expenses').select('id, season_id, amount, hours, payment_date, hours_detail, cancel_status').in('season_id', seasons.map(s => s.id)).gte('expense_date', monthPlus(today, -3) + '-01') : none,
    ids.length ? supabase.from('fixed_cost_expenses').select('supplier_id, amount, expense_date, payment_date').in('supplier_id', ids).is('payment_date', null).gte('expense_date', monthPlus(today, 1) + '-01').lt('expense_date', monthPlus(today, 4) + '-01') : none,
    avgIds.length ? supabase.from('fixed_cost_expenses').select('supplier_id, amount, expense_date, payment_date').in('supplier_id', avgIds).gte('payment_date', monthPlus(today, -6) + '-01').lt('payment_date', today.slice(0, 7) + '-01').limit(1000) : none,
  ])
  const hourly = se.error || st.error ? null : staffHourly(seasons, (st.data || []) as StaffRow[], today)
  if (hourly == null) return null
  const fixed = su.error || nx.error || pd.error ? 0 : fixedMonthly(sups, [...(nx.data || []), ...(pd.data || [])] as FixedRow[], today).total
  const cents = (v: number) => Math.round(v * 100) / 100
  return { name: 'Staff real', hourly: cents(hourly), fixedHourly: fixed > 0 ? cents(fixed / HOURS_PER_MONTH) : null }
}

/** O que um punhado de horas previstas custa, à hora real do staff. */
export function staffCostOf(estimatedSeconds: number, member: FixedMember | null): number {
  if (!member || !(estimatedSeconds > 0)) return 0
  return (estimatedSeconds / 3600) * member.hourly
}

export type Markup = { profit: number; pct: number; margin: number }
/** OS DOIS MARKUPS do rodapé (Márcio, 25/12/2026): sem e com os custos estruturais. O FL tax é do Estado: não é renda nem custo nosso.
 *  pct = ganho ÷ custo sem o imposto; margin = ganho ÷ renda sem o imposto. Taxa que faltou → null (a tela avisa, nunca zero). */
export function markups(p: { income: number; flTax: number; expenses: number; seconds: number; member: FixedMember | null }): { lean: Markup | null; full: Markup | null } {
  const h = p.seconds > 0 ? p.seconds / 3600 : 0, net = p.income - p.flTax
  const of = (cost: number): Markup => ({ profit: net - cost, pct: cost > 0 ? (net - cost) / cost * 100 : 0, margin: net > 0 ? (net - cost) / net * 100 : 0 })
  if (h > 0 && !p.member) return { lean: null, full: null }
  const lean = p.expenses + staffCostOf(p.seconds, p.member)
  return { lean: of(lean), full: h > 0 && p.member?.fixedHourly == null ? null : of(lean + h * (p.member?.fixedHourly || 0)) }
}

/** Soma o previsto de uma lista de duties (pack ou invoice). */
export function sumEstimatedSeconds(duties: { estimated_seconds?: number | null }[] | null | undefined): number {
  return (duties || []).reduce((t, d) => t + (Number(d?.estimated_seconds) || 0), 0)
}
