import { NextRequest, NextResponse } from 'next/server'
import { readKeyOk } from '@/lib/apiAuth.server'
import { requireUser } from '@/lib/auth.server'
import { crossingDbs, CrossingReadError } from '@/lib/crossingBalance.server'
import { crossBookLinks, crossBookHealth } from '@/lib/bankBrMatch.server'

// ── CASADO NOS 2 APPS (MODELO ÚNICO, Márcio 09/12/2026: «os gastos tem que poder ser casados, nos 2 apps») ─────────────────────────
// GET → { links: { <id da linha do livro BR> | 'transfer:<id>': { bank_id, date, amount, name, matched_at, usd } } } — a linha da Regions
// que casou cada fato do livro BR/LEGACY. O app BR lê isto (x-read-key) e mostra «casado com a Regions» na própria linha: nenhum campo
// novo no BR, o vínculo mora só na linha do banco do US. ?health=1 junta os elos quebrados (fato sumiu, saiu da conta ou mudou de valor).
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!readKeyOk(req) && !(await requireUser(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const dbs = crossingDbs()
    const links = await crossBookLinks(dbs.us)
    const health = req.nextUrl.searchParams.get('health') === '1' ? await crossBookHealth(dbs.us) : undefined
    return NextResponse.json({ ok: true, n: Object.keys(links).length, links, ...(health ? { health } : {}) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    const kind = e instanceof CrossingReadError ? e.kind : 'db'
    return NextResponse.json({ ok: false, kind, error: e instanceof Error ? e.message : String(e) }, { status: kind === 'service-key' ? 503 : 502 })
  }
}
