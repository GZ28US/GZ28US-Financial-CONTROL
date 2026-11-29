'use client'
// COBRAR VIA STRIPE numa renda (28/11/2026; /api/income-charge). Renda em aberto: «STRIPE PIX/CARD» gera o link de uso único (/ca/pay/…;
// Pix + cartão, gross-up pela pior taxa = cartão estrangeiro: o líquido nunca fica abaixo do valor em aberto); o link aparece com COPY e WHATSAPP (abre o WhatsApp do Márcio com o texto — quem envia é ele).
// Renda paga pelo Stripe: bruto − tarifa = líquido · disponível no Stripe em · repassado à Regions em (payout).
import { useEffect, useState } from 'react'
import { BASE_PATH, formatUSD } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'

type Att = { id: string; income_id: string; status: string; link_scope: string | null; amount_cents: number; expected_net: number | null; fee: number | null; net: number | null
  method_type: string | null; url: string | null; payment_link_id: string | null; available_on: string | null; payout_id: string | null; succeeded_at: string | null; void_reason: string | null }
type Payout = { id: string; arrival_date: string; status: string; bank_transaction_id: string | null }
type State = { attempts: Att[]; payouts: Payout[]; mode: string | null }

const cache = new Map<string, Promise<State>>()
const EVT = 'income-stripe-refresh'
function load(invoiceId: string, fresh = false): Promise<State> {
  if (fresh || !cache.has(invoiceId)) {
    cache.set(invoiceId, (async () => {
      const r = await fetch(`${BASE_PATH}/api/income-charge?invoice=${invoiceId}`, { headers: await sessionHeaders() })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || r.statusText)
      return j as State
    })())
  }
  return cache.get(invoiceId)!
}
const dm = (ymd: string | null | undefined) => ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : '—'
const METHOD: Record<string, string> = { pix: 'Pix', card: 'card', link: 'Link' }

export default function IncomeStripe({ invoiceId, incomeId, isPaid }: { invoiceId: string; incomeId: string; isPaid: boolean }) {
  const [st, setSt] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let on = true
    const go = (fresh: boolean) => load(invoiceId, fresh).then(s => { if (on) setSt(s) }).catch(() => { if (on) setSt(null) })
    go(false)
    const h = () => go(false)
    window.addEventListener(EVT, h)
    return () => { on = false; window.removeEventListener(EVT, h) }
  }, [invoiceId])
  const refresh = async () => { await load(invoiceId, true); window.dispatchEvent(new Event(EVT)) }
  const post = async (body: Record<string, unknown>) => {
    setBusy(true)
    try {
      const r = await fetch(`${BASE_PATH}/api/income-charge`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) alert('Stripe: ' + (j.error || r.statusText))
      await refresh()
    } finally { setBusy(false) }
  }
  if (!st || !st.mode) return null
  const mine = st.attempts.filter(a => a.income_id === incomeId)
  const paid = mine.find(a => a.status === 'SUCCEEDED')
  const live = mine.find(a => a.status === 'LINK_ACTIVE')
  const anomaly = mine.find(a => a.status === 'SUCCEEDED_UNBOOKED')

  if (paid) {
    const po = paid.payout_id ? st.payouts.find(p => p.id === paid.payout_id) : null
    const gross = paid.amount_cents / 100
    const surplus = Number(paid.net || 0) - Number(paid.expected_net || 0)   // gross-up by the worst rate, paid by a cheaper method (Pix)
    return (
      <p className="text-sm text-emerald-300">
        💳 Stripe {METHOD[paid.method_type || ''] || paid.method_type || ''} · {formatUSD(gross)} − {formatUSD(Number(paid.fee || 0))} = {formatUSD(Number(paid.net || 0))}
        {surplus > 0.005 && <span className="text-amber-300" title="O link foi calculado pela pior taxa (cartão estrangeiro) e o cliente pagou numa forma mais barata. A renda ficou com o valor em aberto; a sobra entrou no Stripe e o destino dela é decisão do Márcio."> · sobra +{formatUSD(surplus)}</span>}
        {' · '}{po ? <>repassado {dm(po.arrival_date)} <span className="text-gray-500">({po.id})</span>{po.bank_transaction_id ? ' ✓ Regions' : ''}</> : <>no Stripe · disponível {dm(paid.available_on)}</>}
      </p>
    )
  }
  if (isPaid) {
    return (
      <div className="flex gap-2 items-center mt-1">
        <button disabled={busy} onClick={() => { const ref = prompt('Link feito no painel do Stripe que pagou esta renda (plink_… ou https://buy.stripe.com/…):'); if (ref) post({ action: 'adopt', income_id: incomeId, ref }) }}
          className="text-xs text-gray-400 hover:text-gray-200 underline">ligar pagamento Stripe</button>
      </div>
    )
  }
  return (
    <div className="mt-1 space-y-1">
      {anomaly && <p className="text-sm text-red-400 font-bold">⚠ pagamento Stripe NÃO baixado (anomalia) — {formatUSD(anomaly.amount_cents / 100)}: conferir em ADM › PAYMENTS</p>}
      {live ? (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-sm text-sky-300">🔗 {live.link_scope === 'CARD' ? 'cartão' : 'Pix / cartão'} {formatUSD(live.amount_cents / 100)} → líquido {formatUSD(Number(live.expected_net || 0))}</span>
          <button onClick={async () => { await navigator.clipboard.writeText(live.url || ''); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
            className="bg-sky-800 hover:bg-sky-700 px-2 py-0.5 rounded-lg text-xs font-bold">{copied ? '✓ COPIED' : 'COPY'}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(`Link de pagamento GZ28 (${live.link_scope === 'CARD' ? 'cartão' : 'Pix ou cartão'}, ${formatUSD(live.amount_cents / 100)} — o valor aparece em reais na tela de pagamento): ${live.url}`)}`}
            target="_blank" rel="noopener noreferrer" className="bg-green-800 hover:bg-green-700 px-2 py-0.5 rounded-lg text-xs font-bold">WHATSAPP</a>
          <button disabled={busy} onClick={() => { if (confirm('Desativar este link no Stripe?')) post({ action: 'void', attempt_id: live.id }) }}
            className="bg-gray-700 hover:bg-gray-600 px-2 py-0.5 rounded-lg text-xs font-bold">✕</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 items-center">
          <button disabled={busy} onClick={() => post({ action: 'create', income_id: incomeId, scope: 'ANY' })}
            title="Link de uso único: Pix ou cartão (em reais na tela do cliente). Tarifa somada pela pior forma (cartão estrangeiro, 4,4% + 0,30): o líquido nunca fica abaixo deste valor"
            className="bg-teal-800 hover:bg-teal-700 disabled:opacity-60 px-2 py-0.5 rounded-lg text-xs font-bold">{busy ? '…' : 'STRIPE PIX/CARD'}</button>
          <button disabled={busy} onClick={() => { const ref = prompt('Link já feito no painel do Stripe para esta renda (plink_… ou https://buy.stripe.com/…):'); if (ref) post({ action: 'adopt', income_id: incomeId, ref }) }}
            className="text-xs text-gray-400 hover:text-gray-200 underline">link existente</button>
        </div>
      )}
    </div>
  )
}
