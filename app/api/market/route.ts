// /ca/api/market — MARKETPLACE fase 2 (28/11/2026; lib/market.server.ts). Login HUMANO de staff.
//   GET                                     → o painel do celular: fila de hoje do FB Marketplace (gotejamento), anúncios, canais, interruptores
//   POST {action:'store', listing_id, test?}        → loja: STORE LIVE (canal desligado = só com test:true)
//   POST {action:'queue_fb', listing_id, test?}     → entra na fila do FB Marketplace
//   POST {action:'posted', channel_id, url?}        → o Márcio publicou no app do Facebook (link opcional)
//   POST {action:'sold', listing_id, channel, price, date, ref?} → venda: inventory_sales INCOME, SOLD, os outros canais encerram
//   POST {action:'todo_done', channel_id}           → tarefa humana feita («marcado como vendido no Marketplace»)
// Nada aqui manda mensagem a comprador nenhum.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { marketBoard, putOnStore, queueMarketplace, markPosted, recordSale, todoDone, type Channel } from '@/lib/market.server'

export const dynamic = 'force-dynamic'
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function GET(req: NextRequest) {
  if (!(await requireStaff(req))) return bad('staff only (a human login)', 403)
  try { return NextResponse.json({ ok: true, ...(await marketBoard(serviceDb())) }) } catch (e) { return bad(String((e as Error).message), 500) }
}

export async function POST(req: NextRequest) {
  const staff = await requireStaff(req)
  if (!staff) return bad('staff only (a human login)', 403)
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const db = serviceDb()
  try {
    if (b.action === 'store') { await putOnStore(db, String(b.listing_id || ''), staff.email, b.test === true); return NextResponse.json({ ok: true }) }
    if (b.action === 'queue_fb') { await queueMarketplace(db, String(b.listing_id || ''), staff.email, b.test === true); return NextResponse.json({ ok: true }) }
    if (b.action === 'posted') { await markPosted(db, String(b.channel_id || ''), b.url ? String(b.url) : null, staff.email); return NextResponse.json({ ok: true }) }
    if (b.action === 'sold') {
      const channel = ['STORE', 'FB_MARKETPLACE', 'OTHER'].includes(b.channel) ? b.channel as Channel | 'OTHER' : null
      if (!channel) return bad('canal da venda: STORE | FB_MARKETPLACE | OTHER')
      return NextResponse.json({ ok: true, ...(await recordSale(db, String(b.listing_id || ''), { channel, price: Number(b.price), date: String(b.date || ''), ref: b.ref ? String(b.ref) : null, actor: staff.email })) })
    }
    if (b.action === 'todo_done') { await todoDone(db, String(b.channel_id || '')); return NextResponse.json({ ok: true }) }
    return bad('action = store | queue_fb | posted | sold | todo_done')
  } catch (e) { return bad(String((e as Error).message), 409) }
}
