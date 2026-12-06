// SERVER-ONLY — FOLHA RECORRENTE DE STAFF (ordem do Márcio, 28/jul/2026:
// "he gets paid USD 500 every Friday, but I want the system to register the
// payments, showing them as paid and unpaid").
//
// O QUE MUDOU: antes, uma linha WEEKLY era uma TAXA e as páginas projetavam
// valor × dias÷7 pra sempre — número que ninguém conferia, sem data, sem
// comprovante. Agora:
//   • a taxa vive na SEASON  → seasons.pay_type ('DAILY'|'WEEKLY'|'MONTHLY'),
//     seasons.pay_rate, seasons.pay_currency e seasons.pay_day;
//
// pay_day é UM campo só, e o pay_type diz o que ele significa: dia da semana
// (0=dom … 5=sexta, padrão sexta) quando WEEKLY, dia do mês (1–31) quando
// MONTHLY. Era pay_weekday e só sabia semana — o Jeff recebe todo dia 28
// (Márcio, 26/ago/2026) e o mensal fechava no último dia do mês, sempre.
//
// MOEDA: a taxa pode estar em BRL (o Jeff ganha R$ 15.000/mês fixos). Neste
// app o total é sempre USD, então a linha guarda os DOIS: o valor real em
// amount_brl e o dólar do dia em amount. É a mesma lei das invoices — a
// moeda do recibo manda, o USD é projeção.
//
// A MOEDA NÃO DIZ QUEM PAGA (Márcio, 26/ago/2026: "eu não disse quem paga, só
// disse que o salário dele é R$ 15k por mês, fixo. Quem paga é definido no
// campo PAID FROM quando se paga, isso é outra coisa"). Uma taxa em reais pode
// ser paga por qualquer uma das empresas. Esta linha nasce SEM pagador — o
// `paid_from` é preenchido na hora do pagamento, e o Data Checker só o cobra
// de linha que já tem payment_date.
//   • cada pagamento é uma LINHA em expenses, com expense_date do período,
//     `payment_date` vazio enquanto não foi pago e `payment_method` (CASH/ZELLE/…).
//
// Este job roda no cron: no dia do pagamento, cria a linha EM ABERTO de cada
// season ativa. A partir daí o valor aparece como pendente até alguém dar baixa
// — e a baixa entra sozinha quando o e-mail do banco chega (Zelle → Regions).
// Idempotente: nunca cria duas linhas pro mesmo período.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hiddenPayers } from './payerRule'
import { syncHourly } from './staffHourly.server'

type Season = {
  id: string
  season_code: string | null
  staff_id: string
  date_entry: string | null
  date_conclusion: string | null
  pay_type: string | null
  pay_rate: number | null
  pay_currency: string | null
  pay_day: number | null
}

// Cotação comercial do dia. Se a fonte cair, NÃO inventa câmbio: devolve null e
// a linha não nasce — melhor faltar do que nascer com um número fabricado.
async function usdPerBrl(): Promise<number | null> {
  try {
    const r = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL')
    const j: any = await r.json()
    const spot = parseFloat(j?.USDBRL?.bid) || 0
    return spot > 0 ? spot : null
  } catch { return null }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)
// Hoje no fuso da empresa (Orlando) — o dia de pagamento é o de lá, não o UTC.
function todayET(): Date {
  const s = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  return new Date(s + 'T00:00:00Z')
}

// A PREVISÃO DEPOIS DA SAÍDA SAI SOZINHA (Márcio, 18/10/2026 — Eliel US.001 sai 26/10, 27 sextas previstas até abr/2027: «Delete, keep
// the trail», e daqui pra frente do mesmo jeito). Season com date_conclusion: a folha DELA (WEEKLY/DAILY/MONTHLY) SEM pagamento e com
// data DEPOIS do último dia é apagada, com a linha inteira em data_fixes ('season-fim-previsao-apagada'). Linha paga ou casada com o
// banco nunca sai. Lei da saída: [[staff-departure-law]] — a data de saída é a única fonte da verdade.
async function pruneAfterEnd(db: SupabaseClient): Promise<string[]> {
  const out: string[] = []
  const { data: fechadas } = await db.from('seasons').select('id, season_code, date_conclusion').not('date_conclusion', 'is', null)
  for (const se of (fechadas || []) as { id: string; season_code: string | null; date_conclusion: string }[]) {
    const { data: rows } = await db.from('staff_expenses').select('*').eq('season_id', se.id).is('payment_date', null)
      .gt('expense_date', se.date_conclusion).in('type', ['WEEKLY', 'DAILY', 'MONTHLY'])
    if (!rows?.length) continue
    const { data: bt } = await db.from('bank_transactions').select('matched_id').eq('matched_table', 'staff_expenses').in('matched_id', rows.map((r: { id: string }) => r.id))
    const ligadas = new Set((bt || []).map((b: { matched_id: string }) => b.matched_id))
    for (const r of rows as { id: string; amount: number; expense_date: string }[]) {
      if (ligadas.has(r.id)) continue
      const { error: eF } = await db.from('data_fixes').insert({ check_key: 'season-fim-previsao-apagada', table_name: 'staff_expenses', row_id: r.id, field: '(linha apagada)',
        old_value: JSON.stringify(r), new_value: null, label: `${se.season_code || se.id.slice(0, 6)}: previsão de folha ${r.expense_date} depois do último dia (${se.date_conclusion})` })
      if (eF) continue // sem trilha, nada sai
      const { data: del } = await db.from('staff_expenses').delete().eq('id', r.id).is('payment_date', null).select('id')
      if (del?.length) out.push(`${se.season_code || se.id.slice(0, 6)} ${r.expense_date} -$${r.amount}`)
    }
  }
  return out
}

