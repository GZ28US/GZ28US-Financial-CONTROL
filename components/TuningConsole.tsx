'use client'

// TUNING CONSOLE (15/12/2026, Márcio: «um Tuning Console pro Heraldo, onde ele tenha todas as infos possíveis, possa manejar, agendar»).
// A mesma tela serve o app (/tuning, logado) e o link pessoal do Heraldo (/tuning/self/<token>). Tudo entra e sai por /api/tuning.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { SHEET_KEYS, dueOf, naturalOrder, type TBoard, type TCar, type TFile, type TPull } from '@/lib/tuning'

type Api = (body: Record<string, unknown>) => Promise<any> // eslint-disable-line @typescript-eslint/no-explicit-any
type Order = 'priority' | 'deadline' | 'schedule'
type Focus = 'all' | 'ready' | 'risk' | 'free'

const PRIOS = ['0', '1', '2', '3', '4', 'STANDBY']
const PRIO_CLS: Record<string, string> = { '0': 'bg-red-600 text-white', '1': 'bg-red-900 text-red-200', '2': 'bg-orange-900 text-orange-200', '3': 'bg-yellow-900 text-yellow-200', '4': 'bg-blue-900 text-blue-200', STANDBY: 'bg-gray-700 text-gray-300' }
const DYNOS = ['GZ28US DynoJet', 'DynoSolutions DynoJet', 'GZ28BR ServiTec', 'ArteCarros ServiTec', 'Absoluto']
const BTN = 'px-3 py-2 rounded-xl text-sm font-bold disabled:opacity-40'
const INPUT = 'bg-gray-800 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white w-full'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const diff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5)
const day = (d: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: '2-digit' } : {}) }).format(new Date(d + 'T12:00:00Z'))
const stamp = (iso: string, br: boolean) => `${new Intl.DateTimeFormat('en-US', { timeZone: br ? 'America/Sao_Paulo' : 'America/New_York', month: 'short', day: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))} ${br ? 'BRT' : 'ET'}`
const short = (n: string) => n.replace(/\.(hpt|hpl)$/i, '')
const daysNeeded = (c: TCar) => Math.max(1, Math.ceil(c.hours / 8))

function alertsOf(c: TCar, cars: TCar[]): { t: string; bad: boolean }[] {
  const out: { t: string; bad: boolean }[] = [], due = dueOf(c), t = today()
  if (due && due < t) out.push({ t: `LATE ${diff(t, due)}d`, bad: true })
  if (due && c.to && c.to > due) out.push({ t: 'SCHEDULED PAST THE DEADLINE', bad: true })
  if (due && !c.from && due >= t && diff(due, t) < daysNeeded(c)) out.push({ t: `NEEDS ${daysNeeded(c)}d, HAS ${diff(due, t)}d`, bad: true })
  if (c.from && c.readyOn && c.from < c.readyOn) out.push({ t: `CAR READY ONLY ${day(c.readyOn)}`, bad: false })
  if (c.from) { const x = cars.find(o => o.code !== c.code && o.from && o.from <= c.to! && o.to! >= c.from!); if (x) out.push({ t: `SAME DAYS AS ${x.name.toUpperCase()}`, bad: false }) }
  if (due) { const n = cars.slice(0, cars.indexOf(c)).filter(o => { const d = dueOf(o); return d && d > due }).length; if (n) out.push({ t: `DUE BEFORE ${n} CAR${n > 1 ? 'S' : ''} AHEAD OF IT`, bad: false }) }
  return out
}
const isReady = (c: TCar) => Object.values(c.ready).every(Boolean)

