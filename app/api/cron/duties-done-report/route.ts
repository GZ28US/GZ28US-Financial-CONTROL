// DUTIES DONE — todo dia às 20h de Orlando no grupo GZ28US - STAFF. Regras em lib/dutiesDoneReport.server.ts.
// Portão: cron da Vercel (Bearer CRON_SECRET) ou chave de leitura. ?dry=1 devolve os textos e NÃO manda nada (a qualquer hora).
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { cronOk, readKeyOk } from '@/lib/apiAuth.server'
import { runDutiesDoneReport, hourET, REPORT_HOUR_ET } from '@/lib/dutiesDoneReport.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const now = Date.now()
  if (!dry && hourET(now) !== REPORT_HOUR_ET) return NextResponse.json({ ok: true, skipped: `not ${REPORT_HOUR_ET}:00 in Orlando` })
  try {
    return NextResponse.json({ ok: true, at: new Date(now).toISOString(), ...(await runDutiesDoneReport(serviceDb(), { nowMs: now, dry })) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: 500 })
  }
}
