-- Kit Hellion do Typhoon (US.008.1), Márcio 04/12/2026: «tem que ter a compra do kit hellion, depois, em outra linha, o pagamento
-- parcial que ele recebeu» · «quando compramos o kit hellion, foi paid by Beto, na invoice do Typhon» · «depois disso teve um income
-- do US no LEGACY, o LEGACY passou pro Beto» → o flow LEGACY×US não muda (o LEGACY pagou com dinheiro do US); muda Beto×US.
-- Texto antigo dos itens (relatório inteiro dentro do campo item) guardado na trilha beto-hellion-0412.
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'beto-hellion-0412', 'invoice_expenses', id::text, '*row', to_jsonb(e)::text, null, 'kit Hellion: compra inteira PAID BY BETO + reembolso em linha própria; item curto'
from invoice_expenses e where id in ('a21448be-3c86-4968-bc99-68ecfc7e44ad', 'f7fb2775-f38a-4af7-8793-93dc9b409d1c');

-- 1) A COMPRA, inteira, PAID BY BETO (cartão dele, 22/10/2026): US$ 15.097,74 + IOF 528,41 + Amazon Prime 15,37 da mesma fatura = US$ 15.641,52 (R$ 83.369,33).
update invoice_expenses set price = 15097.74, quantity = 1, extra = 543.78, amount_brl = 83369.33,
  item = 'Hellion HT-1040-68R Demon 170 twin turbo kit'
where id = 'a21448be-3c86-4968-bc99-68ecfc7e44ad';

-- 2) O PAGAMENTO PARCIAL QUE ELE RECEBEU: Pix R$ 25.000 do C6 GZ28 (LEGACY, com dinheiro do US) ao Humberto, 16/11/2026.
-- PAID BY GZ28LEGACY · PAID TO BETO = débito na conta dele; sai do custo do carro; o US deve ao LEGACY (zera o income do US que estava lá).
update invoice_expenses set paid_from = 'GZ28LEGACY', paid_to = 'BETO', item = 'Reembolso parcial do kit Hellion ao Beto (Pix C6 GZ28)'
where id = 'f7fb2775-f38a-4af7-8793-93dc9b409d1c';
