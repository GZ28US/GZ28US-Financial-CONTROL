'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { BASE_PATH, isBaselineName } from '@/lib/utils'
import type { TrackMode } from '@/components/TrackSection'

// THE TRACK LEADERBOARD OF THE HOUSE (Márcio, 22/12/2026: «os apps do BR & US tem que mostrar tudo dos 2, igual é no dyno»).
// One row per CAR: its best pass of the event. Two banks, read-only across: the passes stored in the US app come from this
// bank; the passes stored in the BR app come through /api/br-mirror/br-track (BR service key, server side) — exactly how the
// DYNO board reads /api/br-mirror/br-dyno. Nothing is written to the other bank: a BR.XXX car still lives only in the BR bank.
// US / BR filter = WHICH APP stores the pass (same rule as the dyno board, 17/12/2026), never the car code.
// Best = lowest time; on 1/2 MILE, 600 M and MILE = highest FINAL SPEED (same rule as components/TrackSection.tsx and the
// BR app's board). A pass with valid = false and the baselines (BoneStock / Stock) stay out. Bank is metric; this app shows
// mph / ft / °F.

const SCOPES = ['ALL', 'US', 'BR'] as const
export type TrackScope = typeof SCOPES[number]

const MPH_PER_KMH = 1 / 1.609344
const FT_PER_M = 3.280839895
const MODE_TAB: Record<TrackMode, string> = { QUARTER: '1/4 MILE', EIGHTH: '1/8 MILE', HALF: '1/2 MILE', M600: '600 M', M1000: '1000 M', MILE: 'MILE', ROLL: '100-200' }
const EVENT: Record<TrackMode, string> = { QUARTER: '1/4 mile', EIGHTH: '1/8 mile', HALF: '1/2 mile', M600: '600 m', M1000: '1000 m', MILE: 'standing mile', ROLL: '100-200 km/h' }

type TrackRun = {
  id: string; ride_code: string; build_no: number; kind: 'DRAG' | 'ROLL'; pack: string | null; run_date: string | null
  track: string | null; device: string | null; origin: string | null
  reaction_s: number | null; t60ft_s: number | null; t100m_s: number | null; t201m_s: number | null; v201m_kmh: number | null
  t402m_s: number | null; v402m_kmh: number | null; t100_200_s: number | null; distance_m: number | null; density_alt_m: number | null
  temp_c: number | null; valid: boolean | null
  t804m_s?: number | null; v804m_kmh?: number | null; position?: number | null; event_name?: string | null; category?: string | null
  t603m_s?: number | null; v603m_kmh?: number | null; t1000m_s?: number | null; v1000m_kmh?: number | null
  t1609m_s?: number | null; v1609m_kmh?: number | null
}
type RideName = { id: string; project_code: string; project_name: string | null }
type TEntry = { code: string; name: string; rideId: string | null; app: 'US' | 'BR'; run: TrackRun }

const tnum = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
const t3 = (v: number | null) => (v == null ? '—' : v.toFixed(3))
const t2 = (v: number | null) => (v == null ? '—' : v.toFixed(2))
const t1 = (v: number | null) => (v == null ? '—' : v.toFixed(1))
const mph = (kmh: unknown) => { const v = tnum(kmh); return v == null ? null : v * MPH_PER_KMH }
const headOf = (mode: TrackMode, r: TrackRun) => (mode === 'QUARTER' ? tnum(r.t402m_s) : mode === 'EIGHTH' ? tnum(r.t201m_s) : mode === 'HALF' ? tnum(r.t804m_s) : mode === 'M600' ? tnum(r.t603m_s) : mode === 'M1000' ? tnum(r.t1000m_s) : mode === 'MILE' ? tnum(r.t1609m_s) : tnum(r.t100_200_s))
const speedOfHead = (mode: TrackMode, r: TrackRun): number | null => {
  const v = mode === 'HALF' ? tnum(r.v804m_kmh) : mode === 'M600' ? tnum(r.v603m_kmh) : mode === 'MILE' ? tnum(r.v1609m_kmh) : null
  return v != null && v > 0 ? v : null
}
const SPEED_RANKED = (mode: TrackMode) => mode === 'HALF' || mode === 'M600' || mode === 'MILE'
// < 0 = a beats b
const cmpRun = (mode: TrackMode, a: TrackRun, b: TrackRun): number => {
  const sa = speedOfHead(mode, a), sb = speedOfHead(mode, b)
  if (sa != null || sb != null) {
    if (sa == null) return 1
    if (sb == null) return -1
    if (sa !== sb) return sb - sa
  }
  return (headOf(mode, a) ?? Infinity) - (headOf(mode, b) ?? Infinity)
}
const hasMark = (mode: TrackMode, r: TrackRun) => headOf(mode, r) != null || speedOfHead(mode, r) != null
const pos = (r: TrackRun) => (r.position != null ? `P${r.position}` : '—')

