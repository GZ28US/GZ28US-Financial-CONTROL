'use client'

// STAFF DUTY SELF-SERVICE — the page WhatsApped to a staff member together with
// his duties list. No login (AuthGate public route, like the client self form).
// The member presses START / PAUSE / DONE himself; every press reports to the
// staff WhatsApp group (STARTED / RESUMED / PAUSED / FINISHED + ride + times).
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { BASE_PATH } from '@/lib/utils'
import { GENERIC_DUTIES, isGenericId, genericDesc, type GenericId } from '@/lib/genericDuties'

// ── DUTIES GENÉRICAS — the permanent cards (lib/genericDuties) ───────────────
// MANOBRAS (Márcio, 02/ago/2026): cars go OUT every morning and back IN every evening, done by WHOEVER is available.
// SHOP · PARTS RUN · MEETING (Márcio, 07/12/2026). Each card is PINNED on top of EVERY member's page and never goes away:
// each run is banked in duty_events under the member who pressed the buttons (duty_id null — there is no invoice_duties
// row behind it; the fixed description tells them apart). DONE resets the timer and the card stays for the next round.
// The running timer lives in localStorage on the member's own phone.
type GenState = { seconds: number; startedAt: string | null; workStartedAt: string | null }

type Duty = {
  id: string
  description: string
  done: boolean
  priority: string
  invoiceCode: string
  carLabel: string
  time_seconds: number
  time_started_at: string | null
  work_started_at: string | null
  work_ended_at: string | null
  // DUTY COMPARTILHADA (01/10/2026): os outros homens que também podem pegar esta duty.
  // Vazio = duty só dele. No START ela vira só dele (duty_take) e some da lista dos outros.
  sharedWith: string[]
}

const DUTY_PRIORITY_RANK: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, 'STANDBY': 5 }

// Same rule as the DUTIES list: priority first, then keep the SAME CAR's duties together
// within a priority band, then by description.
function dutyOrder(a: { priority: string; carLabel: string; description: string }, b: { priority: string; carLabel: string; description: string }): number {
  const pr = (DUTY_PRIORITY_RANK[a.priority] ?? 0) - (DUTY_PRIORITY_RANK[b.priority] ?? 0)
  if (pr !== 0) return pr
  const car = (a.carLabel || '').localeCompare(b.carLabel || '')
  if (car !== 0) return car
  return (a.description || '').localeCompare(b.description || '')
}
const dutyPriorityBadge = (p: string) => (
  p === 'STANDBY' ? { label: 'STANDBY', cls: 'bg-gray-700 text-gray-300' }
  : p === '4' ? { label: 'P4', cls: 'bg-blue-900 text-blue-300' }
  : p === '3' ? { label: 'P3', cls: 'bg-yellow-900 text-yellow-300' }
  : p === '2' ? { label: 'P2', cls: 'bg-orange-900 text-orange-300' }
  : p === '0' ? { label: 'P0', cls: 'bg-red-600 text-white' }
  : { label: 'P1', cls: 'bg-red-900 text-red-300' })

