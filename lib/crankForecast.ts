// PREVISÃO DO 1º CRANK (Márcio, 15/12/2026: «baseado no tempo das duties do projeto e no staff cronogram, o app é capaz de prever quando
// será o 1o crank deste carro»). Função pura. Cada homem anda a PRÓPRIA fila (prioridade → nº da fila → nº da duty), um carro por vez, com a
// jornada da season dele. O crank é o dia em que a última duty mecânica do carro termina. Sem hora estimada, sem dono, dono fora dos EUA,
// peça por comprar ou STANDBY não há data honesta: a previsão volta vazia dizendo o que falta.
import type { Crank } from './tuningStatus'
import { dutyQueueOf } from './utils'
export type FDuty = { id: string; car: string; text: string; staff: string | null; priority: string; est: number | null; worked: number; heraldo: boolean }
export type FStaff = { name: string; active: boolean; hoursPerDay: number; daysPerWeek: number }

const BUY = /\b(comprar|buy|order|lista de (compras|pe[cç]as))\b/i
// o que acontece depois (ou por fora) do 1º crank
const AFTER = /calibra|tuning|\btune\b|embarque|entregar|carregar pra|fotos?\b|anunciar|\btitle\b|placas|faixas|detail|polir|adesivo|cambagem|tape[cç]aria|estofamento|bancos?\b|rodas|welds/i
const RANK: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4 }
const queueNo = (t: string) => dutyQueueOf(t)?.n ?? 9999
const orderNo = (t: string) => Number(/^(\d+)[.)]/.exec(t)?.[1] ?? 9999)
const short = (t: string) => { const s = t.replace(/^\d+[.)]\s*/, '').replace(/\s*·\s*FILA.*$/i, ''); return s.length > 48 ? s.slice(0, 47) + '…' : s }

export const isMechanical = (d: Pick<FDuty, 'text' | 'heraldo'>) => !d.heraldo && !AFTER.test(d.text) && !BUY.test(d.text)

/** Último dia de trabalho de `hours` horas a partir de `from` (inclusive), na jornada do homem. */
export function workEnd(from: string, hours: number, perDay: number, perWeek: number): string {
  let left = hours, d = from
  for (let i = 0; i < 2000; i++) {
    const wd = new Date(d + 'T12:00:00Z').getUTCDay()           // 0 = domingo
    if ((wd === 0 ? 7 : wd) <= perWeek) { left -= perDay; if (left <= 1e-6) return d }
    d = new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
  }
  return d
}

export function crankForecast(duties: FDuty[], staff: Map<string, FStaff>, today: string): (car: string) => Crank {
  const end = new Map<string, string>(), acc = new Map<string, number>()
  const line = duties.filter(d => d.staff && d.priority in RANK && d.est != null && d.est > d.worked)
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || queueNo(a.text) - queueNo(b.text) || orderNo(a.text) - orderNo(b.text))
  for (const d of line) {
    const s = staff.get(d.staff!)
    if (!s?.active) continue
    const h = (acc.get(d.staff!) || 0) + (d.est! - d.worked)
    acc.set(d.staff!, h)
    end.set(d.id, workEnd(today, h, s.hoursPerDay, s.daysPerWeek))
  }
  return car => {
    const mine = duties.filter(d => d.car === car), work = mine.filter(isMechanical)
    if (!work.length) return { date: null, missing: [], running: true }
    const missing: string[] = []
    const buys = mine.filter(d => !d.heraldo && BUY.test(d.text)).length
    if (buys) missing.push(`${buys} purchase${buys > 1 ? 's' : ''} still to make`)
    for (const d of work) {
      const s = d.staff ? staff.get(d.staff) : null, why: string[] = []
      if (!d.staff) why.push('nobody assigned')
      else if (!s?.active) why.push(`${s?.name || 'its owner'} is not in the US shop now`)
      if (d.priority === 'STANDBY') why.push('on STANDBY')
      if (d.est == null) why.push('no hours estimated')
      else if (d.worked >= d.est) why.push(`${Math.round(d.worked)}h worked of ${Math.round(d.est)}h estimated, still open`)
      if (why.length) missing.push(`«${short(d.text)}» — ${why.join(', ')}`)
    }
    return missing.length ? { date: null, missing, running: false } : { date: work.map(d => end.get(d.id)!).sort().pop()!, missing: [], running: false }
  }
}
