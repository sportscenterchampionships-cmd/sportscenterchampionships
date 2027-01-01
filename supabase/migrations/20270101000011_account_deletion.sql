begin;

create or replace function public.prepare_account_deletion()
returns void language plpgsql security definer set search_path=''
as $$
declare caller uuid:=auth.uid(); affected_team_ids uuid[];
begin
  if caller is null then raise exception 'authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.profiles where id=caller and auth_user_id=caller and deleted_at is null) then
    raise exception 'active account profile required' using errcode='42501';
  end if;
  if exists(
    select 1 from public.teams t join public.team_members m on m.team_id=t.id and m.status='active' and m.player_id<>caller
      join public.profiles p on p.id=m.player_id and p.auth_user_id is not null and not p.is_guest
    where t.captain_id=caller and t.active
  ) then raise exception 'transfer team captaincy before deleting the account' using errcode='23514'; end if;

  select coalesce(array_agg(distinct team_id),'{}'::uuid[]) into affected_team_ids
    from public.team_members where player_id=caller and status in('active','pending');

  update public.competition_entries set status='withdrawn'
    where team_id=any(affected_team_ids) and status in('pending','accepted');

  update public.games g set status='rest',booking=null,result=null,no_show=null,
    flags=case when c.type='tournament' then g.flags||jsonb_build_object('advances_team_id',case when g.home_team_id=any(affected_team_ids) then g.away_team_id else g.home_team_id end) else g.flags end
  from public.competitions c
  where c.id=g.competition_id and g.status in('scheduled','booking_proposed','booked','result_reported','disputed','no_show_reported')
    and (g.home_team_id=any(affected_team_ids) or g.away_team_id=any(affected_team_ids));

  update public.teams set active=false where captain_id=caller and active;
  update public.team_members set status='left' where player_id=caller and status in('active','pending');
  update public.team_members set status='left' where team_id in(select id from public.teams where captain_id=caller and not active) and status in('active','pending');

  delete from public.push_devices where profile_id=caller;
  delete from public.notifications where user_id=caller;
  delete from public.profile_sports where profile_id=caller;
  update public.profile_details set email='',phone=null,city=null,position=null,birthdate=null,gender=null,push_enabled=false,zone=null
    where profile_id=caller;
  update public.profiles set name='Usuario eliminado',avatar_url=null,deleted_at=now() where id=caller;
end;
$$;

revoke all on function public.prepare_account_deletion() from public,anon;
grant execute on function public.prepare_account_deletion() to authenticated;

commit;
