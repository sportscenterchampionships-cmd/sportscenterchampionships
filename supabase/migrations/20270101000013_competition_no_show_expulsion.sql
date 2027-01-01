begin;

create or replace function public.expel_competition_entry(p_entry_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare
  entry public.competition_entries%rowtype;
  comp public.competitions%rowtype;
  actor uuid:=auth.uid();
  service_call boolean:=auth.role()='service_role';
  consecutive integer:=0;
  total integer:=0;
  strike boolean;
  game_row record;
begin
  select * into entry from public.competition_entries where id=p_entry_id for update;
  if not found or entry.status<>'accepted' then raise exception 'accepted entry not found' using errcode='P0002'; end if;
  select * into comp from public.competitions where id=entry.competition_id for update;
  if comp.type<>'league' then raise exception 'only league teams can be expelled for repeated no-shows' using errcode='23514'; end if;
  if not service_call and comp.organizer_id is distinct from actor
    and not public.user_is_active_team_member(entry.team_id) then
    raise exception 'competition organizer or team participant required' using errcode='42501';
  end if;
  for game_row in
    select status, result from public.games
    where competition_id=entry.competition_id and (home_team_id=entry.team_id or away_team_id=entry.team_id)
      and status in('finished','walkover')
    order by round, week_start, slot, leg
  loop
    strike:=game_row.status='walkover'
      and game_row.result->>'walkover_reason'='no_show'
      and game_row.result->>'winner_team_id'<>entry.team_id::text;
    if strike then total:=total+1; consecutive:=consecutive+1; else consecutive:=0; end if;
  end loop;
  if consecutive<2 and total<3 then raise exception 'team has not reached the no-show limit' using errcode='23514'; end if;
  update public.competition_entries set status='expelled' where id=entry.id;
  update public.games g set status='rest', booking=null,
    flags=case when comp.type='tournament' then g.flags||jsonb_build_object('advances_team_id',case when g.home_team_id=entry.team_id then g.away_team_id else g.home_team_id end) else g.flags end
  where g.competition_id=entry.competition_id and (g.home_team_id=entry.team_id or g.away_team_id=entry.team_id)
    and g.status in('scheduled','booking_proposed','booked');
end;
$$;

revoke all on function public.expel_competition_entry(uuid) from public, anon;
grant execute on function public.expel_competition_entry(uuid) to authenticated, service_role;

commit;
