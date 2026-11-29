-- I-94 POR SEASON (Márcio 28/11/2026, sessão Immigration Process): cada entrada nos EUA gera um I-94 novo — número e data-limite próprios —
-- e a season É a viagem. «Admit Until» é prazo duro (1 dia de overstay queima o visto). NÃO duplica: a data de chegada do I-94 é o
-- date_entry da season (a tela avisa se divergir); passaporte e cidadania são do staff.
alter table seasons add column if not exists i94_number text;
alter table seasons add column if not exists i94_class text;                 -- Class of Admission (B2, WT, O1, F1…) — não é a classe do visto
alter table seasons add column if not exists i94_admit_until date;           -- nula com D/S
alter table seasons add column if not exists i94_duration_of_status boolean not null default false;
alter table seasons add column if not exists i94_checked_at timestamptz;     -- quando NÓS conferimos em i94.cbp.dhs.gov
alter table seasons add column if not exists i94_pdf_url text;               -- printout do I-94 (bucket expense-receipts, pasta staff/i94/)
alter table seasons drop constraint if exists seasons_i94_ds_check;
alter table seasons add constraint seasons_i94_ds_check check (not (i94_duration_of_status and i94_admit_until is not null));
