// STATUS DA CALIBRAÇÃO na duty do Heraldo (Márcio, 15/12/2026). Mora na própria duty: invoice_duties.tuning_log = a HISTÓRIA, em ordem,
// [{ s: status, at: 'AAAA-MM-DD' }] — o status de hoje é o último item. tuning_promised só é preenchido quando a calibração foi prometida
// para um dia diferente do EXPECTED CONCLUSION da invoice. O gatilho tuning_log_sync (banco) mantém DONE do status = DONE da duty.
//
// AS REGRAS DELE:
//  1. BoneStock + Build Sheet prontos = liberado pro BASE-TUNE. Prazo: 1 dia antes do 1º crank previsto (lib/crankForecast).
//  2. Base instalada + carro operante = READY-TO-TUNE. A calibração tem que COMEÇAR até 7 dias antes da entrega prometida.
//  3. Calibração de entrega terminada = DONE, com a data. Prazo: a entrega prometida.
//  4. Carro que sai pra reparo no meio volta na FRENTE de todos quando for liberado.
export const TUNING_STATUSES = [
  { key: 'READY_FOR_BASE_TUNE', label: 'Ready for Base-Tune' },
  { key: 'BASE_TUNE_DONE', label: 'Base-Tune Done' },
  { key: 'READY_TO_TUNE', label: 'Ready-To-Tune' },
  { key: 'TUNING', label: 'Tuning' },
  { key: 'IN_REPAIR', label: 'Stopped — In Repair' },
  { key: 'BACK_FROM_REPAIR', label: 'Back from Repair — GOES FIRST' },
  { key: 'DONE', label: 'Done' },
] as const
// IN_REPAIR leva junto a PREVISÃO DE VOLTA (back) e o MOTIVO (why) — Márcio, 17/12/2026: «a re-work… with a return forecast».
export type TEntry = { s: string; at: string; back?: string; why?: string }
export const TUNE_START_DAYS = 7

const HERALDO_STAFF = '1239f0ec-3864-4db4-b78d-645d6fdb5b82'
/** A duty é do Heraldo: ele é o STAFF, ou ela não tem dono e diz o nome dele. */
export const isHeraldoDuty = (staffId: string | null | undefined, description?: string | null): boolean => staffId ? staffId === HERALDO_STAFF : /heraldo/i.test(String(description || ''))
/** Texto que a duty do Heraldo recebe quando nasce pelo dropdown (o Tuning Console acha a calibração por ele). */
export const HERALDO_DUTY_TEXT = 'Calibrar (Heraldo)'
export const tuningToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())

const DAY = /^\d{4}-\d{2}-\d{2}$/
export const statusLabel = (key: string | null | undefined) => TUNING_STATUSES.find(t => t.key === key)?.label || 'No status yet'
export const logOf = (v: unknown): TEntry[] => Array.isArray(v) ? v.filter(e => e && TUNING_STATUSES.some(t => t.key === e.s) && DAY.test(String(e.at))).map(e => ({ s: String(e.s), at: String(e.at), ...(e.s === 'IN_REPAIR' && DAY.test(String(e.back)) ? { back: String(e.back) } : {}), ...(e.s === 'IN_REPAIR' && String(e.why || '').trim() ? { why: String(e.why).trim().slice(0, 200) } : {}) })) : []
export const statusOf = (log: TEntry[]): TEntry | null => log[log.length - 1] || null
/** Ordem de data; no mesmo dia vale a ordem em que entraram. */
export const sortLog = (log: TEntry[]): TEntry[] => log.map((e, i) => ({ e, i })).sort((a, b) => a.e.at.localeCompare(b.e.at) || a.i - b.i).map(x => x.e)

export const addDay = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5)

/** Previsão do 1º crank: a data, ou o porquê de ainda não dar pra prever. running = não há mecânica aberta, o carro já funciona. */
export type Crank = { date: string | null; missing: string[]; running: boolean }
// ── OS TRÊS RELÓGIOS (Márcio, 17/12/2026: «construa assim») ─────────────────────────────────────────────────────────────────────
// A pergunta não é «atrasou?», é QUEM atrasou. Cada mão tem o seu relógio:
//   OFICINA  — tem de LIBERAR o carro pro Heraldo até (entrega prometida − dias de trabalho dele). Previsão: o 1º crank.
//   HERALDO  — prazo PRÓPRIO: liberado + dias de trabalho da duty (horas ÷ 8) + os dias em que o carro esteve parado (PAUSA).
//   CLIENTE  — a entrega prometida. Placar da empresa, não do Heraldo.
// PAUSA = IN_REPAIR no histórico (retrabalho, peça, defeito): o relógio do Heraldo PARA; tem previsão de volta e motivo.
export const HERALDO_HOURS_PER_DAY = 8
/** Dias de trabalho do Heraldo pelas horas da duty; sem horas = sem prazo próprio (não se inventa). */
export const budgetDaysOf = (hours: number | null | undefined): number | null => hours && hours > 0 ? Math.max(1, Math.ceil(hours / HERALDO_HOURS_PER_DAY)) : null

