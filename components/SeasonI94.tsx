'use client'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
// I-94 DA SEASON (28/11/2026, Márcio via Immigration Process). O «Admit Until» é prazo duro: 1 dia de overstay queima o visto.
// Alerta: 60 dias (âmbar), 30 dias (laranja), vencido com a pessoa ainda nos EUA (vermelho). Season encerrada antes do prazo = saiu a tempo.
// A chegada do I-94 é o date_entry da season (não há campo próprio): se a data do I-94 conferido divergir, é erro de lançamento — a tela de
// edição avisa. Datas puras (yyyy-mm-dd) são comparadas como texto/dias, sem fuso; «hoje» é o dia de Orlando.
export type I94 = { date_entry?: string | null; date_conclusion?: string | null; i94_number?: string | null; i94_class?: string | null; i94_admit_until?: string | null
  i94_duration_of_status?: boolean | null; i94_checked_at?: string | null; i94_pdf_path?: string | null }

// O PDF mora no bucket PRIVADO staff-docs (28/11/2026): abre por link assinado de 2 min (/api/staff-doc, só staff). A aba abre JÁ no clique
// (senão o bloqueador de pop-up barra) e recebe o endereço quando o link chega.
export async function openStaffDoc(path: string) {
  const w = window.open('', '_blank')
  try {
    const r = await fetch(`${BASE_PATH}/api/staff-doc?path=${encodeURIComponent(path)}`, { headers: await sessionHeaders() })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.url) { w?.close(); alert('PDF: ' + (j.error || r.statusText)); return }
    if (w) w.location.href = j.url; else window.location.href = j.url
  } catch (e) { w?.close(); alert('PDF: ' + (e as Error).message) }
}

const todayOrlando = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
const days = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 864e5)
const br = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`
const stamp = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

export type I94Level = 'none' | 'ok' | 'warn60' | 'warn30' | 'overdue' | 'overstayed' | 'left' | 'ds'
export function i94Status(s: I94, today = todayOrlando()): { level: I94Level; text: string; left?: number } {
  if (!s.i94_number && !s.i94_admit_until && !s.i94_duration_of_status) return { level: 'none', text: 'não registrado' }
  if (s.i94_duration_of_status) return { level: 'ds', text: 'D/S — duration of status (sem data-limite)' }
  const until = s.i94_admit_until
  if (!until) return { level: 'none', text: 'I-94 sem «Admit Until»' }
  if (s.date_conclusion) {
    return s.date_conclusion <= until ? { level: 'left', text: `saiu em ${br(s.date_conclusion)}, dentro do prazo (${br(until)})` }
      : { level: 'overstayed', text: `OVERSTAY: saiu em ${br(s.date_conclusion)}, prazo era ${br(until)} (${days(until, s.date_conclusion)} dia(s) a mais)` }
  }
  const left = days(today, until)
  if (left < 0) return { level: 'overdue', left, text: `VENCIDO há ${-left} dia(s) (${br(until)}) — a pessoa ainda está nos EUA?` }
  if (left <= 30) return { level: 'warn30', left, text: `faltam ${left} dia(s) — admitido até ${br(until)}` }
  if (left <= 60) return { level: 'warn60', left, text: `faltam ${left} dias — admitido até ${br(until)}` }
  return { level: 'ok', left, text: `admitido até ${br(until)} (${left} dias)` }
}
const COLOR: Record<I94Level, string> = { none: 'text-gray-500', ok: 'text-green-400', warn60: 'text-amber-300', warn30: 'text-orange-400 font-bold',
  overdue: 'text-red-500 font-bold', overstayed: 'text-red-500 font-bold', left: 'text-gray-400', ds: 'text-sky-300' }

export default function SeasonI94({ season }: { season: I94 }) {
  const st = i94Status(season)
  const old = season.i94_checked_at ? days(String(season.i94_checked_at).slice(0, 10), todayOrlando()) : null
  return (
    <div className="mt-1">
      <p className={`text-lg ${COLOR[st.level]}`}>
        I-94{season.i94_number ? ` ${season.i94_number}` : ''}{season.i94_class ? ` · ${season.i94_class}` : ''} — {st.text}
        {season.i94_pdf_path && <> · <button onClick={() => openStaffDoc(season.i94_pdf_path!)} className="text-blue-400 hover:text-blue-300 underline">PDF</button></>}
      </p>
      {st.level !== 'none' && (season.i94_checked_at
        ? <p className={`text-sm ${old != null && old > 30 && !season.date_conclusion ? 'text-amber-400' : 'text-gray-500'}`}>conferido em i94.cbp.dhs.gov em {stamp(season.i94_checked_at)}{old != null && old > 30 && !season.date_conclusion ? ` — há ${old} dias, conferir de novo` : ''}</p>
        : <p className="text-sm text-amber-400">nunca conferido em i94.cbp.dhs.gov — sem data de conferência o registro não vale</p>)}
    </div>
  )
}