type TCol = { label: string; get: (r: TrackRun) => string; strong?: boolean }
const TRACK_COLS: Record<TrackMode, TCol[]> = {
  QUARTER: [
    { label: '1/4 ET', get: (r) => t3(tnum(r.t402m_s)), strong: true },
    { label: 'MPH', get: (r) => t1(mph(r.v402m_kmh)), strong: true },
    { label: '1/8', get: (r) => t3(tnum(r.t201m_s)) },
    { label: '330 FT', get: (r) => t3(tnum(r.t100m_s)) },
    { label: '60 FT', get: (r) => t3(tnum(r.t60ft_s)) },
    { label: 'R/T', get: (r) => t3(tnum(r.reaction_s)) },
  ],
  EIGHTH: [
    { label: '1/8 ET', get: (r) => t3(tnum(r.t201m_s)), strong: true },
    { label: 'MPH', get: (r) => t1(mph(r.v201m_kmh)), strong: true },
    { label: '330 FT', get: (r) => t3(tnum(r.t100m_s)) },
    { label: '60 FT', get: (r) => t3(tnum(r.t60ft_s)) },
    { label: 'R/T', get: (r) => t3(tnum(r.reaction_s)) },
  ],
  HALF: [
    { label: 'MPH', get: (r) => t1(mph(r.v804m_kmh)), strong: true },
    { label: '1/2 ET', get: (r) => t3(tnum(r.t804m_s)), strong: true },
    { label: '1/4', get: (r) => t3(tnum(r.t402m_s)) },
    { label: 'POS', get: pos },
    { label: 'CLASS', get: (r) => r.category || '—' },
    { label: 'EVENT', get: (r) => r.event_name || '—' },
  ],
  M600: [
    { label: 'MPH', get: (r) => t1(mph(r.v603m_kmh)), strong: true },
    { label: '600 M ET', get: (r) => t3(tnum(r.t603m_s)), strong: true },
    { label: '1/4', get: (r) => t3(tnum(r.t402m_s)) },
    { label: 'POS', get: pos },
    { label: 'CLASS', get: (r) => r.category || '—' },
    { label: 'EVENT', get: (r) => r.event_name || '—' },
  ],
  M1000: [
    { label: '1000 M ET', get: (r) => t3(tnum(r.t1000m_s)), strong: true },
    { label: 'MPH', get: (r) => t1(mph(r.v1000m_kmh)), strong: true },
    { label: '1/2', get: (r) => t3(tnum(r.t804m_s)) },
    { label: '1/4', get: (r) => t3(tnum(r.t402m_s)) },
    { label: 'POS', get: pos },
    { label: 'CLASS', get: (r) => r.category || '—' },
    { label: 'EVENT', get: (r) => r.event_name || '—' },
  ],
  MILE: [
    { label: 'MPH', get: (r) => t1(mph(r.v1609m_kmh)), strong: true },
    { label: 'MILE ET', get: (r) => t3(tnum(r.t1609m_s)), strong: true },
    { label: '1/2', get: (r) => t3(tnum(r.t804m_s)) },
    { label: 'POS', get: pos },
    { label: 'CLASS', get: (r) => r.category || '—' },
    { label: 'EVENT', get: (r) => r.event_name || '—' },
  ],
  ROLL: [
    { label: '100-200', get: (r) => t2(tnum(r.t100_200_s)), strong: true },
    { label: 'DIST (ft)', get: (r) => { const v = tnum(r.distance_m); return t1(v == null ? null : v * FT_PER_M) } },
    { label: 'TEMP °F', get: (r) => { const v = tnum(r.temp_c); return t1(v == null ? null : v * 9 / 5 + 32) } },
    { label: 'DA (ft)', get: (r) => { const v = tnum(r.density_alt_m); return v == null ? '—' : String(Math.round(v * FT_PER_M)) } },
  ],
}

function fmtDate(d: string | null) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

