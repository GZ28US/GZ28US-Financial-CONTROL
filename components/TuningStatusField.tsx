'use client'
// Dropdown do status da calibração + a história com as datas + o quadro de prazos (lib/tuningStatus). Toda duty do Heraldo usa isto no lugar do texto.
import { useState } from 'react'
import { TUNING_STATUSES, tuningToday, tuningSteps, stepVerdict, statusLabel, statusOf, sortLog, type Crank, type TEntry } from '@/lib/tuningStatus'

const CLS = 'bg-gray-800 border border-gray-600 rounded-xl px-3 py-1.5 text-base text-white'
const day = (d: string | null) => d ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(d + 'T12:00:00Z')) : '—'

export default function TuningStatusField({ log, onChange, title }: { log: TEntry[]; onChange: (log: TEntry[]) => void; title?: string }) {
  const now = statusOf(log)
  const pick = (s: string) => { if (s && s !== now?.s) onChange(sortLog([...log, { s, at: log.length && now!.at > tuningToday() ? now!.at : tuningToday() }])) }
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <select value={now?.s || ''} title={title} aria-label="Calibration status" onChange={(e) => pick(e.target.value)} className={`${CLS} font-bold`}>
        <option value="" disabled>— CALIBRATION STATUS —</option>
        {TUNING_STATUSES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
      </select>
      {now && <DateBox value={now.at} label={`The day the car entered «${statusLabel(now.s)}»`} onSave={(at) => onChange(sortLog([...log.slice(0, -1), { ...now, at }]))} />}
    </span>
  )
}

// grava ao sair do campo: digitar o ano dígito a dígito não pode gravar «0002»
function DateBox({ value, label, onSave, clearable }: { value: string | null; label: string; onSave: (d: string) => void; clearable?: boolean }) {
  const [v, setV] = useState<string | null>(null)
  const save = () => { if (v != null && v !== (value || '') && (clearable && v === '' || /^20\d\d-\d\d-\d\d$/.test(v))) onSave(v); setV(null) }
  return <input type="date" value={v ?? value ?? ''} title={label} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} className={`${CLS} [color-scheme:dark]`} />
}

/** Os 3 prazos (base-tune · início · entrega), os reparos e a história editável. */
export function TuningTimeline({ log, promised, invoicePromised, crank, onLog, onPromised }: { log: TEntry[]; promised: string | null; invoicePromised: string | null; crank: Crank | null; onLog?: (log: TEntry[]) => void; onPromised?: (d: string | null) => void }) {
  const { steps, repairs } = tuningSteps(log, promised || invoicePromised, crank, tuningToday())
  return (
    <div className="rounded-xl border border-gray-700 bg-gray-950/60 p-3 space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[34rem]">
          <thead><tr className="text-left text-xs text-gray-400"><th className="pb-1 pr-3">STEP</th><th className="pb-1 pr-3">RELEASED</th><th className="pb-1 pr-3">DEADLINE</th><th className="pb-1 pr-3">REAL</th><th className="pb-1">RESULT</th></tr></thead>
          <tbody>{steps.map(s => {
            const v = stepVerdict(s)
            return (
              <tr key={s.key} className="border-t border-gray-800 align-top">
                <td className="py-1.5 pr-3 font-bold whitespace-nowrap">{s.label}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap" title={s.fromLabel}>{day(s.from)}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{day(s.due)}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{day(s.real)}</td>
                <td className={`py-1.5 font-bold ${v.cls}`}>{v.text}{s.note && s.state !== 'skipped' && <span className="block text-xs font-normal text-gray-400">{s.note}</span>}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      {repairs.map(r => <p key={r.from} className="text-sm text-orange-300">🔧 In repair {day(r.from)} → {r.to ? day(r.to) : 'still there'} · {r.days} day{r.days === 1 ? '' : 's'}</p>)}
      {onPromised && (
        <label className="flex items-center gap-2 flex-wrap text-sm text-gray-300">Delivery promised
          <DateBox clearable value={promised || invoicePromised} label="Delivery promised for this calibration" onSave={(d) => onPromised(d && d !== invoicePromised ? d : null)} />
          <span className="text-xs text-gray-400">{promised ? 'set on this duty' : invoicePromised ? 'from the invoice’s EXPECTED CONCLUSION' : 'not set — fill the invoice’s EXPECTED CONCLUSION, or a date only for the tuning here'}</span>
        </label>
      )}
      {log.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-gray-300 font-bold">History ({log.length})</summary>
          <ul className="mt-2 space-y-1.5">{log.map((e, i) => (
            <li key={`${i}-${e.s}`} className="flex items-center gap-2 flex-wrap">
              <span className="w-64">{statusLabel(e.s)}</span>
              {onLog ? <>
                <DateBox value={e.at} label={`Date of «${statusLabel(e.s)}»`} onSave={(at) => onLog(sortLog(log.map((x, j) => j === i ? { ...x, at } : x)))} />
                <button type="button" aria-label={`Remove «${statusLabel(e.s)}» of ${day(e.at)}`} onClick={() => { if (confirm(`Remove «${statusLabel(e.s)}» (${day(e.at)}) from the history?`)) onLog(log.filter((_, j) => j !== i)) }} className="px-2 py-1 rounded-lg bg-gray-800 hover:bg-red-800 font-bold">✕</button>
              </> : <b>{day(e.at)}</b>}
            </li>
          ))}</ul>
        </details>
      )}
    </div>
  )
}
