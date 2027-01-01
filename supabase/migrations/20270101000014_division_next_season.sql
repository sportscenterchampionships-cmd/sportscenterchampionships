begin;

create or replace function public.start_next_season(p_ladder_ids uuid[], p_start_date date, p_plan jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  old_comp public.competitions%rowtype;
  previous_id uuid:=null;
  new_id uuid;
  team_row jsonb;
  assignment jsonb;
  private_code text;
  new_name text;
  team_count integer;
  i integer:=0;
  output jsonb:='[]'::jsonb;
begin
  if actor is null or cardinality(p_ladder_ids)<2 or p_start_date<current_date
    or p_plan is null or jsonb_typeof(p_plan)<>'array' or jsonb_array_length(p_plan)<>cardinality(p_ladder_ids) then
    raise exception 'invalid next season request' using errcode='22023';
  end if;
  if cardinality(p_ladder_ids)<>(select count(distinct id) from unnest(p_ladder_ids) as u(id)) then
    raise exception 'duplicate division in ladder' using errcode='22023';
  end if;
  if (select count(distinct (a.value->>'competition_id')::uuid) from jsonb_array_elements(p_plan) as a(value))<>cardinality(p_ladder_ids)
    or exists(select 1 from jsonb_array_elements(p_plan) as a(value) where not ((a.value->>'competition_id')::uuid=any(p_ladder_ids))) then
    raise exception 'season plan does not match ladder' using errcode='22023';
  end if;
  if (select count(distinct t.value->>'team_id') from jsonb_array_elements(p_plan) as a(value) cross join lateral jsonb_array_elements(a.value->'teams') as t(value))
    <> (select count(*) from jsonb_array_elements(p_plan) as a(value) cross join lateral jsonb_array_elements(a.value->'teams') as t(value)) then
    raise exception 'a team cannot enter two divisions' using errcode='23514';
  end if;
  if (select count(*) from public.competition_entries where competition_id=any(p_ladder_ids) and status='accepted')
    <> (select count(*) from jsonb_array_elements(p_plan) as a(value) cross join lateral jsonb_array_elements(a.value->'teams') as t(value)) then
    raise exception 'season plan must include every accepted team exactly once' using errcode='23514';
  end if;

  for i in 1..cardinality(p_ladder_ids) loop
    select * into old_comp from public.competitions where id=p_ladder_ids[i] for update;
    if not found or old_comp.organizer_id<>actor or old_comp.type<>'league' or old_comp.status<>'finished'
      or coalesce((old_comp.flags->>'next_season_started')::boolean,false)
      or (i>1 and old_comp.upper_competition_id is distinct from previous_id)
      or (i=1 and old_comp.upper_competition_id=any(p_ladder_ids)) then
      raise exception 'all ladder divisions must be finished and organized by caller' using errcode='42501';
    end if;
    assignment:= (select a.value from jsonb_array_elements(p_plan) as a(value) where (a.value->>'competition_id')::uuid=old_comp.id);
    if assignment is null or jsonb_typeof(assignment->'teams')<>'array' then raise exception 'missing division teams' using errcode='22023'; end if;
    team_count:=jsonb_array_length(assignment->'teams');
    if team_count<old_comp.min_teams then raise exception 'new division is below its minimum team count' using errcode='23514'; end if;
    if exists(select 1 from jsonb_array_elements(assignment->'teams') as t(value)
      where t.value->>'kind' not in('promoted','relegated','stays')
        or not exists(select 1 from public.competition_entries e where e.competition_id=any(p_ladder_ids)
          and e.team_id=(t.value->>'team_id')::uuid and e.status='accepted')) then
      raise exception 'season plan contains an ineligible team' using errcode='23514';
    end if;

    new_id:=gen_random_uuid();
    new_name:=regexp_replace(old_comp.name,'\s*\(T\d+\)\s*$','')||' (T'||(old_comp.season+1)||')';
    insert into public.competitions(id,name,sport,type,gender,level,zone,access,requires_approval,level_tolerance,booking_mode,
      min_teams,max_teams,double_round,start_date,end_date,center_id,organizer_id,organizer_name,organizer_email,organizer_phone,
      description,rules,upper_competition_id,promote_count,relegate_count,season,blackout_ranges,allow_draws,points_win,points_draw,
      points_loss,banner_url,status,flags)
    values(new_id,new_name,old_comp.sport,'league',old_comp.gender,
      old_comp.level,old_comp.zone,old_comp.access,old_comp.requires_approval,old_comp.level_tolerance,old_comp.booking_mode,
      old_comp.min_teams,greatest(old_comp.max_teams,team_count),old_comp.double_round,p_start_date,null,old_comp.center_id,actor,
      old_comp.organizer_name,old_comp.organizer_email,old_comp.organizer_phone,old_comp.description,old_comp.rules,previous_id,
      old_comp.promote_count,old_comp.relegate_count,old_comp.season+1,old_comp.blackout_ranges,old_comp.allow_draws,
      old_comp.points_win,old_comp.points_draw,old_comp.points_loss,old_comp.banner_url,'enrolling','{}'::jsonb);
    if old_comp.access='private' then
      select access_code into private_code from public.competition_secrets where competition_id=old_comp.id;
      insert into public.competition_secrets(competition_id,access_code) values(new_id,private_code);
    end if;
    for team_row in select value from jsonb_array_elements(assignment->'teams') loop
      insert into public.competition_entries(competition_id,team_id,requested_by,status)
      values(new_id,(team_row->>'team_id')::uuid,actor,'accepted');
    end loop;
    update public.competitions set flags=flags||jsonb_build_object('next_season_started',true) where id=old_comp.id;
    output:=output||jsonb_build_array(jsonb_build_object('old_competition_id',old_comp.id,'id',new_id,'name',new_name));
    previous_id:=new_id;
  end loop;
  return output;
end;
$$;

revoke all on function public.start_next_season(uuid[],date,jsonb) from public,anon;
grant execute on function public.start_next_season(uuid[],date,jsonb) to authenticated;

commit;
