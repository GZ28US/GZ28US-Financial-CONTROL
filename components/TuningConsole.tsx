'use client'

// TUNING CONSOLE (15/12/2026, Márcio: «um Tuning Console pro Heraldo, onde ele tenha todas as infos possíveis, possa manejar, agendar»).
// A mesma tela serve o app (1ª aba de /performance, logado) e o link pessoal do Heraldo (/tuning/self/<token>). Tudo entra e sai por /api/tuning.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import TuningStatusField, { TuningTimeline, TimeBar } from '@/components/TuningStatusField'
import { clockVerdict, currentClock, statusLabel, statusOf, type TEntry } from '@/lib/tuningStatus'
import { SHEET_KEYS, clocksOf, dueOf, naturalOrder, type TBoard, type TCar, type TNote, type TFile, type TPull } from '@/lib/tuning'

type Api = (body: Record<string, unknown>) => Promise<any> // eslint-disable-line @typescript-eslint/no-explicit-any
type Order = 'priority' | 'deadline'
type Focus = 'all' | 'risk' | 'done'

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
  // «FINAL MAP IS NOT IN THE FOLDER» saiu da linha do carro (Márcio, 17/12/2026: «remove it»); o aviso fica só no detalhe.
  if (c.done) return out
  const k = clocksOf(c)
  for (const ck of [k.shop, k.heraldo]) if (!ck.real && ck.state === 'late' && !ck.forecast) out.push({ t: `${ck.key === 'shop' ? 'SHOP RELEASE' : 'HERALDO'} ${ck.off}d LATE`, bad: true })
  if (k.client.state === 'late' && !k.client.real) out.push({ t: `CLIENT: ${clockVerdict(k.client).text}`, bad: true })
  if (c.promised && c.promised >= t && diff(c.promised, t) < daysNeeded(c)) out.push({ t: `NEEDS ${daysNeeded(c)}d, HAS ${diff(c.promised, t)}d`, bad: true })
  if (statusOf(c.log)?.s === 'BACK_FROM_REPAIR') out.push({ t: 'BACK FROM REPAIR — GOES FIRST', bad: true })
  if (due) { const n = cars.slice(0, cars.indexOf(c)).filter(o => { const d = dueOf(o); return d && d > due }).length; if (n) out.push({ t: `DUE BEFORE ${n} CAR${n > 1 ? 'S' : ''} AHEAD OF IT`, bad: false }) }
  return out
}

