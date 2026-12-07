// SERVER-ONLY — ALARME DAS 8 HORAS por WhatsApp + AVISO DE HORA EXTRA para o Márcio.
//
// 1) REFORÇO DO ALARME (Márcio 07/12/2026: «sim, pode ligar o reforço por WhatsApp»). A página /duties/self toca a sirene, mas só
//    com a página aberta. Este robô manda os MESMOS dois avisos para o WhatsApp do próprio colaborador:
//      • meta − 20 min: «20 minutes to complete your 8 hours. Start wrapping up: put the tools away and clean your area before you leave.»
//      • na meta:        «8 hours completed today. Pause your duty and clock out.»
// 2) SEM HORA EXTRA, POR ENQUANTO (Márcio 07/12/2026: «não quero que haja hora extra, pelo menos ainda» → escolheu «só avisar
//    você»). O cronômetro NÃO é travado; o grupo REPORTS (onde o Márcio lê) recebe:
//      • passou da meta do dia (meta + 10 min), uma vez por dia;
//      • chegou a 36h na semana de trabalho, segunda a domingo (faltam 4h para as 40), uma vez por semana;
//      • chegou a 40h na semana (daí em diante a FLSA manda pagar 1,5×; a folha já calcula), uma vez por semana.
//    O COLABORADOR TAMBÉM É AVISADO (Márcio 07/12/2026: «avise ele também, pra que nos dias seguintes da semana, ele pare antes,
//    a ideia é que não haja possibilidade dele trabalhar mais que 40h por semana»): nos mesmos três momentos ele recebe no
//    WhatsApp quanto já somou na semana e quanto falta para as 40h, com a instrução de parar mais cedo nos dias seguintes.
//
// Só season POR HORA ativa; meta do dia = hours_per_day (8 se vazio). Tempo = a conta da folha por hora (lib/staffHours) + a duty
// genérica que está rodando (o trecho aberto mora no celular; aqui ele sai do último STARTED/RESUMED sem PAUSED/DONE depois).
// Trilha em data_fixes (check_key 'eight-hour-alarm'), gravada ANTES do envio: se não gravar, não manda; envio que falha fica
// FALHOU e não repete. Colaborador sem telefone: o aviso dele não vai para ninguém. Roda de 2 em 2 minutos.
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadInputs } from './staffHourly.server'
import { intervalsFrom, unionByDuty, todayET, etMidnightMs, payDateFor, weekOf, fmtHours, dm, HOURLY_CAP_SECONDS, OVERTIME_AFTER_HOURS, type Interval } from './staffHours'
import { sendWhats, phoneChat } from './staffDutyWatch.server'
import { WA_REPORTS_US } from './waSelfGuard.server'

export const WARN_BEFORE_SECONDS = 20 * 60
export const DAY_OVER_GRACE_SECONDS = 10 * 60
export const WEEK_NEAR_HOURS = OVERTIME_AFTER_HOURS - 4
const hoursLabel = (target: number) => `${Math.round(target / 360) / 10} hours`
export const alarmText = (kind: 'WARN' | 'DONE', target: number) => kind === 'WARN'
  ? `⏰ *20 minutes to complete your ${hoursLabel(target)}.*\nStart wrapping up: put the tools away and clean your area before you leave.`
  : `⏰ *${hoursLabel(target)} completed today.*\nPause your duty and clock out.`

