-- I-94 em BUCKET PRIVADO (Márcio 28/11/2026, via Immigration Process: «peça o link assinado»). O I-94 traz nome, nascimento, passaporte e
-- classe de admissão: caminho obscuro num bucket público não é controle de acesso. Bucket `staff-docs` PRIVADO: a tela (login de staff) só
-- ENVIA; ninguém lê pela API pública — o PDF abre por link assinado de 2 minutos que a rota /api/staff-doc gera com a service key, só para
-- login humano de staff. A season guarda o CAMINHO (i94_pdf_path), nunca uma URL. i94_pdf_url sai depois que o único arquivo
-- (Christina, season 43603fe6) for movido (MIGRATION_staff_docs_private_2.sql).
insert into storage.buckets (id, name, public) values ('staff-docs', 'staff-docs', false) on conflict (id) do update set public = false;
drop policy if exists staff_docs_upload on storage.objects;
create policy staff_docs_upload on storage.objects for insert to authenticated with check (bucket_id = 'staff-docs');
alter table seasons add column if not exists i94_pdf_path text;   -- caminho dentro do bucket staff-docs (staff/i94/<season_id>/<arquivo>)
