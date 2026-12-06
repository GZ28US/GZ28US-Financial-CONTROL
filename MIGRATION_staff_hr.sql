-- FICHA DE CONTRATAÇÃO US (Márcio 06/12/2026, via Processos & Legais 2: «vamos contratar funcionários americanos pro shop do US…
-- uma das primeiras opções deverá ser nacionalidade/cidadania… estrangeiro, tem que pedir o passaporte, data de expiração, visto…»).
--
-- O que JÁ existe no staff continua lá (lei: 1 informação = 1 campo): nome, e-mail, telefone, nascimento, endereço, cidade,
-- estado, ZIP, passaporte e validade do passaporte. staff_hr guarda o resto (I-9, W-4/W-9, documentos, validades).
-- staff_hr_secret guarda SSN, ITIN e conta bancária: RLS ligada e NENHUMA policy — só o servidor (service role) lê e grava.
-- O formulário público nunca lê esses valores de volta; a ficha do staff mostra mascarado e só um login humano revela (com log).

create table if not exists public.staff_hr (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  employment_type text not null default 'W2' check (employment_type in ('W2','1099')),   -- decide o Márcio, não o candidato
  work_auth text check (work_auth in ('US_CITIZEN','NONCITIZEN_NATIONAL','PERMANENT_RESIDENT','ALIEN_AUTHORIZED')),
  legal_first text, legal_middle text, legal_last text, other_last_names text, apt text,
  emergency_name text, emergency_relationship text, emergency_phone text,
  ssn_status text check (ssn_status in ('HAS','APPLIED')),
  w4_filing_status text check (w4_filing_status in ('SINGLE','MFJ','HOH')),
  w4_multiple_jobs boolean not null default false, w4_dependents numeric, w4_other_income numeric, w4_deductions numeric,
  w4_extra_withholding numeric, w4_exempt boolean not null default false,
  w9_tax_classification text, w9_business_name text,
  pay_method text check (pay_method in ('DIRECT_DEPOSIT','ZELLE')), bank_name text, bank_account_type text check (bank_account_type in ('CHECKING','SAVINGS')),
  zelle_contact text, shirt_size text,
  dl_number text, dl_state text, dl_expiry date,
  i9_doc_choice text check (i9_doc_choice in ('LIST_A','LIST_BC')), list_c_type text check (list_c_type in ('SS_CARD','BIRTH_CERT')),
  citizenship_country text, passport_country text, passport_issue_date date,
  a_number text, green_card_number text, green_card_expiry date,
  visa_type text, visa_type_other text, visa_number text, visa_issue_date date, visa_expiry date,
  i94_number text, i94_class text, i94_admit_until date, i94_ds boolean not null default false,
  ead_number text, ead_category text, ead_expiry date, petitioner text,
  docs jsonb not null default '{}'::jsonb,              -- {slot: caminho no bucket PRIVADO staff-docs}
  attest_name text, attested_at timestamptz, attest_ip text,
  status text not null default 'PENDING' check (status in ('PENDING','SUBMITTED','COMPLETE')),
  missing jsonb not null default '[]'::jsonb,           -- o que falta, calculado pelo servidor a cada gravação
  submitted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.staff_hr enable row level security;
drop policy if exists staff_hr_auth on public.staff_hr;
create policy staff_hr_auth on public.staff_hr for all to authenticated using (true) with check (true);
grant select on public.staff_hr to anon;
grant select, insert, update, delete on public.staff_hr to authenticated;
grant select, insert, update, delete on public.staff_hr to service_role;

create table if not exists public.staff_hr_secret (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  ssn text, itin text, bank_routing text, bank_account text,
  updated_at timestamptz not null default now()
);
alter table public.staff_hr_secret enable row level security;   -- sem policy nenhuma: anon e authenticated não leem nada
revoke all on public.staff_hr_secret from anon;
grant select, insert, update, delete on public.staff_hr_secret to authenticated;  -- exigência do roda-sql; a RLS sem policy barra
grant select, insert, update, delete on public.staff_hr_secret to service_role;

-- quem revelou o quê, quando (SSN / conta) — só o servidor grava
create table if not exists public.staff_hr_access_log (
  id bigint generated always as identity primary key,
  staff_id uuid not null, field text not null, by_email text not null, at timestamptz not null default now()
);
alter table public.staff_hr_access_log enable row level security;
drop policy if exists staff_hr_access_log_read on public.staff_hr_access_log;
create policy staff_hr_access_log_read on public.staff_hr_access_log for select to authenticated using (true);
grant select on public.staff_hr_access_log to anon;
grant select, insert, update, delete on public.staff_hr_access_log to authenticated;
grant select, insert, update, delete on public.staff_hr_access_log to service_role;
