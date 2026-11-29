import { NextRequest, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/quoteDoc.server'
import { openPaySession } from '@/lib/incomeCharge.server'

// /ca/pay/<attempt> — o link de cobrança de uma RENDA (28/11/2026; lib/incomeCharge.server.ts). Público: o id do attempt (uuid) é o segredo.
// Link vivo → 303 para a Checkout Session do Stripe (só Pix ou só cartão; aberta na hora, válida 23 h). Pago → «pagamento recebido».
// Link velho (renda mudou, paga por outro canal, link trocado) → «peça o link atualizado». ?ok=1 = volta do Stripe depois de pagar.
// Nunca baixa nada: a baixa vem SÓ do webhook assinado.
export const dynamic = 'force-dynamic'

const page = (title: string, body: string, status = 200) => new NextResponse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>GZ28 V8 SpeedShop</title><style>body{margin:0;background:#000;color:#e5e7eb;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:480px;margin:0 auto;padding:32px 16px}.c{background:#111827;border:1px solid #1f2937;border-radius:14px;padding:20px}
h1{font-size:18px;margin:0 0 8px;color:#fff}p{color:#9ca3af;line-height:1.5}.b{font-weight:700;color:#fff;margin-bottom:20px;display:flex;gap:10px;align-items:center}
img{height:28px}</style></head><body><main><div class="b"><img src="/ca/logo_gz28.jpg" alt="">GZ28 V8 SpeedShop</div><div class="c"><h1>${title}</h1><p>${body}</p></div></main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' } })

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!/^[0-9a-f-]{36}$/.test(id)) return page('Link inválido', 'Confira o link recebido. / Please check the link you received.', 404)
  const ok = req.nextUrl.searchParams.get('ok') === '1'
  try {
    const r = await openPaySession(serviceDb(), id)
    if (r.state === 'paid' || (ok && r.state !== 'void'))
      return page('✓ Pagamento recebido', r.state === 'paid' ? 'Obrigado! A GZ28 já registrou o seu pagamento. / Thank you, your payment was received.'
        : 'Obrigado! O pagamento está sendo confirmado pelo Stripe. / Thank you, your payment is being confirmed.')
    if (r.state === 'open' && r.url) return NextResponse.redirect(r.url, { status: 303, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
    if (r.state === 'void') return page('Link não está mais ativo', 'O valor foi atualizado ou já foi pago por outro meio. Peça o link atualizado à GZ28. / This link is no longer active — please ask GZ28 for the updated one.')
    return page('Link inválido', 'Confira o link recebido. / Please check the link you received.', 404)
  } catch (e) {
    console.error('[pay]', id, (e as Error).message)
    return page('Não foi possível abrir o pagamento', 'Tente de novo em alguns minutos ou fale com a GZ28. / Please try again in a few minutes or contact GZ28.', 503)
  }
}
