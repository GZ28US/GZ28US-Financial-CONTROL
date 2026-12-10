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
