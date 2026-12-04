-- Passagens do Chefe (Heraldo) na viagem pós-SEMA: chegada Orlando dom 08/11/2026 15h, volta qua 11/11/2026 à noite.
-- Pagas no cartão da Luiza (esposa) → PAID BY CHEFE = crédito na conta-corrente dele.
-- Valor: R$ 5.940,00 (Heraldo no grupo dos sócios, 19/11/2026 09:37 Orlando).
-- Conversão pela regra do app (lib/tenant REFERENCE.BR.spread): bid 5,503 (06/11, último útil antes de sáb 07/11) + 0,20 = 5,703 → US$ 1.041,56.
insert into staff_expenses (id, season_id, type, amount, amount_brl, expense_date, payment_date, description, supplier, payment_method, paid_from, paid_to, origin, source)
values ('c4ef0711-2026-4e0c-a5e1-0000c0a0e5e1', 'd68babed-f627-42e6-92a2-8fd0a34d64a4', 'SINGLE', 1041.56, 5940.00, '2026-11-07', '2026-11-07',
        'Passagem aérea ida e volta via Panamá', 'Copa Airlines', 'CARD', 'CHEFE', 'GZ28US', 'GZ28US', 'CHEFE');
