-- I-94: VÁRIOS por season (28/11/2026, Immigration Process, por ordem do Márcio: «sempre peça pra app dev as alterações se o caso real life
-- não for suportado»). Caso real: a season US.009 do Márcio (aberta em 09/02/2026, sem sair dos EUA) tem DOIS I-94 — o de B1/B2 da entrada
-- (até 08/08/2026) e o O1A emitido pelo USCIS no CHANGE OF STATUS de 27/08/2026 (até 19/08/2029). Entrada → mudança de status → extensão:
-- cada um é uma linha; o VIGENTE é o de emissão mais recente. `issued_by` diz de onde veio; a data de emissão (issued_on) é a «Arrival/Issued
-- Date» do I-94 — só no ENTRY ela tem de bater com o date_entry da season (no change of status não bate, e não é erro).
-- 1 info = 1 campo: as colunas i94_* saem de seasons; tudo passa para cá.
create table if not exists season_i94s (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons(id) on delete cascade,
  issued_by text not null default 'ENTRY' check (issued_by in ('ENTRY','CHANGE_OF_STATUS','EXTENSION')),
  issued_on date,                         -- «Arrival/Issued Date» do I-94 (no ENTRY = a chegada)
  i94_number text,
  i94_class text,                         -- Class of Admission (B2, WT, O1A, F1…)
  admit_until date,                       -- nula com D/S
  duration_of_status boolean not null default false,
  checked_at timestamptz,                 -- quando NÓS conferimos em i94.cbp.dhs.gov
  pdf_path text,                          -- bucket PRIVADO staff-docs
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (duration_of_status and admit_until is not null))
);
create index if not exists season_i94s_season_idx on season_i94s (season_id, issued_on desc nulls last);
alter table season_i94s enable row level security;
drop policy if exists season_i94s_staff on season_i94s;
create policy season_i94s_staff on season_i94s for all to authenticated using (true) with check (true);
grant select on public.season_i94s to anon;
grant select, insert, update, delete on public.season_i94s to authenticated;
grant select, insert, update, delete on public.season_i94s to service_role;

-- o que já estava gravado em seasons vira a 1ª linha de cada season (ENTRY, emitido na chegada) — exceto o O1A do Márcio (change of status)
insert into season_i94s (season_id, issued_by, issued_on, i94_number, i94_class, admit_until, duration_of_status, checked_at, pdf_path)
select s.id,
       case when s.id = 'eb62abc3-a311-4009-989b-de8286dc2273' and s.i94_number = '934271654A4' then 'CHANGE_OF_STATUS' else 'ENTRY' end,
       case when s.id = 'eb62abc3-a311-4009-989b-de8286dc2273' and s.i94_number = '934271654A4' then date '2026-08-27' else s.date_entry end,
       s.i94_number, s.i94_class, s.i94_admit_until, coalesce(s.i94_duration_of_status, false), s.i94_checked_at, s.i94_pdf_path
  from seasons s
 where (s.i94_number is not null or s.i94_admit_until is not null or s.i94_pdf_path is not null or s.i94_duration_of_status)
   and not exists (select 1 from season_i94s x where x.season_id = s.id);

do $$ begin
  if (select count(*) from season_i94s) < (select count(*) from seasons where i94_number is not null or i94_admit_until is not null or i94_pdf_path is not null or i94_duration_of_status)
  then raise exception 'migração incompleta — nada removido'; end if;
end $$;
alter table seasons drop constraint if exists seasons_i94_ds_check;
alter table seasons drop column if exists i94_number, drop column if exists i94_class, drop column if exists i94_admit_until,
  drop column if exists i94_duration_of_status, drop column if exists i94_checked_at, drop column if exists i94_pdf_path;
