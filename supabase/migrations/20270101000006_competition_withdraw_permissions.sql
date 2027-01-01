begin;

create or replace function public.withdraw_competition_entry(p_competition_id uuid,p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare comp_organizer uuid;
begin
  select organizer_id into comp_organizer from public.competitions where id=p_competition_id for update;
  if not found then raise exception 'competition not found' using errcode='P0002'; end if;
  if auth.uid() is distinct from comp_organizer and not public.user_is_team_captain(p_team_id) then
    raise exception 'captain or competition organizer required' using errcode='42501';
  end if;
  update public.competition_entries set status='withdrawn'
    where competition_id=p_competition_id and team_id=p_team_id and status in('pending','accepted');
  if not found then raise exception 'team has no live entry' using errcode='P0002'; end if;
end;
$$;

revoke all on function public.withdraw_competition_entry(uuid,uuid) from public,anon;
grant execute on function public.withdraw_competition_entry(uuid,uuid) to authenticated;

commit;
