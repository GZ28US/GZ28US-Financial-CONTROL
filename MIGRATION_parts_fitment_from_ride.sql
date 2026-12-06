-- FITMENT MÍNIMO AUTOMÁTICO (06/12/2026): peça sem fitment ([]) que entra numa linha de invoice (invoice_expenses.part_id)
-- herda o carro da ride daquela invoice. Vale para tela, robô, AutoBook — é o banco. Nunca sobrescreve fitment existente.
create or replace function public.parts_fitment_from_ride() returns trigger
language plpgsql security definer set search_path = public as $$
declare car jsonb;
begin
  if new.part_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.part_id is not distinct from old.part_id then return new; end if;
  select jsonb_build_object('manufacturer', coalesce(r.manufacturer,''), 'brand', coalesce(r.brand,''), 'model', r.model,
           'version', coalesce(r.version,''), 'years', case when r.year is not null then jsonb_build_array(r.year) else '[]'::jsonb end)
    into car
    from invoices i join rides r on r.id = i.ride_id
   where i.id = new.invoice_id and coalesce(r.model,'') <> '';
  if car is null then return new; end if;
  update parts_database set fitment = jsonb_build_array(car), updated_at = now()
   where id = new.part_id and fitment = '[]'::jsonb;
  return new;
end $$;
drop trigger if exists trg_parts_fitment_from_ride on public.invoice_expenses;
create trigger trg_parts_fitment_from_ride after insert or update of part_id on public.invoice_expenses
  for each row execute function public.parts_fitment_from_ride();
