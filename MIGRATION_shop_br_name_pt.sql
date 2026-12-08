-- SHOP BR: nome da peca em PORTUGUES para a loja gz28br.com (a loja do Brasil e toda em portugues; o Parts DB e em ingles).
-- Coluna nova, nula: enquanto estiver vazia a loja mostra o alias/item de sempre.
alter table parts_database add column if not exists shop_name_pt text;
