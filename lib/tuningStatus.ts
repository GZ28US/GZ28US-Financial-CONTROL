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
export type TEntry = { s: string; at: string }
export const TUNE_START_DAYS = 7

const HERALDO_STAFF = '1239f0ec-3864-4db4-b78d-645d6fdb5b82'
/** A duty é do Heraldo: ele é o STAFF, ou ela não tem dono e diz o nome dele. */
export const isHeraldoDuty = (staffId: string | null | undefined, description?: string | null): boolean => staffId ? staffId === HERALDO_STAFF : /heraldo/i.test(String(description || ''))
/** Texto que a duty do Heraldo recebe quando nasce pelo dropdown (o Tuning Console acha a calibração por ele). */
export const HERALDO_DUTY_TEXT = 'Calibrar (Heraldo)'
export const tuningToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())

const DAY = /^\d{4}-\d{2}-\d{2}$/
export const statusLabel = (key: string | null | undefined) => TUNING_STATUSES.find(t => t.key === key)?.label || 'No status yet'
export const logOf = (v: unknown): TEntry[] => Array.isArray(v) ? v.filter(e => e && TUNING_STATUSES.some(t => t.key === e.s) && DAY.test(String(e.at))).map(e => ({ s: String(e.s), at: String(e.at) })) : []
export const statusOf = (log: TEntry[]): TEntry | null => log[log.length - 1] || null
/** Ordem de data; no mesmo dia vale a ordem em que entraram. */
export const sortLog = (log: TEntry[]): TEntry[] => log.map((e, i) => ({ e, i })).sort((a, b) => a.e.at.localeCompare(b.e.at) || a.i - b.i).map(x => x.e)

export const addDay = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5)

/** Previsão do 1º crank: a data, ou o porquê de ainda não dar pra prever. running = não há mecânica aberta, o carro já funciona. */
export type Crank = { date: string | null; missing: string[]; running: boolean }
export type TStep = { key: 'base' | 'start' | 'finish'; label: string; from: string | null; fromLabel: string; due: string | null; real: string | null; off: number | null; state: 'late' | 'early' | 'ontime' | 'open' | 'nodue' | 'skipped'; note: string | null }
export type TRepair = { from: string; to: string | null; days: number }

export function tuningSteps(log: TEntry[], promised: string | null, crank: Crank | null, today: string): { steps: TStep[]; repairs: TRepair[] } {
  const first = (s: string) => log.find(e => e.s === s)?.at ?? null
  const done = statusOf(log)?.s === 'DONE' ? statusOf(log)!.at : null
  const start = first('TUNING')
  const mk = (key: TStep['key'], label: string, fromLabel: string, from: string | null, due: string | null, real: string | null, noDue: string | null, skipped: boolean): TStep => {
    // sem data real: o atraso corre até hoje
    const off = due && !skipped ? dayDiff(real || today, due) : null
    const state: TStep['state'] = skipped ? 'skipped' : off == null ? 'nodue' : real ? (off > 0 ? 'late' : off < 0 ? 'early' : 'ontime') : off > 0 ? 'late' : 'open'
    return { key, label, from, fromLabel, due, real, off, state, note: due ? null : noDue }
  }
  const baseReal = first('BASE_TUNE_DONE')
  const noCrank = !crank ? null : crank.running ? 'The car already runs — no 1st crank to wait for' : crank.missing.length ? `1st crank can't be forecast: ${crank.missing.join(' · ')}` : null
  const noPromise = 'No delivery date promised on the invoice'
  const steps = [
    mk('base', 'BASE-TUNE', 'BoneStock + Build Sheet ready', first('READY_FOR_BASE_TUNE'), crank?.date ? addDay(crank.date, -1) : null, baseReal, noCrank, !baseReal && !!(start || done)),
    mk('start', 'START TUNING', 'Car ready to tune', first('READY_TO_TUNE'), promised ? addDay(promised, -TUNE_START_DAYS) : null, start, noPromise, !start && !!done),
    mk('finish', 'FINISH', 'Tuning started', start, promised, done, noPromise, false),
  ]
  const repairs: TRepair[] = []
  log.forEach((e, i) => {
    if (e.s !== 'IN_REPAIR') return
    const to = log.slice(i + 1).find(x => x.s !== 'IN_REPAIR')?.at ?? null
    repairs.push({ from: e.at, to, days: dayDiff(to || today, e.at) })
  })
  return { steps, repairs }
}
const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`
export function stepVerdict(s: TStep): { text: string; cls: string } {
  if (s.state === 'late') return { text: `${plural(s.off!)} LATE${s.real ? '' : ' and counting'}`, cls: 'text-red-400' }
  if (s.state === 'early') return { text: `${plural(-s.off!)} EARLY`, cls: 'text-green-400' }
  if (s.state === 'ontime') return { text: 'ON TIME', cls: 'text-green-400' }
  if (s.state === 'open') return { text: s.off === 0 ? 'DUE TODAY' : `${plural(-s.off!)} left`, cls: s.off! > -3 ? 'text-amber-300' : 'text-gray-200' }
  if (s.state === 'skipped') return { text: 'not recorded', cls: 'text-gray-500' }
  return { text: 'no deadline', cls: 'text-gray-400' }
}
/** O próximo prazo que ainda não foi cumprido. */
export const nextStep = (steps: TStep[]): TStep | null => steps.find(s => !s.real && s.state !== 'skipped') || null
