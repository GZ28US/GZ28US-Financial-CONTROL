import { NextRequest, NextResponse } from 'next/server'
import { readKeyOk } from '@/lib/apiAuth.server'
import { requireUser, requireStaff } from '@/lib/auth.server'
import { itemsDb } from '@/lib/itemTracking.server'
import { sendApproved } from '@/lib/purchaseFollowup.server'

// ATUALIZAÇÃO DE COMPRA PRO CLIENTE — RASCUNHO → APROVAÇÃO → ENVIO (Márcio 10/12/2026: «havendo atualização de status, perguntar pra
// mim se manda a atualização pro cliente ou não»). O robô só REDIGE (lib/purchaseFollowup.server.ts). Enviar, editar e descartar
// são de gente logada (requireStaff) — chave de leitura e robô são recusados.
// GET  ?status=DRAFT|SENT|SKIPPED|FAILED  → a fila
// POST { action: 'approve_send', id, body? } · { action: 'edit', id, body } · { action: 'skip', id }
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(req: NextRequest) {
  if (!readKeyOk(req) && !(await requireUser(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const st = req.nextUrl.searchParams.get('status') || 'DRAFT'
  let q = itemsDb().from('client_update_outbox').select('*').order('created_at', { ascending: false }).limit(200)
  if (/^(DRAFT|SENT|SKIPPED|FAILED)$/.test(st)) q = q.eq('status', st)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ outbox: data || [] })
}

export async function POST(req: NextRequest) {
  const staff = await requireStaff(req)
  if (!staff) return NextResponse.json({ error: 'only a logged-in person can decide a client update' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const id = String(b.id || '')
  if (!id) return NextResponse.json({ error: 'id missing' }, { status: 400 })
  const db = itemsDb()
  if (b.action === 'approve_send') {
    const r = await sendApproved(db, id, staff.email, typeof b.body === 'string' ? b.body : undefined)
    return NextResponse.json(r, { status: r.ok ? 200 : 400 })
  }
  if (b.action === 'edit') {
    const body = String(b.body || '').trim()
    if (!body) return NextResponse.json({ error: 'empty text' }, { status: 400 })
    const { data, error } = await db.from('client_update_outbox').update({ body }).eq('id', id).eq('status', 'DRAFT').select('id')
    if (error || !data?.length) return NextResponse.json({ error: error?.message || 'not a draft anymore' }, { status: 400 })
    return NextResponse.json({ ok: true })
  }
  if (b.action === 'skip') {
    const { data, error } = await db.from('client_update_outbox').update({ status: 'SKIPPED', decided_at: new Date().toISOString(), decided_by: staff.email }).eq('id', id).eq('status', 'DRAFT').select('id')
    if (error || !data?.length) return NextResponse.json({ error: error?.message || 'not a draft anymore' }, { status: 400 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}
