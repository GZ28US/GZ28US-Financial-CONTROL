// STAFF POR HORA — a conta da semana (Márcio 06/12/2026: «o que vai definir quanto ele vai ganhar na semana é o que seu contador de
// tempo de duties vai somar… ele só vai receber pelo que ele registrou nas duties. Sempre que o formato de recebimento do funcionário
// for por hora, será assim.»). Funções PURAS (servidor e tela usam as mesmas).
//
//   SEMANA DE TRABALHO: SEGUNDA A DOMINGO, em Orlando (Márcio 07/12/2026). Ela FECHA na virada de domingo para segunda e o valor
//   congela; é paga no primeiro pay_day da season (padrão sexta) depois desse domingo — sempre um número fechado.
//   (Até 07/12/2026 a semana era os 7 dias antes do dia de pagamento, sexta a quinta.)
//   TEMPO = o que o cronômetro BANCOU (a mesma conta do relatório das 4h e do gráfico de horas): a cada PAUSED/DONE de uma duty,
//   o seconds_banked subiu X → um trecho de X segundos que terminou naquele instante. Não depende do evento de START (há START
//   que não foi gravado) nem do de PAUSE perdido. Duty rodando agora: invoice_duties.time_started_at até agora. TRIMMED (o
//   «aparar» do Data Checker) corta o fim do trecho. A UNIÃO dos trechos é o que conta: a mesma hora nunca entra duas vezes,
//   mesmo com dois cronômetros abertos ao mesmo tempo.
//   10 HORAS: trecho de mais de 10h conta as 10 primeiras e fica «REVIEW TIME» (padrão passado pela Processos & Legais 2) — o
//   Márcio confere e, se for o caso, lança um ajuste.
//   HORA EXTRA (FLSA, lei federal): acima de 40h na semana de trabalho (fixa), 1,5 × a taxa. A linha mostra SEPARADO: horas regulares
//   (≤40) × taxa + horas extras (>40) × taxa × 1,5 — ex. do Márcio: US$ 17/h, 45h → 40 × 17 = 680 + 5 × 25,50 = 127,50 → US$ 807,50.
//   HORAS POR DIA: a FLSA exige registro diário e semanal — cada semana guarda o total de cada dia (Orlando). Depois vai pro Gusto.
//   AJUSTE MANUAL: só login de staff, com motivo e trilha (staff_hour_adjustments); soma (ou subtrai) do tempo da semana.

export const HOURLY_CAP_SECONDS = 10 * 3600
export const OVERTIME_AFTER_HOURS = 40
export const OVERTIME_FACTOR = 1.5
export const FL_MIN_WAGE = 15   // Florida, desde 30/09/2026 (Amendment 2)
const TZ = 'America/New_York'

