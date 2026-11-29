'use client'
// I-94 DA SEASON (28/11/2026, Márcio via Immigration Process). Uma season pode ter VÁRIOS I-94 em sequência (tabela season_i94s):
// entrada (ENTRY) → mudança de status (CHANGE_OF_STATUS, sem sair do país — caso do Márcio, B1/B2 → O1A em 27/08/2026) → extensão (EXTENSION).
// O VIGENTE é o de emissão mais recente. «Admit Until» é prazo duro: 1 dia de overstay queima o visto.
// Alerta do vigente: 60 dias (âmbar), 30 (laranja), vencido com a season aberta (vermelho); season fechada depois do prazo = OVERSTAY.
// Conferência de data: só no ENTRY a data de emissão é a chegada e tem de bater com o date_entry da season (change of status não bate, e
// não é erro). Datas puras comparadas como dias, sem fuso; «hoje» é o dia de Orlando. O PDF mora no bucket PRIVADO staff-docs.
import { useEffect, useState } from 'react'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { supabase } from '@/lib/supabase'

export type I94Row = { id?: string; season_id?: string; issued_by: 'ENTRY' | 'CHANGE_OF_STATUS' | 'EXTENSION'; issued_on: string | null; i94_number: string | null; i94_class: string | null
  admit_until: string | null; duration_of_status: boolean; checked_at: string | null; pdf_path: string | null }
export type SeasonDates = { id?: string; date_entry?: string | null; date_conclusion?: string | null }
export const ISSUED: Record<I94Row['issued_by'], string> = { ENTRY: 'entry', CHANGE_OF_STATUS: 'change of status', EXTENSION: 'extension' }

