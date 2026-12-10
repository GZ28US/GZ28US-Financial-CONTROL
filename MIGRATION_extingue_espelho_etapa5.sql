-- BANCO US · MODELO ÚNICO US × BR/LEGACY, etapa 5 — as últimas 13 cópias do espelho (Márcio, 09/12/2026: «faça o certo, o que tem que
-- ser feito pra ficar tudo perfeito»). Cada fato fica UMA vez, no livro dele; a linha da Regions aponta para ele.
--  · 6 linhas do banco reapontadas da cópia para o fato no livro BR (sozinho, grupo BR, ou misto com o que é do US):
--      47a71b70 UltraMsg 390 → BR fixo 0dd5599c (390 após a anistia dos 10%)
--      9ba64a5d PayPal The Tuning School 2.555,84 → staff 3d614abf 1.055,84 + BR fixo 62375248 1.500
--      d650c59e T1 Race 3.004,44 → US e8fd5c03 1.518,73 + BR 4ed47868 1.485,71
--      5b5c07ed T1 Race 11.138,67 → 4 linhas US 7.484,61 + BR 9fb0294a 1.411,95 + BR 333df4ae 2.242,11
--      a076fcd9 PayPal GZ28 V8 5.298,75 → BR f1c6a4b7 2.653,35 (Skipper) + BR 4ed48d7f 2.645,40 (HellNessey)
--      9d6171be BSSParts 1.848,15 → estoque US 37fed8ff 924,07 (kit a devolver) + BR fcfe79ea 924,08
--  · 13 despesas-cópia e 13 itens-cópia apagados (006.9/10/11/14/18/27/44/45), cada linha inteira em data_fixes (extingue-espelho-0912-e5).
--    As 4 da 006.27 não têm pagamento (o original na BR.1010.1 também não): quando o US pagar, é PAID BY GZ28US na linha do BR.
--  · Fica a Borla 0f434ae7 (US.049.1): é fato do US pago pelo LEGACY, não cópia.
-- Volta: ROLLBACK_extingue_espelho_etapa5.sql.
begin;

-- 1) trilha das 6 linhas do banco (estado de casamento inteiro, antes)
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-0912-e5', 'bank_transactions', b.id::text, 'match',
       jsonb_build_object('matched_table', b.matched_table, 'matched_id', b.matched_id, 'matched_members', b.matched_members, 'matched_note', b.matched_note, 'match_engine', b.match_engine)::text,
       null, b.date::text || ' · ' || coalesce(b.name, '') || ' · ' || b.amount::text || ' — cópia do espelho → fato do livro BR'
from public.bank_transactions b
where b.id in ('47a71b70-54d8-49dc-aa86-b777efcde8c2','9ba64a5d-8245-49f8-8078-4b47d7705aec','d650c59e-6d66-4c1a-b4d8-51235d552ff1',
               '5b5c07ed-5480-45fa-b4b1-cca0db9e8e7c','a076fcd9-25c5-4b04-8f3b-508a8ea7fd32','9d6171be-2a7f-441d-bf41-4e7a267b40d3')
  and b.match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'br_expense', matched_id = '0dd5599c-355d-434a-b9e2-4f4398d02055', matched_members = null,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: fato no livro BR (fixo UltraMsg)', match_engine = 'crossbook'
where id = '47a71b70-54d8-49dc-aa86-b777efcde8c2' and match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'mixed_group', matched_id = id,
  matched_members = '[{"table":"staff_expenses","id":"3d614abf-ef54-4af1-ae58-f2549e9cdf5b"},{"table":"br_expense","id":"62375248-2a97-47f3-86b7-d2a972c0a1a5","usd":1500,"src":"fixed_cost_expenses"}]'::jsonb,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: a parte BR é o fixo 62375248 no livro BR'
where id = '9ba64a5d-8245-49f8-8078-4b47d7705aec' and match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'mixed_group', matched_id = id,
  matched_members = '[{"table":"invoice_expenses","id":"e8fd5c03-2256-4d1b-96e0-9fa593f2239b"},{"table":"br_expense","id":"4ed47868-5d18-4dcf-ba50-1cd96a65aecc","usd":1485.71,"src":"invoice_expenses"}]'::jsonb,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: a parte BR é 4ed47868 no livro BR'
where id = 'd650c59e-6d66-4c1a-b4d8-51235d552ff1' and match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'mixed_group', matched_id = id,
  matched_members = '[{"table":"invoice_expenses","id":"76eb228a-5134-47b3-832f-a6645f3ed587"},{"table":"invoice_expenses","id":"980fbc83-e729-412c-b4f3-e0e1a1ce5dcb"},{"table":"invoice_expenses","id":"cdc4c3d6-f664-47b4-bd59-135fe63625e1"},{"table":"invoice_expenses","id":"0c8ad657-3fdd-4940-939e-8289a3e39a24"},{"table":"br_expense","id":"9fb0294a-4b42-4b21-8f63-9a8b80e78323","usd":1411.95,"src":"invoice_expenses"},{"table":"br_expense","id":"333df4ae-6c25-4b5d-9f2e-8987a9263da0","usd":2242.11,"src":"invoice_expenses"}]'::jsonb,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: as 2 partes BR são 9fb0294a e 333df4ae no livro BR'
