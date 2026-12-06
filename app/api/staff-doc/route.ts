// /ca/api/staff-doc?path=<caminho> — documento PESSOAL de staff (I-94…) no bucket PRIVADO `staff-docs` (Márcio 28/11/2026: «peça o link
// assinado»). Só login HUMANO de staff (requireStaff): devolve {url}, um link assinado que vale 2 minutos. Nada é público; o app nunca guarda URL.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff, requireUserRole } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'

export const dynamic = 'force-dynamic'
const STAFF_DOCS = 'staff-docs'

export async function GET(req: NextRequest) {
  if (!(await requireStaff(req))) return NextResponse.json({ error: 'staff only (a human login)' }, { status: 403 })
  const path = String(req.nextUrl.searchParams.get('path') || '')
  if (!/^staff\/[a-z0-9/_.\- ]+$/i.test(path) || path.includes('..')) return NextResponse.json({ error: 'caminho inválido' }, { status: 400 })
  // ficha de contratação (passaporte, green card, cheque…): conta view-only NUNCA abre (Márcio 06/12/2026)
  if (/^staff\/[^/]+\/hr\//.test(path) && (await requireUserRole(req)) !== 'staff') return NextResponse.json({ error: 'staff only' }, { status: 403 })
  const { data, error } = await serviceDb().storage.from(STAFF_DOCS).createSignedUrl(path, 120)
  if (error || !data?.signedUrl) return NextResponse.json({ error: error?.message || 'não achei o arquivo' }, { status: 404 })
  return NextResponse.json({ url: data.signedUrl }, { headers: { 'Cache-Control': 'no-store' } })
}
