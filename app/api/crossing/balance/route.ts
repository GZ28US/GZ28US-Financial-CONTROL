import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/apiAuth.server'
import { crossingDbs, CrossingReadError } from '@/lib/crossingBalance.server'
import { intercompanyLedger } from '@/lib/intercompanyLedger.server'

// ── QUANTO O BR DEVE AO US — o número único das telas (23/out/2026: a CONTA CALCULADA) ──────────────────────
// GET → brOwesUs = o saldo de lib/intercompanyLedger.server.ts (PAID BY / RECEIVED BY dos dois apps + transferências) — o MESMO
// número do GZ-FLOW e da conta-corrente GZ28BR (/staff/book/GZ28BR). 19/12/2026: sai o espelho antigo (computeCrossingBalance,
// `legacy`): uma fórmula só. Portão requireUser. Falha fecha: erro → sem número.

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!(await requireUser(req))) return NextResponse.json({ ok: false, kind: 'auth', error: 'App session missing or expired — sign in again.' }, { status: 401 })
  try {
    const ledger = await intercompanyLedger(crossingDbs())
    const pontas: Record<string, number> = {}
    for (const p of ledger.looseEnds) pontas[p.kind] = (pontas[p.kind] || 0) + 1
    return NextResponse.json({
      ok: true,
      brOwesUs: ledger.brOwesUs,
      generatedAt: ledger.generatedAt,
      ledger: { brOwes: ledger.totals.brOwes, usOwes: ledger.totals.usOwes, byKind: ledger.totals.byKind, byBook: ledger.totals.byBook, eras: ledger.eras, entries: ledger.entries.length, transfers: ledger.transfers.length, looseEnds: pontas, fx: ledger.fx },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    const kind = e instanceof CrossingReadError ? e.kind : 'db'
    return NextResponse.json({ ok: false, kind, error: String((e as Error)?.message || e).slice(0, 400) }, { status: kind === 'service-key' ? 503 : 502 })
  }
}