export async function runStaffPayroll(db: SupabaseClient): Promise<{ created: string[]; pruned: string[]; hourly: string[] }> {
  const created: string[] = []
  const pruned = await pruneAfterEnd(db)
  // POR HORA (06/12/2026): a linha da semana anda com o cronômetro das duties e congela quando a semana fecha (lib/staffHourly.server).
  let hourly: string[] = []
  try { hourly = await syncHourly(db) } catch (e) { hourly = ['erro: ' + String(e)] }
  const today = todayET()
  const hoje = ymd(today)
  // SEASON COM FIM MARCADO NO FUTURO (18/10/2026 — Eliel US.001 sai seg 26/10): ela paga até o último dia, não para no dia em que a
  // data de saída é gravada. Fechada = date_conclusion ANTES de hoje (Orlando).
  const { data } = await db.from('seasons').select('*').or(`date_conclusion.is.null,date_conclusion.gte.${hoje}`).not('pay_type', 'is', null)
  const seasons = (data as Season[]) || []
  if (!seasons.length) return { created, pruned, hourly }

  for (const s of seasons) {
    const rate = Number(s.pay_rate) || 0
    if (rate <= 0) continue
    // A season só paga a partir do dia em que ela começou.
    if (s.date_entry && hoje < s.date_entry) continue

    let periodo: string | null = null
    if (s.pay_type === 'WEEKLY') {
      const dia = s.pay_day ?? 5
      if (today.getUTCDay() !== dia) continue
      periodo = hoje
    } else if (s.pay_type === 'DAILY') {
      periodo = hoje
    } else if (s.pay_type === 'MONTHLY') {
      // Paga no dia escolhido do mês; sem escolha, no último dia (como sempre foi).
      // Mês curto não engole o pagamento: dia 31 em fevereiro cai no dia 28/29.
      const ultimo = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate()
      const alvo = s.pay_day ? Math.min(s.pay_day, ultimo) : ultimo
      if (today.getUTCDate() !== alvo) continue
      periodo = hoje
    }
    if (!periodo) continue
    // Nada depois do último dia da season.
    if (s.date_conclusion && periodo > s.date_conclusion) continue

    const { data: dup } = await db.from('staff_expenses').select('id')
      .eq('season_id', s.id).eq('type', s.pay_type).eq('expense_date', periodo).limit(1)
    if (dup?.length) continue

    // O dia sai do pay_day da season, nao fixo: o Kaue recebe sexta, o Eliel sabado.
    const DIA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
    const diaNome = DIA_SEMANA[s.pay_day ?? 5] || 'sexta'
    const label = s.pay_type === 'WEEKLY' ? `Semanal (${diaNome} ${periodo.slice(8, 10)}/${periodo.slice(5, 7)})`
      : s.pay_type === 'DAILY' ? `Diária ${periodo.slice(8, 10)}/${periodo.slice(5, 7)}`
      : `Mensal ${periodo.slice(5, 7)}/${periodo.slice(0, 4)}`

    // A moeda decide em qual COLUNA o valor cai (amount_brl + amount em USD),
    // e mais nada. Quem paga não se deduz daqui.
    const emBRL = (s.pay_currency || 'USD') === 'BRL'
    let usd = rate
    let brl: number | null = null
    let nota = ''
    if (emBRL) {
      const spot = await usdPerBrl()
      if (!spot) continue
      brl = rate
      usd = Number((rate / spot).toFixed(2))
      nota = ` · R$ ${rate.toFixed(2)} a ${spot.toFixed(4)}`
    }
    const { error } = await db.from('staff_expenses').insert({
      season_id: s.id, type: s.pay_type, amount: usd, amount_brl: brl,
      expense_date: periodo, payment_date: null,
      description: `${label}${nota} — gerado pelo app, aguardando pagamento`,
      // Linha NOVA de staff: o PAID TO nasce GZ28US, escondido (lib/payerRule); quem pagou nasce no pagamento.
      ...hiddenPayers('staff_expenses', null, false),
    })
    if (!error) created.push(`${s.season_code || s.id.slice(0, 6)} ${periodo} $${usd}`)
  }
  return { created, pruned, hourly }
}
