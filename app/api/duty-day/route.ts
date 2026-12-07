// /ca/api/duty-day?staffId= — quanto o cronômetro deste homem já somou HOJE (Orlando) e a meta do dia. Alimenta o ALARME DAS 8 HORAS
// da página /duties/self (Márcio 07/12/2026, via Processos & Legais 2: «crie um ALARME no cel do colaborador quando der as 8h do
// dia… tocando um SOM mesmo, alarme, 20min antes, pra dar tempo de arrumar tudo antes de ir embora… depois outro quando der as 8h»).
// Mesma chave da página: o id do staff do link. Devolve só números — nenhum nome, valor ou taxa.
//   seconds_today = a MESMA conta da folha por hora (lib/staffHours): trechos bancados + duty de carro rodando agora, sem contar a
//   mesma hora duas vezes. Cronômetro genérico rodando (MANOBRAS, SHOP…) mora no celular: a página soma o trecho aberto.
//   target_seconds = hours_per_day da season HOURLY ativa (8 se vazio). Sem season HOURLY ativa: null (não há alarme).
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { loadInputs } from '@/lib/staffHourly.server'
import { intervalsFrom, unionByDuty, todayET, etMidnightMs } from '@/lib/staffHours'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const staffId = String(req.nextUrl.searchParams.get('staffId') || '')
  if (!UUID.test(staffId)) return NextResponse.json({ error: 'bad request' }, { status: 400 })
  const db = serviceDb()
  const { data: st } = await db.from('staff').select('id').eq('id', staffId).maybeSingle()
  if (!st) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const now = Date.now(), hoje = todayET(new Date(now))
  const { data: seasons } = await db.from('seasons').select('hours_per_day, date_entry, date_conclusion').eq('staff_id', staffId).eq('pay_type', 'HOURLY')
  const s = (seasons || []).find(x => (!x.date_entry || x.date_entry <= hoje) && (!x.date_conclusion || x.date_conclusion >= hoje))
  if (!s) return NextResponse.json({ target_seconds: null }, { headers: { 'Cache-Control': 'no-store' } })
  const { events, running } = await loadInputs(db, staffId, hoje)
  const u = unionByDuty(intervalsFrom(events, running, now, staffId), etMidnightMs(hoje), now)
  return NextResponse.json({
    target_seconds: Math.round((Number(s.hours_per_day) || 8) * 3600), seconds_today: u.seconds, car_running: running.length > 0,
    day: hoje, day_start: new Date(etMidnightMs(hoje)).toISOString(), at: new Date(now).toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } })
}
