// FOLHA PROCESSADA NO GUSTO → semana do staff por hora. Regras e conta em lib/gustoPayroll.server.ts.
// Quem chama é a tarefa agendada do Claude (conector Gusto), com a chave de leitura; `dry: true` devolve o plano sem gravar.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { cronOk, readKeyOk } from '@/lib/apiAuth.server'
import { recordGustoPayroll, type GustoPayrollInput } from '@/lib/gustoPayroll.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  let body: GustoPayrollInput
  try { body = await req.json() } catch { return NextResponse.json({ error: 'invalid JSON' }, { status: 400 }) }
  try {
    const r = await recordGustoPayroll(serviceDb(), body)
    return NextResponse.json(r, { status: r.status })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: 500 })
  }
}