export default function TuningConsole({ token }: { token?: string }) {
  const [data, setData] = useState<TBoard | null>(null)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [order, setOrder] = useState<Order>('priority')
  const [focus, setFocus] = useState<Focus>('all')
  const [q, setQ] = useState('')
  const [quotes, setQuotes] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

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
  // volta para a aba (depois do VCM Editor…) = lista fresca
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') void load() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [load])
  const say = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(''), 5000) }, [])

  const api: Api = useCallback(async (body) => {
    const r = await fetch(`${BASE_PATH}/api/tuning`, { method: 'POST', headers: await headers(), body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({ ok: false, error: `Server answered ${r.status}` }))
    if (!j.ok) throw new Error(j.error || 'Not saved')
    return j
  }, [headers])
  const act = useCallback(async (body: Record<string, unknown>, done?: string) => {
    try { await api(body); if (done) say(done); await load(); return true } catch (e) { say(e instanceof Error ? e.message : String(e)); return false }
  }, [api, load, say])

  const natural = useMemo(() => [...(data?.cars || [])].sort(naturalOrder), [data])
  const base = useMemo(() => natural.filter(c => !c.done && (quotes || !c.quote)), [natural, quotes])
  // concluídos: o mais recente primeiro
  const finished = useMemo(() => natural.filter(c => c.done).sort((a, b) => statusOf(b.log)!.at.localeCompare(statusOf(a.log)!.at)), [natural])
  const alerts = useMemo(() => new Map([...base, ...finished].map(c => [c.code, alertsOf(c, base)])), [base, finished])
  const rank = useMemo(() => new Map(base.map((c, i) => [c.code, i + 1])), [base])
  const found = useCallback((c: TCar) => { const t = q.trim().toLowerCase(); return !t || `${c.code} ${c.name} ${c.model}`.toLowerCase().includes(t) }, [q])
  const doneRows = useMemo(() => focus === 'risk' ? [] : finished.filter(found), [finished, found, focus])
  const rows = useMemo(() => {
    if (focus === 'done') return []
    const l = base.filter(c => found(c) && (focus === 'all' || alerts.get(c.code)!.some(a => a.bad)))
    const key = (c: TCar) => dueOf(c) || '9999'
    return order === 'priority' ? l : [...l].sort((a, b) => key(a).localeCompare(key(b)) || naturalOrder(a, b))
  }, [base, found, focus, order, alerts])

  async function copyLink() {
    try { const j = await api({ action: 'link' }); await navigator.clipboard.writeText(`${location.origin}${BASE_PATH}${j.path}`); say("Heraldo's personal link copied — whoever has it opens this console, and nothing else of the app.") } catch (e) { say(e instanceof Error ? e.message : String(e)) }
  }

  if (err && !data) return <p className="text-xl text-red-300 p-4">{err}</p>
  if (!data) return <p className="text-xl text-gray-400 p-4">Loading the cars…</p>
  const kpi: [Focus, string, number, string][] = [
    ['all', 'TO DO', base.length, 'text-white'], ['risk', 'LATE OR AT RISK', base.filter(c => alerts.get(c.code)!.some(a => a.bad)).length, 'text-red-400'],
    ['done', 'DONE', finished.length, 'text-green-400'],
  ]
  const nQuotes = natural.filter(c => c.quote).length
  const seg = (on: boolean) => `px-3 py-2 text-sm font-bold ${on ? 'bg-white text-black' : 'bg-gray-900 text-gray-300 hover:bg-gray-700'}`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        {token ? <h1 className="text-4xl font-bold">TUNING CONSOLE</h1> : <span />}
        <div className="flex gap-2 flex-wrap items-center">
          {!token && <button onClick={copyLink} className={`${BTN} bg-gray-800 hover:bg-gray-700 border border-gray-700`}>🔗 COPY HERALDO’S LINK</button>}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-4">
        {kpi.map(([k, l, n, cls]) => (
          <button key={k} onClick={() => setFocus(focus === k ? 'all' : k)} className={`text-left rounded-2xl px-4 py-3 border ${focus === k ? 'border-white bg-gray-800' : 'border-gray-800 bg-gray-900 hover:bg-gray-800'}`}>
            <span className={`block text-3xl font-bold ${cls}`}>{n}</span><span className="text-xs font-bold text-gray-400">{l}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-3 flex-wrap items-center mb-4">
        <div className="flex rounded-xl overflow-hidden border border-gray-700">{(['priority', 'deadline'] as Order[]).map(o => <button key={o} onClick={() => setOrder(o)} className={seg(order === o)}>{o.toUpperCase()}</button>)}</div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a car…" className={`${INPUT} !w-48`} />
        {nQuotes > 0 && <label className="text-sm text-gray-300 flex items-center gap-2"><input type="checkbox" checked={quotes} onChange={e => setQuotes(e.target.checked)} /> Still in quote ({nQuotes})</label>}
      </div>

      <div className="space-y-2">
        {rows.length === 0 && focus !== 'done' && <p className="text-lg text-gray-400 py-6">No car here — clear the filters to see the full list.</p>}
        {rows.map(c => (
          <div key={c.code} className={`rounded-2xl border ${open === c.code ? 'border-gray-500 bg-gray-900' : 'border-gray-800 bg-gray-900/70'}`}>
            <Row c={c} pos={rank.get(c.code)!} alerts={alerts.get(c.code)!} open={open === c.code} onOpen={() => setOpen(open === c.code ? null : c.code)} onPriority={p => void act({ action: 'priority', code: c.code, priority: p })} onRename={(no, name) => void act({ action: 'renameBuild', code: c.code, build: no, name }, 'Build renamed')} />
            {open === c.code && <Detail key={c.code} c={c} api={api} act={act} say={say} load={load} staff={!token} />}
          </div>
        ))}
        {doneRows.length > 0 && <h2 className="text-xl font-bold pt-6">DONE <span className="text-gray-400 text-sm font-normal">delivered calibrations, newest first</span></h2>}
        {doneRows.map(c => (
          <div key={c.code} className={`rounded-2xl border ${open === c.code ? 'border-gray-500 bg-gray-900' : 'border-gray-800 bg-gray-900/70'}`}>
            <Row c={c} pos={null} alerts={alerts.get(c.code)!} open={open === c.code} onOpen={() => setOpen(open === c.code ? null : c.code)} onPriority={() => {}} onRename={(no, name) => void act({ action: 'renameBuild', code: c.code, build: no, name }, 'Build renamed')} />
            {open === c.code && <Detail key={c.code} c={c} api={api} act={act} say={say} load={load} staff={!token} />}
          </div>
        ))}
      </div>

      {toast && <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-white text-black font-bold px-5 py-3 rounded-2xl shadow-xl max-w-[90vw]">{toast}</div>}
    </div>
  )
}

const CHECKS: [keyof TCar['ready'], string][] = [['base', 'BoneStock build'], ['stock', 'BoneStock file'], ['build', 'New build'], ['sheet', 'Build sheet with PCM OS'], ['map', 'Current map']]

// «DODGE CHALLENGER» → «Dodge Challenger»; sigla curta ou com número/barra (R/T, SRT, 6.4) fica como está.
const niceModel = (m: string) => m.split(' ').map(w => /^[A-Z]{4,}$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w).join(' ')

function Row({ c, pos, alerts, open, onOpen, onPriority, onRename }: { c: TCar; pos: number | null; alerts: { t: string; bad: boolean }[]; open: boolean; onOpen: () => void; onPriority: (p: string) => void; onRename: (no: number, name: string) => void }) {
  const [editing, setEditing] = useState(false)
  // o relógio que está correndo (oficina até liberar, Heraldo até entregar; entregue = o do cliente)
  const k = clocksOf(c), now = statusOf(c.log), next = currentClock(k), verdict = clockVerdict(next)
  const act = c.builds.find(b => b.no === c.activeBuild)
  // META × ALCANÇADO (Márcio, 17/12/2026: «TARGET: XXXwhp/XXXbhp REACHED: XXXwhp/XXXbhp, target met + XX%»). O bhp alcançado sai da
  // mesma perda roda→motor que fez a meta em whp, então os dois lados da conta usam a mesma régua.
  const tWhp = act?.targetWhp ?? null, tBhp = act?.target ?? null, keep = act?.loss != null ? 1 - act.loss / 100 : null
  const rBhp = c.last && keep ? c.last / keep : null
  const gap = c.last && tWhp ? c.last - tWhp : null, gapPct = gap != null && tWhp ? gap / tWhp * 100 : null
  const nReady = CHECKS.filter(([k]) => c.ready[k]).length
  return (
    <div className="flex items-center gap-3 p-3 flex-wrap lg:flex-nowrap">
      <div className="flex items-center gap-1 shrink-0">
        <span className="text-2xl font-bold w-9 text-center tabular-nums">{pos ?? '✓'}</span>
        {pos != null && <select value={c.priority} onChange={e => onPriority(e.target.value)} aria-label={`Priority of ${c.name}`} className={`rounded-lg px-2 py-1 text-xs font-bold ${PRIO_CLS[c.priority]}`}>{PRIOS.map(p => <option key={p} value={p} className="bg-gray-900 text-white">{p === 'STANDBY' ? 'STBY' : `P${p}`}</option>)}</select>}
      </div>
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }} aria-expanded={open} className="cursor-pointer basis-full lg:basis-0 grow min-w-0 text-left grid grid-cols-2 lg:grid-cols-[17.75rem_8rem_18rem_1fr] lg:gap-x-10 gap-x-4 gap-y-2 items-center">
        <span className="col-span-2 lg:col-span-1 min-w-0">
          {/* O CARRO EM CIMA DO APELIDO (Márcio, 17/12/2026: «above it, write Dodge Challenger...»). Ano + marca + modelo + versão do ride. */}
          {c.model && <span className="block text-xs text-gray-400 truncate">{niceModel(c.model)}</span>}
          <span className="block text-lg font-bold truncate">{c.name} <span className="text-gray-400 font-normal text-sm">{c.code}</span>{c.quote && <span className="ml-2 text-xs text-fuchsia-300">QUOTE</span>}</span>
          {/* O NOME DO BUILD SE EDITA AQUI (Márcio, 17/12/2026: «se eu clicar aqui, tenho que poder editar o nome do build»). Enter salva, Esc desiste. */}
          {editing && act ? <input autoFocus defaultValue={act.name} onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setEditing(false); if (e.key === 'Enter') { const v = e.currentTarget.value.trim(); setEditing(false); if (v && v !== act.name) onRename(act.no, v) } }} onBlur={e => { const v = e.currentTarget.value.trim(); setEditing(false); if (v && v !== act.name) onRename(act.no, v) }} className="block w-full rounded bg-gray-900 border border-gray-600 px-1 text-sm text-white" />
            : <span onClick={e => { if (act && !act.base) { e.stopPropagation(); setEditing(true) } }} title={act && !act.base ? 'Click to rename the build' : undefined} className={`block text-sm text-gray-400 truncate ${act && !act.base ? 'hover:text-white hover:underline decoration-dotted' : ''}`}>{act?.name || c.model || '—'}</span>}
          {alerts.map(a => <span key={a.t} className={`inline-block mr-2 text-[11px] font-bold ${a.bad ? 'text-red-400' : 'text-amber-300'}`}>{a.t}</span>)}
        </span>
        {/* STATUS e PRAZO num quadro só, na ordem que ele ditou (Márcio, 17/12/2026): «DEADLINE Nov 26 / Done since Dec 2 / 6 days LATE» */}
        <span className="min-w-0 text-sm">
          <span className="block"><span className="text-[10px] font-bold text-gray-500">{c.done ? 'DEADLINE' : next.key === 'shop' ? 'SHOP RELEASE DEADLINE' : 'HERALDO DEADLINE'} </span><span className="font-bold">{next.plan ? day(next.plan) : <span className="text-gray-400">not set</span>}</span></span>
          <span className="block"><span className="font-bold text-base">{statusLabel(now?.s)}</span>{now && <span className="text-gray-400"> since {day(now.at)}</span>}</span>
          <span className={`block font-bold ${verdict.cls}`}>{verdict.text}</span>
          {!c.done && k.client.plan && k.client.state === 'late' && <span className="block text-xs font-bold text-red-400">CLIENT: {clockVerdict(k.client).text}</span>}
        </span>
        {/* LAST MAP IN THE FOLDER saiu da linha do carro (Márcio, 17/12/2026: «remove it»); o mapa continua no detalhe. */}
        <span className="min-w-0 text-xs tabular-nums">
          <span className="grid grid-cols-[auto_1fr] gap-x-2 items-baseline">
            <span className="text-[10px] font-bold text-gray-500">TARGET</span>
            <span className="font-bold text-gray-300">{tWhp ? `${Math.round(tWhp)} whp` : '—'} / {tBhp ? `${Math.round(tBhp)} bhp` : '—'}</span>
            <span className="text-[10px] font-bold text-gray-500">REACHED</span>
            <span className="font-bold text-white text-sm">{c.last ? `${Math.round(c.last)} whp` : '—'} / {rBhp ? `${Math.round(rBhp)} bhp` : '—'}</span>
          </span>
          {/* BARRA PROPORCIONAL (Márcio, 17/12/2026): até a meta em BRANCO, só o que passou da meta em VERDE. Abaixo da meta: branco até
              onde chegou, cinza o que falta. A régua inteira é o maior dos dois (meta ou alcançado). */}
          {c.last && tWhp ? (() => { const full = Math.max(c.last, tWhp), w = Math.min(c.last, tWhp) / full * 100, x = c.last > tWhp ? (c.last - tWhp) / full * 100 : 0
            return <span className="flex h-1.5 rounded overflow-hidden bg-gray-800 mt-1"><span className="h-full bg-white" style={{ width: `${w}%` }} />{x > 0 && <span className="h-full bg-green-500" style={{ width: `${x}%` }} />}</span> })() : null}
          {gap != null && gapPct != null && <span className={`block mt-1 font-bold ${gap >= 0 ? 'text-green-400' : 'text-amber-300'}`}><span className="text-white">{gap >= 0 ? '✓ TARGET MET' : 'BELOW TARGET'}</span> {gap >= 0 ? '+' : '−'}{Math.abs(Math.round(gap))} whp{rBhp && tBhp ? ` / ${gap >= 0 ? '+' : '−'}${Math.abs(Math.round(rBhp - tBhp))} bhp` : ''} · {gap >= 0 ? '+' : '−'}{Math.abs(gapPct).toFixed(1)}%</span>}
          <span className="flex items-center gap-1 mt-1.5" title={CHECKS.map(([k, l]) => `${c.ready[k] ? '✓' : '✗'} ${l}`).join('\n')}>
            <span className={`text-[10px] font-bold mr-1 ${nReady === CHECKS.length ? 'text-green-400' : 'text-gray-400'}`}>READY {nReady}/{CHECKS.length}</span>
            {CHECKS.map(([k, l]) => <span key={k} title={`${l}: ${c.ready[k] ? 'ok' : 'missing'}`} className={`h-2 w-4 rounded-sm ${c.ready[k] ? 'bg-green-600' : 'bg-gray-700'}`} />)}
          </span>
        </span>
        {/* NOTES = APONTAMENTOS da calibração (Márcio, 17/12/2026: a última coluna), invoice_duties.tuning_notes; edita-se no detalhe do carro. */}
        <span className="min-w-0 text-xs">
          <span className="block text-[10px] font-bold text-gray-500">NOTES</span>
          {c.notes.length ? c.notes.map((n, i) => <span key={i} className="block mb-1 last:mb-0"><span className="font-bold text-amber-300">{n.title}</span>{n.text && <span className="block text-gray-300 leading-snug">{n.text}</span>}</span>) : <span className="text-gray-600">—</span>}
        </span>
        {/* A BARRA DO TEMPO na linha (Márcio, 17/12/2026): cinza = oficina · azul = Heraldo · âmbar = parado · ▲ promessa / prazo do Heraldo */}
        <span className="col-span-2 lg:col-span-4"><TimeBar k={k} promised={c.promised} /></span>
      </div>
    </div>
  )
}

