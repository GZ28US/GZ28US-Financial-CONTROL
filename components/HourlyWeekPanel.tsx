'use client'

import { useEffect, useState } from 'react'
import { BASE_PATH, formatUSD } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { fmtHours, dm, todayET, type WeekCalc, type Adjustment } from '@/lib/staffHours'

// STAFF POR HORA na tela da season (Márcio 06/12/2026): horas da semana, taxa, valor da semana e o EXTRATO por duty — tudo do
// cronômetro. Ajuste manual de tempo só com login de staff, com motivo; fica na trilha (quem, quando) e pode ser anulado, nunca apagado.
type Line = { id: string; amount: number; expense_date: string; payment_date: string | null; payment_method: string | null; hours: number | null; hours_detail: any; hours_frozen_at: string | null }
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const tET = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

function Statement({ w, onVoid }: { w: { duties: any[]; adjustments: Adjustment[]; review: any[]; timer_seconds: number; adj_seconds: number; seconds: number; regular_hours: number; overtime_hours: number; rate: number; overtime_rate?: number; regular_amount?: number; overtime_amount?: number; amount?: number; days?: { date: string; seconds: number }[] }; onVoid?: (a: Adjustment) => void }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      {w.duties.length === 0 && <p className="text-gray-500">No timer time this week.</p>}
      {w.duties.map((d: any) => (
        <div key={d.key} className="flex justify-between gap-3 border-b border-gray-800 py-0.5">
          <span className="min-w-0 truncate">{d.invoice_code && d.invoice_code !== '—' ? <span className="text-gray-400">{d.invoice_code} · </span> : null}{d.label}{d.car_label ? <span className="text-gray-500"> · {d.car_label}</span> : null}
            {d.running && <span className="ml-2 text-amber-400 font-bold">● running</span>}{d.review && <span className="ml-2 px-1.5 rounded bg-red-800 text-white text-xs font-bold">REVIEW TIME</span>}</span>
          <span className="font-mono shrink-0">{fmtHours(d.seconds)}</span>
        </div>
      ))}
      {w.adjustments.map(a => (
        <div key={a.id} className="flex justify-between gap-3 border-b border-gray-800 py-0.5 text-sky-300">
          <span className="min-w-0">✎ Adjustment {dm(a.work_date)} — {a.reason} <span className="text-gray-500">({a.by_email}, {tET(a.created_at)})</span>
            {onVoid && <button onClick={() => onVoid(a)} className="ml-2 text-xs font-bold bg-gray-800 hover:bg-gray-700 px-2 rounded">VOID</button>}</span>
          <span className="font-mono shrink-0">{a.seconds < 0 ? '−' : '+'}{fmtHours(Math.abs(a.seconds))}</span>
        </div>
      ))}
      {w.review.length > 0 && <p className="text-red-300 text-xs mt-1">⚠ A timer ran more than 10 h without a pause — only 10 h counted. Check it and add an adjustment if the real time was different: {w.review.map((r: any) => `${r.label} (${tET(r.start)})`).join(' · ')}</p>}
      {w.days && (
        <div className="grid grid-cols-7 gap-1 pt-2 text-center text-xs">
          {w.days.map(d => <div key={d.date} className={`rounded-lg py-1 ${d.seconds ? 'bg-gray-800' : 'bg-gray-900 text-gray-600'}`}><div className="text-gray-400">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d.date + 'T12:00:00Z').getUTCDay()]} {dm(d.date)}</div><div className="font-mono font-bold">{fmtHours(d.seconds)}</div></div>)}
        </div>
      )}
      <div className="flex justify-between gap-3 pt-1 font-bold">
        <span>Timer {fmtHours(w.timer_seconds)}{w.adj_seconds ? ` ${w.adj_seconds < 0 ? '−' : '+'} adj. ${fmtHours(Math.abs(w.adj_seconds))}` : ''} = {fmtHours(w.seconds)}</span>
      </div>
      <div className="flex justify-between gap-3 text-gray-300"><span>Regular {w.regular_hours.toFixed(2)} h × {formatUSD(w.rate)}</span><span className="font-mono">{formatUSD(w.regular_amount ?? w.regular_hours * w.rate)}</span></div>
      {w.overtime_hours > 0 && <div className="flex justify-between gap-3 text-amber-300"><span>Overtime {w.overtime_hours.toFixed(2)} h × {formatUSD(w.overtime_rate ?? w.rate * 1.5)} (1.5×, over 40 h)</span><span className="font-mono">{formatUSD(w.overtime_amount ?? 0)}</span></div>}
    </div>
  )
}

