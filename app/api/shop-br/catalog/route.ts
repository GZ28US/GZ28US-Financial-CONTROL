// SHOP BR — catálogo público de um carro para a loja gz28br.com. Regras em lib/shopBrCatalog.server.ts e lib/shopBr.ts.
//   GET /ca/api/shop-br/catalog            → os carros da loja
//   GET /ca/api/shop-br/catalog?car=<slug> → peças daquele carro com preço em R$, ganho e prazo
// Público de propósito (é vitrine): não devolve custo, fornecedor nem margem. Com a chave de leitura (x-read-key) vem também
// o detalhamento do preço de cada peça, para conferência interna.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { readKeyOk } from '@/lib/apiAuth.server'
import { shopBrCatalog, shopBrCars } from '@/lib/shopBrCatalog.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('car')
  const headers = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }
  if (!slug) return NextResponse.json({ cars: shopBrCars() }, { headers })
  try {
    const internal = readKeyOk(req)
    const cat = await shopBrCatalog(serviceDb(), slug, { internal })
    if (!cat) return NextResponse.json({ error: 'unknown car' }, { status: 404 })
    return NextResponse.json(cat, { headers: internal ? { 'Cache-Control': 'no-store' } : headers })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: 500 })
  }
}