export type DutyEvent = { duty_id: string | null; staff_id: string | null; action: string; at: string; seconds_banked: number | null; description: string | null; car_label: string | null; invoice_code: string | null }
export type RunningDuty = { id: string; description: string | null; time_started_at: string }
export type Interval = { start: number; end: number; key: string; label: string; invoice_code: string | null; car_label: string | null; running: boolean; review: boolean }
export type DutyLine = { key: string; label: string; invoice_code: string | null; car_label: string | null; seconds: number; running: boolean; review: boolean }
export type Adjustment = { id: string; work_date: string; seconds: number; reason: string; by_email: string; created_at: string }
export type WeekCalc = {
  pay_date: string; from: string; to: string; rate: number
  timer_seconds: number; adj_seconds: number; seconds: number
  regular_hours: number; overtime_hours: number; overtime_rate: number; regular_amount: number; overtime_amount: number; amount: number
  days: { date: string; seconds: number }[]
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

// SEMANA DE TRABALHO = SEGUNDA A DOMINGO (Márcio 07/12/2026: «mude a semana pra segunda a domingo»). Antes era os 7 dias antes do
// dia de pagamento (sexta a quinta). É a semana fixa da FLSA para as 40h. Ela fecha na virada de domingo para segunda e é paga
// no primeiro pay_day DEPOIS do domingo (padrão sexta: a semana de 07–13/12 é paga na sexta 18/12).
export const WEEK_START = 1                       // 1 = segunda
const WEEK_END = (WEEK_START + 6) % 7             // 0 = domingo
// O domingo que fecha a semana de `day` (o próprio dia, se ele for domingo).
export function weekEndFor(day: string): string { let d = day; while (weekdayOf(d) !== WEEK_END) d = addDays(d, 1); return d }
// Dia de pagamento da semana que contém `day`: o primeiro pay_day depois do domingo dela.
export function payDateFor(day: string, payDay: number | null | undefined): string {
  const pd = payDay == null ? 5 : payDay
  let d = addDays(weekEndFor(day), 1)
  while (weekdayOf(d) !== pd) d = addDays(d, 1)
  return d
}
// A semana paga em `payDate`: a última segunda-a-domingo inteira antes dele.
export function weekOf(payDate: string): { from: string; to: string } {
  let to = addDays(payDate, -1)
  while (weekdayOf(to) !== WEEK_END) to = addDays(to, -1)
  return { from: addDays(to, -6), to }
}

// ── cronômetro → trechos ─────────────────────────────────────────────────────
// Eventos de UMA pessoa, em ordem de `at` (TODA a história dela: o seconds_banked é acumulado por duty, o anterior é a base).
// Chave = a duty (ou a descrição, para MANOBRAS, que não tem duty). Banco menor que o anterior = rodada nova (MANOBRAS zera no DONE).
// staffId: só os trechos que ESTA pessoa fechou contam para ela; os eventos dos outros na mesma duty só servem de base do banco.
export function intervalsFrom(events: DutyEvent[], running: RunningDuty[], nowMs: number, staffId?: string): Interval[] {
  const CAP = HOURLY_CAP_SECONDS * 1000
  const lastBank = new Map<string, number>()
  const meta = new Map<string, { label: string; invoice_code: string | null; car_label: string | null }>()
  const raw: (Interval & { rawEnd: number })[] = []
  const add = (key: string, start: number, end: number, isRunning: boolean) => {
    if (!(end > start)) return
    const m = meta.get(key) || { label: '—', invoice_code: null, car_label: null }
    raw.push({ start, end: Math.min(end, start + CAP), rawEnd: end, key, ...m, running: isRunning, review: end - start > CAP })
  }
  for (const e of events) {
    const key = e.duty_id || `desc:${e.staff_id || ''}:${e.description || ''}`   // sem duty (MANOBRAS): o banco é de cada pessoa
    if (e.action !== 'TRIMMED' && (e.description || !meta.has(key))) meta.set(key, { label: e.description || '—', invoice_code: e.invoice_code, car_label: e.car_label })
    if (e.action === 'TRIMMED') {
      // «… terminava 2026-10-21T08:10, fim real 2026-10-20T17:00 …» (UTC, minuto): o trecho daquela duty que terminava ali passa a acabar no fim real
      const m = /terminava (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}).*fim real (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(e.description || '')
      if (m) {
        const segEnd = Date.parse(m[1] + ':00Z'), newEnd = Date.parse(m[2] + ':00Z')
        const iv = raw.find(i => i.key === key && i.rawEnd - segEnd >= 0 && i.rawEnd - segEnd < 60000)
        if (iv && newEnd > iv.start && newEnd < iv.rawEnd) { iv.rawEnd = newEnd; iv.end = Math.min(newEnd, iv.start + CAP); iv.review = newEnd - iv.start > CAP }
      }
      if (e.seconds_banked != null) lastBank.set(key, Number(e.seconds_banked))
      continue
    }
    if (e.action !== 'PAUSED' && e.action !== 'DONE') continue
    if (e.seconds_banked == null) continue
    const bank = Number(e.seconds_banked), prev = lastBank.get(key) || 0
    const delta = bank >= prev ? bank - prev : bank
    lastBank.set(key, bank)
    if (staffId && e.staff_id !== staffId) continue
    const end = Date.parse(e.at)
    add(key, end - delta * 1000, end, false)
  }
  for (const r of running) {
    if (!r.time_started_at) continue
    if (!meta.has(r.id)) meta.set(r.id, { label: r.description || '—', invoice_code: null, car_label: null })
    add(r.id, Date.parse(r.time_started_at), nowMs, true)
  }
  return raw.map(({ rawEnd, ...i }) => i).sort((x, y) => x.start - y.start)   // eslint-disable-line @typescript-eslint/no-unused-vars
}

// União dentro da janela [fromMs, toMs): cada segundo conta uma vez; a sobreposição fica com o intervalo que começou antes.
export function unionByDuty(intervals: Interval[], fromMs: number, toMs: number): { seconds: number; duties: DutyLine[]; review: Interval[]; byDay: Record<string, number> } {
  const by = new Map<string, DutyLine>()
  const byDay: Record<string, number> = {}
  const review: Interval[] = []
  let covered = fromMs, total = 0
  for (const iv of intervals) {
    const s = Math.max(iv.start, fromMs, covered), e = Math.min(iv.end, toMs)
    if (iv.review && iv.end > fromMs && iv.start < toMs) review.push(iv)
    if (e <= s) continue
    const secs = (e - s) / 1000
    total += secs; covered = e
    for (let a = s; a < e;) { const day = etDay(a), b = Math.min(e, etMidnightMs(addDays(day, 1))); byDay[day] = (byDay[day] || 0) + (b - a) / 1000; a = b > a ? b : e }   // corta na meia-noite de Orlando
    const d = by.get(iv.key) || { key: iv.key, label: iv.label, invoice_code: iv.invoice_code, car_label: iv.car_label, seconds: 0, running: false, review: false }
    d.seconds += secs; d.running = d.running || iv.running; d.review = d.review || iv.review
    by.set(iv.key, d)
  }
  return { seconds: Math.round(total), duties: [...by.values()].map(d => ({ ...d, seconds: Math.round(d.seconds) })).sort((a, b) => b.seconds - a.seconds), review, byDay }
}

export function payFor(seconds: number, rate: number) {
  const h = Math.max(0, seconds) / 3600
  const regular = Math.min(h, OVERTIME_AFTER_HOURS), overtime = Math.max(h - OVERTIME_AFTER_HOURS, 0)
  const r2 = (v: number) => Math.round(v * 100) / 100
  // HORAS EM 2 CASAS ANTES DE MULTIPLICAR (Márcio 13/12/2026, folha pelo Gusto): o Gusto recebe as horas com 2 casas e paga
  // horas × taxa. Multiplicando os segundos exatos o app dava US$ 679,47 e o holerite US$ 679,49 na mesma semana (39,97 h × 17).
  const regH = r2(regular), otH = r2(overtime)
  const otRate = r2(rate * OVERTIME_FACTOR), regAmt = r2(regH * rate), otAmt = r2(otH * rate * OVERTIME_FACTOR)
  return { regular_hours: regH, overtime_hours: otH, overtime_rate: otRate, regular_amount: regAmt, overtime_amount: otAmt, amount: r2(regAmt + otAmt) }
}

// A semana inteira de uma pessoa. `events` já filtrados para ela, em ordem; `adjustments` não anulados dela.
// season: só conta tempo dentro de [date_entry, date_conclusion].
export function computeWeek(o: { payDate: string; rate: number; staffId?: string; events: DutyEvent[]; running?: RunningDuty[]; adjustments: Adjustment[]; dateEntry?: string | null; dateConclusion?: string | null; nowMs: number }): WeekCalc {
  const { from, to } = weekOf(o.payDate)
  const winFrom = o.dateEntry && o.dateEntry > from ? o.dateEntry : from
  const winTo = o.dateConclusion && o.dateConclusion < to ? o.dateConclusion : to
  const fromMs = etMidnightMs(winFrom), toMs = Math.min(etMidnightMs(addDays(winTo, 1)), o.nowMs)
  const u = winFrom <= winTo ? unionByDuty(intervalsFrom(o.events, o.running || [], o.nowMs, o.staffId), fromMs, toMs) : { seconds: 0, duties: [], review: [], byDay: {} as Record<string, number> }
  const adjs = o.adjustments.filter(a => a.work_date >= from && a.work_date <= to)
  const adj = adjs.reduce((s, a) => s + (Number(a.seconds) || 0), 0)
  const seconds = Math.max(0, u.seconds + adj)
  const p = payFor(seconds, o.rate)
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map(date => ({ date, seconds: Math.max(0, Math.round((u.byDay[date] || 0) + adjs.filter(a => a.work_date === date).reduce((t, a) => t + (Number(a.seconds) || 0), 0))) }))
  return {
    pay_date: o.payDate, from, to, rate: o.rate, timer_seconds: u.seconds, adj_seconds: adj, seconds, ...p, days,
    duties: u.duties, adjustments: adjs,
    review: u.review.map(r => ({ label: r.label, start: new Date(r.start).toISOString(), end: new Date(r.end).toISOString(), running: r.running })),
    closed: todayET(new Date(o.nowMs)) > to,   // fecha na virada de domingo para segunda (não espera o dia de pagamento)
  }
}

export const fmtHours = (secs: number) => { const s = Math.round(Math.max(0, secs)); const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return m === 60 ? `${h + 1}h00` : `${h}h${String(m).padStart(2, '0')}` }
export const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
