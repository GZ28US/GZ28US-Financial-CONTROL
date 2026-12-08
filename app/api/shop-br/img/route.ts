// SHOP BR — foto da peça servida pelo NOSSO endereço. O Parts DB guarda a foto como link do site do fornecedor; mostrar esse
// link direto na loja entregava ao cliente de onde compramos (e dependia do site alheio aceitar o hotlink). Aqui o servidor
// busca a imagem e devolve: o navegador do cliente só vê gz28us.com. Só serve a foto de uma peça que EXISTE no Parts DB
// (pelo id) — não é um proxy aberto de URL.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 20

const MAX = 6 * 1024 * 1024

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 })
  const { data } = await serviceDb().from('parts_database').select('image_url').eq('id', id).maybeSingle()
  const src = String(data?.image_url || '')
  if (!/^https:\/\//i.test(src)) return new NextResponse(null, { status: 404 })
  try {
    const r = await fetch(src, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(12000) })
    const type = r.headers.get('content-type') || ''
    if (!r.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(type.split(';')[0].trim().toLowerCase())) return new NextResponse(null, { status: 404 })
    const buf = await r.arrayBuffer()
    if (buf.byteLength > MAX) return new NextResponse(null, { status: 404 })
    return new NextResponse(buf, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400, s-maxage=2592000, immutable', 'X-Content-Type-Options': 'nosniff' } })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
