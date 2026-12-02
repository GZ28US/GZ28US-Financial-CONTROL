-- SWINGER 1 (US.005) · a puxada escaneada em 02/12/2026 ficou sem data (a tela do Servitec não imprime): é de 02/12/2026 — gravada
-- 21:02 UTC = 18:02 em Brasília. Márcio, 02/12: «arrume tudo».
begin;
update dyno_pulls set pull_date = '2026-12-02' where id = '781b80f7-5d55-47f7-bc36-b59f84f9152f' and pull_date is null;
commit;
