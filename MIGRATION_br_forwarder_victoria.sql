-- BANCO BR. FREIGHT FORWARDER COMO DADO DA PEÇA (03/12/2026, Márcio pela Email ROUND: «Victoria Tech is one Freight Forwarder,
-- PowerTrade is another one. Both should have the stream step-by-step updates. Both show up in brazil in PEÇAS group.»)
-- invoice_expenses.forwarder = QUAL forwarder (POWERTRADE | VICTORIA_TECH). via_powertrade continua sendo «vai por forwarder»
-- (o nome ficou da época em que só havia a PowerTrade) e o gatilho mantém os dois de acordo, para os escritores antigos
-- (robô da PowerTrade, tela) seguirem certos: forwarder preenchido => via_powertrade = true; via sem forwarder => POWERTRADE;
-- via = false => forwarder vazio.
begin;
alter table public.invoice_expenses add column if not exists forwarder text;
alter table public.invoice_expenses drop constraint if exists invoice_expenses_forwarder_chk;
alter table public.invoice_expenses add constraint invoice_expenses_forwarder_chk check (forwarder is null or forwarder in ('POWERTRADE', 'VICTORIA_TECH'));

create or replace function public.trg_forwarder_sync() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.via_powertrade is distinct from old.via_powertrade and new.forwarder is not distinct from old.forwarder then
    -- só o via mudou (escritor antigo): ele manda
    new.forwarder := case when coalesce(new.via_powertrade, false) then coalesce(new.forwarder, 'POWERTRADE') else null end;
  elsif new.forwarder is not null then
    new.via_powertrade := true;
  elsif coalesce(new.via_powertrade, false) then
    if tg_op = 'UPDATE' and old.forwarder is not null and new.forwarder is null then new.via_powertrade := false;
    else new.forwarder := 'POWERTRADE'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_forwarder_sync on public.invoice_expenses;
create trigger trg_forwarder_sync before insert or update of via_powertrade, forwarder on public.invoice_expenses
  for each row execute function public.trg_forwarder_sync();

update public.invoice_expenses set forwarder = 'POWERTRADE' where via_powertrade and forwarder is null;

-- DADO: DarkHorse (BR.1007.1 / BR.1006.1), entregues na Victoria Tech em Doral pela UPS — hoje marcados DELIVERED AT GZ28BR por engano.
update public.invoice_expenses set forwarder = 'VICTORIA_TECH'
 where id in ('57d1b929-aebc-4d69-bf4f-b631e446d3b4', 'e93bb89e-d27d-450d-b3e8-c47558805c20', 'b038ca8e-7e5d-4bc1-8d86-0f8b2e60f167');
commit;