export default function HourlyWeekPanel({ seasonId, staffId, payDay }: { seasonId: string; staffId: string; payDay: number | null }) {
  const [weeks, setWeeks] = useState<WeekCalc[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [adjDay, setAdjDay] = useState(todayET()), [adjH, setAdjH] = useState(''), [adjSign, setAdjSign] = useState<1 | -1>(1), [adjWhy, setAdjWhy] = useState(''), [busy, setBusy] = useState(false)

  async function load() {
    const r = await fetch(`${BASE_PATH}/api/staff-hourly?season_id=${seasonId}`, { headers: await sessionHeaders(), cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(j.error || `Error ${r.status}`); return }
    setErr(''); setWeeks(j.weeks || []); setLines(j.lines || [])
  }
  useEffect(() => { load() }, [seasonId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function post(body: object) {
    setBusy(true)
    const r = await fetch(`${BASE_PATH}/api/staff-hourly`, { method: 'POST', headers: { ...(await sessionHeaders()), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { alert(j.error || `Error ${r.status}`); return false }
    await load(); return true
  }
  async function addAdjustment() {
    const h = parseFloat(adjH.replace(',', '.'))
    if (!(h > 0) || !adjWhy.trim()) { alert('Hours (> 0) and a reason are required.'); return }
    if (await post({ action: 'adjust', staff_id: staffId, work_date: adjDay, minutes: Math.round(h * 60) * adjSign, reason: adjWhy })) { setAdjH(''); setAdjWhy('') }
  }
  async function voidAdj(a: Adjustment) {
    const why = prompt(`Void the adjustment of ${dm(a.work_date)} (${a.seconds < 0 ? '−' : '+'}${fmtHours(Math.abs(a.seconds))})? Reason:`)
    if (why && why.trim()) await post({ action: 'void', id: a.id, reason: why })
  }

  const hoje = todayET()
  const current = weeks.find(w => !w.closed && w.from <= hoje && hoje <= w.to) || weeks.find(w => !w.closed)
  const past = lines.filter(l => !current || l.expense_date !== current.pay_date)

  return (
    <div className="bg-gray-900 border border-amber-800 rounded-3xl p-6 max-w-3xl mb-8 flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-bold">⏱ HOURLY — paid from the duty timer</h2>
        <p className="text-sm text-gray-400 mt-1">Only time recorded on the duties counts. Week = Monday to Sunday, Orlando time; it closes at midnight Sunday night, the amount freezes, and it is paid on the next {WD[payDay ?? 5]}. Over 40 h in a week = 1.5×. A timer open more than 10 h counts 10 h and is flagged REVIEW TIME.</p>
      </div>
      {err && <p className="text-red-400">{err}</p>}

      {current && (
        <div className="rounded-2xl border border-gray-700 p-4 flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm font-bold text-gray-400">THIS WEEK · {dm(current.from)}–{dm(current.to)} · pays {WD[payDay ?? 5]} {dm(current.pay_date)}</p>
              <p className="text-4xl font-bold">{fmtHours(current.seconds)} <span className="text-2xl text-gray-400">× {formatUSD(current.rate)}/h</span></p>
            </div>
            <div className="text-right">
              <p className="text-sm text-gray-400">accrued so far</p>
              <p className="text-4xl font-bold text-amber-300">{formatUSD(current.amount)}</p>
            </div>
          </div>
          <Statement w={current} onVoid={voidAdj} />
        </div>
      )}

      <div className="rounded-2xl border border-gray-800 p-4 flex flex-col gap-2">
        <p className="text-sm font-bold text-gray-400">ADJUST TIME (staff login only — logged with your e-mail)</p>
        <div className="flex gap-2 flex-wrap items-center">
          <input type="date" value={adjDay} onChange={e => setAdjDay(e.target.value)} className="bg-black border border-gray-700 rounded-xl px-3 py-2" />
          <select value={adjSign} onChange={e => setAdjSign(e.target.value === '-1' ? -1 : 1)} className="bg-black border border-gray-700 rounded-xl px-3 py-2">
            <option value="1">+ add</option><option value="-1">− remove</option>
          </select>
          <input inputMode="decimal" placeholder="hours (e.g. 1.5)" value={adjH} onChange={e => setAdjH(e.target.value)} className="w-36 bg-black border border-gray-700 rounded-xl px-3 py-2" />
          <input placeholder="reason (required)" value={adjWhy} onChange={e => setAdjWhy(e.target.value)} className="flex-1 min-w-[12rem] bg-black border border-gray-700 rounded-xl px-3 py-2" />
          <button disabled={busy} onClick={addAdjustment} className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 px-4 py-2 rounded-xl font-bold">SAVE</button>
        </div>
      </div>

      {past.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold text-gray-400">CLOSED WEEKS</p>
          {past.map(l => {
            const d = l.hours_detail || {}
            const live = weeks.find(w => w.pay_date === l.expense_date)
            const st = l.payment_date ? `PAID ${dm(l.payment_date)}${l.payment_method ? ' · ' + l.payment_method : ''}` : l.hours_frozen_at ? 'CLOSED · awaiting payment' : 'open'
            return (
              <div key={l.id} className="rounded-xl border border-gray-800 p-3">
                <button onClick={() => setOpen(open === l.id ? null : l.id)} className="w-full flex justify-between gap-3 text-left">
                  <span><b>{d.from ? `${dm(d.from)}–${dm(d.to)}` : dm(l.expense_date)}</b> · {fmtHours((Number(l.hours) || 0) * 3600)} · <span className={l.payment_date ? 'text-emerald-400' : 'text-amber-300'}>{st}</span></span>
                  <span className="font-bold">{formatUSD(Number(l.amount) || 0)} {open === l.id ? '▴' : '▾'}</span>
                </button>
                {open === l.id && d.duties && <div className="mt-2"><Statement w={{ ...d, adjustments: d.adjustments || [], review: d.review || [] }} onVoid={!l.payment_date && live ? voidAdj : undefined} /></div>}
              </div>
            )
          })}
        </div>
      )}
      {!current && past.length === 0 && !err && <p className="text-gray-400 text-sm">No timer time yet. As soon as a duty timer runs for this person, this week&apos;s line appears here and in the Future Flow.</p>}
    </div>
  )
}