function fmtDur(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60
  return h > 0 ? `${h}h ${m}m ${ss}s` : m > 0 ? `${m}m ${ss}s` : `${ss}s`
}
export default function StaffDutySelfPage() {
  const params = useParams()
  const staffId = String(params.staffId)
  const [staff, setStaff] = useState<{ name: string; phone: string | null } | null>(null)
  const [duties, setDuties] = useState<Duty[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [maxPriority, setMaxPriority] = useState<string>('STANDBY')
  const [toast, setToast] = useState<string | null>(null)
  const busyRef = useRef(false)
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick(v => v + 1), 1000); return () => clearInterval(t) }, [])

  // Cronômetros das duties genéricas, no celular. MANOBRAS guarda a chave antiga (não perde um cronômetro que já estava rodando).
  const genKey = (id: string) => id === 'MANOBRAS' ? `gz28-manobras-${staffId}` : `gz28-generic-${id}-${staffId}`
  const emptyGen = () => Object.fromEntries(GENERIC_DUTIES.map(g => [g.id, { seconds: 0, startedAt: null, workStartedAt: null }])) as Record<GenericId, GenState>
  const [gen, setGen] = useState<Record<GenericId, GenState>>(emptyGen)
  const genRef = useRef(gen); genRef.current = gen
  useEffect(() => {
    const next = emptyGen()
    for (const g of GENERIC_DUTIES) {
      try {
        const s = JSON.parse(localStorage.getItem(genKey(g.id)) || 'null')
        if (s && typeof s === 'object') next[g.id] = { seconds: Number(s.seconds) || 0, startedAt: s.startedAt || null, workStartedAt: s.workStartedAt || null }
      } catch {}
    }
    setGen(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  function saveGen(next: Record<GenericId, GenState>) {
    setGen(next)
    for (const g of GENERIC_DUTIES) { try { localStorage.setItem(genKey(g.id), JSON.stringify(next[g.id])) } catch {} }
  }
  // The synthetic Duty shape lets the generic duties ride the same report/log pipeline.
  const genericDuty = (id: GenericId, s: GenState): Duty => ({ id, description: genericDesc(id), done: false, priority: '1', invoiceCode: '—', carLabel: '', time_seconds: s.seconds, time_started_at: s.startedAt, work_started_at: s.workStartedAt, work_ended_at: null, sharedWith: [] })
  // Pausa toda genérica rodando (menos `except`): devolve o estado novo, os logs de PAUSED e os ids pausados.
  function pauseRunningGenerics(except: GenericId | null) {
    const state = { ...gen }, logs: Promise<void>[] = [], ids: string[] = []
    for (const g of GENERIC_DUTIES) {
      const cur = gen[g.id]
      if (g.id === except || !cur.startedAt) continue
      const secs = cur.seconds + Math.max(0, Math.floor((Date.now() - new Date(cur.startedAt).getTime()) / 1000))
      state[g.id] = { ...cur, seconds: secs, startedAt: null }
      logs.push(logDutyEvent('PAUSED', genericDuty(g.id, state[g.id]), secs)); ids.push(g.id)
    }
    return { state, logs, ids }
  }

  // ── ⏰ ALARME DAS 8 HORAS (Márcio 07/12/2026) ───────────────────────────────
  // «crie um ALARME no cel do colaborador quando der as 8h do dia… tocando um SOM mesmo, alarme, 20min antes, pra dar tempo de
  // arrumar tudo antes de ir embora… depois outro quando der as 8h.» Só season POR HORA (a meta é o hours_per_day dela).
  // O total de hoje vem do servidor (/api/duty-day, a mesma conta da folha) e anda sozinho entre uma consulta e outra enquanto
  // há cronômetro rodando. O som só toca com a página ABERTA e depois de UM toque na tela (regra do navegador).
  type DayInfo = { target: number; seconds: number; carRunning: boolean; fetchedAt: number; dayStart: number; day: string; week: number; weekLimit: number }
  const [dayInfo, setDayInfo] = useState<DayInfo | null>(null)
  const [alarm, setAlarm] = useState<'WARN' | 'DONE' | null>(null)
  const [soundOn, setSoundOn] = useState(false)
  const audioRef = useRef<AudioContext | null>(null)
  const beepRef = useRef<ReturnType<typeof setInterval> | null>(null)
  async function loadDay() {
    try {
      const r = await fetch(`${BASE_PATH}/api/duty-day?staffId=${staffId}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.target_seconds) { setDayInfo(null); return }
      setDayInfo({ target: Number(j.target_seconds), seconds: Number(j.seconds_today) || 0, carRunning: !!j.car_running, fetchedAt: Date.now(), dayStart: Date.parse(j.day_start), day: String(j.day), week: Number(j.week_seconds) || 0, weekLimit: Number(j.week_limit_seconds) || 40 * 3600 })
    } catch {}
  }
  useEffect(() => { void loadDay(); const t = setInterval(() => void loadDay(), 3 * 60 * 1000); return () => clearInterval(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  function todaySeconds(): number {
    if (!dayInfo) return 0
    let s = dayInfo.seconds + (dayInfo.carRunning ? (Date.now() - dayInfo.fetchedAt) / 1000 : 0)
    // genérica rodando: o trecho aberto só existe no celular (conta de hoje, a partir da meia-noite de Orlando)
    for (const g of GENERIC_DUTIES) { const st = gen[g.id].startedAt; if (st) s += Math.max(0, (Date.now() - Math.max(new Date(st).getTime(), dayInfo.dayStart)) / 1000) }
    return s
  }
  const targetLabel = dayInfo ? `${Math.round(dayInfo.target / 360) / 10} HOURS` : '8 HOURS'
  function unlockSound(test = false) {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext
      if (!AC) return
      if (!audioRef.current) audioRef.current = new AC()
      void audioRef.current!.resume()
      setSoundOn(true)
      if (test) beep()
    } catch {}
  }
  useEffect(() => { const h = () => unlockSound(); window.addEventListener('pointerdown', h, { once: true }); return () => window.removeEventListener('pointerdown', h) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  function beep() {
    const ctx = audioRef.current
    if (!ctx) return
    // sirene: três notas altas seguidas
    ;[0, 0.28, 0.56].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'square'; o.frequency.value = i % 2 ? 1320 : 880
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.9, ctx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.24)
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.26)
    })
    try { navigator.vibrate?.([300, 150, 300, 150, 300]) } catch {}
  }
  function fireAlarm(kind: 'WARN' | 'DONE') {
    setAlarm(kind)
    if (beepRef.current) clearInterval(beepRef.current)
    void audioRef.current?.resume()
    beep()
    let n = 0
    beepRef.current = setInterval(() => { beep(); if (++n > 150) stopAlarm() }, 1200)   // toca até o OK (no máximo ~3 min)
  }
  function stopAlarm() { if (beepRef.current) clearInterval(beepRef.current); beepRef.current = null; setAlarm(null) }
  // confere a cada segundo (o tick da página já redesenha): 20 min antes da meta e na meta, uma vez por dia cada
  useEffect(() => {
    if (!dayInfo) return
    const total = todaySeconds()
    const flag = (k: string) => `gz28-alarm-${staffId}-${dayInfo.day}-${k}`
    const fired = (k: string) => { try { return !!localStorage.getItem(flag(k)) } catch { return false } }
    const markFired = (k: string) => { try { localStorage.setItem(flag(k), '1') } catch {} }
    if (total >= dayInfo.target) { if (!fired('DONE')) { markFired('DONE'); markFired('WARN'); fireAlarm('DONE') } }
    else if (total >= dayInfo.target - 20 * 60) { if (!fired('WARN')) { markFired('WARN'); fireAlarm('WARN') } }
  })

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('max')
    if (m && DUTY_PRIORITY_RANK[m] !== undefined) setMaxPriority(m)
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function load() {
    // One scoped SECURITY DEFINER RPC returns the staff + their duties joined to
    // invoice_code / ride labels / promised-to — exposing ONLY those safe fields
    // (never invoice pricing). anon has no direct access to staff/invoices/rides.
    const { data } = await supabase.rpc('duties_self_load', { p_staff_id: staffId })
    if (!data) { setNotFound(true); setLoading(false); return }
    setStaff({ name: data.staff.name, phone: data.staff.phone })
    setDuties((data.duties || []).map((d: any) => ({
      id: d.id,
      description: d.description || '',
      done: !!d.done,
      priority: String(d.priority || '1'),
      invoiceCode: d.invoice_code || '—',
      carLabel: [d.ride_project_code, d.ride_project_name].filter(Boolean).join(' — '),
      time_seconds: Number(d.time_seconds) || 0,
      time_started_at: d.time_started_at || null,
      work_started_at: d.work_started_at || null,
      work_ended_at: d.work_ended_at || null,
      sharedWith: Array.isArray(d.shared_with) ? d.shared_with.map(String) : [],
    })))
    setLoading(false)
  }

  // ── group reporting ─────────────────────────────────────────────────────────
  const mark = () => {
    const digits = (staff?.phone || '').replace(/\D/g, '')
    return digits ? `@+${digits}` : `@${staff?.name || ''}`
  }
  // O TEXTO DO AVISO NASCE NO SERVIDOR (11/set/2026, auditoria de segurança).
  // Esta página é pública, então ela só diz O QUE aconteceu: staff, duty, ação e
  // os ids que o START pausou sozinho. /api/self-notify remonta a mensagem de
  // sempre (formato do Márcio, 01/ago/2026) com os dados salvos e manda pro grupo
  // GZ28US - STAFF — mas só avisa o toque que achar no duty_events, por isso cada
  // aviso sai DEPOIS do seu log gravado.
  async function report(action: 'STARTED' | 'RESUMED' | 'PAUSED' | 'FINISHED', dutyId: string, autoPaused: string[] = []) {
    try {
      const res = await fetch(`${BASE_PATH}/api/self-notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'duty', staffId, dutyId, action, ...(autoPaused.length ? { autoPaused } : {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) setToast('⚠ Report to GZ28 failed — tell the shop.')
      else setToast('✅ Reported to GZ28')
    } catch {
      setToast('⚠ Report to GZ28 failed — tell the shop.')
    }
    setTimeout(() => setToast(null), 3000)
  }

  // duty_events: o sistema guarda TODO evento por conta própria (Márcio,
  // 01/ago/2026) — o grupo é aviso, o banco é a memória. Fire-and-forget: a
  // promessa nunca falha e só serve pra encadear o aviso depois do log.
  function logDutyEvent(action: 'STARTED' | 'RESUMED' | 'PAUSED' | 'DONE', d: Duty, secs: number | null): Promise<void> {
    return fetch(`${BASE_PATH}/api/duty-events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ duty_id: isGenericId(d.id) ? null : d.id, staff_id: staffId, staff_name: staff?.name || '', action, seconds_banked: secs, description: d.description, car_label: d.carLabel, invoice_code: d.invoiceCode }),
    }).then(() => undefined, () => undefined)
  }

  // ── timer actions (same rules as the shop's DUTIES page) ───────────────────
  const segSeconds = (startedAt: string) => Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000))

  async function startDuty(d: Duty) {
    if (busyRef.current) return; busyRef.current = true
    try {
      // Duty compartilhada: o 1º START é quem pega. Se outro pegou antes, avisa e recarrega.
      if (!d.work_started_at && d.sharedWith.length) {
        const { data: peguei, error: eT } = await supabase.rpc('duty_take', { p_id: d.id, p_staff_id: staffId })
        if (eT) { alert(eT.message); return }
        if (!peguei) { alert('Outro colega já começou esta tarefa — ela saiu da sua lista.'); await load(); return }
      }
      const nowIso = new Date().toISOString()
      const resumed = !!d.work_started_at
      const othersRunning = duties.filter(x => x.id !== d.id && x.time_started_at)
      for (const r of othersRunning) {
        const secs = (Number(r.time_seconds) || 0) + segSeconds(r.time_started_at as string)
        const { error } = await supabase.rpc('duty_self_update', { p_id: r.id, p_time_seconds: secs, p_time_started_at: null, p_work_started_at: r.work_started_at, p_work_ended_at: r.work_ended_at, p_done: r.done })
        if (error) { alert(error.message); return }
      }
      const { error } = await supabase.rpc('duty_self_update', { p_id: d.id, p_time_seconds: Number(d.time_seconds) || 0, p_time_started_at: nowIso, p_work_started_at: d.work_started_at || nowIso, p_work_ended_at: null, p_done: d.done })
      if (error) { alert(error.message); return }
      setDuties(duties.map(x => {
        if (x.id === d.id) return { ...x, time_started_at: nowIso, work_started_at: x.work_started_at || nowIso, work_ended_at: null, sharedWith: [] }
        if (othersRunning.some(r => r.id === x.id) && x.time_started_at) return { ...x, time_seconds: (Number(x.time_seconds) || 0) + segSeconds(x.time_started_at), time_started_at: null }
        return x
      }))
      // A running GENERIC timer (MANOBRAS, SHOP…) also auto-pauses — one thing at a time.
      const paused = pauseRunningGenerics(null)
      if (paused.ids.length) saveGen(paused.state)
      const logs: Promise<void>[] = [...paused.logs]
      for (const r of othersRunning) logs.push(logDutyEvent('PAUSED', r, (Number(r.time_seconds) || 0) + segSeconds(r.time_started_at as string)))
      logs.push(logDutyEvent(resumed ? 'RESUMED' : 'STARTED', d, null))
      // "⏸ auto-paused": só os ids — o servidor escreve as descrições salvas.
      const autoPaused = [...othersRunning.map(r => r.id), ...paused.ids]
      void Promise.all(logs).then(() => { void report(resumed ? 'RESUMED' : 'STARTED', d.id, autoPaused); void loadDay() })
    } finally { busyRef.current = false }
  }

  // ── DUTIES GENÉRICAS — same reporting/logging pipeline, timer on the phone ──
  // Uma coisa por vez: começar uma genérica pausa as duties de carro E as outras genéricas.
  async function startGeneric(id: GenericId) {
    if (busyRef.current) return; busyRef.current = true
    try {
      const nowIso = new Date().toISOString()
      const cur = gen[id]
      const resumed = !!cur.workStartedAt
      const othersRunning = duties.filter(x => x.time_started_at)
      for (const r of othersRunning) {
        const secs = (Number(r.time_seconds) || 0) + segSeconds(r.time_started_at as string)
        const { error } = await supabase.rpc('duty_self_update', { p_id: r.id, p_time_seconds: secs, p_time_started_at: null, p_work_started_at: r.work_started_at, p_work_ended_at: r.work_ended_at, p_done: r.done })
        if (error) { alert(error.message); return }
      }
      setDuties(duties.map(x => x.time_started_at ? { ...x, time_seconds: (Number(x.time_seconds) || 0) + segSeconds(x.time_started_at), time_started_at: null } : x))
      const paused = pauseRunningGenerics(id)
      const next = { seconds: cur.seconds, startedAt: nowIso, workStartedAt: cur.workStartedAt || nowIso }
      saveGen({ ...paused.state, [id]: next })
      const logs = othersRunning.map(r => logDutyEvent('PAUSED', r, (Number(r.time_seconds) || 0) + segSeconds(r.time_started_at as string)))
      logs.push(...paused.logs)
      logs.push(logDutyEvent(resumed ? 'RESUMED' : 'STARTED', genericDuty(id, next), null))
      void Promise.all(logs).then(() => { void report(resumed ? 'RESUMED' : 'STARTED', id, [...othersRunning.map(r => r.id), ...paused.ids]); void loadDay() })
    } finally { busyRef.current = false }
  }

  function pauseGeneric(id: GenericId) {
    const cur = gen[id]
    if (!cur.startedAt || busyRef.current) return
    const secs = cur.seconds + segSeconds(cur.startedAt)
    const next = { ...cur, seconds: secs, startedAt: null }
    saveGen({ ...gen, [id]: next })
    void logDutyEvent('PAUSED', genericDuty(id, next), secs).then(() => { void report('PAUSED', id); void loadDay() })
  }

  function finishGeneric(id: GenericId) {
    if (busyRef.current) return
    const cur = gen[id]
    if (!cur.workStartedAt && !cur.startedAt) return // never started this round
    const secs = cur.seconds + (cur.startedAt ? segSeconds(cur.startedAt) : 0)
    const finished = genericDuty(id, { seconds: secs, startedAt: null, workStartedAt: cur.workStartedAt })
    // Reset for the next round — the card NEVER goes away.
    saveGen({ ...gen, [id]: { seconds: 0, startedAt: null, workStartedAt: null } })
    void logDutyEvent('DONE', finished, secs).then(() => { void report('FINISHED', id); void loadDay() })
  }

  async function pauseDuty(d: Duty) {
    if (!d.time_started_at || busyRef.current) return; busyRef.current = true
    try {
      const secs = (Number(d.time_seconds) || 0) + segSeconds(d.time_started_at)
      const { error } = await supabase.rpc('duty_self_update', { p_id: d.id, p_time_seconds: secs, p_time_started_at: null, p_work_started_at: d.work_started_at, p_work_ended_at: d.work_ended_at, p_done: d.done })
      if (error) { alert(error.message); return }
      setDuties(duties.map(x => x.id === d.id ? { ...x, time_seconds: secs, time_started_at: null } : x))
      void logDutyEvent('PAUSED', d, secs).then(() => { void report('PAUSED', d.id); void loadDay() })
    } finally { busyRef.current = false }
  }

  async function finishDuty(d: Duty) {
    if (busyRef.current) return; busyRef.current = true
    try {
      const nowIso = new Date().toISOString()
      const secs = (Number(d.time_seconds) || 0) + (d.time_started_at ? segSeconds(d.time_started_at) : 0)
      const { error } = await supabase.rpc('duty_self_update', { p_id: d.id, p_time_seconds: secs, p_time_started_at: null, p_work_started_at: d.work_started_at, p_work_ended_at: nowIso, p_done: true })
      if (error) { alert(error.message); return }
      setDuties(duties.map(x => x.id === d.id ? { ...x, time_seconds: secs, time_started_at: null, work_ended_at: nowIso, done: true } : x))
      void logDutyEvent('DONE', d, secs).then(() => { void report('FINISHED', d.id); void loadDay() })
    } finally { busyRef.current = false }
  }

  // P0 THROUGH P3 always reach the member (Márcio, 02/ago/2026) — the ?max= filter
  // from old links can narrow P4/StandBy, but never below Priority 3.
  const maxRank = Math.max(DUTY_PRIORITY_RANK[maxPriority] ?? DUTY_PRIORITY_RANK['STANDBY'], DUTY_PRIORITY_RANK['3'])
  const byPriority = (a: Duty, b: Duty) => dutyOrder(a, b)
  const open = duties.filter(d => !d.done && (DUTY_PRIORITY_RANK[d.priority] ?? 0) <= maxRank).sort(byPriority)
  const finished = duties.filter(d => d.done).sort(byPriority)

  if (loading) return <main className="min-h-screen bg-black text-white p-6"><p className="text-xl text-gray-400">Loading…</p></main>
  if (notFound) return <main className="min-h-screen bg-black text-white p-6"><p className="text-xl text-gray-400">Link not valid.</p></main>

  return (
    <main className="min-h-screen bg-black text-white p-4 sm:p-6 max-w-2xl mx-auto">
      <div className="mb-4">
        <h1 className="text-2xl font-bold">🔧 GZ28 DUTIES</h1>
        <p className="text-purple-300 font-bold text-lg">👤 {staff?.name}</p>
        <p className="text-gray-500 text-sm">Press START when you begin, PAUSE when you stop, DONE when you finish. Every press reports to GZ28 automatically.</p>
      </div>

      {/* ⏱ TODAY — o que o cronômetro já somou hoje e o alarme das 8 horas (só season por hora) */}
      {dayInfo && (
        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-3 mb-3 text-sm">
          <p className="font-bold">⏱ TODAY: {fmtDur(todaySeconds())} of {targetLabel.toLowerCase()}</p>
          {(() => {
            // SEMANA: o que o servidor somou + o que andou hoje desde a consulta. Limite de 40h — não pode passar.
            const wk = dayInfo.week + Math.max(0, todaySeconds() - dayInfo.seconds), left = dayInfo.weekLimit - wk
            return <p className={`font-bold mt-1 ${left <= 0 ? 'text-red-400' : left <= 4 * 3600 ? 'text-amber-400' : 'text-gray-300'}`}>📅 THIS WEEK: {fmtDur(wk)} of {Math.round(dayInfo.weekLimit / 3600)} hours — {left > 0 ? `${fmtDur(left)} left` : 'LIMIT REACHED — stop and clock out'}</p>
          })()}
          <p className="text-xs text-gray-500 mt-1">The week cannot go over {Math.round(dayInfo.weekLimit / 3600)} hours. If you go over your hours one day, stop earlier on the next days.</p>
          {soundOn
            ? <p className="text-emerald-400 mt-1">🔔 Alarm ON — it rings 20 minutes before {targetLabel.toLowerCase()} and again at {targetLabel.toLowerCase()}. Keep this page open with the phone volume up.</p>
            : <button onClick={() => unlockSound(true)} className="mt-2 w-full bg-amber-600 hover:bg-amber-500 text-black px-4 py-3 rounded-xl font-black">🔔 TAP TO TURN THE ALARM SOUND ON</button>}
        </div>
      )}

      {/* 📌 DUTIES GENÉRICAS (MANOBRAS, SHOP, PARTS RUN, MEETING) — fixas no topo da página de TODO mundo */}
      {GENERIC_DUTIES.map(g => {
        const st = gen[g.id]
        const running = !!st.startedAt
        const secsNow = st.seconds + (st.startedAt ? (Date.now() - new Date(st.startedAt).getTime()) / 1000 : 0)
        return (
          <div key={g.id} className={`bg-gray-900 border-2 rounded-2xl p-4 mb-3 ${running ? 'border-amber-500' : 'border-purple-600'}`}>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-xs font-bold shrink-0 bg-purple-900 text-purple-300">📌 PERMANENT</span>
              <p className="font-bold text-base leading-tight">{g.desc}</p>
            </div>
            <p className="text-sm text-gray-400 mt-1">{g.hint}</p>
            {(running || st.seconds > 0) && (
              <p className={`text-sm mt-1 font-bold ${running ? 'text-amber-400' : 'text-gray-400'}`}>⏱ {fmtDur(secsNow)}{running ? ' · running' : ' · paused'}</p>
            )}
            <div className="flex gap-2 mt-3">
              {!running && (
                <button onClick={() => startGeneric(g.id)} className="flex-1 bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-500 px-4 py-3 rounded-xl font-black text-base">▶ {st.workStartedAt ? 'RESUME' : 'START'}</button>
              )}
              {running && (
                <button onClick={() => pauseGeneric(g.id)} className="flex-1 bg-amber-600 hover:bg-amber-500 active:bg-amber-400 text-black px-4 py-3 rounded-xl font-black text-base">⏸ PAUSE</button>
              )}
              <button onClick={() => finishGeneric(g.id)} className="flex-1 bg-green-700 hover:bg-green-600 active:bg-green-500 px-4 py-3 rounded-xl font-black text-base">✅ DONE</button>
            </div>
          </div>
        )
      })}

      {open.length === 0 ? (
        <p className="text-xl text-gray-400 bg-gray-900 border border-gray-700 rounded-2xl p-5">🎉 No open duties — all done!</p>
      ) : (
        <div className="space-y-3">
          {open.map(d => {
            const running = !!d.time_started_at
            const secsNow = (Number(d.time_seconds) || 0) + (d.time_started_at ? (Date.now() - new Date(d.time_started_at).getTime()) / 1000 : 0)
            return (
              <div key={d.id} className={`bg-gray-900 border rounded-2xl p-4 ${running ? 'border-amber-500' : 'border-gray-700'}`}>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${dutyPriorityBadge(d.priority).cls}`}>{dutyPriorityBadge(d.priority).label}</span>
                  <p className="font-bold text-base leading-tight">{d.description}</p>
                </div>
                <p className="text-sm text-gray-400 mt-1">{d.invoiceCode}{d.carLabel ? ` · ${d.carLabel}` : ''}</p>
                {d.sharedWith.length > 0 && <p className="text-sm text-sky-300 mt-1">👥 Também com {d.sharedWith.join(', ')} — quem der START primeiro fica com ela.</p>}
                {(running || d.time_seconds > 0) && (
                  <p className={`text-sm mt-1 font-bold ${running ? 'text-amber-400' : 'text-gray-400'}`}>⏱ {fmtDur(secsNow)}{running ? ' · running' : ' · paused'}</p>
                )}
                <div className="flex gap-2 mt-3">
                  {!running && (
                    <button onClick={() => startDuty(d)} className="flex-1 bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-500 px-4 py-3 rounded-xl font-black text-base">▶ {d.work_started_at ? 'RESUME' : 'START'}</button>
                  )}
                  {running && (
                    <button onClick={() => pauseDuty(d)} className="flex-1 bg-amber-600 hover:bg-amber-500 active:bg-amber-400 text-black px-4 py-3 rounded-xl font-black text-base">⏸ PAUSE</button>
                  )}
                  <button onClick={() => finishDuty(d)} className="flex-1 bg-green-700 hover:bg-green-600 active:bg-green-500 px-4 py-3 rounded-xl font-black text-base">✅ DONE</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {finished.length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-bold text-gray-500 mb-2">✅ DONE ({finished.length})</p>
          <div className="space-y-1.5">
            {finished.map(d => (
              <p key={d.id} className="text-sm text-green-400/80 line-through bg-gray-900/60 border border-gray-800 rounded-xl px-3 py-2">
                {d.description} <span className="text-gray-500 no-underline">· {d.invoiceCode}{d.time_seconds > 0 ? ` · ⏱ ${fmtDur(d.time_seconds)}` : ''}</span>
              </p>
            ))}
          </div>
        </div>
      )}

      <p className="text-center text-gray-600 text-xs mt-8 font-bold">GZ28 V8 SPEEDSHOP · Control App</p>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-gray-800 border border-gray-600 rounded-2xl px-5 py-3 font-bold text-sm shadow-2xl">
          {toast}
        </div>
      )}

      {/* ⏰ ALARME DAS 8 HORAS — tela cheia + som até ele apertar OK */}
      {alarm && (
        <div className="fixed inset-0 z-[60] bg-red-700 flex flex-col items-center justify-center p-6 text-center animate-pulse">
          <p className="text-6xl mb-4">⏰</p>
          <p className="text-3xl font-black leading-tight">{alarm === 'WARN' ? '20 MINUTES TO COMPLETE YOUR ' + targetLabel : targetLabel + ' COMPLETED TODAY'}</p>
          <p className="text-xl font-bold mt-4">{alarm === 'WARN' ? 'Start wrapping up: put the tools away and clean your area before you leave.' : 'Pause your duty and clock out.'}</p>
          <button onClick={() => stopAlarm()} className="mt-8 bg-black text-white px-10 py-5 rounded-2xl font-black text-2xl">OK</button>
        </div>
      )}
    </main>
  )
}