export default function TuningConsole({ token }: { token?: string }) {
  const [data, setData] = useState<TBoard | null>(null)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [order, setOrder] = useState<Order>('priority')
  const [zone, setZone] = useState<'ALL' | 'US' | 'BR'>('ALL')
  const [focus, setFocus] = useState<Focus>('all')
  const [q, setQ] = useState('')
  const [quotes, setQuotes] = useState(false)
  const [others, setOthers] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [drag, setDrag] = useState<string | null>(null)

  const headers = useCallback(async () => token ? { 'Content-Type': 'application/json', 'x-tuning-key': token } : await sessionHeaders(), [token])
  const load = useCallback(async () => {
    try {
      const r = await fetch(`${BASE_PATH}/api/tuning`, { headers: await headers(), cache: 'no-store' })
      const j = await r.json()
      if (!j.ok) { setErr(r.status === 401 ? 'This link is no longer valid — ask for a new one.' : j.error); return }
      setData(j); setErr('')
    } catch { setErr('No connection — the list could not be loaded.') }
  }, [headers])
  useEffect(() => { void load() }, [load])
  // volta para a aba (depois do Google, do VCM Editor…) = lista fresca
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') void load() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [load])
  const say = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(''), 5000) }, [])

  const api: Api = useCallback(async (body) => {
    const r = await fetch(`${BASE_PATH}/api/tuning`, { method: 'POST', headers: await headers(), body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({ ok: false, error: `Server answered ${r.status}` }))
    if (!j.ok) throw new Error(j.error || 'Not saved')
    return j
  }, [headers])
  const act = useCallback(async (body: Record<string, unknown>, done?: string) => {
    try { const j = await api(body); if (j.calendarError) say(`Saved here, but: ${j.calendarError}`); else if (done) say(done); await load(); return true } catch (e) { say(e instanceof Error ? e.message : String(e)); return false }
  }, [api, load, say])

  const natural = useMemo(() => [...(data?.cars || [])].sort(naturalOrder), [data])
  const base = useMemo(() => natural.filter(c => (quotes || !c.quote) && (others || c.mine)), [natural, quotes, others])
  const alerts = useMemo(() => new Map(base.map(c => [c.code, alertsOf(c, base)])), [base])
  const rank = useMemo(() => new Map(base.map((c, i) => [c.code, i + 1])), [base])
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    const l = base.filter(c => (zone === 'ALL' || c.code.startsWith(zone)) && (!t || `${c.code} ${c.name} ${c.model}`.toLowerCase().includes(t))
      && (focus === 'all' || (focus === 'ready' ? isReady(c) : focus === 'free' ? !c.from : alerts.get(c.code)!.some(a => a.bad))))
    const key = (c: TCar) => order === 'deadline' ? dueOf(c) || (c.readyOn ? `9998${c.readyOn}` : '9999') : c.from || '9999'
    return order === 'priority' ? l : [...l].sort((a, b) => key(a).localeCompare(key(b)) || naturalOrder(a, b))
  }, [base, zone, q, focus, order, alerts])

  const schedule = (c: TCar, from: string) => act({ action: 'set', code: c.code, patch: { scheduled_from: from, scheduled_to: addDays(from, c.from && c.to ? diff(c.to, c.from) : daysNeeded(c) - 1) } }, `${c.name} — ${day(from)}${data?.calendar.connected ? ' · on Google Calendar' : ''}`)
  // largar em cima de outro carro = entrar na frente dele (e na prioridade dele)
  async function moveBefore(code: string, target: string) {
    if (code === target) return
    const car = natural.find(c => c.code === code)!, t = natural.find(c => c.code === target)!
    const l = natural.map(c => c.code).filter(c => c !== code)
    l.splice(l.indexOf(target), 0, code)
    if (car.priority !== t.priority && !(await act({ action: 'priority', code, priority: t.priority }))) return
    await act({ action: 'reorder', codes: l }, `${car.name} is now ahead of ${t.name}${car.priority !== t.priority ? ` (P${t.priority})` : ''}`)
  }
  async function step(c: TCar, d: -1 | 1) {
    const same = natural.filter(x => x.priority === c.priority && rows.includes(x)), o = same[same.indexOf(c) + d]
    if (!o) { say(`${c.name} is already at the ${d < 0 ? 'top' : 'end'} of P${c.priority} — change its priority to go further.`); return }
    const l = natural.map(x => x.code).filter(x => x !== c.code)
    l.splice(l.indexOf(o.code) + (d > 0 ? 1 : 0), 0, c.code)
    await act({ action: 'reorder', codes: l })
  }
  async function connect() {
    try { const j = await api({ action: 'calendarConnect' }); window.open(j.url, '_blank') } catch (e) { say(e instanceof Error ? e.message : String(e)) }
  }
  async function copyLink() {
    try { const j = await api({ action: 'link' }); await navigator.clipboard.writeText(`${location.origin}${BASE_PATH}${j.path}`); say("Heraldo's personal link copied — whoever has it opens this console, and nothing else of the app.") } catch (e) { say(e instanceof Error ? e.message : String(e)) }
  }

  if (err && !data) return <p className="text-xl text-red-300 p-4">{err}</p>
  if (!data) return <p className="text-xl text-gray-400 p-4">Loading the cars…</p>
  const kpi: [Focus, string, number, string][] = [
    ['all', 'CARS', base.length, 'text-white'], ['ready', 'READY TO TUNE', base.filter(isReady).length, 'text-green-400'],
    ['risk', 'DEADLINE AT RISK', base.filter(c => alerts.get(c.code)!.some(a => a.bad)).length, 'text-red-400'], ['free', 'NOT SCHEDULED', base.filter(c => !c.from).length, 'text-amber-300'],
  ]
  const nQuotes = natural.filter(c => c.quote && (others || c.mine)).length, nOthers = natural.filter(c => !c.mine && (quotes || !c.quote)).length
  const seg = (on: boolean) => `px-3 py-2 text-sm font-bold ${on ? 'bg-white text-black' : 'bg-gray-900 text-gray-300 hover:bg-gray-700'}`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <h1 className="text-4xl font-bold">TUNING CONSOLE</h1>
        <div className="flex gap-2 flex-wrap items-center">
          {data.calendar.connected
            ? <button onClick={() => { if (confirm(`Disconnect ${data.calendar.account}? The events already on the calendar stay there.`)) void act({ action: 'calendarOff' }, 'Calendar disconnected') }} className={`${BTN} bg-green-950 text-green-300 border border-green-800`}>📅 {data.calendar.account}</button>
            : <button onClick={connect} className={`${BTN} bg-blue-700 hover:bg-blue-600`} title={data.calendar.error || ''}>📅 {data.calendar.error ? 'RECONNECT' : 'CONNECT'} GOOGLE CALENDAR</button>}
          {!token && <button onClick={copyLink} className={`${BTN} bg-gray-800 hover:bg-gray-700 border border-gray-700`}>🔗 COPY HERALDO’S LINK</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        {kpi.map(([k, l, n, cls]) => (
          <button key={k} onClick={() => setFocus(focus === k ? 'all' : k)} className={`text-left rounded-2xl px-4 py-3 border ${focus === k ? 'border-white bg-gray-800' : 'border-gray-800 bg-gray-900 hover:bg-gray-800'}`}>
            <span className={`block text-3xl font-bold ${cls}`}>{n}</span><span className="text-xs font-bold text-gray-400">{l}</span>
          </button>
        ))}
      </div>

      <Month cars={base} drag={drag} onDrop={(d) => { const c = natural.find(x => x.code === drag); setDrag(null); if (c) void schedule(c, d) }} onPick={(code) => setOpen(code)} onDrag={setDrag} openCar={natural.find(c => c.code === open) || null} onDay={(c, d) => void schedule(c, d)} />

      <div className="flex gap-3 flex-wrap items-center mb-4">
        <div className="flex rounded-xl overflow-hidden border border-gray-700">{(['priority', 'deadline', 'schedule'] as Order[]).map(o => <button key={o} onClick={() => setOrder(o)} className={seg(order === o)}>{o.toUpperCase()}</button>)}</div>
        <div className="flex rounded-xl overflow-hidden border border-gray-700">{(['ALL', 'US', 'BR'] as const).map(z => <button key={z} onClick={() => setZone(z)} className={seg(zone === z)}>{z}</button>)}</div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a car…" className={`${INPUT} !w-48`} />
        {nQuotes > 0 && <label className="text-sm text-gray-300 flex items-center gap-2"><input type="checkbox" checked={quotes} onChange={e => setQuotes(e.target.checked)} /> Still in quote ({nQuotes})</label>}
        {nOthers > 0 && <label className="text-sm text-gray-300 flex items-center gap-2"><input type="checkbox" checked={others} onChange={e => setOthers(e.target.checked)} /> Tuned by someone else ({nOthers})</label>}
      </div>

      <div className="space-y-2">
        {rows.length === 0 && <p className="text-lg text-gray-400 py-6">No car here — clear the filters to see the full list.</p>}
        {rows.map(c => (
          <div key={c.code} onDragOver={e => { if (drag && order === 'priority') e.preventDefault() }} onDrop={() => { const d = drag; setDrag(null); if (d && order === 'priority') void moveBefore(d, c.code) }}
            className={`rounded-2xl border ${open === c.code ? 'border-gray-500 bg-gray-900' : 'border-gray-800 bg-gray-900/70'} ${drag && drag !== c.code && order === 'priority' ? 'hover:border-t-white' : ''}`}>
            <Row c={c} pos={rank.get(c.code)!} alerts={alerts.get(c.code)!} open={open === c.code} onOpen={() => setOpen(open === c.code ? null : c.code)} onDrag={setDrag} movable={order === 'priority'} onStep={d => void step(c, d)} onPriority={p => void act({ action: 'priority', code: c.code, priority: p })} />
            {open === c.code && <Detail key={c.code} c={c} api={api} act={act} say={say} load={load} staff={!token} google={data.calendar.connected} />}
          </div>
        ))}
      </div>

      {data.loose.length > 0 && (
        <details className="mt-8 text-sm text-gray-300">
          <summary className="cursor-pointer font-bold">Maps saved in the last 30 days on {data.loose.length} car(s) with no open calibration duty</summary>
          <ul className="mt-3 space-y-1">{data.loose.map(l => <li key={l.code}><b>{l.code} — {l.name}</b> · {l.n} map(s) · last: {short(l.map)} · {stamp(l.at, l.code.startsWith('BR'))}</li>)}</ul>
        </details>
      )}
      {toast && <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-white text-black font-bold px-5 py-3 rounded-2xl shadow-xl max-w-[90vw]">{toast}</div>}
    </div>
  )
}

