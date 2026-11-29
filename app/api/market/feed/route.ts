// /ca/api/market/feed — o que a LOJA (gz28us.com/shop, da sessão Parts & Packs) mostra: só os anúncios com canal STORE LIVE (28/11/2026).
// Público e só leitura: título, descrição, marca, PN, aplicação, condição, preço, fotos (URLs públicas), tamanho/peso. Nunca custo, piso nem
// dado interno do inventory. `test: true` = feito com o interruptor da loja DESLIGADO (teste com o Márcio) — a loja pode esconder.
import { NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { storeFeed } from '@/lib/market.server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const items = await storeFeed(serviceDb())
    return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' } })
  } catch (e) { return NextResponse.json({ error: String((e as Error).message) }, { status: 500 }) }
}
