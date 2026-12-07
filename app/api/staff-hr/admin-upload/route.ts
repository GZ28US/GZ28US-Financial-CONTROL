// /ca/api/staff-hr/admin-upload — o ADMIN anexa a foto do documento ORIGINAL que ele viu em mãos (Márcio 07/12/2026, via
// Processos & Legais 2: «documentos originais do Edward… quero eles anexados no app, nos campos dos documentos»).
// Só login humano de staff (conta view-only não). Vai para o bucket PRIVADO staff-docs, staff/<id>/hr/original-<slot>-<ts>.<ext>,
// e entra no FIM de staff_hr.employer_docs[slot] = [{path, by, at}]. NADA é apagado: o que o funcionário mandou (docs) fica
// intocado e cada original anterior continua na lista.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff, requireUserRole } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { DOC_SLOTS, type EmployerDoc } from '@/lib/staffHr'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX = 15 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp', 'application/pdf': 'pdf' }

export async function POST(req: NextRequest) {
  const who = await requireStaff(req)
  if (!who || (await requireUserRole(req)) !== 'staff') return NextResponse.json({ error: 'staff only' }, { status: 403 })
  const fd = await req.formData().catch(() => null)
  const id = String(fd?.get('id') || ''), slot = String(fd?.get('slot') || '')
  const file = fd?.get('file')
  if (!UUID.test(id) || !(slot in DOC_SLOTS) || !(file instanceof File)) return NextResponse.json({ error: 'bad request' }, { status: 400 })
  if (file.size > MAX) return NextResponse.json({ error: 'File too large (max 15 MB).' }, { status: 400 })
  const ext = EXT[file.type]
  if (!ext) return NextResponse.json({ error: 'Send a photo (JPG, PNG, HEIC) or a PDF.' }, { status: 400 })
  const db = serviceDb()
  const { data: st } = await db.from('staff').select('id').eq('id', id).maybeSingle()
  if (!st) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const path = `staff/${id}/hr/original-${slot}-${Date.now()}.${ext}`
  const { error } = await db.storage.from('staff-docs').upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const { data: hr } = await db.from('staff_hr').select('employer_docs').eq('staff_id', id).maybeSingle()
  const all = ((hr?.employer_docs as Record<string, EmployerDoc[]>) || {})
  const entry: EmployerDoc = { path, by: who.email, at: new Date().toISOString() }
  const employer_docs = { ...all, [slot]: [...(Array.isArray(all[slot]) ? all[slot] : []), entry] }
  const { error: uErr } = await db.from('staff_hr').upsert({ staff_id: id, employer_docs, updated_at: new Date().toISOString() }, { onConflict: 'staff_id' })
  if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 })
  return NextResponse.json({ ok: true, slot, path })
}