// Every row of this bank's track_runs, page by page (PostgREST caps a single answer at 1000 rows).
async function readUsRuns(): Promise<TrackRun[]> {
  const out: TrackRun[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await supabase.from('track_runs').select('*').order('id').range(a, a + 999)
    if (error) throw new Error(error.message)
    out.push(...((data || []) as TrackRun[]))
    if (!data || data.length < 1000) break
  }
  return out
}

export default function TrackBoard({ mode, scope, setScope }: { mode: TrackMode; scope: TrackScope; setScope: (s: TrackScope) => void }) {
  const [entries, setEntries] = useState<TEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  // The BR side failing is NOT an empty BR list: the US rows still stand, and the screen says the BR list is unknown.
  const [brWarn, setBrWarn] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        setLoading(true); setErr(null); setBrWarn(null)
        const headers = await sessionHeaders()
        const [usRuns, brRes] = await Promise.all([
          readUsRuns(),
          fetch(`${BASE_PATH}/api/br-mirror/br-track`, { headers }).then((r) => r.json()).catch(() => null),
        ])
        let warn: string | null = brRes?.ok ? null : `BR app passes couldn't be read — ${brRes?.error || 'no answer from the app server'}. Only the US list is complete.`
        const keep = (r: TrackRun) => !!r.ride_code && !isBaselineName(r.pack) && r.valid !== false && (mode === 'ROLL' ? r.kind === 'ROLL' : r.kind === 'DRAG') && hasMark(mode, r)
        const us = usRuns.filter(keep)
        const br = ((brRes?.ok ? brRes.runs : []) as TrackRun[]).filter(keep)
        const codes = [...new Set([...us, ...br].map((r) => String(r.ride_code)))]
        const names = new Map<string, string>(); const ids = new Map<string, string>()
        if (codes.length) {
          // Names need both banks: this app only stores the rides of its own cars; BR / GM names come from the BR bank.
          const brCodes = codes.filter((c) => /^(BR|GM)\./i.test(c))
          const [local, foreign] = await Promise.all([
            supabase.from('rides').select('id, project_code, project_name').in('project_code', codes),
            brCodes.length
              ? fetch(`${BASE_PATH}/api/br-mirror/br-rides?codes=${encodeURIComponent(brCodes.join(','))}`, { headers }).then((r) => r.json()).catch(() => null)
              : Promise.resolve({ ok: true, rides: [] }),
          ])
          if (local.error) throw new Error(local.error.message)
          for (const r of ((foreign?.ok ? foreign.rides : []) as RideName[])) names.set(r.project_code, r.project_name || '')
          for (const r of ((local.data || []) as RideName[])) { names.set(r.project_code, r.project_name || ''); ids.set(r.project_code, r.id) }
          if (!foreign?.ok && !warn) warn = `BR car names couldn't be read — ${foreign?.error || 'no answer from the app server'}. Those rows show the code only; the figures are unaffected.`
        }
        const all: TEntry[] = [
          ...us.map((r) => ({ code: r.ride_code, name: names.get(r.ride_code) || '', rideId: ids.get(r.ride_code) || null, app: 'US' as const, run: r })),
          ...br.map((r) => ({ code: r.ride_code, name: names.get(r.ride_code) || '', rideId: ids.get(r.ride_code) || null, app: 'BR' as const, run: r })),
        ]
        if (alive) { setEntries(all); setBrWarn(warn) }
      } catch (e) {
        if (alive) { setErr(e instanceof Error ? e.message : String(e)); setEntries([]) }
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [mode])

  // The best pass of each car INSIDE the filter (lowest time; 1/2 MILE, 600 M and MILE = highest final speed — cmpRun).
  const pick = (sc: TrackScope) => {
    const m = new Map<string, TEntry>()
    for (const e of entries) {
      if (sc !== 'ALL' && e.app !== sc) continue
      const cur = m.get(e.code)
      if (cur && !(cmpRun(mode, e.run, cur.run) < 0)) continue
      m.set(e.code, e)
    }
    return [...m.values()].sort((a, b) => cmpRun(mode, a.run, b.run) || a.code.localeCompare(b.code))
  }
  const shown = pick(scope)
  const settled = !loading && !err
  const cols = TRACK_COLS[mode]
  const podium = (i: number) =>
    i === 0 ? 'bg-amber-500/10 border-l-4 border-l-amber-400'
    : i === 1 ? 'bg-gray-400/10 border-l-4 border-l-gray-400'
    : i === 2 ? 'bg-orange-800/15 border-l-4 border-l-orange-700'
    : 'border-l-4 border-l-transparent'
  const posColor = (i: number) => (i === 0 ? 'text-amber-300' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-gray-500')

  return (
    <>
      <div className="flex items-center gap-2 mb-8 flex-wrap">
        {SCOPES.map((s) => (
          <button key={s} onClick={() => setScope(s)} className={`px-4 py-2 rounded-full font-bold ${scope === s ? 'bg-purple-700' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
            {s} <span className="opacity-60">{settled ? pick(s).length : '—'}</span>
          </button>
        ))}
        <span className="ml-2 text-lg text-gray-400">
          {settled ? `${shown.length} ${shown.length === 1 ? 'car' : 'cars'} · the best pass of each` : 'reading the passes…'}
        </span>
      </div>
      {settled && brWarn ? <p className="text-sm text-amber-300 mb-4">{brWarn}</p> : null}
      {loading ? (
        <p className="text-2xl text-gray-400">Loading...</p>
      ) : err ? (
        <div className="bg-red-900/20 border border-red-700 rounded-3xl p-6">
          <p className="text-2xl font-bold text-red-300">The track passes couldn&apos;t be read.</p>
          <p className="text-lg text-gray-300 mt-2">This is NOT an empty list — the ranking is unknown right now.</p>
          <p className="text-sm text-gray-500 mt-2 break-all">{err}</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="text-2xl text-gray-400">
          No {EVENT[mode]} pass {scope === 'ALL' ? 'on file yet' : `stored in the ${scope} app yet`}. It comes in through the {MODE_TAB[mode]} tab on the car&apos;s performance page.
        </p>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6 overflow-x-auto">
          <table className="w-full text-left whitespace-nowrap">
            <thead>
              <tr className="text-gray-400 text-xs border-b border-gray-700">
                <th className="py-2 px-2 font-bold">#</th>
                <th className="py-2 px-2 font-bold">CAR</th>
                <th className="py-2 px-2 font-bold">PACK</th>
                {cols.map((c) => <th key={c.label} className={`py-2 px-2 font-bold ${c.strong ? 'text-blue-300' : ''}`}>{c.label}</th>)}
                <th className="py-2 px-2 font-bold border-l border-gray-700">{mode === 'ROLL' ? 'DEVICE' : 'TRACK'}</th>
                <th className="py-2 px-2 font-bold">DATE</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e, i) => (
                <tr
                  key={e.code}
                  onClick={() => { if (e.rideId) window.location.href = `${BASE_PATH}/rides/${e.rideId}/performance/${e.run.build_no || 1}` }}
                  className={`border-b border-gray-800 text-sm ${podium(i)} ${e.rideId ? 'cursor-pointer hover:bg-gray-800/60' : ''}`}
                >
                  <td className={`py-3 px-2 text-2xl font-bold ${posColor(i)}`}>{i + 1}</td>
                  <td className="py-3 px-2">
                    <span className="font-bold text-base">{e.name || e.code}</span>
                    {e.name ? <span className="ml-2 text-xs text-gray-500">{e.code}</span> : null}
                    {e.app === 'BR' ? <span className="ml-2 text-xs font-normal text-green-400" title="Pass stored in the BR app — shown here in mph / ft">🇧🇷 BR</span> : null}
                  </td>
                  <td className="py-3 px-2 text-gray-300">{e.run.pack || '—'}</td>
                  {cols.map((c) => <td key={c.label} className={`py-3 px-2 ${c.strong ? 'font-bold text-blue-300' : 'text-gray-300'}`}>{c.get(e.run)}</td>)}
                  <td className="py-3 px-2 border-l border-gray-800 text-gray-400">{(mode === 'ROLL' ? e.run.device : e.run.track) || '—'}</td>
                  <td className="py-3 px-2 text-gray-400">{fmtDate(e.run.run_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-gray-500 mt-4">
            Ranked by the {SPEED_RANKED(mode) ? 'highest final speed' : 'lowest time'} of the {EVENT[mode]}{mode === 'EIGHTH' ? ' — includes the 1/8 split of longer passes' : mode === 'QUARTER' ? ' — includes the 1/4 split of longer passes' : ''}. US list = passes stored in the US app · BR list = passes stored in the BR app. Baselines are excluded. BR cars have no ride page in this app, so their rows don&apos;t open.
          </p>
        </div>
      )}
    </>
  )
}