// ── O CALENDÁRIO ── 4 semanas; arrastar um carro para um dia agenda; com um carro aberto, tocar no dia também.
function Month({ cars, drag, onDrop, onPick, onDrag, openCar, onDay }: { cars: TCar[]; drag: string | null; onDrop: (d: string) => void; onPick: (c: string) => void; onDrag: (c: string | null) => void; openCar: TCar | null; onDay: (c: TCar, d: string) => void }) {
  const [page, setPage] = useState(0)
  const [over, setOver] = useState('')
  const t = today(), sunday = addDays(t, -new Date(t + 'T12:00:00Z').getUTCDay() + page * 28)
  const days = Array.from({ length: 28 }, (_, i) => addDays(sunday, i))
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-3 mb-4">
      <div className="flex items-center justify-between mb-2 gap-2">
        <p className="text-sm font-bold text-gray-300">{day(days[0])} – {day(days[27])} <span className="font-normal text-gray-500 ml-2">{openCar ? `Tap a day to schedule ${openCar.name}` : 'Drag a car onto a day, or open it and tap a day'}</span></p>
        <div className="flex gap-1">
          <button onClick={() => setPage(page - 1)} aria-label="Previous 4 weeks" className={`${BTN} bg-gray-800 hover:bg-gray-700`}>◀</button>
          {page !== 0 && <button onClick={() => setPage(0)} className={`${BTN} bg-gray-800 hover:bg-gray-700`}>TODAY</button>}
          <button onClick={() => setPage(page + 1)} aria-label="Next 4 weeks" className={`${BTN} bg-gray-800 hover:bg-gray-700`}>▶</button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map(d => <p key={d} className="text-[10px] font-bold text-gray-500 text-center">{d}</p>)}
        {days.map(d => {
          const on = cars.filter(c => c.from && c.from <= d && c.to! >= d), due = cars.filter(c => dueOf(c) === d)
          return (
            <div key={d} onDragOver={e => { if (drag) { e.preventDefault(); setOver(d) } }} onDragLeave={() => setOver('')} onDrop={() => { setOver(''); onDrop(d) }} onClick={() => { if (openCar && confirm(`Schedule ${openCar.name} starting ${day(d)}?`)) onDay(openCar, d) }}
              className={`min-h-16 rounded-lg p-1 border text-left overflow-hidden ${over === d ? 'border-white bg-gray-700' : d === t ? 'border-blue-500 bg-gray-950' : 'border-gray-800 bg-gray-950'} ${d < t ? 'opacity-50' : ''} ${openCar ? 'cursor-pointer hover:border-gray-500' : ''}`}>
              <span className="text-[11px] text-gray-400">{Number(d.slice(8))}</span>
              {on.map(c => <button key={c.code} draggable onDragStart={() => onDrag(c.code)} onDragEnd={() => onDrag(null)} onClick={e => { e.stopPropagation(); onPick(c.code) }} className={`block w-full truncate rounded px-1 text-left text-[11px] font-bold mb-0.5 ${PRIO_CLS[c.priority]}`}>{c.name}</button>)}
              {due.map(c => <button key={c.code} onClick={e => { e.stopPropagation(); onPick(c.code) }} className="block w-full truncate text-left text-[10px] font-bold text-red-400">⚑ {c.name}</button>)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const CHECKS: [keyof TCar['ready'], string][] = [['base', 'BoneStock build'], ['stock', 'BoneStock file'], ['build', 'New build'], ['sheet', 'Build sheet with PCM OS'], ['map', 'Current map']]

function Row({ c, pos, alerts, open, onOpen, onDrag, movable, onStep, onPriority }: { c: TCar; pos: number; alerts: { t: string; bad: boolean }[]; open: boolean; onOpen: () => void; onDrag: (c: string | null) => void; movable: boolean; onStep: (d: -1 | 1) => void; onPriority: (p: string) => void }) {
  const due = dueOf(c), act = c.builds.find(b => b.no === c.activeBuild), inst = c.files.find(f => f.path === c.installed)
  const pct = c.best && act?.targetWhp ? Math.min(100, Math.round(c.best / act.targetWhp * 100)) : null
  return (
    <div draggable onDragStart={() => onDrag(c.code)} onDragEnd={() => onDrag(null)} className="flex items-center gap-3 p-3 flex-wrap lg:flex-nowrap">
      <div className="flex items-center gap-1 shrink-0">
        {movable && <span className="flex flex-col"><button onClick={() => onStep(-1)} aria-label={`Move ${c.name} up`} className="text-gray-500 hover:text-white px-2 leading-tight">▲</button><button onClick={() => onStep(1)} aria-label={`Move ${c.name} down`} className="text-gray-500 hover:text-white px-2 leading-tight">▼</button></span>}
        <span className="text-2xl font-bold w-9 text-center tabular-nums">{pos}</span>
        <select value={c.priority} onChange={e => onPriority(e.target.value)} aria-label={`Priority of ${c.name}`} className={`rounded-lg px-2 py-1 text-xs font-bold ${PRIO_CLS[c.priority]}`}>{PRIOS.map(p => <option key={p} value={p} className="bg-gray-900 text-white">{p === 'STANDBY' ? 'STBY' : `P${p}`}</option>)}</select>
      </div>
      <button onClick={onOpen} aria-expanded={open} className="basis-full lg:basis-0 grow min-w-0 text-left grid grid-cols-2 lg:grid-cols-[2.2fr_1fr_1fr_1.1fr_1.2fr] gap-x-4 gap-y-2 items-center">
        <span className="col-span-2 lg:col-span-1 min-w-0">
          <span className="block text-lg font-bold truncate">{c.name} <span className="text-gray-400 font-normal text-sm">{c.code}</span>{c.quote && <span className="ml-2 text-xs text-fuchsia-300">QUOTE</span>}{!c.mine && <span className="ml-2 text-xs text-cyan-300">{c.owners.join(' + ')}</span>}</span>
          <span className="block text-sm text-gray-400 truncate">{act?.name || c.model || '—'}</span>
          {alerts.map(a => <span key={a.t} className={`inline-block mr-2 text-[11px] font-bold ${a.bad ? 'text-red-400' : 'text-amber-300'}`}>{a.t}</span>)}
        </span>
        <Cell label={c.deadline ? 'DEADLINE' : c.promised ? 'PROMISED TO CLIENT' : c.readyOn ? 'CAR READY — NO DEADLINE' : 'DEADLINE'}>{due ? <>{day(due)} <span className="text-gray-400 text-xs">{diff(due, today())}d</span></> : c.readyOn ? <span className="text-gray-300">{day(c.readyOn)}</span> : <span className="text-gray-500">not set</span>}</Cell>
        <Cell label="SCHEDULED">{c.from ? <>{day(c.from)}{c.to !== c.from && ` – ${day(c.to!)}`}{c.onCalendar && <span title="On Google Calendar"> 📅</span>}</> : <span className="text-gray-500">no</span>}</Cell>
        <Cell label="MAP IN THE CAR">{inst ? <span title={inst.name}>{inst.rev || <span className="text-sm truncate block">{short(inst.name)}</span>}</span> : <span className="text-gray-500">none yet</span>}</Cell>
        <span className="min-w-0">
          <span className="block text-sm font-bold">{c.best ? `${Math.round(c.best)}` : '—'}<span className="text-gray-400 font-normal"> / {act?.targetWhp ? Math.round(act.targetWhp) : '—'} whp</span></span>
          {pct != null && <span className="block h-1.5 rounded bg-gray-800 mt-1"><span className={`block h-1.5 rounded ${pct >= 100 ? 'bg-green-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} /></span>}
          <span className="flex gap-1 mt-1.5">{CHECKS.map(([k, l]) => <span key={k} title={`${l}: ${c.ready[k] ? 'ok' : 'missing'}`} className={`h-2 w-5 rounded-sm ${c.ready[k] ? 'bg-green-600' : 'bg-gray-700'}`} />)}</span>
        </span>
      </button>
    </div>
  )
}
const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => <span className="min-w-0"><span className="block text-[10px] font-bold text-gray-500">{label}</span><span className="block text-base font-bold truncate">{children}</span></span>

function Detail({ c, api, act, say, load, staff, google }: { c: TCar; api: Api; act: (b: Record<string, unknown>, done?: string) => Promise<boolean>; say: (t: string) => void; load: () => Promise<void>; staff: boolean; google: boolean }) {
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState(c.notes)
  const [bNo, setBNo] = useState<number | null>(c.activeBuild)
  const [pullOpen, setPullOpen] = useState(false)
  const [over, setOver] = useState(false)
  const br = c.code.startsWith('BR.')
  const viewNo = c.builds.some(b => b.no === bNo) ? bNo : c.activeBuild
  const build = c.builds.find(b => b.no === viewNo) || null
  const inst = c.files.find(f => f.path === c.installed)
  const maps = c.files.filter(f => f.ext === 'hpt' && !f.stock), logs = c.files.filter(f => f.ext === 'hpl')
  const stock = c.files.find(f => f.stock)
  const pulls = c.pulls.filter(p => p.base || p.build === viewNo)
  const perf = `${br ? 'https://www.gz28br.com/ca' : BASE_PATH}/rides/${c.rideId}/performance`
  const name = (p: string | null) => { const f = c.files.find(x => x.path === p); return f ? f.rev || short(f.name) : null }

  async function openFile(path: string) {
    const w = window.open('', '_blank')
    try { const j = await api({ action: 'fileLink', path }); if (w) w.location.href = j.url } catch (e) { w?.close(); say(e instanceof Error ? e.message : String(e)) }
  }
  async function upload(files: File[], isStock: boolean) {
    for (const f of files) {
      setBusy(`Uploading ${f.name}…`)
      try {
        const l = await api({ action: 'uploadLink', code: c.code, build: c.activeBuild, filename: f.name, stock: isStock, savedAt: f.lastModified })
        // a hora em que o mapa foi salvo viaja junto (client_modified): é ela que diz que mapa estava no carro em cada puxada
        const r = await fetch(l.url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
        if (!r.ok) throw new Error(`Dropbox refused ${f.name} (${r.status})`)
        await api({ action: 'uploaded', code: c.code, stock: isStock })
        say(`${f.name} is in the car's folder`)
      } catch (e) { say(e instanceof Error ? e.message : String(e)) }
    }
    setBusy('')
    await load()
  }
  const set = (patch: Record<string, unknown>, done?: string) => act({ action: 'set', code: c.code, patch }, done)
  const gUrl = c.from ? `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: `🏁 ${c.name} (${c.code}) — calibration`, dates: `${c.from.replace(/-/g, '')}/${addDays(c.to!, 1).replace(/-/g, '')}`, details: [c.model, build?.name, c.deadline ? `Deadline: ${c.deadline}` : ''].filter(Boolean).join('\n') })}` : ''

  return (
    <div className="border-t border-gray-800 p-4 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* O MAPA NO CARRO */}
        <section>
          <H>MAP IN THE CAR NOW</H>
          {inst ? <>
            <p className="text-3xl font-bold">{inst.rev || short(inst.name)}</p>
            <p className="text-sm text-gray-300 break-words">{inst.name}</p>
            <p className="text-xs text-gray-400 mb-3">saved {stamp(inst.at, br)} · {c.installedBy === 'chosen' ? 'chosen by hand' : 'newest map in the folder'}</p>
            <button onClick={() => void openFile(inst.path)} className={`${BTN} bg-gray-700 hover:bg-gray-600 mr-2`}>DOWNLOAD</button>
          </> : <p className="text-gray-400 mb-3">No map yet. Save the base map in the car’s HB Tuning folder and it shows up here by itself within 5 minutes.</p>}
          {maps.length > 0 && <label className="block mt-3 text-xs text-gray-400">Another map is in the car?
            <select value={c.installed || ''} onChange={e => void set({ installed_path: e.target.value }, 'Current map changed')} className={`${INPUT} mt-1`}>{maps.map(m => <option key={m.path} value={m.path}>{m.rev ? `${m.rev} — ` : ''}{short(m.name)} · {stamp(m.at, br)}</option>)}</select></label>}
          <label onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void upload([...e.dataTransfer.files], false) }}
            className={`block mt-3 rounded-xl border-2 border-dashed px-3 py-4 text-center text-sm cursor-pointer ${over ? 'border-white bg-gray-800' : 'border-gray-700 text-gray-400 hover:border-gray-500'}`}>
            {busy || 'Drop a map (.hpt) or log (.hpl) here, or tap to pick it'}
            <input type="file" accept=".hpt,.hpl" multiple hidden disabled={!!busy} onChange={e => { void upload([...(e.target.files || [])], false); e.target.value = '' }} />
          </label>
        </section>

        {/* QUANDO */}
        <section>
          <H>WHEN</H>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-gray-400 col-span-2">Calibration deadline<input type="date" value={c.deadline || ''} onChange={e => void set({ deadline: e.target.value })} className={`${INPUT} mt-1`} /></label>
            <label className="text-xs text-gray-400">First day<input type="date" value={c.from || ''} onChange={e => void set({ scheduled_from: e.target.value, scheduled_to: e.target.value ? addDays(e.target.value, c.from && c.to ? diff(c.to, c.from) : daysNeeded(c) - 1) : '' })} className={`${INPUT} mt-1`} /></label>
            <label className="text-xs text-gray-400">Last day<input type="date" value={c.to || ''} min={c.from || undefined} disabled={!c.from} onChange={e => void set({ scheduled_from: c.from, scheduled_to: e.target.value })} className={`${INPUT} mt-1 disabled:opacity-40`} /></label>
          </div>
          <p className="text-sm text-gray-300 mt-3">
            {c.promised && <>Promised to the client: <b>{day(c.promised)}</b><br /></>}
            {c.readyOn && <>Car ready for tuning: <b>{day(c.readyOn)}</b><br /></>}
            Planned work: <b>{c.hours ? `${c.hours} h (${daysNeeded(c)} day${daysNeeded(c) > 1 ? 's' : ''})` : 'no estimate'}</b>
          </p>
          {c.from && <div className="flex gap-2 mt-3 flex-wrap items-center">
            {c.onCalendar ? <span className="text-sm text-green-400 font-bold">📅 On Google Calendar</span> : !google && <a href={gUrl} target="_blank" rel="noreferrer" className={`${BTN} bg-blue-700 hover:bg-blue-600`}>ADD TO GOOGLE CALENDAR</a>}
            <button onClick={() => void set({ scheduled_from: '' }, 'Taken off the schedule')} className={`${BTN} bg-gray-700 hover:bg-gray-600`}>UNSCHEDULE</button>
          </div>}
          <H className="mt-5">DUTIES</H>
          {c.duties.map(d => (
            <div key={d.id} className="flex items-start justify-between gap-2 mb-2">
              <p className="text-sm text-gray-200">{d.text} <span className="text-gray-500">{d.invoice}{d.owner ? ` · ${d.owner}` : ''}</span></p>
              <button onClick={() => { if (confirm(`Mark as done?\n\n${d.text}\n\nWhen the last calibration duty is done, ${c.name} leaves this list.`)) void act({ action: 'duty', id: d.id, app: d.app }, 'Done') }} className={`${BTN} bg-green-800 hover:bg-green-700 shrink-0`}>DONE</button>
            </div>
          ))}
        </section>

        {/* O QUE FALTA */}
        <section>
          <H>CHECKLIST</H>
          <ul className="space-y-2 text-sm">
            <Check ok={c.ready.base} label="BoneStock build">{!c.ready.base && <button onClick={() => void act({ action: 'baseline', code: c.code }, 'BoneStock build created')} className={`${BTN} bg-green-800 hover:bg-green-700`}>CREATE</button>}</Check>
            <Check ok={c.ready.stock} label="BoneStock file" sub={stock?.name}>
              {stock ? <button onClick={() => void openFile(stock.path)} className={`${BTN} bg-gray-700 hover:bg-gray-600`}>DOWNLOAD</button>
                : <label className={`${BTN} bg-green-800 hover:bg-green-700 cursor-pointer`}>UPLOAD<input type="file" accept=".hpt" hidden onChange={e => { void upload([...(e.target.files || [])], true); e.target.value = '' }} /></label>}
            </Check>
            <Check ok={c.ready.build} label="New build" sub={c.builds.find(b => b.no === c.activeBuild)?.name}>{!c.ready.build && <button onClick={() => { const n = prompt('Pack name (e.g. Z1250sc GoldenEye Pack):'); if (n?.trim()) void act({ action: 'build', code: c.code, name: n }, 'Build created') }} className={`${BTN} bg-green-800 hover:bg-green-700`}>CREATE</button>}</Check>
            <Check ok={c.ready.sheet} label="Build sheet" sub={c.ready.sheet ? `PCM OS ${c.builds.find(b => b.no === c.activeBuild)?.sheet?.pcm_os}` : c.builds.find(b => b.no === c.activeBuild)?.sheet ? 'PCM OS is empty' : 'not filled'} />
            <Check ok={c.ready.map} label="Current map" sub={inst?.rev || undefined} />
          </ul>
          <H className="mt-5">TUNER NOTES</H>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => { if (notes !== c.notes) void set({ notes }, 'Notes saved') }} rows={4} placeholder="Saved when you leave the box" className={INPUT} />
        </section>
      </div>

      {c.builds.length > 0 && (
        <div className="flex gap-2 flex-wrap items-center">
          {c.builds.map(b => <button key={b.no} onClick={() => setBNo(b.no)} className={`${BTN} ${viewNo === b.no ? 'bg-white text-black' : b.base ? 'bg-purple-950 text-purple-300' : 'bg-gray-800 text-gray-200'}`}>{b.base ? b.label : `${b.label} ${b.name}`}</button>)}
          {build && !build.base && build.no !== c.activeBuild && <button onClick={() => void set({ active_build_no: build.no }, `${build.label} is the build being tuned`)} className={`${BTN} bg-green-800 hover:bg-green-700`}>TUNE THIS ONE</button>}
          {staff && <a href={build ? `${perf}/${build.no}` : perf} target="_blank" rel="noreferrer" className="text-sm text-blue-400 underline ml-2">Open the full performance page</a>}
        </div>
      )}

      {/* PUXADAS */}
      <section>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
          <H className="!mb-0">DYNO PULLS {build?.targetWhp && <span className="text-fuchsia-300">🎯 {Math.round(build.targetWhp)} whp / {build.target} bhp</span>}</H>
          {build && !build.base && <button onClick={() => setPullOpen(!pullOpen)} className={`${BTN} bg-green-700 hover:bg-green-600`}>{pullOpen ? 'CANCEL' : '+ ADD PULL'}</button>}
        </div>
        {pullOpen && build && <AddPull c={c} build={build.no} needLoss={build.loss == null} api={api} say={say} onSaved={async () => { setPullOpen(false); say('Pull saved — map and log are linked by themselves'); await load() }} />}
        {pulls.length === 0 ? <p className="text-sm text-gray-400">No pull on this build yet.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500">{['DATE', 'WHP', 'BHP', 'WTQ', 'MAP', 'LOG', 'CHART', 'DYNO'].map(h => <th key={h} className="py-2 pr-4">{h}</th>)}</tr></thead>
            <tbody>{pulls.map(p => <PullRow key={p.id} p={p} best={p.whp != null && p.whp === c.best} c={c} maps={maps} logs={logs} name={name} onOpen={openFile} onLink={patch => void act({ action: 'linkPull', code: c.code, id: p.id, ...patch }, 'Linked')} />)}</tbody>
          </table></div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section>
          <H>MAPS AND LOGS IN THE FOLDER</H>
          <Files car={c.name} files={c.files.filter(f => (f.stock ? c.builds.find(b => b.no === viewNo)?.base : f.build === viewNo) || !build)} br={br} installed={c.installed} pulls={c.pulls} onOpen={openFile} />
        </section>
        <section>
          <H>BUILD SHEET {build && <span className="text-gray-400 font-normal">{build.name}</span>}</H>
          {build ? <Sheet key={`${build.no}`} values={build.sheet} onSave={(key, value) => act({ action: 'sheet', code: c.code, build: build.no, key, value }, 'Saved')} /> : <p className="text-sm text-gray-400">Create the new build to fill its sheet.</p>}
        </section>
      </div>
    </div>
  )
}

const H = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => <h3 className={`text-sm font-bold text-gray-400 mb-2 ${className}`}>{children}</h3>
const Check = ({ ok, label, sub, children }: { ok: boolean; label: string; sub?: string | null; children?: React.ReactNode }) => (
  <li className="flex items-center justify-between gap-2"><span className="min-w-0"><span className={`font-bold ${ok ? 'text-green-400' : 'text-amber-300'}`}>{ok ? '✓' : '○'} {label}</span>{sub && <span className="block text-xs text-gray-400 truncate" title={sub}>{sub}</span>}</span><span className="shrink-0">{children}</span></li>
)

const HOW: Record<string, string> = { fixed: 'confirmed', 'log name': 'the log name says so', time: 'by the time of the pull', guess: 'best guess by date — tap to correct' }
function PullRow({ p, best, c, maps, logs, name, onOpen, onLink }: { p: TPull; best: boolean; c: TCar; maps: TFile[]; logs: TFile[]; name: (p: string | null) => string | null; onOpen: (p: string) => void; onLink: (patch: Record<string, unknown>) => void }) {
  const [edit, setEdit] = useState<'tune' | 'log' | null>(null)
  const br = c.code.startsWith('BR.')
  const cell = (kind: 'tune' | 'log', list: TFile[]) => {
    const cur = kind === 'tune' ? p.tune : p.log
    if (p.base) return kind === 'tune' && cur ? <button onClick={() => onOpen(cur)} className="text-purple-300 underline">BoneStock</button> : '—'
    if (edit === kind) return <select autoFocus value={cur || ''} onBlur={() => setEdit(null)} onChange={e => { setEdit(null); onLink({ [kind]: e.target.value }) }} className={`${INPUT} min-w-56`}><option value="">— automatic —</option>{list.map(f => <option key={f.path} value={f.path}>{f.rev ? `${f.rev} — ` : ''}{short(f.name)} · {stamp(f.at, br)}</option>)}</select>
    return <span className="flex items-center gap-2">
      {cur ? <button onClick={() => onOpen(cur)} title={`${cur.split('/').pop()} — ${HOW[p.how || 'guess']}`} className={`font-bold underline max-w-56 truncate ${p.how === 'guess' ? 'text-amber-300' : 'text-blue-300'}`}>{p.how === 'guess' && kind === 'tune' ? '≈ ' : ''}{kind === 'tune' ? name(cur) : short(cur.split('/').pop()!)}</button> : <span className="text-gray-500">missing</span>}
      <button onClick={() => setEdit(kind)} aria-label={`Change the ${kind === 'tune' ? 'map' : 'log'} of this pull`} className="text-gray-500 hover:text-white">✎</button>
    </span>
  }
  return (
    <tr className={`border-t border-gray-800 ${p.base ? 'text-purple-200' : ''}`}>
      <td className="py-2 pr-4 whitespace-nowrap">{p.date ? day(p.date) : p.base ? p.pack : '—'}{p.time && <span className="text-gray-400"> {p.time}</span>}</td>
      <td className="py-2 pr-4 font-bold whitespace-nowrap">{p.whp?.toFixed(1) ?? '—'}{best && ' 🏆'}</td>
      <td className="py-2 pr-4">{p.bhp?.toFixed(0) ?? '—'}</td><td className="py-2 pr-4">{p.wtq?.toFixed(0) ?? '—'}</td>
      <td className="py-2 pr-4">{cell('tune', maps)}</td><td className="py-2 pr-4">{cell('log', logs)}</td>
      <td className="py-2 pr-4 whitespace-nowrap">{p.chart ? <a href={p.chart} target="_blank" rel="noreferrer" className="text-blue-300 underline">VIEW</a> : '—'}{p.chartFiled && <span title="Also saved in the working folder, next to the map"> 📁</span>}</td>
      <td className="py-2 pr-4 text-gray-400 whitespace-nowrap">{p.dyno || '—'}</td>
    </tr>
  )
}

function Files({ car, files, br, installed, pulls, onOpen }: { car: string; files: TFile[]; br: boolean; installed: string | null; pulls: TPull[]; onOpen: (p: string) => void }) {
  const [all, setAll] = useState(false)
  // «MOPAR 2024 RAM … US.037 - HellMonster HBT19» → «HBT19»: o que distingue um arquivo do outro é o fim do nome
  const tail = (n: string) => { const i = n.toLowerCase().lastIndexOf(car.toLowerCase()), t = i >= 0 ? n.slice(i + car.length).trim() : ''; return t.length > 1 ? t : n }
  if (!files.length) return <p className="text-sm text-gray-400">Nothing in the folder yet.</p>
  return <>
    <ul className="space-y-1.5 text-sm">{(all ? files : files.slice(0, 12)).map(f => {
      const top = f.ext === 'hpt' ? Math.max(0, ...pulls.filter(p => !p.base && p.tune === f.path).map(p => p.whp || 0)) : 0
      return <li key={f.path} className={`flex items-baseline gap-2 ${f.dead ? 'opacity-50' : ''}`}>
        <span className={`text-[10px] font-bold w-9 shrink-0 ${f.ext === 'hpt' ? 'text-green-400' : 'text-gray-500'}`}>{f.ext === 'hpt' ? 'MAP' : 'LOG'}</span>
        <button onClick={() => onOpen(f.path)} title={f.display} className="text-left truncate hover:underline flex-1 min-w-0">{tail(short(f.name))}</button>
        {f.path === installed && <span className="text-xs font-bold text-green-400 shrink-0">IN THE CAR</span>}
        {top > 0 && <span className="text-xs font-bold shrink-0">{Math.round(top)} whp</span>}
        <span className="text-xs text-gray-500 shrink-0">{stamp(f.at, br)}</span>
      </li>
    })}</ul>
    {files.length > 12 && <button onClick={() => setAll(!all)} className="text-sm text-blue-400 underline mt-2">{all ? 'Show the latest 12' : `Show all ${files.length}`}</button>}
  </>
}

function Sheet({ values, onSave }: { values: Record<string, string | null> | null; onSave: (k: string, v: string) => Promise<boolean> }) {
  const [edit, setEdit] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const cancel = useRef(false)
  const done = async (k: string) => { setEdit(null); if (!cancel.current && draft.trim() !== (values?.[k] || '')) await onSave(k, draft); cancel.current = false }
  return <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-sm">{SHEET_KEYS.map(({ key, label }) => {
    const v = values?.[key] || '', mod = v && !/^(stock|no)$/i.test(v)
    return <div key={key} className={`flex gap-2 py-1 border-b border-gray-800 ${key === 'notes' ? 'sm:col-span-2' : ''}`}>
      <dt className="text-gray-500 w-32 shrink-0">{label}</dt>
      <dd className="flex-1 min-w-0">{edit === key
        ? <input autoFocus value={draft} onChange={e => setDraft(e.target.value)} onBlur={() => void done(key)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { cancel.current = true; e.currentTarget.blur() } }} className={INPUT} />
        : <button onClick={() => { setDraft(v); setEdit(key) }} className={`text-left w-full break-words hover:underline ${mod ? 'font-bold text-white' : v ? 'text-gray-400' : key === 'pcm_os' ? 'text-amber-300' : 'text-gray-600'}`}>{v || (key === 'pcm_os' ? 'fill in' : '—')}</button>}</dd>
    </div>
  })}</dl>
}

