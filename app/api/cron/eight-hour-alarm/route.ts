// ALARME DAS 8 HORAS — reforço por WhatsApp (cron de 2 em 2 min). Regras em lib/eightHourAlarm.server.ts.
// Portão: cron da Vercel (Bearer CRON_SECRET) ou chave de leitura. ?dry=1 não existe: este robô só manda o que a regra manda.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { cronOk, readKeyOk } from '@/lib/apiAuth.server'
import { runEightHourAlarm } from '@/lib/eightHourAlarm.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(await runEightHourAlarm(serviceDb())) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: 500 })
  }
}