export type TClockState = 'late' | 'early' | 'ontime' | 'open' | 'nodue' | 'waiting'
export type TClock = { key: 'shop' | 'heraldo' | 'client'; label: string; plan: string | null; real: string | null; forecast: string | null; off: number | null; state: TClockState; note: string | null }
export type TPause = { i: number; from: string; to: string | null; back: string | null; why: string | null; days: number }
export type TClocks = { released: string | null; started: string | null; done: string | null; budget: number | null; pauses: TPause[]; pausedDays: number; shop: TClock; heraldo: TClock; client: TClock; finish: string | null }

export function tuningClocks(log: TEntry[], promised: string | null, crank: Crank | null, budget: number | null, today: string): TClocks {
  const first = (k: string) => log.find(e => e.s === k)?.at ?? null
  const earliest = (...d: (string | null)[]) => (d.filter(Boolean) as string[]).sort()[0] ?? null
  const released = earliest(first('READY_FOR_BASE_TUNE'), first('READY_TO_TUNE'), first('BASE_TUNE_DONE'), first('TUNING'))
  const started = earliest(first('BASE_TUNE_DONE'), first('TUNING'))
  const done = statusOf(log)?.s === 'DONE' ? statusOf(log)!.at : null
  const pauses: TPause[] = []
  log.forEach((e, i) => {
    if (e.s !== 'IN_REPAIR') return
    const to = log.slice(i + 1).find(x => x.s !== 'IN_REPAIR')?.at ?? null
    pauses.push({ i, from: e.at, to, back: e.back ?? null, why: e.why ?? null, days: Math.max(0, dayDiff(to || today, e.at)) })
  })
  const pausedDays = pauses.reduce((t, p) => t + p.days, 0)
  // o que ainda falta de pausa aberta, pela previsão de volta
  const openLeft = pauses.filter(p => !p.to && p.back && p.back > today).reduce((t, p) => t + dayDiff(p.back!, today), 0)
  const clock = (key: TClock['key'], label: string, plan: string | null, real: string | null, forecast: string | null, note: string | null, waiting = false): TClock => {
    const off = plan ? dayDiff(real || (forecast && forecast > today ? forecast : today), plan) : null
    const state: TClockState = waiting && !plan ? 'waiting' : off == null ? 'nodue' : real ? (off > 0 ? 'late' : off < 0 ? 'early' : 'ontime') : off > 0 ? 'late' : 'open'
    return { key, label, plan, real, forecast: real ? null : forecast, off, state, note: plan ? null : note }
  }
  const crankDay = crank && !crank.running ? crank.date : null
  const relForecast = released ? null : crankDay ?? null
  const shopPlan = promised && budget ? addDay(promised, -budget) : null
  const heraldoPlan = released && budget ? addDay(released, budget + pausedDays) : null
  // previsão de entrega: liberação (real ou prevista) + dias dele + pausas; nunca antes de hoje enquanto não terminou
  const base = heraldoPlan ?? (budget ? addDay(relForecast && relForecast > today ? relForecast : today, budget) : null)
  const finish = done ?? (base ? addDay(base > today ? base : today, openLeft) : null)
  const noBudget = 'No hours on the tuning duty — set them to give Heraldo a deadline'
  return {
    released, started, done, budget, pauses, pausedDays, finish,
    shop: clock('shop', 'SHOP RELEASES THE CAR', shopPlan, released, relForecast, !promised ? 'No delivery promised' : noBudget),
    heraldo: clock('heraldo', 'HERALDO DELIVERS', heraldoPlan, done, done ? null : finish, released ? noBudget : 'Starts when the shop releases the car', !released),
    client: clock('client', 'CLIENT RECEIVES', promised, done, done ? null : finish, 'No delivery promised — fill the invoice’s EXPECTED CONCLUSION'),
  }
}
const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`
export function clockVerdict(c: TClock): { text: string; cls: string } {
  if (c.state === 'late') return { text: c.real ? `${plural(c.off!)} LATE` : c.forecast && c.forecast > tuningToday() ? `will be ${plural(c.off!)} LATE` : `${plural(c.off!)} LATE and counting`, cls: 'text-red-400' }
  if (c.state === 'early') return { text: `${plural(-c.off!)} EARLY`, cls: 'text-green-400' }
  if (c.state === 'ontime') return { text: 'ON TIME', cls: 'text-green-400' }
  if (c.state === 'open') return { text: c.off === 0 ? 'DUE TODAY' : `${plural(-c.off!)} to spare`, cls: c.off! > -3 ? 'text-amber-300' : 'text-gray-200' }
  if (c.state === 'waiting') return { text: 'waiting for the car', cls: 'text-gray-400' }
  return { text: 'no deadline', cls: 'text-gray-400' }
}
/** O relógio que está correndo agora: a oficina até liberar, o Heraldo até entregar. */
// sem prazo próprio (duty sem horas) vale a promessa ao cliente — o SpitFire, 17/12/2026: liberado, entrega no domingo, sem horas na duty
export const currentClock = (k: TClocks): TClock => k.done ? k.client : k.released ? (k.heraldo.plan ? k.heraldo : k.client) : (k.shop.plan ? k.shop : k.client)
