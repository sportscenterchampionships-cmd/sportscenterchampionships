begin;

create or replace function public.update_game(p_game jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  old public.games%rowtype; comp public.competitions%rowtype; gid uuid:=(p_game->>'id')::uuid;
  next_status text:=p_game->>'status'; actor uuid:=auth.uid(); service_call boolean:=auth.role()='service_role';
  home_member boolean; away_member boolean; organizer boolean; allowed boolean:=false;
  result_json jsonb:=nullif(p_game->'result','null'::jsonb); no_show_json jsonb:=nullif(p_game->'no_show','null'::jsonb);
  booking_json jsonb:=nullif(p_game->'booking','null'::jsonb);
begin
  select * into old from public.games where id=gid for update;
  if not found then raise exception 'game not found' using errcode='P0002'; end if;
  select * into comp from public.competitions where id=old.competition_id;
  home_member:=public.user_is_active_team_member(old.home_team_id);
  away_member:=public.user_is_active_team_member(old.away_team_id);
  organizer:=comp.organizer_id=actor;
  if not service_call and not organizer and not home_member and not away_member then raise exception 'game participant or organizer required' using errcode='42501'; end if;
  if (p_game->>'competition_id')::uuid is distinct from old.competition_id or (p_game->>'home_team_id')::uuid is distinct from old.home_team_id
     or (p_game->>'away_team_id')::uuid is distinct from old.away_team_id or (p_game->>'round')::integer is distinct from old.round
     or (p_game->>'slot')::integer is distinct from old.slot or (p_game->>'leg')::integer is distinct from old.leg
     or (p_game->>'original_week_start')::date is distinct from old.original_week_start then
    raise exception 'fixture identity is immutable' using errcode='23514';
  end if;
  if comp.status not in('running','finished') and not service_call then raise exception 'competition is not editable' using errcode='23514'; end if;

  if next_status=old.status then
    if p_game->'flags' is distinct from old.flags and not service_call then raise exception 'only server may update game flags' using errcode='42501'; end if;
    if (p_game->>'week_start')::date<>old.week_start or p_game->'postponements' is distinct from old.postponements then
      allowed:=coalesce((home_member or away_member or organizer or service_call) and next_status in('scheduled','booking_proposed','booked')
        and (p_game->>'week_start')::date>old.week_start and (p_game->>'week_start')::date<=old.original_week_start+30
        and (p_game->>'week_start')::date=date_trunc('week',(p_game->>'week_start')::date::timestamp)::date
        and jsonb_array_length(coalesce(p_game->'postponements','[]'::jsonb))=jsonb_array_length(old.postponements)+1
        and booking_json is null,false);
    elsif p_game->'booking' is distinct from old.booking or p_game->'result' is distinct from old.result or p_game->'no_show' is distinct from old.no_show then
      allowed:=service_call or organizer;
    else allowed:=service_call; end if;
  elsif next_status='booking_proposed' and old.status='scheduled' then
    allowed:=coalesce(home_member and booking_json->>'proposed_by_team_id'=old.home_team_id::text
      and length(trim(coalesce(booking_json->>'center_name','')))>=2
      and nullif(booking_json->>'starts_at','')::timestamp>now()
      and nullif(booking_json->>'starts_at','')::timestamp::date between old.week_start and old.week_start+13,false);
  elsif next_status='booked' and old.status='scheduled' then
    allowed:=coalesce(organizer and booking_json->>'accepted_by'='organizer',false);
  elsif next_status='booked' and old.status='booking_proposed' then
    allowed:=coalesce((away_member and booking_json->>'accepted_by'='rival') or (organizer and booking_json->>'accepted_by'='organizer')
      or (service_call and booking_json->>'accepted_by'='auto'),false);
  elsif next_status='scheduled' and old.status='booking_proposed' then
    if (p_game->>'week_start')::date>old.week_start then
      allowed:=coalesce((home_member or away_member or organizer or service_call)
        and (p_game->>'week_start')::date<=old.original_week_start+30
        and (p_game->>'week_start')::date=date_trunc('week',(p_game->>'week_start')::date::timestamp)::date
        and jsonb_array_length(coalesce(p_game->'postponements','[]'::jsonb))=jsonb_array_length(old.postponements)+1
        and booking_json is null,false);
    else allowed:=coalesce((away_member or organizer) and booking_json is null and no_show_json is null,false); end if;
  elsif next_status='scheduled' and old.status='no_show_reported' then
    allowed:=organizer and no_show_json is null;
  elsif next_status='scheduled' and old.status in('scheduled','booked') then
    allowed:=coalesce((home_member or away_member or organizer or service_call)
      and (p_game->>'week_start')::date>old.week_start
      and (p_game->>'week_start')::date<=old.original_week_start+30
      and (p_game->>'week_start')::date=date_trunc('week',(p_game->>'week_start')::date::timestamp)::date
      and jsonb_array_length(coalesce(p_game->'postponements','[]'::jsonb))=jsonb_array_length(old.postponements)+1
      and booking_json is null,false);
  elsif next_status='result_reported' and old.status in('scheduled','booking_proposed','booked') then
    allowed:=coalesce((home_member or away_member) and result_json->>'reported_by_team_id'=case when home_member then old.home_team_id::text else old.away_team_id::text end
      and public.game_sets_valid(result_json->'sets')
      and now()>=coalesce(nullif(old.booking->>'starts_at','')::timestamp,old.week_start::timestamp),false);
  elsif next_status='finished' and old.status='result_reported' then
    allowed:=coalesce(organizer or service_call or ((home_member or away_member) and result_json->>'confirmed_by'='rival'
      and result_json->>'reported_by_team_id'<>case when home_member then old.home_team_id::text else old.away_team_id::text end),false);
  elsif next_status='disputed' and old.status='result_reported' then
    allowed:=coalesce((home_member or away_member) and result_json->>'reported_by_team_id'<>case when home_member then old.home_team_id::text else old.away_team_id::text end,false);
  elsif next_status='no_show_reported' and old.status in('scheduled','booking_proposed','booked') then
    allowed:=coalesce((home_member or away_member) and no_show_json->>'reported_by_team_id'=case when home_member then old.home_team_id::text else old.away_team_id::text end
      and no_show_json->>'absent_team_id'<>no_show_json->>'reported_by_team_id'
      and case when old.status='booked' and old.booking is not null then now()>=nullif(old.booking->>'starts_at','')::timestamp+interval '15 minutes'
        else now()>=old.week_start::timestamp+interval '7 days' end,false);
  elsif next_status='walkover' and old.status='no_show_reported' then
    allowed:=coalesce((organizer or service_call) and coalesce((result_json->>'walkover')::boolean,false)
      and result_json->>'winner_team_id'=case when old.no_show->>'absent_team_id'=old.home_team_id::text then old.away_team_id::text else old.home_team_id::text end,false);
  elsif next_status in('finished','walkover') and old.status in('scheduled','booking_proposed','booked','result_reported','disputed','no_show_reported') then
    allowed:=organizer;
  elsif next_status='rest' then
    allowed:=organizer or service_call or ((home_member and not exists(select 1 from public.competition_entries e where e.competition_id=old.competition_id and e.team_id=old.home_team_id and e.status='accepted'))
      or (away_member and not exists(select 1 from public.competition_entries e where e.competition_id=old.competition_id and e.team_id=old.away_team_id and e.status='accepted')));
  end if;
  if not coalesce(allowed,false) then raise exception 'invalid game transition or insufficient permission' using errcode='42501'; end if;

  update public.games set week_start=(p_game->>'week_start')::date, postponements=coalesce(p_game->'postponements','[]'::jsonb),
    postponed_by_team_id=nullif(p_game->>'postponed_by_team_id','')::uuid,status=next_status,booking=booking_json,result=result_json,
    no_show=no_show_json,flags=coalesce(p_game->'flags','{}'::jsonb)
  where id=gid;
  return gid;
end;
$$;

revoke all on function public.update_game(jsonb) from public,anon;
grant execute on function public.update_game(jsonb) to authenticated,service_role;

commit;
