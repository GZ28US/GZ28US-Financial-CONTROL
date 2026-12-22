'use client'

// ── 1/4 MILE · 1/8 MILE · 100-200 (Márcio, 10/10/2026) ───────────────────────────────────────────────────────────────
// «now let's build the 1/8, 1/4 and 100-200 pages … the Alcatraz performance receipts, that when scanned, builds the
// pulls … follow the same standards of the dyno page».
// The dyno page's standards, one for one: SCAN reads the receipt and SAVES the run by itself (the paper is the proof),
// then asks «REPORT THIS RUN TO WHATSAPP?» (group + optionally the client, by the client's preferred channel); every
// row has EDIT / REMOVE / SEND; the baseline (pack BoneStock/Stock) is pinned on top and the GAINS row measures the
// latest run against it (against the first run when there is no baseline); SEND … DATA builds the PDF, saves it in
// the car's Dropbox Performance folder and sends it to the reports group (+ client).
// Data: table track_runs (US bank, shared). One DRAG timeslip feeds BOTH the 1/8 tab (its 201 m split) and the 1/4 tab
// (its 402 m finish) — never duplicated. Stored metric (km/h, m); this app shows mph / ft.
// 1/2 MILE (Márcio, 21/12/2026 — Cronos Brasil timing): the same DRAG row also carries the 804 m finish (t804m_s,
// v804m_kmh) and feeds the 1/2 MILE tab. A row shows on a tab only when it has THAT distance's time, so a half-mile
// result never appears as an empty row on 1/8 or 1/4 nor enters their best / baseline / gains. position / event_name =
// the placing in a timed event. A Cronos row: kind 'DRAG', device 'CRONOS', document_url = the public result page
// (shown as a link, never sent as a file).
// EVERY CRONOS PASS, EVERY DISTANCE (Márcio, 21/12/2026 — stage 2: «como tem a aba do dyno com as puxadas de dyno, tem que
// ter isso nas abas de 1/2 milha, 1/4, etc… tudo que tiver de info nesta leitura da Cronos tem que ir pros rides»):
//   · two more finish distances, each with its own tab: 600 M (t603m_s / v603m_kmh — Cronos «Top Speed 600») and
//     1000 M (t1000m_s / v1000m_kmh — Cronos «Race 100-200 1000 m», a STANDING-START 1000 m pass: kind 'DRAG', never
//     the 100→200 km/h interval of the 100-200 tab, which stays kind 'ROLL' / t100_200_s);
//   · ONE ROW PER PASS. The pass's finish goes in the column of its distance and its intermediate times in the columns
//     of the shorter distances (a half-mile pass: t201m_s, t402m_s, t804m_s). Each tab lists every row that has a time
//     at ITS distance, so that pass also shows on 1/8 and 1/4, tagged «split of a 1/2 MILE pass» — never a second row;
//   · every tab LISTS EVERY PASS of the build (baseline pinned, then oldest → newest, the dyno page's order) with the
//     event data under the pack: placing, event, category, car number, lane, driver; plus date + time of day, place,
//     R/T, track time (ET), TOTAL (total_s = reaction + ET, the slip's «Soma» — Cronos «tempo total»), final speed and
//     the proof link (RESULT);
//   · valid = false is the switch: the pass is LISTED (greyed, with its status — the literal Cronos word in `status`)
//     but never wins 🏆, never enters GAINS, the PDF or the board/site. valid null/true counts.
//   · device: only the loader stamps 'CRONOS'; EDIT never touches it. A result link typed by hand stamps 'CRONOS' only
//     when the link's host is a Cronos one and the row has no device yet; any other link stays a private RESULT link
//     (shown here, never on the public site). A scanned slip's file is never replaced by the form.
// STANDING MILE (Márcio, 22/12/2026): one more finish distance with its own tab, MILE (1,609 m — t1609m_s / v1609m_kmh,
// MIGRATION_track_runs_milha_2212.sql). It is a TOP-SPEED event: best = the HIGHEST FINAL SPEED (SPEED_RANKED), and the
// time is often NOT published — a pass that only has the final speed is a full pass: it is saved, listed, ranked,
// goes in the PDF and in SEND DATA. So on the speed-ranked tabs (1/2 MILE, 600 M, MILE) a row is «at» a distance when
// it has that distance's time OR its final speed (see marked); on the other tabs it still takes the time.

import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BASE_PATH, toWaNumber, isBaselineName } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { fileForScan } from '@/lib/scanFile'
import { ReportGroupPicker } from '@/components/ReportGroupPicker'

export type TrackMode = 'QUARTER' | 'EIGHTH' | 'HALF' | 'M600' | 'M1000' | 'MILE' | 'ROLL'
// The tab label on the ride's performance page → the mode of this component (one place, both apps).
export const TRACK_TAB_MODE: Record<string, TrackMode> = { '1/4 MILE': 'QUARTER', '1/8 MILE': 'EIGHTH', '1/2 MILE': 'HALF', '600 M': 'M600', '1000 M': 'M1000', 'MILE': 'MILE', '100-200': 'ROLL' }

type Split = { to: number; s: number }
type Run = {
  id: string; ride_code: string; build_no: number; origin: string | null; kind: 'DRAG' | 'ROLL'
  pack: string | null; run_date: string | null; run_time: string | null; track: string | null; device: string | null
  driver: string | null; lane: string | null; category: string | null
  reaction_s: number | null; t60ft_s: number | null; t100m_s: number | null; t201m_s: number | null; v201m_kmh: number | null
  t302m_s: number | null; t402m_s: number | null; v402m_kmh: number | null; total_s: number | null
  // 1/2 mile + event placing (21/12/2026). Optional: a bank that has not run the migration yet returns rows without them.
  t804m_s?: number | null; v804m_kmh?: number | null; position?: number | null; event_name?: string | null
  // 600 m + 1000 m + car number + literal status (21/12/2026, stage 2). Optional for the same reason.
  t603m_s?: number | null; v603m_kmh?: number | null; t1000m_s?: number | null; v1000m_kmh?: number | null
  car_number?: string | null; status?: string | null
  // standing mile, 1,609 m (22/12/2026). Optional for the same reason. The time is often absent: the speed is the mark.
  t1609m_s?: number | null; v1609m_kmh?: number | null
  t100_200_s: number | null; splits: Split[] | null; distance_m: number | null; slope_pct: number | null
  temp_c: number | null; altitude_m: number | null; density_alt_m: number | null; valid: boolean | null
  document_url: string | null; created_at: string
}

const MPH_PER_KMH = 1 / 1.609344
const FT_PER_M = 1 / 0.3048
// ── O MESMO ARQUIVO VIVE NOS DOIS APPS (US e BR) — muda só esta linha e o cliente do banco (`db`, abaixo).
// US mostra mph / ft / °F; BR mostra km/h / m / °C. O banco é sempre métrico.
const DIALECT = 'US' as 'US' | 'BR'
const SPD = DIALECT === 'US' ? 'MPH' : 'KM/H'
const LEN = DIALECT === 'US' ? 'ft' : 'm'
const TMP = DIALECT === 'US' ? '°F' : '°C'
const spd = (kmh: number | null) => (kmh == null ? null : DIALECT === 'US' ? kmh * MPH_PER_KMH : kmh)
const len = (m: number | null) => (m == null ? null : DIALECT === 'US' ? m * FT_PER_M : m)
const temp = (c: number | null) => (c == null ? null : DIALECT === 'US' ? c * 9 / 5 + 32 : c)
// A tabela track_runs mora no banco US (compartilhada, como a dyno_pulls).
const db = supabase
const MODE_TITLE: Record<TrackMode, string> = { QUARTER: '1/4 MILE', EIGHTH: '1/8 MILE', HALF: '1/2 MILE', M600: '600 M', M1000: '1000 M', MILE: 'MILE', ROLL: '100-200 km/h' }
const MONTHS: [string, string][] = [
  ['01', 'January'], ['02', 'February'], ['03', 'March'], ['04', 'April'], ['05', 'May'], ['06', 'June'],
  ['07', 'July'], ['08', 'August'], ['09', 'September'], ['10', 'October'], ['11', 'November'], ['12', 'December'],
]
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))
// from 2008: timed-event results (Cronos) go back many seasons — a year missing here would show an old pass's date as blank on EDIT
const YEARS = Array.from({ length: new Date().getFullYear() - 2008 + 1 }, (_, i) => String(new Date().getFullYear() - i))

