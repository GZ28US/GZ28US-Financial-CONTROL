-- desfaz o preenchimento: a coluna nasceu vazia em 06/12/2026.
update public.parts_database set fitment = '[]'::jsonb;
