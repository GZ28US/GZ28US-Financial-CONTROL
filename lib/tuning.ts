// TUNING CONSOLE — regras puras (15/12/2026, Márcio: «um Tuning Console pro Heraldo… um compilado de recursos em uma área só»).
// Nada aqui lê banco: que arquivo é mapa de fábrica, que revisão um nome carrega, que mapa estava em cada puxada.
import { tuningClocks, budgetDaysOf, currentClock, statusOf, tuningToday, type Crank, type TEntry } from './tuningStatus'

export type TFile = { path: string; display: string; name: string; ext: 'hpt' | 'hpl'; at: string; build: number | null; stock: boolean; dead: boolean; rev: string | null }
export type TPull = {
  id: string; build: number | null; pack: string | null; base: boolean; whp: number | null; wtq: number | null; bhp: number | null; loss: number | null
  date: string | null; time: string | null; dyno: string | null; origin: string; chart: string | null; created: string
  tune: string | null; log: string | null; how: 'fixed' | 'log name' | 'time' | 'guess' | null; chartFiled: boolean
}

// «HBT011» = «HBT11»; «HBT011 Claudinha 12» é a revisão C12 (o que vem depois do HBT é outra gravação); «4T36», «R16», «Rev01».
export function revOf(name: string): string | null {
  const c = name.match(/claudinha\s*0*(\d+)/i)
  if (c) return `C${c[1]}`
  const m = name.match(/(?:^|[^A-Za-z0-9])(HBT|4T|REV|R|SMT)\s?0*(\d+(?:\.\d+)?)(?![A-Za-z0-9])/i)
  return m ? `${m[1].toUpperCase().replace('REV', 'R')}${m[2]}` : null
}
export const isDead = (display: string) => /(^|\/)zz|superseded|do not use|n[aã]o usar|n[aã]o gravar|\bWIP\b|conflicted copy|c[oó]pia em conflito/i.test(display)
// De fábrica é o arquivo que SE DIZ de fábrica. Morar em «00 - BoneStock» não basta: o Panthro tem HBT01–10 gravados lá dentro.
export function isStock(display: string): boolean {
  const name = display.split('/').pop() || ''
  if (/bone\s*stock|converted stock|\bstock\b|\boriginal\b|read entire/i.test(name)) return true
  return /\/00 - (bone)?stock\//i.test(display) && !revOf(name)
}
export const folderNo = (display: string): number | null => { const m = display.match(/\/(\d{2}) - [^/]+\/[^/]*$/); return m ? Number(m[1]) : null }
export const whpInName = (name: string): number | null => { const m = name.match(/(\d{3,4})\s*whp/i); return m ? Number(m[1]) : null }

/** Hora de parede (data + hora da folha) num fuso → instante. */
export function zoned(date: string, time: string, tz: string): number {
  const guess = Date.parse(`${date}T${time.length === 5 ? time + ':00' : time}Z`)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess)).map(x => [x.type, x.value]))
  return guess - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - guess)
}
export const tzOf = (origin: string) => origin === 'BR' ? 'America/Sao_Paulo' : 'America/New_York'

const H = 3600e3
/** Que mapa e que log eram desta puxada. Ordem: gravado (à mão ou pelo robô) → o WHP no nome do log → a hora da folha → palpite pela data. */
export function matchPull(p: TPull, files: TFile[], rawWhp: number | null): Pick<TPull, 'tune' | 'log' | 'how'> {
  const byPath = (path: string | null) => path ? (files.find(f => f.path === path) || files.find(f => f.name.toLowerCase() === path.split('/').pop())) : undefined
  const ft = byPath(p.tune), fl = byPath(p.log)
  if (ft && fl) return { tune: ft.path, log: fl.path, how: 'fixed' }
  const maps = files.filter(f => f.ext === 'hpt' && !f.dead && !f.stock).sort((a, b) => b.at.localeCompare(a.at))
  const logs = files.filter(f => f.ext === 'hpl')
  const tz = tzOf(p.origin)
  const at = p.date && p.time ? zoned(p.date, p.time, tz) : null
  const dayEnd = p.date ? zoned(p.date, '23:59:59', tz) : null
  // sem hora na folha: lançada no mesmo dia, a hora do lançamento é o teto; lançada depois, o fim do dia
  const top = at ?? (dayEnd != null ? Math.min(dayEnd, Math.max(Date.parse(p.created), dayEnd - 24 * H)) : null)
  const dist = (f: TFile, t: number) => Math.abs(Date.parse(f.at) - t)

  let log = fl
  let byName = false
  if (!log && top != null) {
    const nums = [p.whp, rawWhp].filter((n): n is number => n != null)
    const named = logs.filter(f => { const w = whpInName(f.name); return w != null && nums.some(n => Math.abs(n - w) < 1.01) && dist(f, top) <= 72 * H })
    if (named.length) { log = named.sort((a, b) => dist(a, top) - dist(b, top))[0]; byName = true }
    else if (at != null) log = logs.filter(f => { const d = Date.parse(f.at) - at; return d >= -10 * 60e3 && d <= 1.5 * H }).sort((a, b) => dist(a, at) - dist(b, at))[0]
  }
  if (ft) return { tune: ft.path, log: log?.path ?? null, how: 'fixed' }

  const rev = log ? revOf(log.name) : null
  const logAt = log ? Date.parse(log.at) : null
  const sameRev = rev ? maps.find(m => m.rev === rev && Date.parse(m.at) <= logAt! + H) : undefined
  if (sameRev) return { tune: sameRev.path, log: log!.path, how: byName ? 'log name' : 'time' }
  // o mapa mais novo salvo ANTES da puxada (até 21 dias)
  const before = top != null ? maps.find(m => Date.parse(m.at) <= top && Date.parse(m.at) >= top - 21 * 24 * H) : undefined
  return { tune: before?.path ?? null, log: log?.path ?? null, how: before || log ? (at != null ? 'time' : 'guess') : null }
}

