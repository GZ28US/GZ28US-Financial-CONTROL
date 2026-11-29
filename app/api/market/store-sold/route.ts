// /ca/api/market/store-sold — a LOJA avisa que um anúncio do feed foi VENDIDO (28/11/2026). Servidor da loja → este servidor, com a chave
// MARKET_STORE_KEY no header x-market-key (sem a chave no ambiente: 503, fechado). Corpo {listing_id, price, date (yyyy-mm-dd, Orlando), order_ref}.
// Faz o mesmo que o «VENDIDO» da tela: inventory_sales INCOME, anúncio SOLD, os outros canais encerram, Marketplace no ar vira tarefa.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { serviceDb } from '@/lib/quoteDoc.server'
import { recordSale } from '@/lib/market.server'

export const dynamic = 'force-dynamic'
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

export async function POST(req: NextRequest) {
  const need = process.env.MARKET_STORE_KEY
  if (!need) return NextResponse.json({ error: 'MARKET_STORE_KEY not configured' }, { status: 503 })
  if (!same(req.headers.get('x-market-key') || '', need)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({})) as Record<string, any>
  try {
    const r = await recordSale(serviceDb(), String(b.listing_id || ''), { channel: 'STORE', price: Number(b.price), date: String(b.date || ''), ref: b.order_ref ? String(b.order_ref) : null, actor: 'store' })
    return NextResponse.json({ ok: true, ...r })
  } catch (e) { return NextResponse.json({ error: String((e as Error).message) }, { status: 409 }) }
}
