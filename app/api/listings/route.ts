// /ca/api/listings — MARKETPLACE fase 1 (28/11/2026; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md). Login HUMANO de staff.
//   POST {action:'intake', inventory_id, photos:[{path,order}], line?, audio_b64?, audio_ext?, condition, size_class, location_bin?}
//        → cria/atualiza o anúncio (DRAFT), transcreve o áudio (se houver) e a IA escreve o rascunho; devolve o anúncio
//   POST {action:'redraft', listing_id}   → refaz o rascunho (só em DRAFT)
//   POST {action:'ok', listing_id, fields:{title, description, brand, mpn, fitment, ask_price, price_floor, weight_lb, for_sale_qty}}
//        → o OK humano: grava as correções, status READY, inventory.for_sale = true. NÃO publica em canal nenhum (todos OFF).
//   POST {action:'withdraw', listing_id} → WITHDRAWN e inventory.for_sale = false
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { buildDraft } from '@/lib/marketDraft.server'
import { sttTranscribe } from '@/lib/waTranscribe.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const COND = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'], SIZES = ['SMALL', 'MEDIUM', 'LARGE', 'FREIGHT']

export async function POST(req: NextRequest) {
  const staff = await requireStaff(req)
  if (!staff) return bad('staff only (a human login)', 403)
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const db = serviceDb()
  try {
    if (b.action === 'intake') {
      const invId = String(b.inventory_id || '')
      const { data: inv } = await db.from('inventory').select('id, quantity').eq('id', invId).maybeSingle()
      if (!inv) return bad('item do inventory não encontrado')
      if (!COND.includes(b.condition)) return bad('condição: NEW / LIKE_NEW / GOOD / FAIR / FOR_PARTS')
      if (!SIZES.includes(b.size_class)) return bad('tamanho: SMALL / MEDIUM / LARGE / FREIGHT')
      const photos = (Array.isArray(b.photos) ? b.photos : []).filter((p: any) => typeof p?.path === 'string' && p.path.startsWith(`${invId}/`))
      if (photos.length < 1) return bad('pelo menos 1 foto')
      let line = String(b.line || '').trim() || null
      if (b.audio_b64) {
        try { const t = await sttTranscribe(Buffer.from(String(b.audio_b64), 'base64').buffer as ArrayBuffer, String(b.audio_ext || 'webm')); line = [line, t].filter(Boolean).join(' · ') }
        catch (e) { return bad('áudio: ' + (e as Error).message) }
      }
      const { data: prev } = await db.from('inventory_listings').select('id, status').eq('inventory_id', invId).maybeSingle()
      if (prev && prev.status !== 'DRAFT' && prev.status !== 'WITHDRAWN') return bad(`este item já tem anúncio ${prev.status}`)
      const row = { inventory_id: invId, status: 'DRAFT', intake_line: line, condition: b.condition, size_class: b.size_class, location_bin: String(b.location_bin || '').trim() || null,
        photos, ok_at: null, ok_by: null, updated_at: new Date().toISOString() }
      const { data: l, error } = prev ? await db.from('inventory_listings').update(row).eq('id', prev.id).select('id').single()
        : await db.from('inventory_listings').insert(row).select('id').single()
      if (error) return bad(error.message, 500)
      return NextResponse.json({ ok: true, listing: await buildDraft(db, l.id) })
    }
    if (b.action === 'redraft') return NextResponse.json({ ok: true, listing: await buildDraft(db, String(b.listing_id || '')) })
    if (b.action === 'ok') {
      const { data: l } = await db.from('inventory_listings').select('id, inventory_id, status').eq('id', String(b.listing_id || '')).maybeSingle()
      if (!l) return bad('anúncio não encontrado')
      if (l.status !== 'DRAFT' && l.status !== 'READY') return bad(`anúncio ${l.status}`)
      const f = (b.fields || {}) as Record<string, any>
      const num = (v: any) => v === '' || v == null ? null : Number(v)
      const title = String(f.title || '').trim()
      if (!title) return bad('título vazio')
      if (title.length > 80) return bad('título passa de 80 caracteres')
      const ask = num(f.ask_price)
      if (!(ask != null && ask > 0)) return bad('preço pedido')
      const { data: inv } = await db.from('inventory').select('quantity').eq('id', l.inventory_id).maybeSingle()
      const qty = num(f.for_sale_qty) ?? 1
      if (!(qty > 0) || qty > Number(inv?.quantity || 0)) return bad(`quantidade à venda entre 1 e ${inv?.quantity ?? 0}`)
      const { data: upd, error } = await db.from('inventory_listings').update({ title, description: String(f.description || ''), brand: f.brand || null, mpn: f.mpn || null, fitment: f.fitment || null,
        ask_price: ask, price_floor: num(f.price_floor), weight_lb: num(f.weight_lb), status: 'READY', ok_at: new Date().toISOString(), ok_by: staff.email, updated_at: new Date().toISOString() })
        .eq('id', l.id).select('*').single()
      if (error) return bad(error.message, 500)
      await db.from('inventory').update({ for_sale: true, for_sale_qty: qty }).eq('id', l.inventory_id)
      return NextResponse.json({ ok: true, listing: upd })
    }
    if (b.action === 'withdraw') {
      const { data: l } = await db.from('inventory_listings').update({ status: 'WITHDRAWN', updated_at: new Date().toISOString() }).eq('id', String(b.listing_id || '')).in('status', ['DRAFT', 'READY']).select('inventory_id').maybeSingle()
      if (!l) return bad('só DRAFT ou READY saem por aqui (LIVE sai pelos canais)')
      await db.from('inventory').update({ for_sale: false, for_sale_qty: null }).eq('id', l.inventory_id)
      return NextResponse.json({ ok: true })
    }
    return bad('action = intake | redraft | ok | withdraw')
  } catch (e) { return bad(String((e as Error).message || e), 500) }
}
