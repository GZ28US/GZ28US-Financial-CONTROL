'use client'
// Dropdown do status da calibração + a história com as datas + o quadro de prazos (lib/tuningStatus). Toda duty do Heraldo usa isto no lugar do texto.
import { useState } from 'react'
import { TUNING_STATUSES, tuningToday, tuningClocks, clockVerdict, budgetDaysOf, statusLabel, statusOf, sortLog, addDay, dayDiff, type Crank, type TClocks, type TEntry } from '@/lib/tuningStatus'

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

const short = (d: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(d + 'T12:00:00Z'))

/** A BARRA DO TEMPO (Márcio, 17/12/2026): de onde saiu cada dia. Cinza = oficina atrasou a liberação · azul = Heraldo com o carro ·
 *  âmbar = parado (pausa) · tracejado = previsão. Marcas: ▲ branco = promessa ao cliente, ▲ azul = prazo do Heraldo. */
export function TimeBar({ k, promised, big }: { k: TClocks; promised: string | null; big?: boolean }) {
  const t = tuningToday()
  const pts = [k.shop.plan, k.released, k.shop.forecast, k.done, k.finish, promised, k.heraldo.plan, k.done ? null : t].filter(Boolean) as string[]
  if (pts.length < 2) return null
  const lo = addDay(pts.slice().sort()[0], -1), hi = addDay(pts.slice().sort().pop()!, 1), span = Math.max(1, dayDiff(hi, lo))
  const x = (d: string) => Math.min(100, Math.max(0, dayDiff(d, lo) / span * 100))
  const seg = (from: string, to: string, cls: string, title: string, dashed = false) => to > from &&
    <span key={cls + from + to} title={title} className={`absolute top-0 bottom-0 rounded-sm ${cls} ${dashed ? 'opacity-50 bg-[length:8px_8px] bg-[linear-gradient(45deg,transparent_25%,rgba(0,0,0,.6)_25%,rgba(0,0,0,.6)_50%,transparent_50%,transparent_75%,rgba(0,0,0,.6)_75%)]' : ''}`} style={{ left: `${x(from)}%`, width: `${x(to) - x(from)}%` }} />
  const mark = (d: string | null, cls: string, title: string) => d && <span key={title} title={title} className={`absolute -bottom-2 -translate-x-1/2 text-[10px] leading-none ${cls}`} style={{ left: `${x(d)}%` }}>▲</span>
  const end = k.done || t
  return (
    <div className={big ? 'pt-1 pb-3' : 'pb-2'}>
      <div className={`relative rounded bg-gray-800/70 ${big ? 'h-4' : 'h-2'}`}>
        {k.released && k.shop.plan && k.released > k.shop.plan && seg(k.shop.plan, k.released, 'bg-gray-500', `Shop released ${dayDiff(k.released, k.shop.plan)} days late`)}
        {!k.released && seg(k.shop.plan && k.shop.plan < t ? k.shop.plan : t, k.shop.forecast && k.shop.forecast > t ? k.shop.forecast : t, 'bg-gray-500', 'Waiting for the shop to release the car', true)}
        {k.released && seg(k.released, end, 'bg-sky-500', `With Heraldo: ${short(k.released)} → ${k.done ? short(k.done) : 'today'}`)}
        {!k.done && k.finish && seg(t, k.finish, 'bg-sky-500', `Forecast: done ${short(k.finish)}`, true)}
        {k.pauses.map(p => seg(p.from, p.to || (p.back && p.back > t ? p.back : t), 'bg-amber-500', `Stopped ${short(p.from)} → ${p.to ? short(p.to) : p.back ? `back ~${short(p.back)}` : 'no return forecast'}${p.why ? ` · ${p.why}` : ''}`, !p.to))}
        {mark(promised, 'text-white', `Promised to the client: ${promised && short(promised)}`)}
        {mark(k.heraldo.plan, 'text-sky-300', `Heraldo's deadline: ${k.heraldo.plan && short(k.heraldo.plan)}`)}
      </div>
      {big && <div className="relative h-4 mt-2 text-[10px] text-gray-400">{[lo, ...(k.released ? [k.released] : []), ...(promised ? [promised] : []), hi].map(d => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(d)}%` }}>{short(d)}</span>)}</div>}
    </div>
  )
}

/** Os três relógios (oficina · Heraldo · cliente), as pausas com previsão de volta e a história editável. */
export function TuningTimeline({ log, promised, invoicePromised, crank, hours, onLog, onPromised }: { log: TEntry[]; promised: string | null; invoicePromised: string | null; crank: Crank | null; hours?: number | null; onLog?: (log: TEntry[]) => void; onPromised?: (d: string | null) => void }) {
  const prom = promised || invoicePromised
  const k = tuningClocks(log, prom, crank, budgetDaysOf(hours), tuningToday())
  const rows = [
    { c: k.shop, plan: 'latest release to make the delivery' },
    { c: k.heraldo, plan: k.budget ? `released + ${k.budget} work day${k.budget === 1 ? '' : 's'}${k.pausedDays ? ` + ${k.pausedDays} stopped` : ''}` : '' },
    { c: k.client, plan: 'promised' },
  ]
  // REDUNDÂNCIA FORA (Márcio, 17/12/2026: «that's redundant»): quando o prazo do Heraldo É a promessa ao cliente, as duas linhas diriam
  // a mesma coisa — vira uma só. A linha do cliente só aparece quando o prazo dele difere do do Heraldo.
  if (k.heraldo.plan && k.heraldo.plan === k.client.plan) { rows.pop(); rows[1] = { c: { ...k.heraldo, label: 'HERALDO DELIVERS = CLIENT RECEIVES' }, plan: `${rows[1].plan} = promised` } }
  const setEntry = (i: number, patch: Partial<TEntry>) => onLog?.(log.map((x, j) => j === i ? { ...x, ...patch } : x))
  return (
    <div className="rounded-xl border border-gray-700 bg-gray-950/60 p-3 space-y-3">
      <TimeBar k={k} promised={prom} big />
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[34rem]">
          <thead><tr className="text-left text-xs text-gray-400"><th className="pb-1 pr-3">WHO</th><th className="pb-1 pr-3">DEADLINE</th><th className="pb-1 pr-3">REAL</th><th className="pb-1">RESULT</th></tr></thead>
          <tbody>{rows.map(({ c, plan }) => {
            const v = clockVerdict(c)
            return (
              <tr key={c.key} className="border-t border-gray-800 align-top">
                <td className="py-1.5 pr-3 font-bold whitespace-nowrap">{c.label}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{day(c.plan)}{c.plan && plan && <span className="block text-xs text-gray-500">{plan}</span>}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{c.real ? day(c.real) : c.forecast ? <span className="text-gray-400">~{day(c.forecast)} <span className="text-xs">forecast</span></span> : '—'}</td>
                <td className={`py-1.5 font-bold ${v.cls}`}>{v.text}{c.note && <span className="block text-xs font-normal text-gray-400">{c.note}</span>}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      {k.pauses.map(p => (
        <div key={p.i} className="flex items-center gap-2 flex-wrap text-sm text-amber-300">
          <span className="font-bold">⏸ STOPPED {day(p.from)} → {p.to ? day(p.to) : 'still stopped'} · {p.days} day{p.days === 1 ? '' : 's'}</span>
          {!p.to && <span className="text-gray-300">back by</span>}
          {!p.to && (onLog ? <DateBox clearable value={p.back} label="Return forecast" onSave={(d) => setEntry(p.i, { back: d || undefined })} /> : <b>{p.back ? day(p.back) : 'no forecast'}</b>)}
          {onLog ? <WhyBox value={p.why} onSave={(why) => setEntry(p.i, { why: why || undefined })} /> : p.why && <span className="text-gray-300">{p.why}</span>}
        </div>
      ))}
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

// o motivo da pausa: grava ao sair do campo
function WhyBox({ value, onSave }: { value: string | null; onSave: (v: string) => void }) {
  const [v, setV] = useState<string | null>(null)
  const save = () => { if (v != null && v.trim() !== (value || '')) onSave(v.trim()); setV(null) }
  return <input value={v ?? value ?? ''} placeholder="Why it stopped (e.g. fuel starvation above 5,800 rpm)" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} className={`${CLS} !text-sm grow min-w-[16rem]`} />
}