const todayOrlando = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
const days = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 864e5)
const br = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`
const stamp = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

// the VIGENT one: latest issue date (an undated row counts as oldest)
export const currentI94 = (rows: I94Row[]) => [...rows].sort((a, b) => String(b.issued_on || '').localeCompare(String(a.issued_on || '')))[0] || null

export type I94Level = 'none' | 'ok' | 'warn60' | 'warn30' | 'overdue' | 'overstayed' | 'left' | 'ds'
export function i94Status(r: I94Row | null, s: SeasonDates, today = todayOrlando()): { level: I94Level; text: string } {
  if (!r || (!r.i94_number && !r.admit_until && !r.duration_of_status)) return { level: 'none', text: 'não registrado' }
  if (r.duration_of_status) return { level: 'ds', text: 'D/S — duration of status (sem data-limite)' }
  const until = r.admit_until
  if (!until) return { level: 'none', text: 'sem «Admit Until»' }
  if (s.date_conclusion) {
    return s.date_conclusion <= until ? { level: 'left', text: `saiu em ${br(s.date_conclusion)}, dentro do prazo (${br(until)})` }
      : { level: 'overstayed', text: `OVERSTAY: saiu em ${br(s.date_conclusion)}, prazo era ${br(until)} (${days(until, s.date_conclusion)} dia(s) a mais)` }
  }
  const left = days(today, until)
  if (left < 0) return { level: 'overdue', text: `VENCIDO há ${-left} dia(s) (${br(until)}) — a pessoa ainda está nos EUA?` }
  if (left <= 30) return { level: 'warn30', text: `faltam ${left} dia(s) — admitido até ${br(until)}` }
  if (left <= 60) return { level: 'warn60', text: `faltam ${left} dias — admitido até ${br(until)}` }
  return { level: 'ok', text: `admitido até ${br(until)} (${left} dias)` }
}
// only an ENTRY I-94's issue date is the arrival — anything else legitimately differs from the season's entry
export function arrivalMismatch(r: I94Row, s: SeasonDates): string | null {
  if (r.issued_by !== 'ENTRY' || !r.issued_on || !s.date_entry || r.issued_on === s.date_entry) return null
  return `O I-94 de entrada diz chegada ${br(r.issued_on)}, mas a season entrou em ${br(s.date_entry)} — um dos dois está errado.`
}
const COLOR: Record<I94Level, string> = { none: 'text-gray-500', ok: 'text-green-400', warn60: 'text-amber-300', warn30: 'text-orange-400 font-bold',
  overdue: 'text-red-500 font-bold', overstayed: 'text-red-500 font-bold', left: 'text-gray-400', ds: 'text-sky-300' }

// O PDF mora no bucket PRIVADO staff-docs: abre por link assinado de 2 min (/api/staff-doc, só staff). A aba abre JÁ no clique.
export async function openStaffDoc(path: string) {
  const w = window.open('', '_blank')
  try {
    const r = await fetch(`${BASE_PATH}/api/staff-doc?path=${encodeURIComponent(path)}`, { headers: await sessionHeaders() })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.url) { w?.close(); alert('PDF: ' + (j.error || r.statusText)); return }
    if (w) w.location.href = j.url; else window.location.href = j.url
  } catch (e) { w?.close(); alert('PDF: ' + (e as Error).message) }
}

const line = (r: I94Row) => `${r.i94_number || '—'}${r.i94_class ? ` · ${r.i94_class}` : ''} · ${ISSUED[r.issued_by]}${r.issued_on ? ` ${br(r.issued_on)}` : ''}`

// ── DISPLAY (seasons list) ─────────────────────────────────────────────────────────────────────────────────────────────────
export default function SeasonI94({ season, rows }: { season: SeasonDates; rows: I94Row[] }) {
  const cur = currentI94(rows)
  const st = i94Status(cur, season)
  const old = cur?.checked_at ? days(String(cur.checked_at).slice(0, 10), todayOrlando()) : null
  const prev = rows.filter(r => r !== cur).sort((a, b) => String(b.issued_on || '').localeCompare(String(a.issued_on || '')))
  const mism = rows.map(r => arrivalMismatch(r, season)).filter(Boolean)
  return (
    <div className="mt-1">
      <p className={`text-lg ${COLOR[st.level]}`}>
        I-94{cur ? ` ${line(cur)}` : ''} — {st.text}
        {cur?.pdf_path && <> · <button onClick={() => openStaffDoc(cur.pdf_path!)} className="text-blue-400 hover:text-blue-300 underline">PDF</button></>}
      </p>
      {cur && st.level !== 'none' && (cur.checked_at
        ? <p className={`text-sm ${old != null && old > 30 && !season.date_conclusion ? 'text-amber-400' : 'text-gray-500'}`}>conferido em i94.cbp.dhs.gov em {stamp(cur.checked_at)}{old != null && old > 30 && !season.date_conclusion ? ` — há ${old} dias, conferir de novo` : ''}</p>
        : <p className="text-sm text-amber-400">nunca conferido em i94.cbp.dhs.gov — sem data de conferência o registro não vale</p>)}
      {prev.length > 0 && <p className="text-sm text-gray-500">anteriores: {prev.map(r => `${line(r)}${r.admit_until ? ` (até ${br(r.admit_until)})` : ''}`).join(' → ')}</p>}
      {mism.map((m, i) => <p key={i} className="text-sm font-bold text-red-400">{m}</p>)}
    </div>
  )
}

// ── EDITOR (edit season): one card per I-94, each saved on its own ────────────────────────────────────────────────────────
const blank = (): I94Row => ({ issued_by: 'ENTRY', issued_on: null, i94_number: null, i94_class: null, admit_until: null, duration_of_status: false, checked_at: null, pdf_path: null })
const inputCls = 'w-full bg-gray-800 border border-gray-600 rounded-xl px-3 py-3 text-lg'
const isDate = (d: string | null | undefined) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)
const dayOf = (iso: string | null) => iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso)) : ''

export function SeasonI94Editor({ season }: { season: SeasonDates & { id: string } }) {
  const [rows, setRows] = useState<I94Row[]>([])
  const [busy, setBusy] = useState<number | null>(null)
  const load = async () => {
    const { data } = await supabase.from('season_i94s').select('*').eq('season_id', season.id).order('issued_on', { ascending: true, nullsFirst: true })
    setRows((data || []) as I94Row[])
  }
  useEffect(() => { void load() }, [season.id])   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, patch: Partial<I94Row>) => setRows(rs => rs.map((r, k) => k === i ? { ...r, ...patch } : r))
  async function save(i: number) {
    const r = rows[i]
    setBusy(i)
    try {
      const row = { season_id: season.id, issued_by: r.issued_by, issued_on: isDate(r.issued_on) ? r.issued_on : null, i94_number: (r.i94_number || '').trim() || null,
        i94_class: (r.i94_class || '').trim().toUpperCase() || null, duration_of_status: r.duration_of_status, admit_until: !r.duration_of_status && isDate(r.admit_until) ? r.admit_until : null,
        checked_at: r.checked_at, pdf_path: r.pdf_path || null, updated_at: new Date().toISOString() }
      const { error } = r.id ? await supabase.from('season_i94s').update(row).eq('id', r.id) : await supabase.from('season_i94s').insert(row)
      if (error) { alert(error.message); return }
      await load()
    } finally { setBusy(null) }
  }
  async function remove(i: number) {
    const r = rows[i]
    if (!r.id) { setRows(rs => rs.filter((_, k) => k !== i)); return }
    if (!confirm(`Remove the I-94 ${r.i94_number || ''}?`)) return
    const { error } = await supabase.from('season_i94s').delete().eq('id', r.id)
    if (error) alert(error.message); else await load()
  }
  async function upload(i: number, file: File) {
    setBusy(i)
    try {
      const ext = (file.name.split('.').pop() || 'pdf').toLowerCase()
      const path = `staff/i94/${season.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('staff-docs').upload(path, file, { upsert: false, contentType: file.type || undefined })
      if (error) { alert('Upload failed: ' + error.message); return }
      set(i, { pdf_path: path })
    } finally { setBusy(null) }
  }
  const cur = currentI94(rows.filter(r => r.id))
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <label className="block text-lg font-bold">I-94 (this stay)</label>
        <button onClick={() => setRows(rs => [...rs, { ...blank(), issued_by: rs.length ? 'CHANGE_OF_STATUS' : 'ENTRY', issued_on: rs.length ? null : (season.date_entry || null) }])}
          className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-xl text-sm font-bold">+ ADD I-94</button>
      </div>
      <p className="text-sm text-gray-400">One stay can have several I-94s: the ENTRY one, then a new one at a CHANGE OF STATUS (no exit) or an EXTENSION. The current one is the latest issued. The class is the class of ADMISSION (B2, WT, O1A, F1…), not the visa class.</p>
      {rows.map((r, i) => {
        const st = r.id && cur && cur.id === r.id ? i94Status(r, season) : null
        const mism = arrivalMismatch(r, season)
        return (
          <div key={r.id || `new-${i}`} className={`rounded-xl border p-4 space-y-3 ${cur && cur.id === r.id ? 'border-teal-600' : 'border-gray-700'}`}>
            <div className="flex gap-2 flex-wrap">
              {(['ENTRY', 'CHANGE_OF_STATUS', 'EXTENSION'] as const).map(k => (
                <button key={k} onClick={() => set(i, { issued_by: k })} className={`px-3 py-2 rounded-xl text-sm font-bold border ${r.issued_by === k ? 'bg-teal-700 border-teal-400' : 'bg-gray-800 border-gray-700'}`}>{ISSUED[k].toUpperCase()}</button>
              ))}
              {cur && cur.id === r.id && <span className="text-sm text-teal-300 self-center">CURRENT</span>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block mb-1 text-sm text-gray-400">I-94 NUMBER</label><input value={r.i94_number || ''} onChange={e => set(i, { i94_number: e.target.value })} placeholder="290540040A5" className={inputCls} /></div>
              <div><label className="block mb-1 text-sm text-gray-400">CLASS OF ADMISSION</label><input value={r.i94_class || ''} onChange={e => set(i, { i94_class: e.target.value })} placeholder="B2" className={inputCls} /></div>
              <div><label className="block mb-1 text-sm text-gray-400">{r.issued_by === 'ENTRY' ? 'ARRIVAL / ISSUED DATE' : 'ISSUED DATE'}</label><input type="date" value={r.issued_on || ''} onChange={e => set(i, { issued_on: e.target.value || null })} className={inputCls} /></div>
              <div>
                <label className="block mb-1 text-sm text-gray-400">ADMIT UNTIL</label>
                {r.duration_of_status ? <p className="py-3 text-sky-300">D/S</p> : <input type="date" value={r.admit_until || ''} onChange={e => set(i, { admit_until: e.target.value || null })} className={inputCls} />}
              </div>
            </div>
            <label className="flex items-center gap-3"><input type="checkbox" checked={r.duration_of_status} onChange={e => set(i, { duration_of_status: e.target.checked })} className="w-5 h-5" /> D/S — duration of status (F and J: no date)</label>
            <div><label className="block mb-1 text-sm text-gray-400">CHECKED AT i94.cbp.dhs.gov ON</label>
              <input type="date" value={dayOf(r.checked_at)} onChange={e => set(i, { checked_at: e.target.value ? (dayOf(r.checked_at) === e.target.value ? r.checked_at : new Date(e.target.value + 'T17:00:00Z').toISOString()) : null })} className={inputCls} /></div>
            <div className="flex items-center gap-3 flex-wrap">
              <label className={`inline-flex items-center gap-2 bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded-xl font-bold ${busy === i ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}>
                {r.pdf_path ? '📎 REPLACE PDF' : '📎 ATTACH PDF'}
                <input type="file" accept=".pdf,image/*" className="hidden" disabled={busy === i} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(i, f) }} />
              </label>
              {r.pdf_path && <button onClick={() => openStaffDoc(r.pdf_path!)} className="text-blue-400 hover:text-blue-300 underline">open PDF</button>}
              <span className="text-xs text-gray-500">private — opens with a 2-minute signed link</span>
            </div>
            {mism && <p className="text-sm font-bold text-red-400">{mism}</p>}
            {st && st.level !== 'none' && <p className={`text-base font-bold ${COLOR[st.level]}`}>{st.text}</p>}
            <div className="flex gap-3">
              <button onClick={() => save(i)} disabled={busy === i} className="bg-green-700 hover:bg-green-600 px-4 py-2 rounded-xl font-bold disabled:opacity-60">{busy === i ? '…' : r.id ? 'SAVE I-94' : 'ADD I-94'}</button>
              <button onClick={() => remove(i)} className="text-red-400 hover:text-red-300 text-sm font-bold">✕ remove</button>
            </div>
          </div>
        )
      })}
      {!rows.length && <p className="text-gray-500">No I-94 recorded for this stay.</p>}
    </div>
  )
}
