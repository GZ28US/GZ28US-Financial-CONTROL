// /ca/api/income-charge — COBRAR VIA STRIPE a partir de uma renda em aberto (28/11/2026; lib/incomeCharge.server.ts). HUMAN staff login only.
//   GET  ?invoice=<id>                                → os links (vivos, pagos, velhos) das rendas da invoice + os repasses
//   POST {action:'create', income_id, scope:'ANY'|'CARD'} (ANY = Pix + cartão) → Payment Link de uso único com gross-up (o mesmo link se já existe igual)
//   POST {action:'void', attempt_id}                  → desativa o link
//   POST {action:'adopt', income_id, ref}             → liga um link feito no painel (plink_… ou URL buy.stripe.com) a esta renda
// Nada aqui manda mensagem: o link aparece na tela e quem envia é o Márcio.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/auth.server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { createIncomeLink, voidLink, adoptLink, incomeChargeState } from '@/lib/incomeCharge.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function GET(req: NextRequest) {
  if (!(await requireStaff(req))) return bad('staff only (a human login)', 403)
  const inv = req.nextUrl.searchParams.get('invoice') || ''
  if (!/^[0-9a-f-]{36}$/.test(inv)) return bad('invoice id')
  try { return NextResponse.json({ ok: true, ...(await incomeChargeState(serviceDb(), inv)) }) } catch (e) { return bad(String((e as Error).message || e), 500) }
}

export async function POST(req: NextRequest) {
  const staff = await requireStaff(req)
  if (!staff) return bad('staff only (a human login)', 403)
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const db = serviceDb()
  try {
    if (b.action === 'create') {
      const scope = b.scope === 'CARD' ? 'CARD' : b.scope === 'ANY' ? 'ANY' : null
      if (!scope) return bad('scope = ANY | CARD')
      return NextResponse.json({ ok: true, attempt: await createIncomeLink(db, String(b.income_id || ''), scope, staff.email) })
    }
    if (b.action === 'void') return NextResponse.json({ ok: true, voided: await voidLink(db, String(b.attempt_id || ''), 'voided on screen', staff.email) })
    if (b.action === 'adopt') return NextResponse.json({ ok: true, result: await adoptLink(db, String(b.income_id || ''), String(b.ref || ''), staff.email) })
    return bad('action = create | void | adopt')
  } catch (e) { return bad(String((e as Error).message || e), 409) }
}
