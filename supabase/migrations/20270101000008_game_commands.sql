begin;

create or replace function public.game_sets_valid(p_sets jsonb)
returns boolean language plpgsql immutable set search_path=''
as $$
declare n integer; i integer:=0; home_wins integer:=0; away_wins integer:=0; s jsonb; h integer; a integer; high_score integer; low_score integer;
begin
  if p_sets is null or jsonb_typeof(p_sets)<>'array' then return false; end if;
  n:=jsonb_array_length(p_sets);
  if n not between 2 and 3 then return false; end if;
  for s in select value from jsonb_array_elements(p_sets) loop
    i:=i+1;
    begin h:=(s->>'home')::integer; a:=(s->>'away')::integer; exception when others then return false; end;
    if h<0 or a<0 or home_wins=2 or away_wins=2 then return false; end if;
    high_score:=greatest(h,a); low_score:=least(h,a);
    if not ((high_score=6 and low_score<=4) or (high_score=7 and low_score in(5,6))
      or (i=3 and high_score>=10 and high_score-low_score>=2 and (high_score=10 or high_score-low_score=2))) then return false; end if;
    if h>a then home_wins:=home_wins+1; else away_wins:=away_wins+1; end if;
  end loop;
  return greatest(home_wins,away_wins)=2;
end;
$$;

create or replace function public.create_games(p_games jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare first_game jsonb; comp_id uuid; comp public.competitions%rowtype; output_rows jsonb;
begin
  if auth.uid() is null or p_games is null or jsonb_typeof(p_games)<>'array' or jsonb_array_length(p_games)=0 then
    raise exception 'authenticated user and non-empty game list required' using errcode='22023';
  end if;
  first_game:=p_games->0;
  comp_id:=(first_game->>'competition_id')::uuid;
  select * into comp from public.competitions where id=comp_id for update;
  if not found or (comp.organizer_id is distinct from auth.uid() and auth.role()<>'service_role') then raise exception 'only the organizer can create fixtures' using errcode='42501'; end if;
  if exists(select 1 from jsonb_array_elements(p_games) g where (g->>'competition_id')::uuid<>comp_id) then
    raise exception 'all games must belong to one competition' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_games) g
    where not exists(select 1 from public.competition_entries e where e.competition_id=comp_id and e.team_id=(g->>'home_team_id')::uuid and e.status='accepted')
       or not exists(select 1 from public.competition_entries e where e.competition_id=comp_id and e.team_id=(g->>'away_team_id')::uuid and e.status='accepted')) then
    raise exception 'fixtures must use accepted teams' using errcode='23514';
  end if;
  with inserted as (
  insert into public.games(competition_id,round,slot,leg,week_start,original_week_start,postponements,postponed_by_team_id,home_team_id,away_team_id,status,booking,result,no_show,flags)
  select (g->>'competition_id')::uuid,(g->>'round')::integer,coalesce((g->>'slot')::integer,0),coalesce((g->>'leg')::integer,1),
    (g->>'week_start')::date,coalesce(nullif(g->>'original_week_start','')::date,(g->>'week_start')::date),coalesce(g->'postponements','[]'::jsonb),
    nullif(g->>'postponed_by_team_id','')::uuid,(g->>'home_team_id')::uuid,(g->>'away_team_id')::uuid,coalesce(g->>'status','scheduled'),
    nullif(g->'booking','null'::jsonb),nullif(g->'result','null'::jsonb),nullif(g->'no_show','null'::jsonb),coalesce(g->'flags','{}'::jsonb)
  from jsonb_array_elements(p_games) g returning *)
  select coalesce(jsonb_agg(to_jsonb(i) order by i.round,i.slot,i.leg),'[]'::jsonb) into output_rows from inserted i;
  return output_rows;
end;
$$;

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
        and jsonb_array_length(coalesce(p_game->'postponements','[]'::jsonb))=jsonb_array_length(old.postponements)+1
        and booking_json is null,false);
    elsif p_game->'booking' is distinct from old.booking or p_game->'result' is distinct from old.result or p_game->'no_show' is distinct from old.no_show then
      allowed:=service_call or organizer;
    else allowed:=service_call; end if;
  elsif next_status='booking_proposed' and old.status='scheduled' then
    allowed:=coalesce(home_member and booking_json->>'proposed_by_team_id'=old.home_team_id::text,false);
  elsif next_status='booked' and old.status='scheduled' then
    allowed:=coalesce(organizer and booking_json->>'accepted_by'='organizer',false);
  elsif next_status='booked' and old.status='booking_proposed' then
    allowed:=coalesce((away_member and booking_json->>'accepted_by'='rival') or (organizer and booking_json->>'accepted_by'='organizer')
      or (service_call and booking_json->>'accepted_by'='auto'),false);
  elsif next_status='scheduled' and old.status='booking_proposed' then
    if (p_game->>'week_start')::date>old.week_start then
      allowed:=coalesce((home_member or away_member or organizer or service_call)
        and (p_game->>'week_start')::date<=old.original_week_start+30
        and jsonb_array_length(coalesce(p_game->'postponements','[]'::jsonb))=jsonb_array_length(old.postponements)+1
        and booking_json is null,false);
    else
      allowed:=coalesce((away_member or organizer) and booking_json is null and no_show_json is null,false);
    end if;
  elsif next_status='scheduled' and old.status='no_show_reported' then
    allowed:=organizer and no_show_json is null;
  elsif next_status='scheduled' and old.status in('scheduled','booked') then
    allowed:=coalesce((home_member or away_member or organizer or service_call)
      and (p_game->>'week_start')::date>old.week_start
      and (p_game->>'week_start')::date<=old.original_week_start+30
      and (p_game->>'week_start')::date= date_trunc('week',(p_game->>'week_start')::date::timestamp)::date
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
    allowed:=organizer or service_call;
  elsif next_status in('finished','walkover') and old.status in('scheduled','booking_proposed','booked','result_reported','disputed','no_show_reported') then
    allowed:=organizer;
  elsif next_status='rest' then allowed:=organizer or service_call;
  end if;
  if not coalesce(allowed,false) then raise exception 'invalid game transition or insufficient permission' using errcode='42501'; end if;

  update public.games set week_start=(p_game->>'week_start')::date, postponements=coalesce(p_game->'postponements','[]'::jsonb),
    postponed_by_team_id=nullif(p_game->>'postponed_by_team_id','')::uuid,status=next_status,booking=booking_json,result=result_json,
    no_show=no_show_json,flags=coalesce(p_game->'flags','{}'::jsonb)
  where id=gid;
  return gid;
end;
$$;

revoke all on function public.game_sets_valid(jsonb),public.create_games(jsonb),public.update_game(jsonb) from public,anon;
grant execute on function public.create_games(jsonb),public.update_game(jsonb) to authenticated,service_role;

commit;
