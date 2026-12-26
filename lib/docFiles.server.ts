/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — where the portal's PDFs live (06/11/2026; M2). Private bucket `client-docs` (never public: the other buckets are
// public and their URLs are guessable — this one is served only through the gated routes). Client copies are stored once and
// re-served (same bytes, same hash); the staff copy with the FULL certificate is generated on demand and never stored.
import type { SupabaseClient } from '@supabase/supabase-js'
import { revisionPdf, receiptPdf, pdfSha, type CertMode, type PdfLineImages } from './docPdf.server'
import type { DocState } from './quoteDoc.server'
import { clientFace } from './quoteFace.server'
import type { Lang } from './quoteStrings'

const BUCKET = 'client-docs'
const LAYOUT = '-h'      // folha não assinada mudou de desenho (valor da hora, 25/12/2026) → arquivo novo; a cópia ASSINADA guardada nunca é refeita

async function fromStore(db: SupabaseClient, path: string): Promise<Buffer | null> {
  const { data, error } = await db.storage.from(BUCKET).download(path)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}
async function toStore(db: SupabaseClient, path: string, buf: Buffer) {
  const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: 'application/pdf', upsert: true })
  if (error) console.error('[client-docs] upload', path, error.message)
  return !error
}

// FOTO POR ITEM (Márcio 13/12/2026): baixa as fotos das linhas (invoice_items.image_url, lidas ao vivo) para o PDF. Só https,
// JPEG/PNG pelos primeiros bytes, até 3 MB e 6 s cada, 80 fotos no máximo. Qualquer falha = aquela linha sai sem foto.
export async function lineImages(s: DocState, doc: any): Promise<PdfLineImages> {
  const ids = new Set(((doc?.lines || []) as any[]).map(l => String(l.id)))
  const rows = s.bundle.items.filter(i => ids.has(String(i.id)) && /^https:\/\//.test(String(i.image_url || ''))).slice(0, 80)
  const out: PdfLineImages = {}
  await Promise.all(rows.map(async i => {
    try {
      const r = await fetch(String(i.image_url), { signal: AbortSignal.timeout(6000) })
      if (!r.ok) return
      const b = Buffer.from(await r.arrayBuffer())
      if (b.length < 100 || b.length > 3 * 1024 * 1024) return
      const fmt = b[0] === 0xff && b[1] === 0xd8 ? 'JPEG' : b[0] === 0x89 && b[1] === 0x50 ? 'PNG' : null
      if (fmt) out[String(i.id)] = { data: `data:image/${fmt.toLowerCase()};base64,${b.toString('base64')}`, fmt }
    } catch { /* sem foto */ }
  }))
  return out
}

// The client copy of the live (or given) revision: signed copy when an approval exists, plain otherwise.
export async function clientRevisionPdf(db: SupabaseClient, s: DocState, revSeq?: number): Promise<{ buf: Buffer; name: string } | null> {
  const rev = revSeq ? s.revisions.find(r => r.seq === revSeq && r.kind !== 'LEGACY_BACKUP') : s.live
  if (!rev) return null
  const ap = s.approvals.find(a => a.revision_id === rev.id) || null
  const code = rev.document?.header?.display_code || rev.document?.header?.code || 'quote'
  const name = `${code} rev ${rev.seq}${ap ? (ap.method === 'SHOP_DISCOUNT' ? ' discount' : ' signed') : ''}.pdf`
  // QUOTE sem aprovação sai «Excl. FL Tax» (25/12/2026) e tem arquivo próprio: a cópia guardada antes, com o imposto, nunca é reusada.
  const face = clientFace(s, rev), excl = !!face?.totals?.excl_fl_tax
  const path = `${s.bundle.invoice.id}/rev-${rev.seq}${ap ? '-signed' : ''}${excl ? '-excl-fl-tax' : ''}${ap ? '' : LAYOUT}.pdf`
  const kept = ap ? ap.signed_pdf_path : rev.pdf_path
  const stored = ap || kept === path ? kept : null
  if (stored) { const b = await fromStore(db, stored); if (b) return { buf: b, name } }
  const buf = revisionPdf({ document: face, seq: rev.seq, sha256: rev.sha256, approval: ap, cert: ap ? 'public' : 'none', incomesPaid: s.stage.paidBySeq, images: await lineImages(s, rev.document) })
  if (await toStore(db, path, buf)) {
    if (ap) await db.from('invoice_approvals').update({ signed_pdf_path: path, signed_pdf_sha256: pdfSha(buf) }).eq('id', ap.id)
    else await db.from('invoice_revisions').update({ pdf_path: path, pdf_sha256: pdfSha(buf) }).eq('id', rev.id)
  }
  return { buf, name }
}

export async function staffRevisionPdf(s: DocState, revSeq?: number, cert: CertMode = 'full'): Promise<{ buf: Buffer; name: string } | null> {
  const rev = revSeq ? s.revisions.find(r => r.seq === revSeq && r.kind !== 'LEGACY_BACKUP') : s.live
  if (!rev) return null
  const ap = s.approvals.find(a => a.revision_id === rev.id) || null
  const code = rev.document?.header?.display_code || rev.document?.header?.code || 'quote'
  return { buf: revisionPdf({ document: rev.document, seq: rev.seq, sha256: rev.sha256, approval: ap, cert, incomesPaid: s.stage.paidBySeq, images: await lineImages(s, rev.document) }), name: `${code} rev ${rev.seq} STAFF.pdf` }
}

export async function attemptReceiptPdf(db: SupabaseClient, s: DocState, attemptId: string): Promise<{ buf: Buffer; name: string } | null> {
  const a = s.attempts.find(x => x.id === attemptId && x.status === 'SUCCEEDED')
  if (!a) return null
  const rev = s.revisions.find(r => r.id === a.revision_id) || s.live
  if (!rev) return null
  const path = `${s.bundle.invoice.id}/receipt-${a.id}.pdf`
  const name = `${rev.document?.header?.display_code || 'quote'} receipt ${a.seq ?? ''}.pdf`.replace(/\s+\.pdf$/, '.pdf')
  const stored = await fromStore(db, path)
  if (stored) return { buf: stored, name }
  const buf = receiptPdf({ document: rev.document, attempt: a, lang: (s.terms?.language || 'en') as Lang })
  await toStore(db, path, buf)
  return { buf, name }
}

export const pdfResponseHeaders = (name: string) => ({
  'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name.replace(/[^\w .()-]/g, '')}"`,
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
})