const n = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const isNumeric = (v: string) => v === '' || /^-?\d*\.?\d*$/.test(v)
const f3 = (v: number | null) => (v == null ? '—' : v.toFixed(3))
const f2 = (v: number | null) => (v == null ? '—' : v.toFixed(2))
const f1 = (v: number | null) => (v == null ? '—' : v.toFixed(1))
function fmtDate(d: string | null) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}
const isBase = (r: { pack: string | null }) => isBaselineName(r.pack)

// The headline figure of each page and how "better" reads.
const HEAD_KEY: Record<TrackMode, keyof Run> = { QUARTER: 't402m_s', EIGHTH: 't201m_s', HALF: 't804m_s', M600: 't603m_s', M1000: 't1000m_s', MILE: 't1609m_s', ROLL: 't100_200_s' }
const SPEED_KEY: Record<TrackMode, keyof Run | null> = { QUARTER: 'v402m_kmh', EIGHTH: 'v201m_kmh', HALF: 'v804m_kmh', M600: 'v603m_kmh', M1000: 'v1000m_kmh', MILE: 'v1609m_kmh', ROLL: null }
const HEAD_LABEL: Record<TrackMode, string> = { QUARTER: '1/4 ET', EIGHTH: '1/8 ET', HALF: '1/2 ET', M600: '600 M ET', M1000: '1000 M ET', MILE: 'MILE ET', ROLL: '100-200' }
const headline = (mode: TrackMode, r: Run): number | null => n(r[HEAD_KEY[mode]])
const speedOf = (mode: TrackMode, r: Run): number | null => { const k = SPEED_KEY[mode]; return k ? n(r[k]) : null }
// BEST BY FINAL SPEED (Márcio, 21/12/2026): the 1/2 MILE and the 600 M («Top Speed 600») are ranked by TRAP SPEED — the
// best pass is the one with the HIGHEST FINAL SPEED, not the lowest time. 1/8, 1/4, 1000 M and 100-200 stay lowest time.
// The standing MILE (22/12/2026) is ranked the same way — and there the time is often not published at all.
//   · a pass WITH a final speed always beats a pass that only has a time (a time alone cannot be ranked by speed);
//   · same speed → the lower time wins; still tied → the earlier pass keeps it;
//   · when NO pass on the tab has a speed, the tab falls back to the lowest time (the old rule).
// Every row on the tab is compared by the figures of THIS distance, a split of a longer pass included (as before).
const SPEED_RANKED: Record<TrackMode, boolean> = { QUARTER: false, EIGHTH: false, HALF: true, M600: true, M1000: false, MILE: true, ROLL: false }
const rankSpeed = (mode: TrackMode, r: Run): number | null => { const v = SPEED_RANKED[mode] ? speedOf(mode, r) : null; return v != null && v > 0 ? v : null }
// true = pass a is BETTER than pass b on this tab (strict: a tie keeps b, the earlier one).
const beats = (mode: TrackMode, a: Run, b: Run): boolean => {
  const sa = rankSpeed(mode, a), sb = rankSpeed(mode, b)
  if (sa != null || sb != null) {
    if (sa == null) return false
    if (sb == null) return true
    if (sa !== sb) return sa > sb
  }
  const ta = headline(mode, a), tb = headline(mode, b)
  return ta != null && (tb == null || ta < tb)
}
// A row is «at» a distance when it has that distance's TIME — or, on a speed-ranked tab, its FINAL SPEED: a top-speed
// result with no published time (the usual standing-mile result) is a full pass, never a row to hide or refuse.
const marked = (mode: TrackMode, r: Run): boolean => headline(mode, r) != null || rankSpeed(mode, r) != null
// The long distances: event data always shows under the pack and a pass reports as itself from its own tab.
const isLong = (m: TrackMode) => m === 'HALF' || m === 'M600' || m === 'M1000' || m === 'MILE'
// The drag distances, shortest → longest (metres · mode · short name). A pass's FINISH is the longest one it has a
// mark for (a time; on the speed-ranked distances, a time or a final speed); on the tab of a shorter distance the same row is an intermediate split of that pass.
const DRAG_MARKS: Array<[number, TrackMode, string]> = [[201, 'EIGHTH', '1/8'], [402, 'QUARTER', '1/4'], [603, 'M600', '600 m'], [804, 'HALF', '1/2'], [1000, 'M1000', '1000 m'], [1609, 'MILE', 'mile']]
const finishMode = (r: Run): TrackMode | null => { for (let i = DRAG_MARKS.length - 1; i >= 0; i--) if (marked(DRAG_MARKS[i][1], r)) return DRAG_MARKS[i][1]; return null }
// valid = false is the switch that keeps a pass out of best / gains / PDF (it stays listed, greyed). null counts.
const counts = (r: Run) => r.valid !== false
// A Cronos result page (the only kind of link that makes a hand-typed row a device 'CRONOS' row).
const isCronosUrl = (u: string) => { try { return /(^|\.)cronos[a-z0-9-]*\./i.test(new URL(u).hostname) } catch { return false } }
// document_url is either a FILE we stored (the scanned slip / report) or a LINK to a public result page (Cronos).
const isFileUrl = (u: string | null | undefined): u is string =>
  !!u && (/\/storage\/v1\/object\//.test(u) || /\.(pdf|jpe?g|png|webp|heic|heif|gif|bmp|tiff?)$/i.test(u.split('#')[0].split('?')[0]))
// A row that carries an event placing (position / event name) shows it, with its category and driver, under the pack.
const hasEvent = (r: Run) => r.position != null || !!r.event_name || !!r.car_number || String(r.device || '').toUpperCase() === 'CRONOS'
const belongs = (mode: TrackMode, r: Run) => (mode === 'ROLL' ? r.kind === 'ROLL' : r.kind === 'DRAG' && marked(mode, r))

// Columns per page. `better` drives the GAINS colour (time: lower is better; speed: higher).
type Col = { label: string; get: (r: Run) => number | null; fmt: (v: number | null) => string; better?: 'lower' | 'higher'; unit?: string }
// TOTAL = total_s: reaction + ET, the «Soma»/«Total» line of a slip and Cronos' «tempo total» (with reaction). No gain.
// It is the total of the WHOLE pass, so it shows only on the tab of the pass's finish distance — on a shorter tab the
// row is a split and that number next to the split's ET would read as «reaction + this ET», which it is not.
const totalCol = (m: TrackMode): Col => ({ label: 'TOTAL', get: (r) => (finishMode(r) === m ? n(r.total_s) : null), fmt: f3, unit: 's' })
const COLS: Record<TrackMode, Col[]> = {
  QUARTER: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '60 FT', get: (r) => n(r.t60ft_s), fmt: f3, better: 'lower', unit: 's' },
    { label: DIALECT === 'US' ? '330 FT' : '100 M', get: (r) => n(r.t100m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/8 ET', get: (r) => n(r.t201m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/8 ${SPD}`, get: (r) => spd(n(r.v201m_kmh)), fmt: f1, better: 'higher' },
    { label: DIALECT === 'US' ? '1000 FT' : '302 M', get: (r) => n(r.t302m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/4 ET', get: (r) => n(r.t402m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/4 ${SPD}`, get: (r) => spd(n(r.v402m_kmh)), fmt: f1, better: 'higher' },
    totalCol('QUARTER'),
  ],
  EIGHTH: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '60 FT', get: (r) => n(r.t60ft_s), fmt: f3, better: 'lower', unit: 's' },
    { label: DIALECT === 'US' ? '330 FT' : '100 M', get: (r) => n(r.t100m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/8 ET', get: (r) => n(r.t201m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/8 ${SPD}`, get: (r) => spd(n(r.v201m_kmh)), fmt: f1, better: 'higher' },
    totalCol('EIGHTH'),
  ],
  HALF: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '60 FT', get: (r) => n(r.t60ft_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/8 ET', get: (r) => n(r.t201m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/4 ET', get: (r) => n(r.t402m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/4 ${SPD}`, get: (r) => spd(n(r.v402m_kmh)), fmt: f1, better: 'higher' },
    { label: '1/2 ET', get: (r) => n(r.t804m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/2 ${SPD}`, get: (r) => spd(n(r.v804m_kmh ?? null)), fmt: f1, better: 'higher' },
    totalCol('HALF'),
  ],
  M600: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '1/8 ET', get: (r) => n(r.t201m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/4 ET', get: (r) => n(r.t402m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '600 M ET', get: (r) => n(r.t603m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `600 M ${SPD}`, get: (r) => spd(n(r.v603m_kmh ?? null)), fmt: f1, better: 'higher' },
    totalCol('M600'),
  ],
  M1000: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '1/8 ET', get: (r) => n(r.t201m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/4 ET', get: (r) => n(r.t402m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/2 ET', get: (r) => n(r.t804m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1000 M ET', get: (r) => n(r.t1000m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1000 M ${SPD}`, get: (r) => spd(n(r.v1000m_kmh ?? null)), fmt: f1, better: 'higher' },
    totalCol('M1000'),
  ],
  MILE: [
    { label: 'R/T', get: (r) => n(r.reaction_s), fmt: f3, unit: 's' },
    { label: '1/4 ET', get: (r) => n(r.t402m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: '1/2 ET', get: (r) => n(r.t804m_s), fmt: f3, better: 'lower', unit: 's' },
    { label: `1/2 ${SPD}`, get: (r) => spd(n(r.v804m_kmh ?? null)), fmt: f1, better: 'higher' },
    { label: 'MILE ET', get: (r) => n(r.t1609m_s ?? null), fmt: f3, better: 'lower', unit: 's' },
    { label: `MILE ${SPD}`, get: (r) => spd(n(r.v1609m_kmh ?? null)), fmt: f1, better: 'higher' },
    totalCol('MILE'),
  ],
  ROLL: [
    { label: '100-200', get: (r) => n(r.t100_200_s), fmt: f2, better: 'lower', unit: 's' },
    { label: `DIST (${LEN})`, get: (r) => len(n(r.distance_m)), fmt: f1, better: 'lower' },
    { label: 'SLOPE %', get: (r) => n(r.slope_pct), fmt: f2 },
    { label: `TEMP ${TMP}`, get: (r) => temp(n(r.temp_c)), fmt: f1 },
    { label: `DA (${LEN})`, get: (r) => len(n(r.density_alt_m)), fmt: (v) => (v == null ? '—' : Math.round(v).toString()) },
  ],
}

// Manual form fields per page (speeds typed in the app's unit — mph in US, km/h in BR — stored in km/h).
type FField = { key: string; label: string; speed?: boolean }
const FIELDS: Record<TrackMode, FField[]> = {
  QUARTER: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't60ft_s', label: '60 FT' }, { key: 't100m_s', label: DIALECT === 'US' ? '330 FT' : '100 M' },
    { key: 't201m_s', label: '1/8 ET' }, { key: 'v201m_kmh', label: `1/8 ${SPD}`, speed: true }, { key: 't302m_s', label: DIALECT === 'US' ? '1000 FT' : '302 M' },
    { key: 't402m_s', label: '1/4 ET' }, { key: 'v402m_kmh', label: `1/4 ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  EIGHTH: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't60ft_s', label: '60 FT' }, { key: 't100m_s', label: DIALECT === 'US' ? '330 FT' : '100 M' },
    { key: 't201m_s', label: '1/8 ET' }, { key: 'v201m_kmh', label: `1/8 ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  HALF: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't60ft_s', label: '60 FT' }, { key: 't201m_s', label: '1/8 ET' },
    { key: 't402m_s', label: '1/4 ET' }, { key: 'v402m_kmh', label: `1/4 ${SPD}`, speed: true },
    { key: 't804m_s', label: '1/2 ET' }, { key: 'v804m_kmh', label: `1/2 ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  M600: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't201m_s', label: '1/8 ET' }, { key: 't402m_s', label: '1/4 ET' },
    { key: 't603m_s', label: '600 M ET' }, { key: 'v603m_kmh', label: `600 M ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  M1000: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't201m_s', label: '1/8 ET' }, { key: 't402m_s', label: '1/4 ET' }, { key: 't804m_s', label: '1/2 ET' },
    { key: 't1000m_s', label: '1000 M ET' }, { key: 'v1000m_kmh', label: `1000 M ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  MILE: [
    { key: 'reaction_s', label: 'R/T' }, { key: 't402m_s', label: '1/4 ET' }, { key: 't804m_s', label: '1/2 ET' }, { key: 'v804m_kmh', label: `1/2 ${SPD}`, speed: true },
    { key: 't1609m_s', label: 'MILE ET' }, { key: 'v1609m_kmh', label: `MILE ${SPD}`, speed: true }, { key: 'total_s', label: 'TOTAL' },
  ],
  ROLL: [{ key: 't100_200_s', label: '100-200 (s)' }, { key: 'distance_m', label: 'DIST (m)' }],
}
// Columns born in stage 2 (MIGRATION_track_runs_cronos_distancias_2112.sql). Until a bank has run it, an empty value
// of one of these is simply not sent (see formRow) — the form keeps saving the old columns.
// The standing-mile pair (MIGRATION_track_runs_milha_2212.sql, 22/12/2026) follows the same rule.
const STAGE2_COLS = ['t603m_s', 'v603m_kmh', 't1000m_s', 'v1000m_kmh', 'car_number', 'status', 't1609m_s', 'v1609m_kmh']
// The event fields of the form — the same on every drag page (a timed-event result exists at every distance): placing,
// car number, event, category, driver, lane, time of day, VALID switch, literal status and the link to the public
// result page. The 100-200 page does not touch these columns.
type XField = {
  key: 'position' | 'car_number' | 'event_name' | 'category' | 'driver' | 'lane' | 'run_time' | 'valid' | 'status' | 'document_url'
  label: string; kind: 'int' | 'text' | 'url' | 'time' | 'lane' | 'valid'; hint: string
}
const EVENT_FIELDS: XField[] = [
  { key: 'position', label: 'POSITION', kind: 'int', hint: 'e.g. 1' },
  { key: 'car_number', label: 'CAR Nº', kind: 'text', hint: 'e.g. 128' },
  { key: 'event_name', label: 'EVENT', kind: 'text', hint: 'e.g. Half Mile Brasil' },
  { key: 'category', label: 'CATEGORY', kind: 'text', hint: 'class' },
  { key: 'driver', label: 'DRIVER / ENTRY', kind: 'text', hint: 'as entered' },
  { key: 'lane', label: 'LANE', kind: 'lane', hint: '' },
  { key: 'run_time', label: 'TIME OF DAY', kind: 'time', hint: 'HH:MM:SS' },
  { key: 'valid', label: 'VALID?', kind: 'valid', hint: '' },
  { key: 'status', label: 'STATUS', kind: 'text', hint: 'empty = plain valid pass' },
  { key: 'document_url', label: 'RESULT LINK', kind: 'url', hint: 'https://…' },
]
const XFIELDS: Record<TrackMode, XField[]> = { QUARTER: EVENT_FIELDS, EIGHTH: EVENT_FIELDS, HALF: EVENT_FIELDS, M600: EVENT_FIELDS, M1000: EVENT_FIELDS, MILE: EVENT_FIELDS, ROLL: [] }

type Client = { name: string | null; email: string | null; phone: string | null; country: string | null; preferred_message_method: string | null; instagram: string | null; facebook: string | null }

// O grupo do report é ESCOLHIDO a cada envio (Tcal US ou Ghost Performance — components/ReportGroupPicker.tsx, 18/10/2026).
export default function TrackSection({ mode, rideId, rideCode, rideName, rideTitle, buildNo, packName }: {
  mode: TrackMode; rideId: string; rideCode: string; rideName: string; rideTitle: string; buildNo: number; packName: string
}) {
  const [runs, setRuns] = useState<Run[]>([])
  const [loading, setLoading] = useState(true)
  const [car, setCar] = useState<{ brand: string | null; model: string | null; version: string | null; year: number | null } | null>(null)
  const [client, setClient] = useState<Client | null>(null)
  const emptyForm = () => ({ pack: packName || '', track: '', dmonth: '', dday: '', dyear: '', vals: {} as Record<string, string>, text: {} as Record<string, string> })
  const [form, setForm] = useState(emptyForm())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [scanning, setScanning] = useState(false)
  const scanRef = useRef<HTMLInputElement>(null)
  const colsSeen = useRef<Set<string> | null>(null) // the columns this bank's track_runs really has (from a loaded row)
  const [reportRun, setReportRun] = useState<Run | null>(null)
  const [reportToClient, setReportToClient] = useState(false)
  const [reportGroup, setReportGroup] = useState('')
  const [reporting, setReporting] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [sendToClient, setSendToClient] = useState(false)
  const [sendingData, setSendingData] = useState(false)
  const cols = COLS[mode]
  const title = MODE_TITLE[mode]

  useEffect(() => {
    ;(async () => {
      const { data: rideRow } = await supabase.from('rides').select('client_id, brand, model, version, year').eq('id', rideId).single()
      if (rideRow) {
        setCar({ brand: rideRow.brand, model: rideRow.model, version: rideRow.version, year: rideRow.year })
        if (rideRow.client_id) {
          const { data: c } = await supabase.from('clients').select('name, email, phone, country, preferred_message_method, instagram, facebook').eq('id', rideRow.client_id).single()
          if (c) setClient(c as Client)
        }
      }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps
  // The build's pack arrives async from the parent; fill only while the field is empty.
  useEffect(() => { if (packName) setForm((f) => (f.pack.trim() ? f : { ...f, pack: packName })) }, [packName])

  async function load() {
    const { data } = await db.from('track_runs').select('*').eq('ride_code', rideCode).eq('build_no', buildNo)
      .order('run_date', { ascending: true, nullsFirst: true }).order('created_at', { ascending: true })
    if (data?.length) colsSeen.current = new Set(Object.keys(data[0] as Record<string, unknown>))
    // same day → by the time of the pass (a Cronos event has many passes a day); the sort is stable, so rows without a
    // time keep the bank's order (created_at)
    // (a real, transitive order: date — none first, as the bank returns — then time of day — none first — then the
    // bank's order; a comparator that only answered for some pairs could leave two timed passes of a day swapped)
    setRuns(((data || []) as Run[]).filter((r) => belongs(mode, r)).sort((a, b) =>
      (a.run_date || '').localeCompare(b.run_date || '') || (a.run_time || '').localeCompare(b.run_time || '')))
    setLoading(false)
  }

  // Display order = the dyno page's: baseline pinned on top, then every run OLDEST → NEWEST.
  const ordered = (() => {
    const base = runs.find(isBase)
    return [...(base ? [base] : []), ...runs.filter((r) => r !== base)]
  })()
  // Only passes that COUNT (valid !== false) can be best, baseline of the gains or «latest».
  const nonBase = ordered.filter((r) => !isBase(r) && counts(r))
  const latest = nonBase[nonBase.length - 1] ?? null
  const reference = runs.find((r) => isBase(r) && counts(r)) ?? (nonBase.length > 1 ? nonBase[0] : null)
  // Best = lowest time; on 1/2 MILE, 600 M and MILE = highest final speed (see beats / SPEED_RANKED) — there a pass
  // that only has the speed competes too (see marked).
  const best = nonBase.reduce<Run | null>((b, r) => (!marked(mode, r) ? b : !b || beats(mode, r, b) ? r : b), null)

  function sheetTitle(): string {
    const carName = [car?.year, car?.brand, car?.model, car?.version].filter(Boolean).join(' ')
    return [carName, rideTitle].filter((s) => s && String(s).trim()).join(' — ')
  }

  // ---- SAVE ------------------------------------------------------------------------------------------------------
  async function uploadDoc(file: File): Promise<string | null> {
    const ext = file.name.split('.').pop() || 'jpg'
    const path = `track/${rideId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
    const { error } = await supabase.storage.from('dyno-charts').upload(path, file, { upsert: true })
    if (error) { alert('Receipt upload failed: ' + error.message); return null }
    return supabase.storage.from('dyno-charts').getPublicUrl(path).data.publicUrl
  }

  async function insertRun(row: Record<string, unknown>): Promise<Run | null> {
    const { data, error } = await db.from('track_runs').insert([{ ride_code: rideCode, build_no: buildNo, origin: DIALECT, ...row }]).select().single()
    if (error) { alert(error.message); return null }
    return data as Run
  }

  // SCAN: the receipt is the proof — it saves by itself, then offers the report (dyno standard, 17/ago/2026).
  async function handleScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setScanning(true)
    try {
      const { base64, mediaType } = await fileForScan(file)
      const res = await fetch(`${BASE_PATH}/api/scan-track`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ base64, mediaType: mediaType || 'application/octet-stream', filename: file.name }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || d.error) { alert(d.error || 'Scan failed.'); return }
      const documentUrl = await uploadDoc(file)
      if (!documentUrl) return
      const common = { pack: (form.pack.trim() || packName || '').trim() || null, run_date: d.date || null, run_time: d.time || null, document_url: documentUrl }
      const row = d.kind === 'DRAG'
        ? { ...common, kind: 'DRAG', track: d.track || null, driver: d.driver || null, lane: d.lane || null, category: d.category || null,
            reaction_s: d.reaction_s, t60ft_s: d.t60ft_s, t100m_s: d.t100m_s, t201m_s: d.t201m_s, v201m_kmh: d.v201m_kmh,
            t302m_s: d.t302m_s, t402m_s: d.t402m_s, v402m_kmh: d.v402m_kmh, total_s: d.total_s,
            // the 1/2-mile columns go only when the slip has them — an ordinary slip never names them
            ...(d.t804m_s != null ? { t804m_s: d.t804m_s, v804m_kmh: d.v804m_kmh ?? null } : {}),
            // the standing-mile columns the same way (a mile slip may print the final speed only)
            ...(d.t1609m_s != null || d.v1609m_kmh != null ? { t1609m_s: d.t1609m_s ?? null, v1609m_kmh: d.v1609m_kmh ?? null } : {}) }
        : { ...common, kind: 'ROLL', device: d.device || null, t100_200_s: d.t100_200_s, splits: d.splits || [], distance_m: d.distance_m,
            slope_pct: d.slope_pct, temp_c: d.temp_c, altitude_m: d.altitude_m, density_alt_m: d.density_alt_m, valid: d.valid }
      const saved = await insertRun(row)
      if (!saved) return
      await load()
      if (!belongs(mode, saved)) {
        alert(saved.kind === 'ROLL' ? 'Saved — it is a 100-200 report: see the 100-200 tab.' : `Saved — it is a timeslip: see the ${saved.t402m_s != null ? '1/4 MILE' : saved.t201m_s != null ? '1/8 MILE' : MODE_TITLE[finishMode(saved) ?? 'HALF']} tab.`)
      }
      if (d.note) alert(`Saved. Note from the scan: ${d.note}`)
      setReportToClient(false)
      setReportRun(saved)
    } catch (err) {
      alert('Scan failed: ' + String(err))
    } finally {
      setScanning(false)
    }
  }

  function formRow(): Record<string, unknown> | null {
    const out: Record<string, unknown> = {}
    const editing = editingId ? runs.find((r) => r.id === editingId) ?? null : null
    for (const fld of FIELDS[mode]) {
      const v = (form.vals[fld.key] || '').trim()
      // a speed the user did not touch keeps the stored figure: the form shows it rounded to 1 decimal (and in mph in the
      // US app), and writing that back would quietly change an official result on any unrelated EDIT
      if (fld.speed && editing) {
        const cur = n((editing as unknown as Record<string, unknown>)[fld.key])
        if (cur != null && v === spd(cur)!.toFixed(1)) { out[fld.key] = cur; continue }
      }
      const num = v === '' ? null : parseFloat(v)
      out[fld.key] = num == null || !Number.isFinite(num) ? null : fld.speed && DIALECT === 'US' ? Math.round(num / MPH_PER_KMH * 100) / 100 : num
    }
    const head = out[HEAD_KEY[mode] as string]
    // speed-ranked tabs (1/2 MILE, 600 M, MILE): the final speed alone is a complete result — the time is optional
    const headSpeed = SPEED_RANKED[mode] && SPEED_KEY[mode] ? n(out[SPEED_KEY[mode] as string]) : null
    if (head == null && !(headSpeed != null && headSpeed > 0)) {
      alert(`Enter the ${mode === 'ROLL' ? '100-200 time' : SPEED_RANKED[mode] ? `${MODE_TITLE[mode]} final speed (${SPD}) or the ${HEAD_LABEL[mode]}` : HEAD_LABEL[mode]}.`)
      return null
    }
    for (const x of XFIELDS[mode]) {
      const v = (form.text[x.key] || '').trim()
      if (x.kind === 'int') {
        const p = v === '' ? null : parseInt(v, 10)
        if (p != null && !(Number.isInteger(p) && p > 0)) { alert(`${x.label} must be a whole number (1, 2, 3…).`); return null }
        out[x.key] = p
      } else if (x.kind === 'url') {
        // a scanned slip (a FILE in our storage) is the proof of that row: the form never replaces it
        if (isFileUrl(editing?.document_url)) continue
        if (v && !/^https?:\/\/\S+$/i.test(v)) { alert(`${x.label} must be a full link (https://…).`); return null }
        out[x.key] = v || null
        // device 'CRONOS' is what lets a result link reach the public site: stamped by hand only for a Cronos page,
        // and only on a row that has no device yet. A row that already is CRONOS keeps it (device is never sent).
        if (v && !editing?.device && isCronosUrl(v)) out.device = 'CRONOS'
      } else if (x.kind === 'time') {
        if (v && !/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d([.,]\d{1,3})?)?$/.test(v)) { alert(`${x.label} must be HH:MM or HH:MM:SS.`); return null }
        out[x.key] = v || null
      } else if (x.kind === 'valid') {
        out.valid = v === 'yes' ? true : v === 'no' ? false : null
      } else out[x.key] = v || null
    }
    // a status typed with VALID? left open = a pass that does not count (the status exists to say why)
    if (out.status && out.valid == null) out.valid = false
    for (const k of STAGE2_COLS) if (k in out && out[k] == null && !colsSeen.current?.has(k)) delete out[k]
    return {
      ...out,
      pack: form.pack.trim() || null,
      run_date: form.dyear && form.dmonth && form.dday ? `${form.dyear}-${form.dmonth}-${form.dday}` : null,
      ...(mode === 'ROLL' ? { kind: 'ROLL', device: form.track.trim() || null } : { kind: 'DRAG', track: form.track.trim() || null }),
    }
  }

  async function addRun() {
    const row = formRow()
    if (!row) return
    setSaving(true)
    try {
      const saved = await insertRun(row)
      if (!saved) return
      setForm(emptyForm())
      await load()
      setReportToClient(false)
      setReportRun(saved)
    } finally { setSaving(false) }
  }

  function startEdit(r: Run) {
    const m = (r.run_date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
    const vals: Record<string, string> = {}
    for (const fld of FIELDS[mode]) {
      const v = n((r as unknown as Record<string, unknown>)[fld.key])
      vals[fld.key] = v == null ? '' : fld.speed ? spd(v)!.toFixed(1) : String(v)
    }
    const text: Record<string, string> = {}
    for (const x of XFIELDS[mode]) {
      const v = (r as unknown as Record<string, unknown>)[x.key]
      text[x.key] = x.kind === 'valid' ? (v === true ? 'yes' : v === false ? 'no' : '')
        : x.kind === 'url' && isFileUrl(r.document_url) ? ''
        : v == null ? '' : String(v)
    }
    setForm({ pack: r.pack || '', track: (mode === 'ROLL' ? r.device : r.track) || '', dmonth: m ? m[2] : '', dday: m ? m[3] : '', dyear: m ? m[1] : '', vals, text })
    setEditingId(r.id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveEdit() {
    if (!editingId) return
    const row = formRow()
    if (!row) return
    delete row.kind
    setSaving(true)
    try {
      const { error } = await db.from('track_runs').update(row).eq('id', editingId)
      if (error) { alert(error.message); return }
      setEditingId(null)
      setForm(emptyForm())
      load()
    } finally { setSaving(false) }
  }

  async function removeRun(r: Run) {
    // One timeslip feeds every drag tab it has a mark for — say so before it disappears from the other ones too.
    const tabs = r.kind === 'DRAG' ? DRAG_MARKS.filter(([, m]) => marked(m, r)).map(([, m]) => MODE_TITLE[m]) : []
    if (!window.confirm(tabs.length > 1 ? `Remove this run? It is the same timeslip on the ${tabs.join(' and the ')} tabs — it leaves ${tabs.length === 2 ? 'both' : 'all of them'}.` : 'Remove this run?')) return
    const { error } = await db.from('track_runs').delete().eq('id', r.id)
    if (error) { alert(error.message); return }
    setRuns((prev) => prev.filter((x) => x.id !== r.id))
  }

  // ---- REPORTS -----------------------------------------------------------------------------------------------------
  function runReport(r: Run): string {
    // A drag row reports as its longest classic distance (1/4, else 1/8); as 1/2 MILE when sent from that tab or when
    // the half mile is all it has.
    // The long distances (1/2, 600 m, 1000 m, mile) report as themselves from their own tab.
    const m: TrackMode = r.kind === 'ROLL' ? 'ROLL'
      : isLong(mode) && marked(mode, r) ? mode
      : r.t402m_s != null ? 'QUARTER' : r.t201m_s != null ? 'EIGHTH' : finishMode(r) ?? 'HALF'
    // every other mark of the same pass, in track order
    const marks: Array<[number, string]> = []
    const link = r.document_url && !isFileUrl(r.document_url) ? r.document_url : null
    const when = [r.run_date ? fmtDate(r.run_date) : null, r.run_time ? r.run_time.slice(0, 5) : null].filter(Boolean).join(' · ')
    // a mark with no time (a top-speed result) reads as the speed alone — never «— s»
    const at = (t: number | null, v: number | null) => (t == null ? (v != null ? `${f1(spd(v))} ${SPD.toLowerCase()}` : '—') : `${f3(t)} s${v != null ? ` @ ${f1(spd(v))} ${SPD.toLowerCase()}` : ''}`)
    if (r.kind === 'DRAG') {
      if (r.t302m_s != null) marks.push([302, `*${DIALECT === 'US' ? '1000 ft' : '302 m'}:* ${f3(n(r.t302m_s))} s`])
      for (const [d, mm, label] of DRAG_MARKS) if (mm !== m && marked(mm, r)) marks.push([d, `*${label}:* ${at(headline(mm, r), speedOf(mm, r))}`])
      marks.sort((a, b) => a[0] - b[0])
    }
    const lines: Array<string | null> = m === 'ROLL'
      ? [
          '🏁 *100-200 km/h*',
          rideTitle ? `*Ride:* ${rideTitle}` : null,
          r.pack ? `*Pack:* ${r.pack}` : null,
          `*Time:* ${f2(n(r.t100_200_s))} s${r.valid === true ? ' ✅ valid' : r.valid === false ? ' ❌ invalid' : ''}`,
          r.distance_m != null ? `*Distance:* ${f1(len(n(r.distance_m)))} ${LEN}${DIALECT === 'US' ? ` (${f2(n(r.distance_m))} m)` : ''}` : null,
          r.slope_pct != null ? `*Slope:* ${f2(n(r.slope_pct))}%` : null,
          r.temp_c != null || r.density_alt_m != null
            ? `*Conditions:* ${r.temp_c != null ? `${f1(temp(n(r.temp_c)))}${TMP}` : ''}${r.altitude_m != null ? ` · alt ${Math.round(len(n(r.altitude_m))!)} ${LEN}` : ''}${r.density_alt_m != null ? ` · DA ${Math.round(len(n(r.density_alt_m))!)} ${LEN}` : ''}`
            : null,
          r.splits?.length ? `*Splits:* ${r.splits.map((s) => `100-${s.to} ${f2(s.s)}`).join(' · ')}` : null,
          when ? `*Date:* ${when}` : null,
          r.device ? `*Device:* ${r.device}` : null,
        ]
      : [
          `🏁 *${MODE_TITLE[m]} PASS*`,
          rideTitle ? `*Ride:* ${rideTitle}` : null,
          r.pack ? `*Pack:* ${r.pack}` : null,
          `*${headline(m, r) == null ? 'Final speed' : 'ET'}:* ${at(headline(m, r), speedOf(m, r))}`,
          !counts(r) || r.status ? `*Status:* ${r.status || 'not valid'}${counts(r) ? '' : ' ❌'}` : null,
          r.position != null ? `*Position:* ${r.position}` : null,
          r.t60ft_s != null ? `*60 ft:* ${f3(n(r.t60ft_s))} s` : null,
          r.t100m_s != null ? `*${DIALECT === 'US' ? '330 ft' : '100 m'}:* ${f3(n(r.t100m_s))} s` : null,
          ...marks.map((x) => x[1]),
          r.reaction_s != null ? `*R/T:* ${f3(n(r.reaction_s))} s` : null,
          r.total_s != null ? `*Total (R/T + ET):* ${f3(n(r.total_s))} s` : null,
          r.event_name ? `*Event:* ${r.event_name}` : null,
          r.category && (isLong(m) || hasEvent(r)) ? `*Category:* ${r.category}` : null,
          r.car_number ? `*Car nº:* ${r.car_number}` : null,
          when ? `*Date:* ${when}` : null,
          r.track ? `*Track:* ${r.track}` : null,
          link ? `*Result:* ${link}` : null,
        ]
    return lines.filter(Boolean).join('\n') + '\n\nSent by GZ28 Control App'
  }
  const docName = (r: Run) => `${r.kind === 'ROLL' ? '100-200-report' : 'timeslip'}.${(r.document_url || '').split('?')[0].split('.').pop() || 'jpg'}`

  async function sendWa(payload: Record<string, unknown>): Promise<boolean> {
    try {
      const res = await fetch(`${BASE_PATH}/api/whatsapp`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify(payload) })
      const d = await res.json().catch(() => ({}))
      if (!d.ok) { alert('WhatsApp send failed: ' + (d?.detail?.error ? JSON.stringify(d.detail.error) : (d.error || `HTTP ${res.status}`))); return false }
      return true
    } catch (e) { alert('WhatsApp send failed: ' + String(e)); return false }
  }

  async function confirmReport() {
    if (!reportRun || !reportGroup) return
    setReporting(true)
    try {
      const body = runReport(reportRun)
      // only a stored FILE travels as an attachment; a result-page link is already a line of the text
      const file = isFileUrl(reportRun.document_url) ? reportRun.document_url : null
      const doc = file ? { documentUrl: file, filename: docName(reportRun) } : {}
      const ok = await sendWa({ toGroupName: reportGroup, body, ...doc })
      if (ok && reportToClient) await sendToClientChannel(body, file, doc, `${title} run`)
    } finally {
      setReporting(false)
      setReportRun(null)
      setReportGroup('')
    }
  }

  // The client's preferred channel — same routing as the dyno page.
  async function sendToClientChannel(body: string, link: string | null, doc: Record<string, unknown>, subjectLabel: string) {
    if (!client) { alert('This ride has no client on file — only the group was sent.'); return }
    const method = client.preferred_message_method || 'WhatsApp'
    const plain = body.replace(/\*/g, '') + (link ? `\n\nReceipt: ${link}` : '')
    if (method === 'WhatsApp') {
      const to = toWaNumber(client.phone, client.country)
      if (!to) { alert('Sent to the group. The client has no WhatsApp number on file.'); return }
      if (await sendWa({ to, body, ...doc })) alert(`Sent to ${client.name || 'client'} via WhatsApp.`)
      return
    }
    if (method === 'SMS') { window.location.href = `sms:${client.phone || ''}?&body=${encodeURIComponent(plain)}`; return }
    if (method === 'E-Mail') {
      const subject = `${subjectLabel}${rideTitle ? ` — ${rideTitle}` : ''}`
      window.location.href = `mailto:${client.email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`
      return
    }
    try { await navigator.clipboard.writeText(plain) } catch { /* clipboard may be blocked */ }
    if (method === 'Instagram') {
      const h = (client.instagram || '').replace(/^@/, '').trim()
      window.open(h ? `https://instagram.com/${h}` : 'https://www.instagram.com/direct/inbox/', '_blank')
      alert('Text copied. Open the client’s Instagram DM and paste to send.')
      return
    }
    if (method === 'Facebook') {
      const fb = (client.facebook || '').trim()
      const url = !fb ? 'https://www.facebook.com/messages/' : /^https?:\/\//i.test(fb) ? fb : fb.includes('facebook.com') ? `https://${fb.replace(/^\/+/, '')}` : `https://www.facebook.com/${fb.replace(/^@/, '')}`
      window.open(url, '_blank')
      alert('Text copied. Open the client’s Facebook / Messenger and paste to send.')
      return
    }
    alert(`This client prefers ${method}, which can't be sent automatically.\nThe text was copied to your clipboard — paste it into ${method}.`)
  }

  // ---- PDF (same sheet look as the DynoData RECEIPT) ---------------------------------------------------------------
  async function loadLogo(): Promise<{ data: string; w: number; h: number } | null> {
    try {
      const img = new window.Image()
      img.crossOrigin = 'anonymous'
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = `${BASE_PATH}/logo_gz28.jpg` })
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
      const ctx = c.getContext('2d'); if (!ctx) return null
      ctx.drawImage(img, 0, 0)
      return { data: c.toDataURL('image/jpeg', 0.92), w: img.naturalWidth, h: img.naturalHeight }
    } catch { return null }
  }

  function gainOf(col: Col, a: Run, b: Run): number | null {
    const va = col.get(a), vb = col.get(b)
    return va == null || vb == null ? null : va - vb
  }

  async function buildPdf(): Promise<Blob> {
    const { jsPDF } = await import('jspdf')
    const autoTable = (await import('jspdf-autotable')).default
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const pageW = doc.internal.pageSize.getWidth()
    const logo = await loadLogo()
    if (logo) { const s = Math.min(48 / logo.w, 17 / logo.h); doc.addImage(logo.data, 'JPEG', 8, 5, logo.w * s, logo.h * s) }
    doc.setFont('helvetica', 'italic'); doc.setFontSize(13); doc.setTextColor(20, 20, 20)
    doc.text(sheetTitle() || title, pageW / 2, 12, { align: 'center', maxWidth: pageW - 120 })
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(120, 120, 120)
    doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), pageW / 2, 17.5, { align: 'center' })
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(20, 20, 20)
    doc.text(`${title} — TIMES IN SECONDS, SPEEDS IN ${SPD}`, pageW - 8, 20, { align: 'right' })
    const WHITE: [number, number, number] = [255, 255, 255]
    const BLUE: [number, number, number] = [36, 51, 194]
    const body = ordered.filter(counts).map((r) => [
      { content: isBase(r) ? (r.pack || 'BoneStock') : (r.pack || '—'), styles: { fontStyle: 'bold', fillColor: WHITE, textColor: [40, 40, 40] } },
      { content: fmtDate(r.run_date), styles: { fillColor: WHITE, textColor: [80, 80, 80] } },
      ...cols.map((c) => ({ content: c.fmt(c.get(r)), styles: { fillColor: r === best ? [0, 140, 70] : BLUE, textColor: WHITE, fontStyle: 'bold' } })),
    ])
    const foot = reference && latest && reference !== latest
      ? [[
          { content: `GAINS (${isBase(reference) ? 'baseline' : 'first run'} → latest)`, colSpan: 2, styles: { fillColor: [0, 0, 0], textColor: WHITE, fontStyle: 'bold' } },
          ...cols.map((c) => { const g = c.better ? gainOf(c, latest, reference) : null; return { content: g == null ? '—' : (g > 0 ? '+' : '') + c.fmt(g), styles: { fillColor: [0, 0, 0], textColor: [46, 204, 113], fontStyle: 'bold' } } }),
        ]]
      : undefined
    autoTable(doc, {
      startY: 22,
      head: [['PACK', 'DATE', ...cols.map((c) => c.label)]],
      body: body as never, foot: foot as never,
      theme: 'grid',
      styles: { fontSize: 9, halign: 'center', valign: 'middle', cellPadding: 2.6, lineColor: [150, 150, 150], lineWidth: 0.2 },
      headStyles: { fillColor: [224, 224, 224], textColor: [55, 55, 55], fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 55 } },
      margin: { left: 8, right: 8 },
    })
    // 100-200: the best run's split ladder under the table.
    if (mode === 'ROLL' && best?.splits?.length) {
      const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60) + 8
      autoTable(doc, {
        startY: y,
        head: [best.splits.map((s) => `100-${s.to}`)],
        body: [best.splits.map((s) => f2(s.s))],
        theme: 'grid',
        styles: { fontSize: 8.5, halign: 'center', cellPadding: 2 },
        headStyles: { fillColor: [224, 224, 224], textColor: [55, 55, 55], fontStyle: 'bold' },
        margin: { left: 8, right: 8 },
      })
    }
    return doc.output('blob')
  }

  async function confirmSendData() {
    if (!reportGroup) return
    setSendingData(true)
    try {
      const blob = await buildPdf()
      const rideLabel = (rideTitle || sheetTitle() || title).replace(/\s*—\s*/g, ' ').trim()
      const fileLabel = `GZ28 V8 SpeedShop ${title.replace('/', '-')} RECEIPT - ${rideLabel}`
      const filename = `${fileLabel}.pdf`
      const slug = fileLabel.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'track-data'
      const path = `reports/${rideId}/${slug}-${Date.now()}.pdf`
      const { error } = await supabase.storage.from('dyno-charts').upload(path, blob, { upsert: true, contentType: 'application/pdf' })
      if (error) { alert('PDF upload failed: ' + error.message); return }
      const url = supabase.storage.from('dyno-charts').getPublicUrl(path).data.publicUrl
      // Dropbox Performance folder — best effort, the WhatsApp still goes out.
      try {
        const b64: string = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.onerror = reject; r.readAsDataURL(blob) })
        await fetch(`${BASE_PATH}/api/ride-folder`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ action: 'upload', zone: DIALECT, code: rideCode, name: rideName, filename, subfolder: 'Performance', contentBase64: b64 }) })
      } catch { /* non-fatal */ }
      const etHead = cols.find((c) => c.label === HEAD_LABEL[mode]) ?? cols.find((c) => c.better === 'lower')!
      // 1/2 MILE · 600 M · MILE: the mark is the FINAL SPEED — BEST and FROM … TO read in speed (gain = speed increase). When the
      // best has no speed, or the reference / latest pass lacks it, that line falls back to the time, as on the other tabs.
      const spHead = SPEED_RANKED[mode] ? cols.find((c) => c.label === `${HEAD_LABEL[mode].replace(/ ET$/, '')} ${SPD}`) ?? null : null
      const bestSpeed = best ? rankSpeed(mode, best) : null
      const head = spHead && reference && latest && rankSpeed(mode, reference) != null && rankSpeed(mode, latest) != null ? spHead : etHead
      const gainUnit = head === spHead ? SPD.toLowerCase() : 's'
      const lines = [
        `🏁 *GZ28${DIALECT} · ${title} RECEIPT:*`,
        sheetTitle() ? `*${sheetTitle()}*` : null,
        best && bestSpeed != null
          ? `BEST: *${f1(spd(bestSpeed))} ${SPD.toLowerCase()}*${headline(mode, best) != null ? ` in ${etHead.fmt(headline(mode, best))} s` : ''}${best.run_date ? ` (${fmtDate(best.run_date)})` : ''}`
          : best ? `BEST: *${etHead.fmt(headline(mode, best))} s*${mode !== 'ROLL' ? (() => { const v = speedOf(mode, best); return v != null ? ` @ ${f1(spd(v))} ${SPD.toLowerCase()}` : '' })() : ''}${best.run_date ? ` (${fmtDate(best.run_date)})` : ''}` : null,
        // no FROM … TO line when one of the two passes lacks that figure (a speed-only pass against a time-only one)
        reference && latest && reference !== latest && head.get(reference) != null && head.get(latest) != null
          ? `${head.label}: FROM ${head.fmt(head.get(reference))} TO *${head.fmt(head.get(latest))}* - GAIN: *${(() => { const g = gainOf(head, latest, reference); return g == null ? '—' : (g > 0 ? '+' : '') + head.fmt(g) + ' ' + gainUnit })()}*`
          : null,
      ].filter(Boolean).join('\n') + '\n\nSent by GZ28 Control App'
      if (!(await sendWa({ toGroupName: reportGroup, body: lines, documentUrl: url, filename }))) return
      if (sendToClient) await sendToClientChannel(lines, url, { documentUrl: url, filename }, `GZ28${DIALECT} ${title} RECEIPT`)
    } catch (e) {
      alert('Could not generate/send the data: ' + String(e))
    } finally {
      setSendingData(false)
      setSendOpen(false)
      setReportGroup('')
    }
  }

  // ---- RENDER ------------------------------------------------------------------------------------------------------
  const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-2xl px-4 py-3 text-lg'
  const placeLabel = mode === 'ROLL' ? 'DEVICE' : 'TRACK'

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-3xl p-6">
      {reportRun && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-md flex flex-col gap-5">
            <h2 className="text-2xl font-bold">REPORT THIS RUN TO WHATSAPP?</h2>
            <ReportGroupPicker value={reportGroup} onChange={setReportGroup} disabled={reporting} />
            <pre className="text-xs text-gray-400 whitespace-pre-wrap bg-black/40 rounded-xl p-3 max-h-60 overflow-y-auto">{runReport(reportRun).replace(/\*/g, '')}</pre>
            <label className="flex items-center gap-3 text-lg cursor-pointer">
              <input type="checkbox" checked={reportToClient} onChange={(e) => setReportToClient(e.target.checked)} className="w-5 h-5 accent-green-600" />
              Send to the client too?
            </label>
            {reportToClient && !client && <p className="text-sm text-yellow-400">This ride has no client on file — only the group report will be sent.</p>}
            <div className="flex gap-3 pt-1">
              <button onClick={() => { setReportRun(null); setReportGroup('') }} disabled={reporting} className="flex-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 px-5 py-3 rounded-2xl font-bold text-lg">SKIP</button>
              <button onClick={confirmReport} disabled={reporting || !reportGroup} className="flex-1 bg-green-700 hover:bg-green-600 disabled:opacity-50 px-5 py-3 rounded-2xl font-bold text-lg">{reporting ? 'SENDING…' : 'SEND'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Add / edit a run */}
      <div className="flex flex-wrap gap-3 items-start mb-6">
        <div className="flex-1 min-w-[160px]">
          <label className="block mb-1 text-sm text-gray-400 font-bold">PACK</label>
          <input value={form.pack} onChange={(e) => setForm({ ...form, pack: e.target.value })} className={inputClass} placeholder="e.g. Stage 2" />
        </div>
        {FIELDS[mode].map((fld) => (
          <div key={fld.key} className="w-28">
            <label className="block mb-1 text-sm text-gray-400 font-bold">{fld.label}</label>
            <input value={form.vals[fld.key] || ''} inputMode="decimal" onChange={(e) => { if (isNumeric(e.target.value)) setForm({ ...form, vals: { ...form.vals, [fld.key]: e.target.value } }) }} className={inputClass} placeholder="0" />
          </div>
        ))}
        {XFIELDS[mode].map((x) => {
          const setText = (v: string) => setForm({ ...form, text: { ...form.text, [x.key]: v } })
          // the scanned slip of the row being edited is its proof: the link field is locked on it
          const slipOnFile = x.kind === 'url' && !!editingId && isFileUrl(runs.find((r) => r.id === editingId)?.document_url)
          return (
            <div key={x.key} className={x.kind === 'int' || x.kind === 'lane' || x.kind === 'valid' ? 'w-28' : x.kind === 'time' || x.key === 'car_number' ? 'w-36' : 'min-w-[160px] flex-1'}>
              <label className="block mb-1 text-sm text-gray-400 font-bold">{x.label}</label>
              {x.kind === 'lane' ? (
                <select value={form.text[x.key] || ''} onChange={(e) => setText(e.target.value)} className={inputClass}>
                  <option value="">—</option>
                  <option value="Left">Left</option>
                  <option value="Right">Right</option>
                  {form.text[x.key] && !['Left', 'Right'].includes(form.text[x.key]) ? <option value={form.text[x.key]}>{form.text[x.key]}</option> : null}
                </select>
              ) : x.kind === 'valid' ? (
                <select value={form.text[x.key] || ''} onChange={(e) => setText(e.target.value)} className={inputClass}>
                  <option value="">—</option>
                  <option value="yes">YES</option>
                  <option value="no">NO</option>
                </select>
              ) : (
                <input value={form.text[x.key] || ''} disabled={slipOnFile} inputMode={x.kind === 'int' ? 'numeric' : undefined} onChange={(e) => { if (x.kind !== 'int' || /^\d{0,4}$/.test(e.target.value)) setText(e.target.value) }} className={`${inputClass} disabled:opacity-50`} placeholder={slipOnFile ? 'scanned slip on file' : x.hint} />
              )}
            </div>
          )
        })}
        <div className="min-w-[300px] flex-1">
          <label className="block mb-1 text-sm text-gray-400 font-bold">DATE</label>
          <div className="flex gap-2">
            <select value={form.dmonth} onChange={(e) => setForm({ ...form, dmonth: e.target.value })} className={inputClass}>
              <option value="">Month</option>
              {MONTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={form.dday} onChange={(e) => setForm({ ...form, dday: e.target.value })} className={inputClass}>
              <option value="">Day</option>
              {DAYS.map((d) => <option key={d} value={d}>{parseInt(d, 10)}</option>)}
            </select>
            <select value={form.dyear} onChange={(e) => setForm({ ...form, dyear: e.target.value })} className={inputClass}>
              <option value="">Year</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
        <div className="min-w-[160px]">
          <label className="block mb-1 text-sm text-gray-400 font-bold">{placeLabel}</label>
          <input value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value })} className={inputClass} placeholder={mode === 'ROLL' ? 'e.g. Dragy DRG69' : DIALECT === 'US' ? 'e.g. Orlando Speed World' : 'e.g. Velopark'} />
        </div>
        {editingId ? (
          <div className="flex gap-2">
            <div>
              <label className="block mb-1 text-sm font-bold invisible" aria-hidden="true">SAVE</label>
              <button onClick={saveEdit} disabled={saving} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-5 py-3 rounded-2xl font-bold text-lg">{saving ? 'SAVING…' : 'SAVE'}</button>
            </div>
            <div>
              <label className="block mb-1 text-sm font-bold invisible" aria-hidden="true">CANCEL</label>
              <button onClick={() => { setEditingId(null); setForm(emptyForm()) }} className="bg-gray-600 hover:bg-gray-500 px-5 py-3 rounded-2xl font-bold text-lg">CANCEL</button>
            </div>
          </div>
        ) : (
          <div>
            <label className="block mb-1 text-sm font-bold invisible" aria-hidden="true">ADD</label>
            <button onClick={addRun} disabled={saving} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-5 py-3 rounded-2xl font-bold text-lg">{saving ? 'SAVING…' : '+ ADD RUN'}</button>
          </div>
        )}
        <div>
          <label className="block mb-1 text-sm font-bold invisible" aria-hidden="true">SCAN</label>
          <button onClick={() => scanRef.current?.click()} disabled={scanning} className="bg-purple-700 hover:bg-purple-600 disabled:opacity-50 px-5 py-3 rounded-2xl font-bold text-lg">{scanning ? 'SCANNING…' : mode === 'ROLL' ? 'SCAN REPORT' : 'SCAN TIMESLIP'}</button>
          <input ref={scanRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={handleScan} />
        </div>
      </div>
      <p className="text-sm text-purple-300 -mt-3 mb-6">
        {mode === 'ROLL'
          ? '📷 SCAN REPORT reads the 100-200 km/h report (Dragy and the like) — time, splits, distance, slope and conditions — and saves the run by itself.'
          : '📷 SCAN TIMESLIP reads the slip and saves the run by itself. One slip feeds every drag tab it has a time for: its 1/8 split shows on 1/8 MILE, its 1/4 on 1/4 MILE, its 1/2 on 1/2 MILE, its mile on MILE.'}
      </p>

      {loading ? (
        <p className="text-lg text-gray-400">Loading...</p>
      ) : ordered.length === 0 ? (
        <p className="text-lg text-gray-400">No {title} runs recorded yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-gray-400 text-sm border-b border-gray-700">
                  <th className="py-2 pr-4 font-bold">PACK</th>
                  {cols.map((c) => <th key={c.label} className="py-2 pr-4 font-bold whitespace-nowrap">{c.label}</th>)}
                  <th className="py-2 pr-4 font-bold">DATE</th>
                  <th className="py-2 pr-4 font-bold">{placeLabel}</th>
                  <th className="py-2 pr-4 font-bold">DOC</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((r) => (
                  <tr key={r.id} className={`border-b border-gray-800 align-top ${isBase(r) ? 'bg-gray-800/40' : r === best ? 'bg-green-900/40' : ''} ${counts(r) ? '' : 'text-gray-500'}`}>
                    {/* HIGHLIGHT of the best pass (Márcio, 21/12/2026): the 🏆 row also gets a green tint + a left accent bar. */}
                    <td className={`py-3 pr-4 font-bold ${isBase(r) ? 'text-amber-300' : ''} ${r === best ? 'shadow-[inset_4px_0_0_0_#4ade80] pl-3' : ''}`}>
                      {r.pack || '—'}{r === best ? <span className="ml-2 text-xs font-normal text-green-400">🏆 best{rankSpeed(mode, r) != null ? ' · top speed' : ''}</span> : null}
                      {mode !== 'ROLL' && (hasEvent(r) || (isLong(mode) && (r.category || r.driver || r.lane))) ? (
                        <div className="text-xs font-normal text-gray-400 mt-1">
                          {[r.position != null ? `P${r.position}` : null, r.event_name, r.category, r.car_number ? `car #${r.car_number}` : null, r.lane ? `lane ${r.lane}` : null, r.driver].filter(Boolean).join(' · ')}
                        </div>
                      ) : null}
                      {mode !== 'ROLL' && finishMode(r) && finishMode(r) !== mode ? <div className="text-xs font-normal text-gray-500 mt-1">split of a {MODE_TITLE[finishMode(r)!]} pass</div> : null}
                      {mode !== 'ROLL' && (!counts(r) || r.status) ? <div className={`text-xs font-bold mt-1 ${counts(r) ? 'text-gray-400' : 'text-red-400'}`}>{counts(r) ? '' : '❌ '}{r.status || 'not valid'}{counts(r) ? '' : ' — listed, does not count'}</div> : null}
                      {mode === 'ROLL' && r.splits?.length ? <div className="text-xs font-normal text-gray-500 mt-1">{r.splits.map((s) => `100-${s.to} ${f2(s.s)}`).join(' · ')}</div> : null}
                      {mode === 'ROLL' && r.valid != null ? <div className={`text-xs font-normal mt-1 ${r.valid ? 'text-green-400' : 'text-red-400'}`}>{r.valid ? '✅ valid' : '❌ invalid'}</div> : null}
                    </td>
                    {cols.map((c) => <td key={c.label} className="py-3 pr-4 whitespace-nowrap">{c.fmt(c.get(r))}</td>)}
                    <td className="py-3 pr-4 text-gray-400 whitespace-nowrap">{fmtDate(r.run_date)}{r.run_time ? <span className="block text-xs">{r.run_time.slice(0, 5)}</span> : null}</td>
                    <td className="py-3 pr-4 text-sm">{(mode === 'ROLL' ? r.device : r.track) || '—'}</td>
                    <td className="py-3 pr-4">{r.document_url ? <a href={r.document_url} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 underline font-bold">{isFileUrl(r.document_url) ? 'VIEW' : 'RESULT'}</a> : '—'}</td>
                    <td className="py-3 text-right">
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => startEdit(r)} className="bg-blue-700 hover:bg-blue-600 px-3 py-1 rounded-xl font-bold text-sm">EDIT</button>
                        <button onClick={() => removeRun(r)} className="bg-red-700 hover:bg-red-600 px-3 py-1 rounded-xl font-bold text-sm">REMOVE</button>
                        <button onClick={() => { setReportToClient(false); setReportRun(r) }} className="bg-green-700 hover:bg-green-600 px-3 py-1 rounded-xl font-bold text-sm">SEND</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {reference && latest && reference !== latest && (
                  <tr className="border-t-2 border-gray-600 bg-green-900/10">
                    <td className="py-3 pr-4 font-bold text-green-300">GAINS <span className="text-xs font-normal text-gray-400">({isBase(reference) ? 'baseline' : 'first run'} → latest)</span></td>
                    {cols.map((c) => {
                      const g = c.better ? gainOf(c, latest, reference) : null
                      const good = g != null && (c.better === 'lower' ? g < 0 : g > 0)
                      return <td key={c.label} className={`py-3 pr-4 font-bold ${g == null ? 'text-gray-500' : good ? 'text-green-400' : 'text-red-400'}`}>{g == null ? '—' : (g > 0 ? '+' : '') + c.fmt(g)}</td>
                    })}
                    <td colSpan={4}></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex justify-center mt-6">
            <button onClick={() => { setSendToClient(false); setSendOpen(true) }} className="bg-green-700 hover:bg-green-600 px-6 py-3 rounded-2xl font-bold text-lg">SEND {title} DATA</button>
          </div>
        </>
      )}

      {sendOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 w-full max-w-md flex flex-col gap-5">
            <h2 className="text-2xl font-bold">SEND {title} DATA TO WHATSAPP?</h2>
            <p className="text-sm text-gray-400">Generates the {title} sheet (every run + best + gains) as a PDF, saves it in the car&apos;s Dropbox Performance folder and sends it to the reports group.</p>
            <ReportGroupPicker value={reportGroup} onChange={setReportGroup} disabled={sendingData} />
            <label className="flex items-center gap-3 text-lg cursor-pointer">
              <input type="checkbox" checked={sendToClient} onChange={(e) => setSendToClient(e.target.checked)} className="w-5 h-5 accent-green-600" />
              Send to the client too?
            </label>
            <div className="flex gap-3 justify-end">
              <button onClick={() => { setSendOpen(false); setReportGroup('') }} disabled={sendingData} className="bg-gray-600 hover:bg-gray-500 disabled:opacity-50 px-6 py-3 rounded-2xl font-bold">SKIP</button>
              <button onClick={confirmSendData} disabled={sendingData || !reportGroup} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-6 py-3 rounded-2xl font-bold">{sendingData ? 'SENDING…' : 'SEND'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
