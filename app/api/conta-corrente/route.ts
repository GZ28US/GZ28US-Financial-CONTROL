import { NextRequest, NextResponse } from 'next/server'
import { cronOk, readKeyOk, requireUser } from '@/lib/apiAuth.server'
import { CrossingReadError } from '@/lib/crossingBalance.server'
import { contasCorrentes } from '@/lib/contaCorrente.server'

// ── AS 5 CONTAS-CORRENTES (19/12/2026) — só leitura ─────────────
// GET → CcPayload (lib/contaCorrente.ts): GZ28BR, C2B, DEMA, BETO e CHEFE, cada uma contra a GZ28US, pelo motor único
// (lib/contaCorrente.server.ts), com o selo do guardião (TRUSTED / NOT TRUSTED) e a amarração do Balanço.
// ?member=CODE devolve só aquela conta (o motor roda inteiro: o selo depende das amarrações globais).
// Portão: tela logada, cron ou x-read-key. Falha fecha: erro de leitura devolve erro, nunca saldo parcial.
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req) && !(await requireUser(req))) return NextResponse.json({ ok: false, kind: 'auth', error: 'unauthorized' }, { status: 401 })
  try {
    const data = await contasCorrentes()
    const member = req.nextUrl.searchParams.get('member')?.trim().toUpperCase()
    const accounts = member ? data.accounts.filter(a => a.member === member) : data.accounts
    if (member && !accounts.length) return NextResponse.json({ ok: false, kind: 'input', error: `unknown account ${member}` }, { status: 404 })
    return NextResponse.json({ ...data, accounts }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    const kind = e instanceof CrossingReadError ? e.kind : 'db'
    return NextResponse.json({ ok: false, kind, error: String((e as Error)?.message || e).slice(0, 400) }, { status: kind === 'service-key' ? 503 : 502 })
  }
}