where id = '5b5c07ed-5480-45fa-b4b1-cca0db9e8e7c' and match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'br_expense_group', matched_id = id,
  matched_members = '[{"table":"br_expense","id":"f1c6a4b7-e5c6-4245-9a28-4d29d165650b","usd":2653.35,"src":"invoice_expenses"},{"table":"br_expense","id":"4ed48d7f-c0ab-4d73-a636-04c0855bade6","usd":2645.40,"src":"invoice_expenses"}]'::jsonb,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: as 2 metades no livro BR (Skipper BR.1001.1 + HellNessey US.006.1)', match_engine = 'crossbook'
where id = 'a076fcd9-25c5-4b04-8f3b-508a8ea7fd32' and match_status = 'MATCHED';

update public.bank_transactions set matched_table = 'mixed_group', matched_id = id,
  matched_members = '[{"table":"inventory","id":"37fed8ff-1456-4755-9ddd-5fb0aebb593e"},{"table":"br_expense","id":"fcfe79ea-0b2a-407c-8b8e-f6465486dfc4","usd":924.08,"src":"invoice_expenses"}]'::jsonb,
  matched_note = coalesce(matched_note || ' | ', '') || '09/12 modelo único: kit 1 no estoque US (a devolver) + kit 2 no livro BR (BR.1001.1)'
where id = '9d6171be-2a7f-441d-bf41-4e7a267b40d3' and match_status = 'MATCHED';

-- 2) trilha + apagar os 13 itens-cópia e as 13 despesas-cópia
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-0912-e5', 'invoice_items', t.id::text, '*ROW_DELETED*', to_jsonb(t)::text, null, 'item-cópia do espelho (fato no livro BR: ' || t.mirror_src || ')'
from public.invoice_items t
where t.id in ('f5adbcf5-ab28-4f42-9836-9744bb7d2c13','c6a7b67a-fde9-4261-b6a6-8a495e9ef4b3','3fe2ab77-1a78-457b-9117-9aed8cbd59dd','2c5222ec-90f7-46ec-b26a-d7ab8fd6b91e',
  '7d637a83-45e6-4d4d-8071-fe940e19534c','7d971929-cf8a-4c59-8257-b32d118886a4','751ab30c-25cd-4439-8cad-690bf3f6686e','27ca7f48-502c-465c-a08d-5ba34ad475f2',
  '58be9ea9-ccda-4458-8b20-0a7620f685f1','f00e0d15-e516-4913-aa4f-3aa2b3787db6','042a4111-7bfe-4948-8640-d9e898ccfbf8','273a4966-afc2-4afc-844b-83c2e9c40cca',
  '470fd0a4-5572-4984-863c-7ca1efef9645') and t.mirror_src is not null;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'extingue-espelho-0912-e5', 'invoice_expenses', t.id::text, '*ROW_DELETED*', to_jsonb(t)::text, null, 'despesa-cópia do espelho (fato no livro BR: ' || t.mirror_src || ')'
from public.invoice_expenses t
where t.id in ('56409ed1-c65f-47b4-bfd1-ee9836d5a5d0','bc4f343b-7c55-4667-b903-b0a4c549fa85','1c25536d-910a-4989-864f-c9c9fea02e18','a76fd8f9-fab2-4203-aab6-1b0b1353cf68',
  '62de19ca-c76e-4a4b-90d1-95f722eedf44','de078cda-af97-4d80-9a5b-72351e3f46b7','3f6c11e4-6545-4ccc-a749-d2afb83108f3','2881243b-202a-4153-a3d6-68aa5508e055',
  'f0237fca-554b-4262-9347-51c03548412b','36433a69-1f09-42cd-a32a-bf1d92b55c48','b6422405-5a76-4f41-b49d-fb2e104cb283','6c74c831-889f-4dea-bc92-d084cab1298b',
  '92c3b7d2-45cb-4850-a6f2-d3ec26fffb39') and t.mirror_src is not null;

delete from public.invoice_items t using public.data_fixes f
where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'invoice_items' and f.row_id = t.id::text and t.mirror_src is not null;
delete from public.invoice_expenses t using public.data_fixes f
where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'invoice_expenses' and f.row_id = t.id::text and t.mirror_src is not null;

-- 3) guarda: 6 linhas + 13 + 13 na trilha, nenhuma linha viva do banco apontando para cópia apagada
do $$
declare n_b int; n_i int; n_e int; n_ref int;
begin
  select count(*) filter (where table_name='bank_transactions'), count(*) filter (where table_name='invoice_items'), count(*) filter (where table_name='invoice_expenses')
    into n_b, n_i, n_e from public.data_fixes where check_key = 'extingue-espelho-0912-e5';
  select count(*) into n_ref from public.bank_transactions b, public.data_fixes f
   where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'invoice_expenses' and b.match_status = 'MATCHED'
     and (b.matched_id::text = f.row_id or coalesce(b.matched_members::text, '') like '%' || f.row_id || '%');
  if n_b <> 6 or n_i <> 13 or n_e <> 13 or n_ref <> 0 then
    raise exception 'etapa 5 abortada: banco % (6), itens % (13), despesas % (13), linhas ainda apontando %', n_b, n_i, n_e, n_ref;
  end if;
end $$;
commit;
