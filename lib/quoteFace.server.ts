/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — A FACE DA QUOTE PARA O CLIENTE (Márcio 25/12/2026: «na quote não vai a tx… tem que ter uma nota no texto dizendo:
// Excl. FL Tax… Não quero que o cliente veja o preço final com TX nas quotes, só depois que fechar»).
//
// A revisão congelada continua com a conta inteira da lei (é ela que contrata, cobra e entra no hash). Enquanto o documento é QUOTE
// sem aprovação, tudo que SAI para o cliente — link, PDF, WhatsApp — passa por aqui: total = subtotal − desconto, plano recalculado
// sobre esse total, nenhum valor de imposto (nem no JSON) e a marca excl_fl_tax, que faz a folha imprimir «Excl. FL Tax».
// Aprovou (a aprovação contrata) → a folha volta a mostrar o imposto e as parcelas em cheio, como sempre.

import { planCents, type DocState, type PlanRow } from './quoteDoc.server'
import { isQuote } from './invoiceStage'

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100

export function exclFlTax(document: any): any {
  const tot = document?.totals
  if (!tot?.taxable || !(num(tot.fl_tax) > 0)) return document
  const net = r2(num(tot.subtotal) - num(tot.discount))
  const inst = (document.installments || []) as any[]
  const total = Math.round(net * 100)
  // mesma conta do plano (planCents) sobre o total sem imposto; parcela de valor fixo fica como está e a última fecha a soma
  const rows = inst.map(i => ({ ...i, amount: i.pct == null ? num(i.amount_cents) / 100 : null })) as PlanRow[]
  let cents = planCents(rows, net, num(tot.services))
  if (cents.length !== inst.length || cents.some(c => c.cents <= 0)) {       // borda (valor fixo ≥ total sem imposto): proporcional
    const old = inst.reduce((s, i) => s + num(i.amount_cents), 0) || 1
    let used = 0
    cents = inst.map((i, k) => { const c = k === inst.length - 1 ? total - used : Math.round(num(i.amount_cents) * total / old); used += c; return { seq: i.seq, cents: c } })
  }
  return {
    ...document,
    totals: { ...tot, taxable: false, fl_tax: 0, fl_status: 'EXCLUDED', fl_label: '', grand: net, excl_fl_tax: true },
    installments: inst.map(i => ({ ...i, amount_cents: cents.find(c => c.seq === i.seq)!.cents })),
  }
}

// O documento da revisão como o cliente o vê AGORA. Aditivo (CHANGE_ORDER) é de projeto já fechado: imposto à vista.
export function clientFace(s: DocState, rev: any = s.live): any {
  const doc = rev?.document || null
  if (!doc || rev.kind !== 'QUOTE' || !isQuote(s.bundle.invoice) || s.approvals.some(a => a.revision_id === rev.id)) return doc
  return exclFlTax(doc)
}
