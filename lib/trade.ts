// TROCA DE CARRO COMO PAGAMENTO (trade-in) — Márcio via sessão US, 09/12/2026. Caso: Shelby GT500 (US.053.1) comprado da
// Earth MotorCars com o Devil170 (SC.170) na troca + dinheiro.
//
// Dois lados, um elo:
//   · a RENDA do carro que saiu (invoice_incomes) leva source = 'TRADE' — recebida em carro, não em dinheiro;
//   · a DESPESA do carro que entrou (invoice_expenses) aponta para ela em trade_income_id — paga com carro, não com dinheiro.
// As duas contam no CUSTO do carro comprado e no RESULTADO do carro vendido, mas NÃO são caixa: ficam fora do fluxo de caixa,
// do MONEY FLOW do report diário, da fila do Bank Link e do card «pago sem linha no banco». O valor mora nos dois lados;
// quem muda um tem de mudar o outro — AINDA NÃO há conferência automática da diferença.
export const TRADE_SOURCE = 'TRADE'
export const isTradeIncome = (p: any): boolean => String(p?.source ?? '').trim().toUpperCase() === TRADE_SOURCE
export const isTradeExpense = (e: any): boolean => !!e?.trade_income_id
// CRÉDITO DE ESTOQUE (FIN 0.22.8, 23/12/2026): renda com source = 'STOCK' — a peça entrou no ESTOQUE em pagamento (caso SC.170.1,
// US$ 3.499,99 em 14/12/2026). Conta no resultado do carro vendido, mas nenhum dinheiro entrou: nunca vai ter linha no banco.
export const STOCK_CREDIT_SOURCE = 'STOCK'
export const isStockCreditIncome = (p: any): boolean => String(p?.source ?? '').trim().toUpperCase() === STOCK_CREDIT_SOURCE
// A RÉGUA ÚNICA DA RENDA QUE NÃO É CAIXA: troca (TRADE) ou crédito de estoque (STOCK). Quem pergunta «entrou dinheiro?» chama ESTA —
// DFC (lib/finCore buildCashEvents), fila do Bank Link (lib/bankReconcile.server candidatePool), «pago sem linha no banco»
// (lib/paidNoBank), placar do fechamento (lib/closeScore.server), balão do report (lib/expenseReportNet.server) e MONEY FLOW do
// report diário (app/api/cron/daily-report). isTradeIncome continua existindo para quem precisa saber que foi CARRO.
export const isNonCashIncome = (p: any): boolean => isTradeIncome(p) || isStockCreditIncome(p)
