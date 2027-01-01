begin;

-- Keep caller authorization inside Postgres even when commands are called through Edge Functions.
create or replace function public.user_is_team_captain(p_team_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.teams t join public.team_members m
    on m.team_id=t.id and m.player_id=auth.uid() and m.status='active'
    where t.id=p_team_id and t.captain_id=auth.uid());
$$;

create or replace function public.get_profile(p_profile_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.user_can_view_profile(p_profile_id) then return null; end if;
  select jsonb_build_object(
    'id',p.id,'name',p.name,'avatar_url',p.avatar_url,'is_guest',p.is_guest,
    'managed_by',p.managed_by,'created_at',p.created_at,
    'email',case when p.auth_user_id=auth.uid() then coalesce(d.email,'') else '' end,
    'phone',d.phone,
    'language',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then coalesce(d.language,'es') else 'es' end,
    'zone',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then d.zone else null end,
    'city',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then d.city else null end,
    'position',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then d.position else null end,
    'birthdate',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then d.birthdate else null end,
    'gender',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then d.gender else null end,
    'push_enabled',case when p.auth_user_id=auth.uid() then coalesce(d.push_enabled,false) else false end,
    'sports',case when p.auth_user_id=auth.uid() or p.managed_by=auth.uid() then
      coalesce((select jsonb_agg(jsonb_build_object('sport',s.sport,'level',s.level) order by s.sport)
        from public.profile_sports s where s.profile_id=p.id),'[]'::jsonb)
      else '[]'::jsonb end
  ) into result
  from public.profiles p left join public.profile_details d on d.profile_id=p.id
  where p.id=p_profile_id;
  return result;
end;
$$;

create or replace function public.get_profiles(p_profile_ids uuid[])
returns table(profile jsonb) language sql stable security definer set search_path=''
as $$
  select public.get_profile(target.id)
  from (select distinct unnest(coalesce(p_profile_ids,'{}'::uuid[])) as id) target
  where public.user_can_view_profile(target.id);
$$;

create or replace function public.save_profile(p_profile jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  caller uuid := auth.uid();
  target uuid;
  guest boolean;
  sports_value jsonb;
begin
  if caller is null then raise exception 'authentication required' using errcode='28000'; end if;
  target := nullif(p_profile->>'id','')::uuid;
  guest := coalesce((p_profile->>'is_guest')::boolean,false);
  if target is null or length(trim(coalesce(p_profile->>'name',''))) < 2 then
    raise exception 'profile name and id are required' using errcode='22023';
  end if;

  if guest then
    if nullif(p_profile->>'managed_by','')::uuid <> caller or not exists(
      select 1 from public.team_members m join public.teams t on t.id=m.team_id
      where m.player_id=caller and m.status='active' and t.captain_id=caller
    ) then raise exception 'only a team captain can manage guest profiles' using errcode='42501'; end if;
    insert into public.profiles(id,auth_user_id,name,avatar_url,is_guest,managed_by)
      values(target,null,trim(p_profile->>'name'),nullif(p_profile->>'avatar_url',''),true,caller)
      on conflict(id) do update set name=excluded.name,avatar_url=excluded.avatar_url
        where public.profiles.is_guest and public.profiles.managed_by=caller;
    if not found then raise exception 'guest profile is not managed by caller' using errcode='42501'; end if;
  else
    if target <> caller then raise exception 'cannot edit another profile' using errcode='42501'; end if;
    insert into public.profiles(id,auth_user_id,name,avatar_url,is_guest,managed_by)
      values(caller,caller,trim(p_profile->>'name'),nullif(p_profile->>'avatar_url',''),false,null)
      on conflict(id) do update set name=excluded.name,avatar_url=excluded.avatar_url
        where public.profiles.auth_user_id=caller and not public.profiles.is_guest;
    if not found then raise exception 'profile does not belong to caller' using errcode='42501'; end if;
  end if;

  insert into public.profile_details(profile_id,email,phone,language,zone,city,position,birthdate,gender,push_enabled)
  values(target,
    case when guest then '' else coalesce((select u.email from auth.users u where u.id=caller),'') end,
    nullif(trim(coalesce(p_profile->>'phone','')),''),coalesce(nullif(p_profile->>'language',''),'es'),
    nullif(p_profile->>'zone',''),nullif(trim(coalesce(p_profile->>'city','')),''),
    nullif(p_profile->>'position',''),nullif(p_profile->>'birthdate','')::date,nullif(p_profile->>'gender',''),
    case when guest then false else coalesce((p_profile->>'push_enabled')::boolean,false) end)
  on conflict(profile_id) do update set
    email=excluded.email,phone=excluded.phone,language=excluded.language,zone=excluded.zone,
    city=excluded.city,position=excluded.position,birthdate=excluded.birthdate,gender=excluded.gender,
    push_enabled=excluded.push_enabled;

  delete from public.profile_sports where profile_id=target;
  sports_value := coalesce(p_profile->'sports','[]'::jsonb);
  if jsonb_typeof(sports_value)<>'array' then raise exception 'sports must be an array' using errcode='22023'; end if;
  insert into public.profile_sports(profile_id,sport,level)
  select target,item->>'sport',nullif(item->>'level','')::numeric
  from jsonb_array_elements(sports_value) item;
  return public.get_profile(target);
end;
$$;

create or replace function public.create_team(p_team jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  caller uuid := auth.uid();
  team_id uuid := gen_random_uuid();
  center public.sport_centers%rowtype;
  availability jsonb;
  day jsonb;
  enabled_days integer;
  short_days integer;
begin
  if caller is null then raise exception 'authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.profiles p where p.id=caller and p.auth_user_id=caller and p.deleted_at is null) then
    raise exception 'complete your profile before creating a team' using errcode='42501';
  end if;
  select * into center from public.sport_centers where id=nullif(p_team->>'center_id','')::uuid;
  if not found then raise exception 'sport center not found' using errcode='22023'; end if;
  availability:=coalesce(p_team->'availability','[]'::jsonb);
  if jsonb_typeof(availability)<>'array' or jsonb_array_length(availability)<>7 then
    raise exception 'availability must contain all seven days' using errcode='22023';
  end if;
  select count(*) filter(where coalesce((d->>'enabled')::boolean,false)),
         count(*) filter(where coalesce((d->>'enabled')::boolean,false)
           and coalesce(extract(epoch from (nullif(d->'morning'->>'end','')::time-nullif(d->'morning'->>'start','')::time)),0)
             + coalesce(extract(epoch from (nullif(d->'afternoon'->>'end','')::time-nullif(d->'afternoon'->>'start','')::time)),0) < 7200)
    into enabled_days,short_days from jsonb_array_elements(availability) d;
  if enabled_days<3 or short_days>0 then raise exception 'team availability is insufficient' using errcode='22023'; end if;

  insert into public.teams(id,name,sport,gender,level,zone,center_id,image,captain_id,active)
  values(team_id,trim(p_team->>'name'),p_team->>'sport',p_team->>'gender',(p_team->>'level')::numeric,
    center.zone,center.id,nullif(p_team->>'image',''),caller,true);
  insert into public.team_secrets(team_id,invite_code) values(team_id,p_team->>'invite_code');
  for day in select value from jsonb_array_elements(availability) loop
    insert into public.team_availability(team_id,day_key,enabled,morning_start,morning_end,afternoon_start,afternoon_end)
    values(team_id,day->>'key',coalesce((day->>'enabled')::boolean,false),
      nullif(day->'morning'->>'start','')::time,nullif(day->'morning'->>'end','')::time,
      nullif(day->'afternoon'->>'start','')::time,nullif(day->'afternoon'->>'end','')::time);
  end loop;
  insert into public.team_members(team_id,player_id,role,status) values(team_id,caller,'captain','active');
  return team_id;
end;
$$;

create or replace function public.update_team(p_team_id uuid,p_patch jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  current_team public.teams%rowtype;
  center public.sport_centers%rowtype;
  next_center_id uuid;
  next_captain_id uuid;
  availability jsonb;
  day jsonb;
  enabled_days integer;
  short_days integer;
begin
  if auth.uid() is null or not public.user_is_team_captain(p_team_id) then
    raise exception 'only the active captain can edit this team' using errcode='42501';
  end if;
  select * into current_team from public.teams where id=p_team_id for update;
  next_center_id:=coalesce(nullif(p_patch->>'center_id','')::uuid,current_team.center_id);
  select * into center from public.sport_centers where id=next_center_id;
  if not found then raise exception 'sport center not found' using errcode='22023'; end if;
  if exists(select 1 from public.competition_entries e join public.competitions c on c.id=e.competition_id
      where e.team_id=p_team_id and e.status in('accepted','pending') and c.status in('enrolling','running')
        and ((p_patch ? 'sport' and p_patch->>'sport'<>current_team.sport)
          or (p_patch ? 'gender' and p_patch->>'gender'<>current_team.gender)
          or (p_patch ? 'level' and (p_patch->>'level')::numeric<>current_team.level)
          or center.zone is distinct from current_team.zone)) then
    raise exception 'cannot change team eligibility while enrolled in an active competition' using errcode='23514';
  end if;
  next_captain_id:=coalesce(nullif(p_patch->>'captain_id','')::uuid,current_team.captain_id);
  if next_captain_id<>current_team.captain_id and not exists(
    select 1 from public.team_members m join public.profiles p on p.id=m.player_id
    where m.team_id=p_team_id and m.player_id=next_captain_id and m.status='active' and not p.is_guest and p.auth_user_id is not null
  ) then raise exception 'new captain must be an active account member' using errcode='22023'; end if;

  update public.teams set
    name=coalesce(nullif(trim(p_patch->>'name'),''),name),
    sport=coalesce(p_patch->>'sport',sport),gender=coalesce(p_patch->>'gender',gender),
    level=coalesce(nullif(p_patch->>'level','')::numeric,level),zone=center.zone,center_id=center.id,
    image=case when p_patch ? 'image' then nullif(p_patch->>'image','') else image end,
    active=coalesce((p_patch->>'active')::boolean,active),captain_id=next_captain_id
  where id=p_team_id;

  if p_patch ? 'invite_code' then
    insert into public.team_secrets(team_id,invite_code) values(p_team_id,p_patch->>'invite_code')
    on conflict(team_id) do update set invite_code=excluded.invite_code;
  end if;
  if p_patch ? 'availability' then
    availability:=p_patch->'availability';
    if jsonb_typeof(availability)<>'array' or jsonb_array_length(availability)<>7 then raise exception 'availability must contain all seven days' using errcode='22023'; end if;
    select count(*) filter(where coalesce((d->>'enabled')::boolean,false)),
      count(*) filter(where coalesce((d->>'enabled')::boolean,false)
       and coalesce(extract(epoch from (nullif(d->'morning'->>'end','')::time-nullif(d->'morning'->>'start','')::time)),0)
        + coalesce(extract(epoch from (nullif(d->'afternoon'->>'end','')::time-nullif(d->'afternoon'->>'start','')::time)),0)<7200)
      into enabled_days,short_days from jsonb_array_elements(availability) d;
    if enabled_days<3 or short_days>0 then raise exception 'team availability is insufficient' using errcode='22023'; end if;
    delete from public.team_availability where team_id=p_team_id;
    for day in select value from jsonb_array_elements(availability) loop
      insert into public.team_availability(team_id,day_key,enabled,morning_start,morning_end,afternoon_start,afternoon_end)
      values(p_team_id,day->>'key',coalesce((day->>'enabled')::boolean,false),
       nullif(day->'morning'->>'start','')::time,nullif(day->'morning'->>'end','')::time,
       nullif(day->'afternoon'->>'start','')::time,nullif(day->'afternoon'->>'end','')::time);
    end loop;
  end if;
  return p_team_id;
end;
$$;

create or replace function public.upsert_team_member(p_team_id uuid,p_player_id uuid,p_role text,p_status text,p_created_at timestamptz default now())
returns void language plpgsql security definer set search_path=''
as $$
declare existing_status text;
begin
  if p_role not in('captain','player') or p_status not in('pending','active','rejected','left') then raise exception 'invalid membership state' using errcode='22023'; end if;
  select status into existing_status from public.team_members where team_id=p_team_id and player_id=p_player_id for update;
  if public.user_is_team_captain(p_team_id) then
    if p_role='captain' and p_status='active' and exists(select 1 from public.profiles p where p.id=p_player_id and p.is_guest) then
      raise exception 'guest profiles cannot captain a team' using errcode='23514';
    end if;
    insert into public.team_members(team_id,player_id,role,status,created_at)
      values(p_team_id,p_player_id,p_role,p_status,coalesce(p_created_at,now()))
      on conflict(team_id,player_id) do update set role=excluded.role,status=excluded.status;
    return;
  end if;
  if p_player_id=auth.uid() and p_role='player' and p_status='pending' then
    if not exists(select 1 from public.teams t where t.id=p_team_id and t.active) then raise exception 'team is inactive' using errcode='23514'; end if;
    if existing_status in('active','pending') then raise exception 'already a member or pending' using errcode='23505'; end if;
    insert into public.team_members(team_id,player_id,role,status,created_at)
      values(p_team_id,p_player_id,'player','pending',coalesce(p_created_at,now()))
      on conflict(team_id,player_id) do update set role='player',status='pending';
    return;
  end if;
  raise exception 'not allowed to change this membership' using errcode='42501';
end;
$$;

create or replace function public.join_team_by_invite(p_code text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare found_team uuid; existing_status text;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='28000'; end if;
  select s.team_id into found_team from public.team_secrets s join public.teams t on t.id=s.team_id
    where s.invite_code=trim(p_code) and t.active;
  if found_team is null then raise exception 'invalid or expired invite code' using errcode='P0002'; end if;
  select status into existing_status from public.team_members where team_id=found_team and player_id=auth.uid() for update;
  if existing_status='active' then return found_team; end if;
  insert into public.team_members(team_id,player_id,role,status)
    values(found_team,auth.uid(),'player','active')
    on conflict(team_id,player_id) do update set role='player',status='active';
  return found_team;
end;
$$;

revoke all on function public.get_profile(uuid),public.get_profiles(uuid[]),public.save_profile(jsonb),public.create_team(jsonb),public.update_team(uuid,jsonb),public.upsert_team_member(uuid,uuid,text,text,timestamptz),public.join_team_by_invite(text) from public,anon;
grant execute on function public.get_profile(uuid),public.get_profiles(uuid[]),public.save_profile(jsonb),public.create_team(jsonb),public.update_team(uuid,jsonb),public.upsert_team_member(uuid,uuid,text,text,timestamptz),public.join_team_by_invite(text) to authenticated;

commit;
