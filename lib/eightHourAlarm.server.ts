// SERVER-ONLY — ALARME DAS 8 HORAS, reforço por WhatsApp (Márcio 07/12/2026: «sim, pode ligar o reforço por WhatsApp»).
// A página /duties/self toca a sirene, mas só com a página aberta. Este robô manda os MESMOS dois avisos para o WhatsApp do
// próprio colaborador, que toca com a página fechada:
//   • meta − 20 min: «20 minutes to complete your 8 hours. Start wrapping up: put the tools away and clean your area before you leave.»
//   • na meta:        «8 hours completed today. Pause your duty and clock out.»
// Só season POR HORA ativa; meta = hours_per_day (8 se vazio). Tempo = a conta da folha por hora (lib/staffHours) + a duty
// genérica que está rodando (o trecho aberto mora no celular; aqui ele sai do último STARTED/RESUMED sem PAUSED/DONE depois).
// Um aviso de cada tipo por pessoa por dia (trilha em data_fixes, check_key 'eight-hour-alarm'). Sem telefone no cadastro: não
// manda para ninguém (nada de grupo). Roda de 2 em 2 minutos; com cronômetro rodando adianta 1 min para acertar no meio.
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadInputs } from './staffHourly.server'
import { intervalsFrom, unionByDuty, todayET, etMidnightMs, HOURLY_CAP_SECONDS, type Interval } from './staffHours'
import { sendWhats, phoneChat } from './staffDutyWatch.server'

export const WARN_BEFORE_SECONDS = 20 * 60
const hoursLabel = (target: number) => `${Math.round(target / 360) / 10} hours`
export const alarmText = (kind: 'WARN' | 'DONE', target: number) => kind === 'WARN'
  ? `⏰ *20 minutes to complete your ${hoursLabel(target)}.*\nStart wrapping up: put the tools away and clean your area before you leave.`
  : `⏰ *${hoursLabel(target)} completed today.*\nPause your duty and clock out.`

export async function runEightHourAlarm(db: SupabaseClient, nowMs = Date.now()): Promise<{ checked: number; sent: string[]; errors: string[] }> {
  const out = { checked: 0, sent: [] as string[], errors: [] as string[] }
  const hoje = todayET(new Date(nowMs))
  const { data: seasons } = await db.from('seasons').select('staff_id, hours_per_day, date_entry, date_conclusion').eq('pay_type', 'HOURLY')
  const ativos = (seasons || []).filter(s => (!s.date_entry || s.date_entry <= hoje) && (!s.date_conclusion || s.date_conclusion >= hoje))
  for (const s of ativos) {
    out.checked++
    try {
      const target = Math.round((Number(s.hours_per_day) || 8) * 3600)
      const { events, running } = await loadInputs(db, s.staff_id, hoje)
      const ivs = intervalsFrom(events, running, nowMs, s.staff_id)
      // genérica rodando: última ação daquela descrição (duty_id null, desta pessoa) é STARTED/RESUMED
      const last = new Map<string, { action: string; at: string }>()
      for (const e of events) if (!e.duty_id && e.staff_id === s.staff_id && e.description) last.set(e.description, { action: e.action, at: e.at })
      let genRunning = false
      for (const [desc, l] of last) {
        if (l.action !== 'STARTED' && l.action !== 'RESUMED') continue
        const start = Date.parse(l.at)
        if (!(nowMs > start) || nowMs - start > HOURLY_CAP_SECONDS * 1000) continue   // esquecido há mais de 10h: não conta
        genRunning = true
        ivs.push({ start, end: nowMs, key: 'gen:' + desc, label: desc, invoice_code: null, car_label: null, running: true, review: false } as Interval)
      }
      ivs.sort((a, b) => a.start - b.start)
      const total = unionByDuty(ivs, etMidnightMs(hoje), nowMs).seconds + (running.length || genRunning ? 60 : 0)
      const kind: 'WARN' | 'DONE' | null = total >= target ? 'DONE' : total >= target - WARN_BEFORE_SECONDS ? 'WARN' : null
      if (!kind) continue
      const key = `${s.staff_id}:${hoje}:${kind}`
      const { data: prev } = await db.from('data_fixes').select('id').eq('check_key', 'eight-hour-alarm').eq('row_id', key).limit(1)
      if (prev && prev.length) continue
      const { data: st } = await db.from('staff').select('name, phone').eq('id', s.staff_id).maybeSingle()
      const to = phoneChat(st?.phone || null)
      if (!to) { out.errors.push(`${st?.name || s.staff_id}: no phone on file`); continue }
      // RESERVA ANTES DE MANDAR: se a trilha não gravar, o aviso NÃO sai (senão ele receberia a mesma mensagem a cada 2 min).
      const { data: res, error: rErr } = await db.from('data_fixes').insert({ check_key: 'eight-hour-alarm', table_name: 'seasons', row_id: key, field: kind, old_value: null, new_value: 'AVISADO', label: `${st?.name} · ${kind} · ${(total / 3600).toFixed(2)}h of ${hoursLabel(target)}`.slice(0, 200) }).select('id').maybeSingle()
      if (rErr || !res) { out.errors.push(`${st?.name}: log failed, not sent`); continue }
      const err = await sendWhats(to, alarmText(kind, target))
      if (err) { await db.from('data_fixes').update({ new_value: 'FALHOU', label: `${st?.name} · ${kind} · send failed: ${err}`.slice(0, 200) }).eq('id', res.id); out.errors.push(`${st?.name}: ${err}`); continue }
      // passou direto da meta sem o aviso dos 20 min: o WARN não sai depois
      if (kind === 'DONE') await db.from('data_fixes').insert({ check_key: 'eight-hour-alarm', table_name: 'seasons', row_id: `${s.staff_id}:${hoje}:WARN`, field: 'WARN', old_value: null, new_value: 'PULADO', label: `${st?.name} · WARN skipped (already at target)` }).then(() => undefined, () => undefined)
      out.sent.push(`${st?.name} ${kind}`)
    } catch (e) { out.errors.push(String((e as Error).message || e).slice(0, 200)) }
  }
  return out
}