export const SHEET_KEYS: { key: string; label: string }[] = [
  ['power_source', 'Power Source'], ['intake', 'Intake'], ['throttle_body', 'Throttle-Body'], ['intake_manifold', 'Intake Manifold'], ['snout', 'Snout'], ['supercharger', 'SuperCharger'],
  ['pulley_size', 'Upper Pulley'], ['lower_pulley_size', 'Lower Pulley'], ['fuel_rails', 'FuelRails'], ['injectors', 'Injectors'], ['spark_plugs', 'SparkPlugs + Gaps'], ['map_sensor', 'MAP Sensor'],
  ['heads', 'Heads'], ['cam', 'Cam'], ['vvt', 'VVT'], ['displacement', 'Displacement'], ['compression_ratio', 'Compression Ratio'], ['headers', 'Headers'], ['cats', 'Cats'], ['catback', 'CatBack'],
  ['fuel_pump', 'FuelPump'], ['bap', 'BAP'], ['fuel_line', 'FuelLine'], ['fuel_press_regulator', 'FuelPress Regulator'], ['flex_sensor', 'FlexSensor'], ['fuel', 'Fuel'], ['transmission', 'Transmission'],
  ['traction_tires', 'Traction Tires'], ['pcm_os', 'PCM OS'], ['os_update', 'OS Update'], ['notes', 'Notes'],
].map(([key, label]) => ({ key, label }))

export type TBuild = { no: number; name: string; label: string; base: boolean; target: number | null; targetWhp: number | null; loss: number | null; sheet: Record<string, string | null> | null }
export type TDuty = { id: string; app: 'US' | 'BR'; text: string; priority: string; owner: string | null; hours: number; invoice: string; quote: boolean }
export type TCar = {
  code: string; name: string; rideId: string; app: 'US' | 'BR'; model: string; quote: boolean;
  priority: string; queuePos: number | null; hours: number; duties: TDuty[]
  /** a duty que carrega o status, a história dela e o que o app prevê */
  dutyId: string; log: TEntry[]; promised: string | null; ownPromised: string | null; invoicePromised: string | null; crank: Crank; done: boolean
  activeBuild: number | null; builds: TBuild[]; files: TFile[]; installed: string | null; pulls: TPull[]
  ready: { base: boolean; stock: boolean; build: boolean; sheet: boolean; map: boolean }
  last: number | null; finalMapMissing: boolean
  /** APONTAMENTOS da calibração (17/12/2026): moram na duty, invoice_duties.tuning_notes */
  notes: TNote[]
}
export type TNote = { title: string; text: string; at: string | null }
export const notesOf = (v: unknown): TNote[] => Array.isArray(v) ? v.filter(n => n && typeof n === 'object' && String((n as TNote).title || (n as TNote).text || '').trim()).map(n => ({ title: String((n as TNote).title || '').trim().slice(0, 80), text: String((n as TNote).text || '').trim().slice(0, 600), at: /^\d{4}-\d{2}-\d{2}$/.test(String((n as TNote).at)) ? String((n as TNote).at) : null })) : []
export type TBoard = { cars: TCar[] }

export const PRIORITY_RANK: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, STANDBY: 5 }
/** «· FILA DO DYNO: Nº», escrito na duty: a ordem dentro da mesma prioridade. */
export const queueIn = (text: string): number | null => { const m = /FILA DO [^:]+:\s*(\d+)/i.exec(text); return m ? Number(m[1]) : null }
/** Os três relógios do carro (oficina · Heraldo · cliente) — lib/tuningStatus. */
export const clocksOf = (c: TCar) => tuningClocks(c.log, c.promised, c.crank, budgetDaysOf(c.hours), tuningToday())
/** O prazo do relógio que está correndo: a oficina até liberar, o Heraldo até entregar. */
export const dueOf = (c: TCar) => c.done ? null : currentClock(clocksOf(c)).plan
// Voltou do reparo = na frente de todos (Márcio, 15/12/2026: «imediatamente à frente de qualquer outro status»); em reparo = não dá pra trabalhar, vai pro fim.
const stateRank = (c: TCar) => { const s = statusOf(c.log)?.s; return s === 'BACK_FROM_REPAIR' ? 0 : s === 'IN_REPAIR' ? 2 : 1 }
const since = (c: TCar) => statusOf(c.log)?.at || '9999'
export function naturalOrder(a: TCar, b: TCar): number {
  return stateRank(a) - stateRank(b) || (PRIORITY_RANK[a.priority] ?? 4) - (PRIORITY_RANK[b.priority] ?? 4)
    || (a.queuePos ?? 9999) - (b.queuePos ?? 9999)
    || (dueOf(a) || '9999').localeCompare(dueOf(b) || '9999') || since(a).localeCompare(since(b)) || a.code.localeCompare(b.code)
}
