// /ca/api/staff-hr/upload — foto/PDF de documento do formulário de contratação (Márcio 06/12/2026). Vai para o bucket PRIVADO
// staff-docs, pasta staff/<staffId>/hr/, e o caminho fica em staff_hr.docs[slot]. Nunca link público: a ficha abre por link
// assinado de 2 minutos (/api/staff-doc). Mesma chave do formulário: o id do staff do link.
import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { DOC_SLOTS } from '@/lib/staffHr'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX = 10 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp', 'application/pdf': 'pdf' }

export async function POST(req: NextRequest) {
  const fd = await req.formData().catch(() => null)
  const id = String(fd?.get('id') || ''), slot = String(fd?.get('slot') || '')
  const file = fd?.get('file')
  if (!UUID.test(id) || !(slot in DOC_SLOTS) || !(file instanceof File)) return NextResponse.json({ error: 'bad request' }, { status: 400 })
  if (file.size > MAX) return NextResponse.json({ error: 'File too large (max 10 MB).' }, { status: 400 })
  const ext = EXT[file.type]
  if (!ext) return NextResponse.json({ error: 'Send a photo (JPG, PNG, HEIC) or a PDF.' }, { status: 400 })
  const db = serviceDb()
  const { data: st } = await db.from('staff').select('id').eq('id', id).maybeSingle()
  if (!st) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const path = `staff/${id}/hr/${slot}-${Date.now()}.${ext}`
  const { error } = await db.storage.from('staff-docs').upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const { data: hr } = await db.from('staff_hr').select('docs').eq('staff_id', id).maybeSingle()
  const docs = { ...((hr?.docs as Record<string, string>) || {}), [slot]: path }
  const { error: uErr } = await db.from('staff_hr').upsert({ staff_id: id, docs, updated_at: new Date().toISOString() }, { onConflict: 'staff_id' })
  if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 })
  return NextResponse.json({ ok: true, slot })
}
