// SERVER-ONLY — DUTIES DONE, todo dia às 20h de Orlando, no grupo GZ28US - STAFF.
//
// Márcio 07/12/2026: «everyday, at 8pm Orlando time, send the duties done by the employee, marking him and thanking» → rascunho
// aprovado no chat → «Staff Group, build it».
//
// Uma mensagem POR COLABORADOR que finalizou (DONE) pelo menos uma duty no dia — dia sem nada finalizado não manda nada.
// Cada linha: carro — duty · tempo gasto NO DIA naquela duty (a mesma conta da folha por hora, lib/staffHours); no fim o total
// do dia dessas duties e o agradecimento. A marcação é de verdade: `@numero` no corpo vira o campo `mentions` (lib/waSend).
// Colaborador sem telefone sai com o nome, sem marcar. O número da própria instância (o Márcio) não entra.
//
// Trilha em data_fixes (check_key 'duties-done-report', row_id <staff>:<dia>), gravada ANTES do envio: uma por pessoa por dia;
// envio que falha fica FALHOU e não repete. O cron bate às 00:00 e 01:00 UTC (20h no horário de verão e no de inverno); só a
// batida que cai nas 20h de Orlando manda.
import { dutyCarLabel, dutyTextClean } from './utils'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadInputs } from './staffHourly.server'
import { intervalsFrom, unionByDuty, todayET, etMidnightMs, fmtHours } from './staffHours'
import { enviaUltra } from './waSend.server'
import { waSelfBlockReason } from './waSelfGuard.server'
import { phoneChat } from './staffDutyWatch.server'

const STAFF_GROUP_ID = '120363400165413030@g.us'   // GZ28US - STAFF
const TZ = 'America/New_York'
export const REPORT_HOUR_ET = 20

export const hourET = (nowMs: number) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(nowMs)))
const dayLabel = (ymd: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(ymd + 'T12:00:00Z'))

// state: DONE = finalizada hoje; PAUSED = trabalhada hoje e parada sem finalizar; RUNNING = cronômetro ligado na hora do relatório.
// TOTAL = todo o tempo trabalhado no dia (igual ao painel de horas), não só o das finalizadas — Márcio via Staff Duties, 23/12/2026.
export type DoneLine = { car: string | null; label: string; seconds: number; state?: 'DONE' | 'PAUSED' | 'RUNNING' }
export function doneText(day: string, mention: string, firstName: string, lines: DoneLine[]): string {
  const total = lines.reduce((t, l) => t + l.seconds, 0)
  return `✅ *DUTIES DONE — ${dayLabel(day)}*\n${mention}\n\n`
    + lines.map(l => `${l.state === 'PAUSED' ? '⏸' : l.state === 'RUNNING' ? '▶' : '•'} ${l.car ? l.car + ' — ' : ''}${dutyTextClean(l.label)} · ${fmtHours(l.seconds)}${l.state === 'PAUSED' ? ' (paused)' : l.state === 'RUNNING' ? ' (running)' : ''}`).join('\n')
    + `\n\n*Total today: ${fmtHours(total)}*\n\nThank you for the work today, ${firstName}! 🙏`
}

export async function runDutiesDoneReport(db: SupabaseClient, opts: { nowMs?: number; dry?: boolean } = {}): Promise<{ day: string; sent: string[]; skipped: string[]; errors: string[]; preview?: string[] }> {
  const nowMs = opts.nowMs ?? Date.now()
  const day = todayET(new Date(nowMs))
  const out = { day, sent: [] as string[], skipped: [] as string[], errors: [] as string[], preview: opts.dry ? [] as string[] : undefined }
  const from = etMidnightMs(day)
  const { data: dones, error } = await db.from('duty_events').select('staff_id').eq('action', 'DONE').gte('at', new Date(from).toISOString()).lte('at', new Date(nowMs).toISOString()).limit(5000)
  if (error) { out.errors.push(error.message); return out }
  const staffIds = [...new Set((dones || []).map(d => d.staff_id).filter(Boolean) as string[])]
  for (const staffId of staffIds) {
    try {
      const { data: st } = await db.from('staff').select('name, phone').eq('id', staffId).maybeSingle()
      const name = String(st?.name || 'Staff').trim()
      const chat = phoneChat(st?.phone || null)
      if (chat && waSelfBlockReason(chat)) { out.skipped.push(`${name}: own instance number`); continue }
      const { events, running } = await loadInputs(db, staffId, day)
      // duties que ESTA pessoa finalizou hoje (chave igual à do cronômetro: a duty, ou a descrição nas genéricas)
      const doneKeys = new Map<string, { at: number; label: string | null }>()   // chave → quando finalizou e o nome que a duty tinha ali
      for (const e of events) {
        if (e.action !== 'DONE' || e.staff_id !== staffId) continue
        const t = Date.parse(e.at)
        if (t >= from && t <= nowMs) doneKeys.set(e.duty_id || `desc:${e.staff_id || ''}:${e.description || ''}`, { at: t, label: e.description })
      }
      const u = unionByDuty(intervalsFrom(events, running, nowMs, staffId), from, nowMs)
      const stateOf = (d: { key: string; running: boolean }): 'DONE' | 'PAUSED' | 'RUNNING' => d.running ? 'RUNNING' : doneKeys.has(d.key) ? 'DONE' : 'PAUSED'
      const rank = { DONE: 0, PAUSED: 1, RUNNING: 2 }
      const lines: DoneLine[] = u.duties.filter(d => d.seconds > 0)
        .sort((a, b) => rank[stateOf(a)] - rank[stateOf(b)] || (doneKeys.get(a.key)?.at || 0) - (doneKeys.get(b.key)?.at || 0))
        .map(d => ({ car: dutyCarLabel(d.invoice_code, d.car_label) || null, label: (stateOf(d) === 'DONE' && doneKeys.get(d.key)!.label) || d.label, seconds: d.seconds, state: stateOf(d) }))
      if (!lines.some(l => l.state === 'DONE')) { out.skipped.push(`${name}: nothing with time today`); continue }
      const first = name.split(/\s+/)[0]
      const text = doneText(day, chat ? '@' + chat.replace(/\D/g, '') : `*${name}*`, first, lines)
      if (opts.dry) { out.preview!.push(text); continue }
      const key = `${staffId}:${day}`
      const { data: prev } = await db.from('data_fixes').select('id').eq('check_key', 'duties-done-report').eq('row_id', key).limit(1)
      if (prev && prev.length) { out.skipped.push(`${name}: already sent`); continue }
      const label = `${name} · ${lines.filter(l => l.state === 'DONE').length} done · ${fmtHours(lines.reduce((t, l) => t + l.seconds, 0))}`
      const { data: res, error: rErr } = await db.from('data_fixes').insert({ check_key: 'duties-done-report', table_name: 'staff', row_id: key, field: 'DONE_REPORT', old_value: null, new_value: 'ENVIADO', label: label.slice(0, 200) }).select('id').maybeSingle()
      if (rErr || !res) { out.errors.push(`${name}: log failed, not sent`); continue }
      const r = await enviaUltra(STAFF_GROUP_ID, text)
      if (!r.httpOk) {
        const err = r.error || `ultramsg ${r.status}`
        await db.from('data_fixes').update({ new_value: 'FALHOU', label: `${label} · send failed: ${err}`.slice(0, 200) }).eq('id', res.id)
        out.errors.push(`${name}: ${err}`)
      } else out.sent.push(label)
    } catch (e) { out.errors.push(String((e as Error).message || e).slice(0, 200)) }
  }
  return out
}
