begin;

create or replace function public.get_competition_by_code(p_code text)
returns jsonb language sql stable security definer set search_path=''
as $$
  select to_jsonb(c)
  from public.competitions c
  join public.competition_secrets s on s.competition_id=c.id
  where c.status='enrolling' and s.access_code=trim(coalesce(p_code,''))
  limit 1;
$$;

revoke all on function public.get_competition_by_code(text) from public,anon;
grant execute on function public.get_competition_by_code(text) to authenticated;

commit;