function AddPull({ c, build, needLoss, api, say, onSaved }: { c: TCar; build: number; needLoss: boolean; api: Api; say: (t: string) => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({ dyno: c.code.startsWith('BR.') ? 'GZ28BR ServiTec' : 'GZ28US DynoJet', whp: '', wtq: '', cf: '', date: '', time: '', loss: '' })
  const [file, setFile] = useState<{ base64: string; mediaType: string; ext: string; name: string } | null>(null)
  const [busy, setBusy] = useState('')
  const servi = !/dynojet/i.test(f.dyno)
  async function pick(x: File) {
    setBusy('Reading the sheet…')
    try {
      const img = x.type.startsWith('image/')
      if (!img && x.type !== 'application/pdf') throw new Error('Use the PDF or a photo of the dyno sheet')
      let blob: Blob = x
      // foto de celular passa do teto do servidor: encolhe antes de subir
      if (img && x.size > 2.5e6) { const bmp = await createImageBitmap(x), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'); cv.width = bmp.width * k; cv.height = bmp.height * k; cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height); blob = await new Promise<Blob>(r => cv.toBlob(b => r(b!), 'image/jpeg', 0.88)) }
      if (blob.size > 3.2e6) throw new Error('This file is over 3 MB — print the sheet to PDF again, or send a photo')
      const base64 = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob) })
      const it = { base64, mediaType: blob.type || x.type, ext: blob === x ? (x.name.split('.').pop() || 'pdf') : 'jpg', name: x.name }
      setFile(it)
      const { scan } = await api({ action: 'scan', code: c.code, dyno: f.dyno, base64, mediaType: it.mediaType })
      setF(o => ({ ...o, whp: scan.whp, wtq: scan.wtq, cf: scan.cf, date: scan.date, time: scan.time }))
      if (scan.runs > 1) say(`${scan.runs} runs on this sheet — the last one was read`)
    } catch (e) { say(e instanceof Error ? e.message : String(e)) }
    setBusy('')
  }
  async function save() {
    setBusy('Saving…')
    try { await api({ action: 'savePull', code: c.code, build, ...f, ...(file ? { base64: file.base64, mediaType: file.mediaType, ext: file.ext } : {}) }); await onSaved() } catch (e) { say(e instanceof Error ? e.message : String(e)); setBusy('') }
  }
  const inp = (k: keyof typeof f, label: string, type = 'text') => <label className="text-xs text-gray-400">{label}<input type={type} inputMode={type === 'text' ? 'decimal' : undefined} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} className={`${INPUT} mt-1`} /></label>
  return (
    <div className="bg-gray-950 border border-gray-700 rounded-2xl p-4 mb-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
        <label className="text-xs text-gray-400">Dyno<select value={f.dyno} onChange={e => setF({ ...f, dyno: e.target.value })} className={`${INPUT} mt-1`}>{DYNOS.map(d => <option key={d}>{d}</option>)}</select></label>
        <label className={`${BTN} bg-blue-700 hover:bg-blue-600 text-center cursor-pointer md:col-span-3`}>{busy || (file ? `✓ ${file.name} — tap to change` : 'PICK THE DYNO SHEET (PDF OR PHOTO) — IT IS READ BY ITSELF')}<input type="file" accept="application/pdf,image/*" hidden disabled={!!busy} onChange={e => { const x = e.target.files?.[0]; if (x) void pick(x); e.target.value = '' }} /></label>
        {inp('whp', servi ? 'WHP on the screen (no correction)' : 'WHP (corrected, as printed)')}{inp('wtq', servi ? 'Wheel torque, kgf·m' : 'Wheel torque, lb·ft')}{inp('cf', servi ? 'Correction factor (SAE)' : 'Correction factor (STD)')}{needLoss && inp('loss', 'Crank-to-wheel loss %')}
        {inp('date', 'Date', 'date')}{inp('time', 'Time of the pull', 'time')}
        <button onClick={() => void save()} disabled={!!busy || !f.whp || !f.date} className={`${BTN} bg-green-700 hover:bg-green-600`}>SAVE PULL</button>
      </div>
    </div>
  )
}
