-- TROCA DE CARRO COMO PAGAMENTO (trade-in) + carro da casa VENDIDO — Márcio via sessão US, 09/12/2026
-- («Se for preciso fazer alguma alteração no app pra registrar esta transação de forma perfeita, peça à app dev»).
-- Caso: Shelby GT500 (US.053.1) comprado da Earth MotorCars com o Devil170 (SC.170) na troca + dinheiro.
--
-- 1. O ELO: a despesa «paga com o carro» aponta para a renda «recebida em carro» do outro lado. Uma despesa com
--    trade_income_id não é saída de caixa; a renda do outro lado leva source = 'TRADE' e não é entrada de caixa.
-- 2. O carro da casa que saiu: sold_at / sold_to no ride. Nada é apagado — o carro sai da frota, a história fica.
-- Só colunas novas, todas nulas. Sem trigger.
alter table public.invoice_expenses add column if not exists trade_income_id uuid references public.invoice_incomes(id) on delete set null;
create index if not exists invoice_expenses_trade_income_idx on public.invoice_expenses (trade_income_id) where trade_income_id is not null;
alter table public.rides add column if not exists sold_at date;
alter table public.rides add column if not exists sold_to text;
comment on column public.invoice_expenses.trade_income_id is 'TROCA: a renda (source TRADE) que esta despesa pagou sem dinheiro. Preenchida = nao e caixa.';
comment on column public.rides.sold_at is 'Carro da casa vendido/entregue em troca: dia em que saiu. Preenchido = fora da frota, historia fica.';
