// STAFF POR HORA — a conta da semana (Márcio 06/12/2026: «o que vai definir quanto ele vai ganhar na semana é o que seu contador de
// tempo de duties vai somar… ele só vai receber pelo que ele registrou nas duties. Sempre que o formato de recebimento do funcionário
// for por hora, será assim.»). Funções PURAS (servidor e tela usam as mesmas).
//
//   SEMANA DE PAGAMENTO: o dia de pagamento P é o pay_day da season (padrão sexta). A semana paga em P é a dos 7 dias ANTES dele,
//   em Orlando: [P−7, P−1] (sexta a quinta, pagando na sexta). Ela FECHA à meia-noite de P−1→P e o valor congela — o pagamento de
//   sexta é sempre de um número fechado.
//   TEMPO = intervalos do cronômetro das duties (duty_events: STARTED/RESUMED abre, PAUSED/DONE fecha), por pessoa. A UNIÃO dos
//   intervalos é o que conta: a mesma hora nunca entra duas vezes, mesmo com dois cronômetros abertos ao mesmo tempo.
//   10 HORAS: intervalo aberto por mais de 10h para nas 10h e fica «REVIEW TIME» (padrão passado pela Processos & Legais 2) — o
//   Márcio confere e, se for o caso, lança um ajuste.
//   HORA EXTRA (FLSA): acima de 40h na semana, 1,5 × a taxa.
//   AJUSTE MANUAL: só login de staff, com motivo e trilha (staff_hour_adjustments); soma (ou subtrai) do tempo da semana.

export const HOURLY_CAP_SECONDS = 10 * 3600
export const OVERTIME_AFTER_HOURS = 40
export const OVERTIME_FACTOR = 1.5
export const FL_MIN_WAGE = 15   // Florida, desde 30/09/2026 (Amendment 2)
const TZ = 'America/New_York'

export type DutyEvent = { duty_id: string | null; staff_id: string | null; action: string; at: string; description: string | null; car_label: string | null; invoice_code: string | null }
export type Interval = { start: number; end: number; key: string; label: string; invoice_code: string | null; car_label: string | null; running: boolean; review: boolean }
export type DutyLine = { key: string; label: string; invoice_code: string | null; car_label: string | null; seconds: number; running: boolean; review: boolean }
export type Adjustment = { id: string; work_date: string; seconds: number; reason: string; by_email: string; created_at: string }
export type WeekCalc = {
  pay_date: string; from: string; to: string; rate: number
  timer_seconds: number; adj_seconds: number; seconds: number
  regular_hours: number; overtime_hours: number; amount: number
  duties: DutyLine[]; adjustments: Adjustment[]; review: { label: string; start: string; end: string; running: boolean }[]
  closed: boolean
}

// ── datas em Orlando ─────────────────────────────────────────────────────────
export const todayET = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: TZ })
export const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export const weekdayOf = (ymd: string) => new Date(ymd + 'T12:00:00Z').getUTCDay()
const fmtParts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
// Meia-noite de Orlando daquele dia, em ms UTC (horário de verão certo: tenta −4 e −5 e fica com o que o relógio de lá confirma).
export function etMidnightMs(ymd: string): number {
  const base = Date.parse(ymd + 'T00:00:00Z')
  for (const off of [4, 5]) {
    const t = base + off * 3600000
    const p = Object.fromEntries(fmtParts.formatToParts(new Date(t)).map(x => [x.type, x.value]))
    if (`${p.year}-${p.month}-${p.day}` === ymd && Number(p.hour) === 0) return t
  }
  return base + 5 * 3600000
}
export const etDay = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ })

// Dia de pagamento da semana que contém `day`: o primeiro dia DEPOIS dele que cai no pay_day.
export function payDateFor(day: string, payDay: number | null | undefined): string {
  const pd = payDay == null ? 5 : payDay
  let d = addDays(day, 1)
  while (weekdayOf(d) !== pd) d = addDays(d, 1)
  return d
}
export const weekOf = (payDate: string) => ({ from: addDays(payDate, -7), to: addDays(payDate, -1) })

