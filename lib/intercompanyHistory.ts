// ════════════════════════════════════════════════════════════════════════════
// lib/intercompanyHistory.ts · 19/12/2026 — O HISTÓRICO DO ESPELHO, UMA RÉGUA SÓ (módulo NEUTRO: tela, rota e robô)
//
// Auditoria das 5 contas-correntes (docs/AUDITORIA-5-CONTAS-CORRENTES-2026-12-19.json, plano passo 1): havia QUATRO réguas
// diferentes para dizer «esta invoice é a shopping invoice do espelho, não é job»:
//   · client_id = GZ28BR                       (lib/financials buildCashEvents, lib/intercompanyLedger 237/261)
//   · client_id = GZ28BR && !ride && !quote    (lib/crossingBalance countsOnUsSide — o espelho antigo, apagado)
//   · regex /^(006|085)\./ no código           (lib/receivables isClientInvoice)
//   · nada                                     (PAST Payments, HOME/FUTURE caixa, Reports, DRE — vazavam US$ 251 mil)
// Agora todas leem isIntercompanyHistory(inv).
//
// O QUE É HISTÓRICO (o espelho encerrado em 23/10/2026; o dinheiro vive em intercompany_transfers):
//   · app US: invoice do cliente «GZ28 V8 SpeedShop BR Ltda» (US_CLIENT_GZ28BR), SEM carro, série 006.N (61 invoices em 19/12/2026);
//   · app BR: invoice do cliente «GZ28 V8 SpeedShop USA LLC» (BR_CLIENT_GZ28US), série 085.N (esvaziadas em 09/12, nunca reabastecer).
// PO.002.1 (Part-Out PrisionBreak) NÃO é histórico: é part-out de carro real (tem ride) e desde 19/12/2026 o dono é o GZ28US.
// Sem campo novo (invoices.kind só aceita SERVICE|CAR_PURCHASE; marcar as 61 seria passo de DADOS, fora deste código).

export const US_CLIENT_GZ28BR = '97c4a91e-d1c2-48ca-9d05-8662fe324f27' // «GZ28 V8 SpeedShop BR Ltda» no app US
export const BR_CLIENT_GZ28US = '6d4264bc-9357-4190-94d8-bdc3a254d5bd' // «GZ28 V8 SpeedShop USA LLC» no app BR
export const BR_APP_BASE = 'https://www.gz28br.com/ca'

type InvLike = { client_id?: string | null; ride_id?: string | null; invoice_code?: string | null } | null | undefined

/** A invoice é histórico do espelho BR↔US (006.N no app US, 085.N no app BR) — nunca job, nunca receita, nunca A/R. */
export function isIntercompanyHistory(inv: InvLike): boolean {
  if (!inv) return false
  if (inv.client_id === BR_CLIENT_GZ28US) return true                       // 085.N (só existe no banco do BR)
  if (inv.client_id !== US_CLIENT_GZ28BR || inv.ride_id) return false       // invoice com carro nunca é shopping invoice
  // O código, quando veio no select, confirma a série 006 (uma invoice nova do cliente GZ28BR sem carro e fora da série cai fora
  // do histórico e aparece nas telas — melhor aparecer do que sumir calada).
  return inv.invoice_code == null || /^006\./.test(String(inv.invoice_code))
}
