-- BANCO BR · MODELO ÚNICO US × BR/LEGACY — o espelho inverso (Márcio, 09/12/2026: «sim, pode apagar as cópias das 085.N»).
-- As shopping invoices 085.N (cliente 6d4264bc «GZ28 V8 SpeedShop USA LLC») guardam cópias de fatos do US: 756 despesas, 756 itens
-- (invoice_parts) e 78 rendas, todas com elo ao US (mirror_src 'US:…' / us_expense_id / us_income_id). Já ficavam fora da conta
-- corrente BR↔US (lib/intercompanyLedger) e dos relatórios do US; o fato mora uma vez só, no livro do US.
-- Conferido antes: nenhuma linha do banco, documento, nota fiscal, tentativa de pagamento, relatório, movimento de sócio ou pedido
-- da loja aponta para elas. As 99 invoices 085.N ficam (vazias). Cada linha apagada vai inteira para data_fixes (extingue-espelho-085-0912).
-- Volta: ROLLBACK_BR_extingue_espelho_085.sql.
begin;

insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-085-0912', 'invoice_parts', t.id::text, '*ROW_DELETED*', to_jsonb(t)::text, null, 'item-cópia do espelho 085.N (fato no livro US: ' || coalesce(t.mirror_src, '') || ')'
from public.invoice_parts t join public.invoices i on i.id = t.invoice_id
where i.client_id = '6d4264bc-9357-4190-94d8-bdc3a254d5bd' and t.mirror_src like 'US:%';

insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-085-0912', 'invoice_expenses', t.id::text, '*ROW_DELETED*', to_jsonb(t)::text, null, 'despesa-cópia do espelho 085.N (fato no livro US: ' || coalesce(t.mirror_src, 'US:invoice_expenses:' || t.us_expense_id::text) || ')'
from public.invoice_expenses t join public.invoices i on i.id = t.invoice_id
where i.client_id = '6d4264bc-9357-4190-94d8-bdc3a254d5bd' and (t.mirror_src like 'US:%' or t.us_expense_id is not null);

insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-085-0912', 'invoice_payments', t.id::text, '*ROW_DELETED*', to_jsonb(t)::text, null, 'renda-cópia do espelho 085.N (fato no livro US: ' || coalesce(t.mirror_src, 'US:invoice_incomes:' || t.us_income_id::text) || ')'
from public.invoice_payments t join public.invoices i on i.id = t.invoice_id
where i.client_id = '6d4264bc-9357-4190-94d8-bdc3a254d5bd' and (t.mirror_src like 'US:%' or t.us_income_id is not null);

delete from public.invoice_parts t using public.data_fixes f
 where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_parts' and f.row_id = t.id::text;
delete from public.invoice_expenses t using public.data_fixes f
 where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_expenses' and f.row_id = t.id::text;
delete from public.invoice_payments t using public.data_fixes f
 where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_payments' and f.row_id = t.id::text;

do $$
declare n_p int; n_e int; n_r int; left_ int;
begin
  select count(*) filter (where table_name='invoice_parts'), count(*) filter (where table_name='invoice_expenses'), count(*) filter (where table_name='invoice_payments')
    into n_p, n_e, n_r from public.data_fixes where check_key = 'extingue-espelho-085-0912';
  select (select count(*) from public.invoice_parts p join public.invoices i on i.id=p.invoice_id where i.client_id='6d4264bc-9357-4190-94d8-bdc3a254d5bd')
       + (select count(*) from public.invoice_expenses e join public.invoices i on i.id=e.invoice_id where i.client_id='6d4264bc-9357-4190-94d8-bdc3a254d5bd')
       + (select count(*) from public.invoice_payments p join public.invoices i on i.id=p.invoice_id where i.client_id='6d4264bc-9357-4190-94d8-bdc3a254d5bd')
    into left_;
  if n_p <> 756 or n_e <> 756 or n_r <> 78 or left_ <> 0 then
    raise exception 'espelho 085 abortado: itens % (756), despesas % (756), rendas % (78), restou %', n_p, n_e, n_r, left_;
  end if;
end $$;
commit;