// ── cronômetro → intervalos ──────────────────────────────────────────────────
// Eventos de UMA pessoa, em ordem de `at`. Chave = a duty (ou a descrição, para MANOBRAS, que não tem duty).
export function intervalsFrom(events: DutyEvent[], nowMs: number): Interval[] {
  const open = new Map<string, DutyEvent>()
  const out: Interval[] = []
  const push = (o: DutyEvent, endMs: number, running: boolean) => {
    const start = Date.parse(o.at)
    if (!(endMs > start)) return
    const review = endMs - start > HOURLY_CAP_SECONDS * 1000
    out.push({ start, end: review ? start + HOURLY_CAP_SECONDS * 1000 : endMs, key: o.duty_id || 'desc:' + (o.description || ''), label: o.description || '—', invoice_code: o.invoice_code, car_label: o.car_label, running, review })
  }
  for (const e of events) {
    const key = e.duty_id || 'desc:' + (e.description || '')
    if (e.action === 'STARTED' || e.action === 'RESUMED') { if (!open.has(key)) open.set(key, e) }
    else if (e.action === 'PAUSED' || e.action === 'DONE') { const o = open.get(key); if (o) { push(o, Date.parse(e.at), false); open.delete(key) } }
  }
  for (const o of open.values()) push(o, nowMs, true)
  return out.sort((a, b) => a.start - b.start)
}

// União dentro da janela [fromMs, toMs): cada segundo conta uma vez; a sobreposição fica com o intervalo que começou antes.
export function unionByDuty(intervals: Interval[], fromMs: number, toMs: number): { seconds: number; duties: DutyLine[]; review: Interval[] } {
  const by = new Map<string, DutyLine>()
  const review: Interval[] = []
  let covered = fromMs, total = 0
  for (const iv of intervals) {
    const s = Math.max(iv.start, fromMs, covered), e = Math.min(iv.end, toMs)
    if (iv.review && iv.end > fromMs && iv.start < toMs) review.push(iv)
    if (e <= s) continue
    const secs = (e - s) / 1000
    total += secs; covered = e
    const d = by.get(iv.key) || { key: iv.key, label: iv.label, invoice_code: iv.invoice_code, car_label: iv.car_label, seconds: 0, running: false, review: false }
    d.seconds += secs; d.running = d.running || iv.running; d.review = d.review || iv.review
    by.set(iv.key, d)
  }
  return { seconds: Math.round(total), duties: [...by.values()].map(d => ({ ...d, seconds: Math.round(d.seconds) })).sort((a, b) => b.seconds - a.seconds), review }
}

export function payFor(seconds: number, rate: number) {
  const h = Math.max(0, seconds) / 3600
  const regular = Math.min(h, OVERTIME_AFTER_HOURS), overtime = Math.max(h - OVERTIME_AFTER_HOURS, 0)
  return { regular_hours: Math.round(regular * 100) / 100, overtime_hours: Math.round(overtime * 100) / 100, amount: Math.round((regular * rate + overtime * rate * OVERTIME_FACTOR) * 100) / 100 }
}

// A semana inteira de uma pessoa. `events` já filtrados para ela, em ordem; `adjustments` não anulados dela.
// season: só conta tempo dentro de [date_entry, date_conclusion].
export function computeWeek(o: { payDate: string; rate: number; events: DutyEvent[]; adjustments: Adjustment[]; dateEntry?: string | null; dateConclusion?: string | null; nowMs: number }): WeekCalc {
  const { from, to } = weekOf(o.payDate)
  const winFrom = o.dateEntry && o.dateEntry > from ? o.dateEntry : from
  const winTo = o.dateConclusion && o.dateConclusion < to ? o.dateConclusion : to
  const fromMs = etMidnightMs(winFrom), toMs = Math.min(etMidnightMs(addDays(winTo, 1)), o.nowMs)
  const u = winFrom <= winTo ? unionByDuty(intervalsFrom(o.events, o.nowMs), fromMs, toMs) : { seconds: 0, duties: [], review: [] }
  const adjs = o.adjustments.filter(a => a.work_date >= from && a.work_date <= to)
  const adj = adjs.reduce((s, a) => s + (Number(a.seconds) || 0), 0)
  const seconds = Math.max(0, u.seconds + adj)
  const p = payFor(seconds, o.rate)
  return {
    pay_date: o.payDate, from, to, rate: o.rate, timer_seconds: u.seconds, adj_seconds: adj, seconds, ...p,
    duties: u.duties, adjustments: adjs,
    review: u.review.map(r => ({ label: r.label, start: new Date(r.start).toISOString(), end: new Date(r.end).toISOString(), running: r.running })),
    closed: todayET(new Date(o.nowMs)) >= o.payDate,
  }
}

export const fmtHours = (secs: number) => { const s = Math.round(Math.max(0, secs)); const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return m === 60 ? `${h + 1}h00` : `${h}h${String(m).padStart(2, '0')}` }
export const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
