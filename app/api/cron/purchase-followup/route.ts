import { NextRequest, NextResponse } from 'next/server'
import { cronOk, readKeyOk } from '@/lib/apiAuth.server'
import { itemsDb, refreshItemTracking } from '@/lib/itemTracking.server'
import { detectChanges, dailyFollowupText } from '@/lib/purchaseFollowup.server'
import { enviaUltra } from '@/lib/waSend.server'
import { WA_REPORTS_US } from '@/lib/waSelfGuard.server'
import { withSignature } from '@/lib/waSignature'

// FOLLOW-UP DIÁRIO DE COMPRAS (Márcio 10/12/2026) — todo dia às 9h de Orlando (vercel.json, 13:00 UTC no horário de verão,
// 14:00 UTC no inverno → agendado 14:00 UTC = 9h EST). Ordem: (1) pergunta à transportadora de novo, (2) mede as mudanças contra a
// foto e pergunta no REPORTS o que mudou (rascunho pro cliente fica DRAFT), (3) manda a lista do dia.
// GET ?dry=1 (só com a chave de leitura) devolve o texto sem mandar nem gravar foto.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const db = itemsDb()
  const dry = req.nextUrl.searchParams.get('dry') === '1' && readKeyOk(req)
  if (dry) {
    const r = await dailyFollowupText(db)
    return NextResponse.json({ ok: !r.error, ...r }, { status: r.error ? 500 : 200 })
  }
  const track = await refreshItemTracking(db).catch(e => ({ error: String(e) }) as any)
  const ch = await detectChanges(db)
  const r = await dailyFollowupText(db)
  if (r.error) return NextResponse.json({ ok: false, track, changes: ch, error: r.error }, { status: 500 })
  const sent = await enviaUltra(WA_REPORTS_US, withSignature(r.text))
  return NextResponse.json({ ok: sent.ok, track: { checked: track?.checked, updated: track?.updated?.length, error: track?.error }, changes: ch, chars: r.text.length }, { status: sent.ok ? 200 : 500 })
}