function Detail({ c, api, act, say, load, staff }: { c: TCar; api: Api; act: (b: Record<string, unknown>, done?: string) => Promise<boolean>; say: (t: string) => void; load: () => Promise<void>; staff: boolean }) {
  const [busy, setBusy] = useState('')
  const [calDay, setCalDay] = useState(today)   // só escolhe o dia que abre no Google; o console não guarda agenda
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

  const saveLog = (log: TEntry[]) => { if (statusOf(log)?.s === 'DONE' && !c.done && !confirm(`Finish the calibration of ${c.name}?\n\nThe car goes to the DONE list.`)) return; void act({ action: 'status', id: c.dutyId, log }, 'Saved') }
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
  const gUrl = `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: `🏁 ${c.name} (${c.code}) — calibration`, dates: `${calDay.replace(/-/g, '')}/${addDays(calDay || today(), daysNeeded(c)).replace(/-/g, '')}`, details: [c.model, build?.name, c.promised ? `Promised: ${c.promised}` : ''].filter(Boolean).join('\n') })}`

  return (
    <div className="border-t border-gray-800 p-4 space-y-6">
      <section>
        <H>STATUS AND DEADLINES</H>
        <div className="mb-3"><TuningStatusField log={c.log} onChange={saveLog} title={c.duties.find(d => d.id === c.dutyId)?.text} /></div>
        <TuningTimeline log={c.log} promised={c.ownPromised} invoicePromised={c.invoicePromised} crank={c.crank} hours={c.hours} onLog={saveLog} onPromised={p => void act({ action: 'status', id: c.dutyId, promised: p }, 'Saved')} />
      </section>
      <section>
        <H>NOTES</H>
        <NotesEditor notes={c.notes} onSave={n => void act({ action: 'status', id: c.dutyId, notes: n }, 'Saved')} />
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* O MAPA */}
        <section>
          <H>LAST MAP IN THE FOLDER</H>
          {inst ? <>
            <p className="text-3xl font-bold">{inst.rev || short(inst.name)}</p>
            <p className="text-sm text-gray-300 break-words">{inst.name}</p>
            <p className="text-xs text-gray-400 mb-3">saved {stamp(inst.at, br)}</p>
            {c.finalMapMissing && <p className="text-sm text-amber-300 mb-3">The last pull is newer than this map: the final map was not saved in the folder.</p>}
            <button onClick={() => void openFile(inst.path)} className={`${BTN} bg-gray-700 hover:bg-gray-600 mr-2`}>DOWNLOAD</button>
          </> : <p className="text-gray-400 mb-3">No map yet. Save the base map in the car’s HB Tuning folder and it shows up here by itself within 5 minutes.</p>}
          <label onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void upload([...e.dataTransfer.files], false) }}
            className={`block mt-3 rounded-xl border-2 border-dashed px-3 py-4 text-center text-sm cursor-pointer ${over ? 'border-white bg-gray-800' : 'border-gray-700 text-gray-400 hover:border-gray-500'}`}>
            {busy || 'Drop a map (.hpt) or log (.hpl) here, or tap to pick it'}
            <input type="file" accept=".hpt,.hpl" multiple hidden disabled={!!busy} onChange={e => { void upload([...(e.target.files || [])], false); e.target.value = '' }} />
          </label>
        </section>

        {/* QUANDO */}
        <section>
          <H>CALENDAR</H>
          <p className="text-sm text-gray-300">
            Planned work: <b>{c.hours ? `${c.hours} h (${daysNeeded(c)} day${daysNeeded(c) > 1 ? 's' : ''})` : 'no estimate'}</b>
          </p>
          <div className="flex gap-2 mt-3 flex-wrap items-center">
            <input type="date" value={calDay} onChange={e => setCalDay(e.target.value)} aria-label="First day of the calibration" className={`${INPUT} !w-40`} />
            {calDay && <a href={gUrl} target="_blank" rel="noreferrer" className={`${BTN} bg-blue-700 hover:bg-blue-600`}>📅 ADD TO GOOGLE CALENDAR</a>}
          </div>
          <H className="mt-5">DUTIES</H>
          {c.duties.map(d => (
            <p key={d.id} className="text-sm text-gray-200 mb-2">{d.text} <span className="text-gray-400">{d.invoice}{d.owner ? ` · ${d.owner}` : ''}</span></p>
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
        </section>
      </div>

      {c.builds.length > 0 && (
        <div className="flex gap-2 flex-wrap items-center">
          {c.builds.map(b => <button key={b.no} onClick={() => setBNo(b.no)} className={`${BTN} ${viewNo === b.no ? 'bg-white text-black' : b.base ? 'bg-purple-950 text-purple-300' : 'bg-gray-800 text-gray-200'}`}>{b.base ? b.label : `${b.label} ${b.name}`}</button>)}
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
            <tbody>{pulls.map(p => <PullRow key={p.id} p={p} best={!p.base && p.whp != null && p.whp === Math.max(...pulls.filter(x => !x.base).map(x => x.whp || 0))} c={c} maps={maps} logs={logs} name={name} onOpen={openFile} onLink={patch => void act({ action: 'linkPull', code: c.code, id: p.id, ...patch }, 'Linked')} />)}</tbody>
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

// APONTAMENTOS: título curto + o que aconteceu; cada um com a data. Salva a lista inteira na duty.
function NotesEditor({ notes, onSave }: { notes: TNote[]; onSave: (n: TNote[]) => void }) {
  const [list, setList] = useState<TNote[]>(notes)
  const dirty = JSON.stringify(list) !== JSON.stringify(notes)
  const set = (i: number, k: keyof TNote, v: string) => setList(l => l.map((n, j) => j === i ? { ...n, [k]: v || (k === 'at' ? null : '') } : n))
  return (
    <div className="space-y-2">
      {list.map((n, i) => (
        <div key={i} className="grid grid-cols-1 lg:grid-cols-[1fr_9rem_auto] gap-2 items-start">
          <span className="space-y-1">
            <input value={n.title} onChange={e => set(i, 'title', e.target.value)} placeholder="Title (e.g. Needs a bigger pulley)" className="w-full rounded bg-gray-900 border border-gray-700 px-2 py-1 text-sm font-bold" />
            <textarea value={n.text} onChange={e => set(i, 'text', e.target.value)} rows={2} placeholder="What happened" className="w-full rounded bg-gray-900 border border-gray-700 px-2 py-1 text-sm" />
          </span>
          <input type="date" value={n.at || ''} onChange={e => set(i, 'at', e.target.value)} className="rounded bg-gray-900 border border-gray-700 px-2 py-1 text-sm" />
          <button onClick={() => setList(l => l.filter((_, j) => j !== i))} className="text-xs text-red-400 hover:underline px-2 py-1">remove</button>
        </div>
      ))}
      <div className="flex gap-2">
        <button onClick={() => setList(l => [...l, { title: '', text: '', at: today() }])} className="rounded-lg bg-gray-800 hover:bg-gray-700 px-3 py-1 text-xs font-bold">+ NOTE</button>
        {dirty && <button onClick={() => onSave(list)} className="rounded-lg bg-white text-black px-3 py-1 text-xs font-bold">SAVE NOTES</button>}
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
