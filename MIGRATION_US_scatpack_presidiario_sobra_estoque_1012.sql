-- BANCO US · ESTOQUE do US: o que sobrou do Charger ScatPack 2020 «Presidiário» (part-out PO.002.1 do BR), vale US$ 3.000 e é do GZ28US
-- (Márcio 10/12/2026: «o que sobrou ficou no US e vale isso, é asset do US» · «sim, lance as duas»). O BR comprou o carro com o dinheiro do
-- Celsinho; as peças que interessavam foram para o Brasil (coletor, interior, freios, rodas) e o berço traseiro/cardã ficaram com o intermediário.
-- O US fica com a sobra pagando-a ao BR: PAID BY GZ28LEGACY → crédito do BR de 3.000, que anula a compra. Volta: ROLLBACK_US_scatpack_presidiario_sobra_estoque_1012.sql.
begin;
insert into public.inventory (id, description, category, quantity, unit_price, purchase_date, payment_date, supplier, source_type, source, payment_method,
  paid_from, paid_to, nature, notes)
select '5ca7a2c0-2020-4d0b-9a1c-1012b0b0b0b0', 'Charger ScatPack 2020 «Presidiário» — sobra da part-out (carroceria e o que ficou)', 'STOCK', 1, 3000,
       '2026-04-26', '2026-04-26', 'GZ28BR (part-out PO.002.1)', 'PURCHASED', 'GZ28LEGACY', 'TRANSFER', 'GZ28LEGACY', 'GZ28US', 'PART',
       'Sobra do Charger ScatPack 2020 comprado pelo BR por US$ 3.000 (dinheiro do Celsinho), 24–26/04/2026; sem chave e sem título. Peças foram para o Brasil (PO.002.1); a sobra ficou no galpão do GZ28US e é ativo do US, avaliada em US$ 3.000, devida ao BR. Márcio 10/12/2026.'
where not exists (select 1 from public.inventory where id = '5ca7a2c0-2020-4d0b-9a1c-1012b0b0b0b0');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('scatpack-presidiario-1012', 'inventory', '5ca7a2c0-2020-4d0b-9a1c-1012b0b0b0b0', '*ROW_CREATED*', null, '3000 USD',
        'Estoque US: sobra do ScatPack Presidiário, devida ao BR (Márcio 10/12/2026)');
commit;
