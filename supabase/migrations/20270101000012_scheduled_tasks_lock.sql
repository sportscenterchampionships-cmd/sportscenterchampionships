begin;

create table public.scheduled_tasks_lock (
  id boolean primary key default true check (id),
  lease_until timestamptz not null default '-infinity'
);
insert into public.scheduled_tasks_lock(id, lease_until) values (true, '-infinity') on conflict (id) do nothing;
alter table public.scheduled_tasks_lock enable row level security;
revoke all on public.scheduled_tasks_lock from public, anon, authenticated;
grant select, insert, update on public.scheduled_tasks_lock to service_role;

create or replace function public.claim_scheduled_tasks()
returns boolean language plpgsql security definer set search_path=''
as $$
declare affected integer;
begin
  if auth.role() <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  update public.scheduled_tasks_lock set lease_until=now()+interval '3 minutes'
  where id=true and lease_until < now();
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;

create or replace function public.release_scheduled_tasks()
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.role() <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  update public.scheduled_tasks_lock set lease_until='-infinity' where id=true;
end;
$$;

revoke all on function public.claim_scheduled_tasks(), public.release_scheduled_tasks() from public, anon, authenticated;
grant execute on function public.claim_scheduled_tasks(), public.release_scheduled_tasks() to service_role;

commit;
