// LINHA ONDE NENHUM DINHEIRO ANDOU (FIN 0.22.3 — 21/12/2026, verificação da prontidão do valuation).
// A régua do «pagador CEGO» (linha paga sem pagador nenhum) contava como «sem pagador» linhas em que não há pagador a dizer:
//   ZERO       · o valor da linha é zero (|v| < 0,005) — nada saiu de caixa nenhum;
//   DONATED    · estoque DOADO (inventory.source_type = 'DONATED') — peça doada não foi comprada;
//   FROM_STOCK · despesa de invoice alimentada pelo estoque (invoice_expenses.stock_source_type = 'STOCK' ou 'DONATED') E de valor
//                zero — a peça saiu da prateleira e a linha não carrega dinheiro (zero de propósito: não vai ao card do valor zero).
//                Com VALOR a linha segue perguntando (verificação de 21/12/2026): quando a peça baixa do estoque, stockLine zera a
//                linha do inventory e é ESTA linha que o DFC lança como caixa, pelo pagador DELA (cashFlow → fund(e, …)). Sem
//                pagador aqui, o DFC assume Regions — é exatamente o CEGO.
// O fornecedor escrito 'STOCK' NÃO basta sozinho (há linha com supplier STOCK e sem stock_source_type: essa segue perguntando).
// Arquivo PURO (sem 'use client', sem banco): a mesma função serve ao navegador (lib/finCore.ts, app/adm/check) e ao servidor
// (lib/closeScore.server.ts) — uma régua só nos três lugares.
export type NoMoneyReason = 'ZERO' | 'DONATED' | 'FROM_STOCK'
export const ZERO_EPS = 0.005
const FED_FROM_STOCK = new Set(['STOCK', 'DONATED'])
const up = (v: unknown) => String(v ?? '').trim().toUpperCase()

/** Por que esta linha não pede pagador — ou null quando dinheiro andou e alguém tem que dizer quem pagou. `value` = o valor da linha
 *  pela conta da tabela dela (expLine, qtyLine, amount). Em estoque use o valor da COMPRA (qtyLine): quantidade baixada a zero não
 *  apaga a compra. */
export function noMoneyMoved(r: { source_type?: unknown; stock_source_type?: unknown }, value: number): NoMoneyReason | null {
  if (up(r.source_type) === 'DONATED') return 'DONATED'
  const zero = Math.abs(Number(value) || 0) < ZERO_EPS
  if (FED_FROM_STOCK.has(up(r.stock_source_type))) return zero ? 'FROM_STOCK' : null
  return zero ? 'ZERO' : null
}