export async function runEightHourAlarm(db: SupabaseClient, nowMs = Date.now()): Promise<{ checked: number; sent: string[]; errors: string[] }> {
  const out = { checked: 0, sent: [] as string[], errors: [] as string[] }
  const hoje = todayET(new Date(nowMs))
  const { data: seasons } = await db.from('seasons').select('staff_id, hours_per_day, pay_day, date_entry, date_conclusion').eq('pay_type', 'HOURLY')
  const ativos = (seasons || []).filter(s => (!s.date_entry || s.date_entry <= hoje) && (!s.date_conclusion || s.date_conclusion >= hoje))
  // um aviso por chave: reserva na trilha, manda, marca FALHOU se o envio não sair
  const notify = async (key: string, field: string, to: string, text: string, label: string): Promise<boolean> => {
    const { data: prev } = await db.from('data_fixes').select('id').eq('check_key', 'eight-hour-alarm').eq('row_id', key).limit(1)
    if (prev && prev.length) return false
    const { data: res, error: rErr } = await db.from('data_fixes').insert({ check_key: 'eight-hour-alarm', table_name: 'seasons', row_id: key, field, old_value: null, new_value: 'AVISADO', label: label.slice(0, 200) }).select('id').maybeSingle()
    if (rErr || !res) { out.errors.push(`${label}: log failed, not sent`); return false }
    const err = await sendWhats(to, text)
    if (err) { await db.from('data_fixes').update({ new_value: 'FALHOU', label: `${label} · send failed: ${err}`.slice(0, 200) }).eq('id', res.id); out.errors.push(`${label}: ${err}`); return false }
    out.sent.push(label)
    return true
  }
  for (const s of ativos) {
    out.checked++
    try {
      const target = Math.round((Number(s.hours_per_day) || 8) * 3600)
      const payDate = payDateFor(hoje, s.pay_day), wk = weekOf(payDate)
      const { events, running, adjustments } = await loadInputs(db, s.staff_id, wk.from)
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
      const isRunning = running.length > 0 || genRunning
      const day = unionByDuty(ivs, etMidnightMs(hoje), nowMs).seconds
      const weekFrom = s.date_entry && s.date_entry > wk.from ? s.date_entry : wk.from
      const week = Math.max(0, unionByDuty(ivs, etMidnightMs(weekFrom), nowMs).seconds + adjustments.filter(a => a.work_date >= wk.from && a.work_date <= wk.to).reduce((t, a) => t + (Number(a.seconds) || 0), 0))
      const { data: st } = await db.from('staff').select('name, phone').eq('id', s.staff_id).maybeSingle()
      const name = st?.name || 'Staff'

      // 1) alarme do colaborador (com cronômetro rodando adianta 1 min: o robô passa de 2 em 2)
      const lead = day + (isRunning ? 60 : 0)
      const kind: 'WARN' | 'DONE' | null = lead >= target ? 'DONE' : lead >= target - WARN_BEFORE_SECONDS ? 'WARN' : null
      if (kind) {
        const to = phoneChat(st?.phone || null)
        if (!to) out.errors.push(`${name}: no phone on file`)
        else {
          // já na meta sem ter saído o aviso dos 20 min: o WARN não sai depois
          if (kind === 'DONE') {
            const { data: w } = await db.from('data_fixes').select('id').eq('check_key', 'eight-hour-alarm').eq('row_id', `${s.staff_id}:${hoje}:WARN`).limit(1)
            if (!w || !w.length) await db.from('data_fixes').insert({ check_key: 'eight-hour-alarm', table_name: 'seasons', row_id: `${s.staff_id}:${hoje}:WARN`, field: 'WARN', old_value: null, new_value: 'PULADO', label: `${name} · WARN skipped (already at target)` }).then(() => undefined, () => undefined)
          }
          await notify(`${s.staff_id}:${hoje}:${kind}`, kind, to, alarmText(kind, target), `${name} · ${kind} · ${fmtHours(day)} of ${hoursLabel(target)}`)
        }
      }

      // 2) hora extra: avisa o Márcio (grupo REPORTS) e o próprio colaborador; nada é travado
      const state = isRunning ? 'timer still running' : 'timer paused'
      const me = phoneChat(st?.phone || null)
      const left = Math.max(0, OVERTIME_AFTER_HOURS * 3600 - week)
      if (day >= target + DAY_OVER_GRACE_SECONDS) {
        await notify(`${s.staff_id}:${hoje}:DAY_OVER`, 'DAY_OVER', WA_REPORTS_US,
          `⚠️ *OVER ${hoursLabel(target).toUpperCase()} TODAY*\n👤 *${name}*\n⏱ ${fmtHours(day)} on the timer today — ${state}.\nWeek ${dm(wk.from)}–${dm(wk.to)} so far: ${fmtHours(week)} (overtime starts at ${OVERTIME_AFTER_HOURS}h).`,
          `${name} · DAY_OVER · ${fmtHours(day)}`)
        if (me) await notify(`${s.staff_id}:${hoje}:DAY_OVER_SELF`, 'DAY_OVER_SELF', me,
          `⚠️ *You are over your ${hoursLabel(target)} today* (${fmtHours(day)} on the timer).\nPause your duty and clock out now.\nThis week so far: ${fmtHours(week)} of ${OVERTIME_AFTER_HOURS}h — ${fmtHours(left)} left. The week cannot go over ${OVERTIME_AFTER_HOURS} hours, so stop earlier on the next days to make up for today.`,
          `${name} · DAY_OVER_SELF · ${fmtHours(day)}`)
      }
      if (week >= OVERTIME_AFTER_HOURS * 3600) {
        await notify(`${s.staff_id}:${payDate}:WEEK_OT`, 'WEEK_OT', WA_REPORTS_US,
          `🚨 *${OVERTIME_AFTER_HOURS} HOURS REACHED THIS WEEK — OVERTIME STARTS NOW*\n👤 *${name}*\n⏱ ${fmtHours(week)} in the week ${dm(wk.from)}–${dm(wk.to)} — ${state}.\nEvery hour from here is paid at 1.5× (FLSA).`,
          `${name} · WEEK_OT · ${fmtHours(week)}`)
        if (me) await notify(`${s.staff_id}:${payDate}:WEEK_OT_SELF`, 'WEEK_OT_SELF', me,
          `🚨 *You reached ${OVERTIME_AFTER_HOURS} hours this week.*\nPause your duty and clock out now. No more hours this week (${dm(wk.from)}–${dm(wk.to)}) unless Márcio tells you otherwise.`,
          `${name} · WEEK_OT_SELF · ${fmtHours(week)}`)
      } else if (week >= WEEK_NEAR_HOURS * 3600) {
        await notify(`${s.staff_id}:${payDate}:WEEK_NEAR`, 'WEEK_NEAR', WA_REPORTS_US,
          `⚠️ *CLOSE TO ${OVERTIME_AFTER_HOURS} HOURS THIS WEEK*\n👤 *${name}*\n⏱ ${fmtHours(week)} in the week ${dm(wk.from)}–${dm(wk.to)} — ${fmtHours(OVERTIME_AFTER_HOURS * 3600 - week)} left before overtime (1.5×).`,
          `${name} · WEEK_NEAR · ${fmtHours(week)}`)
        if (me) await notify(`${s.staff_id}:${payDate}:WEEK_NEAR_SELF`, 'WEEK_NEAR_SELF', me,
          `⚠️ *You are close to ${OVERTIME_AFTER_HOURS} hours this week:* ${fmtHours(week)} so far, only ${fmtHours(left)} left until the end of the week (${dm(wk.to)}).\nPlan the rest of your week so you stop before ${OVERTIME_AFTER_HOURS} hours.`,
          `${name} · WEEK_NEAR_SELF · ${fmtHours(week)}`)
      }
    } catch (e) { out.errors.push(String((e as Error).message || e).slice(0, 200)) }
  }
  return out
}
