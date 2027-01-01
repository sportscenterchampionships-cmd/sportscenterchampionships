begin;

create or replace function public.create_competition(p_competition jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare caller uuid:=auth.uid(); new_id uuid:=gen_random_uuid(); c public.sport_centers%rowtype;
begin
  if caller is null or not exists(select 1 from public.profiles p where p.id=caller and p.auth_user_id=caller and p.deleted_at is null) then
    raise exception 'authenticated profile required' using errcode='42501';
  end if;
  if length(trim(coalesce(p_competition->>'name','')))<3 then raise exception 'competition name is required' using errcode='22023'; end if;
  if nullif(p_competition->>'center_id','') is not null then
    select * into c from public.sport_centers where id=(p_competition->>'center_id')::uuid;
    if not found or c.zone<>p_competition->>'zone' then raise exception 'center does not match competition zone' using errcode='22023'; end if;
  end if;
  if nullif(p_competition->>'upper_competition_id','') is not null and not exists(
    select 1 from public.competitions u where u.id=(p_competition->>'upper_competition_id')::uuid
      and u.organizer_id=caller and u.type='league' and u.status<>'cancelled'
      and u.sport=p_competition->>'sport' and u.gender=p_competition->>'gender' and u.zone=p_competition->>'zone'
      and u.level >= (p_competition->>'level')::numeric
  ) then raise exception 'invalid upper division' using errcode='22023'; end if;
  insert into public.competitions(id,name,sport,type,gender,level,zone,access,requires_approval,level_tolerance,booking_mode,
    min_teams,max_teams,double_round,start_date,end_date,center_id,organizer_id,organizer_name,organizer_email,organizer_phone,
    description,rules,upper_competition_id,promote_count,relegate_count,season,blackout_ranges,allow_draws,points_win,points_draw,
    points_loss,banner_url,status,flags)
  values(new_id,trim(p_competition->>'name'),p_competition->>'sport',p_competition->>'type',p_competition->>'gender',
    (p_competition->>'level')::numeric,p_competition->>'zone',p_competition->>'access',coalesce((p_competition->>'requires_approval')::boolean,false),
    coalesce((p_competition->>'level_tolerance')::numeric,0),coalesce(p_competition->>'booking_mode','teams'),
    (p_competition->>'min_teams')::integer,(p_competition->>'max_teams')::integer,coalesce((p_competition->>'double_round')::boolean,false),
    (p_competition->>'start_date')::date,nullif(p_competition->>'end_date','')::date,nullif(p_competition->>'center_id','')::uuid,
    caller,trim(p_competition->>'organizer_name'),lower(trim(p_competition->>'organizer_email')),trim(p_competition->>'organizer_phone'),
    coalesce(p_competition->>'description',''),coalesce(p_competition->>'rules',''),nullif(p_competition->>'upper_competition_id','')::uuid,
    coalesce((p_competition->>'promote_count')::integer,0),coalesce((p_competition->>'relegate_count')::integer,0),
    coalesce((p_competition->>'season')::integer,1),coalesce(p_competition->'blackout_ranges','[]'::jsonb),
    coalesce((p_competition->>'allow_draws')::boolean,false),coalesce((p_competition->>'points_win')::integer,3),
    coalesce((p_competition->>'points_draw')::integer,0),coalesce((p_competition->>'points_loss')::integer,1),
    nullif(p_competition->>'banner_url',''),'enrolling',coalesce(p_competition->'flags','{}'::jsonb));
  if p_competition->>'access'='private' then
    insert into public.competition_secrets(competition_id,access_code) values(new_id,p_competition->>'access_code');
  end if;
  return new_id;
end;
$$;

create or replace function public.update_competition(p_competition_id uuid,p_patch jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare current_comp public.competitions%rowtype;
begin
  select * into current_comp from public.competitions where id=p_competition_id for update;
  if not found or current_comp.organizer_id is distinct from auth.uid() then raise exception 'only the organizer can edit this competition' using errcode='42501'; end if;
  if current_comp.status in('finished','cancelled') then raise exception 'closed competition cannot be edited' using errcode='23514'; end if;
  update public.competitions set
    name=coalesce(nullif(trim(p_patch->>'name'),''),name), sport=coalesce(p_patch->>'sport',sport), type=coalesce(p_patch->>'type',type),
    gender=coalesce(p_patch->>'gender',gender), level=coalesce(nullif(p_patch->>'level','')::numeric,level), zone=coalesce(p_patch->>'zone',zone),
    access=coalesce(p_patch->>'access',access), requires_approval=coalesce((p_patch->>'requires_approval')::boolean,requires_approval),
    level_tolerance=coalesce(nullif(p_patch->>'level_tolerance','')::numeric,level_tolerance), booking_mode=coalesce(p_patch->>'booking_mode',booking_mode),
    min_teams=coalesce(nullif(p_patch->>'min_teams','')::integer,min_teams),max_teams=coalesce(nullif(p_patch->>'max_teams','')::integer,max_teams),
    double_round=coalesce((p_patch->>'double_round')::boolean,double_round),start_date=coalesce(nullif(p_patch->>'start_date','')::date,start_date),
    end_date=case when p_patch ? 'end_date' then nullif(p_patch->>'end_date','')::date else end_date end,
    center_id=case when p_patch ? 'center_id' then nullif(p_patch->>'center_id','')::uuid else center_id end,
    organizer_name=coalesce(p_patch->>'organizer_name',organizer_name),organizer_email=coalesce(p_patch->>'organizer_email',organizer_email),
    organizer_phone=coalesce(p_patch->>'organizer_phone',organizer_phone),description=coalesce(p_patch->>'description',description),
    rules=coalesce(p_patch->>'rules',rules),upper_competition_id=case when p_patch ? 'upper_competition_id' then nullif(p_patch->>'upper_competition_id','')::uuid else upper_competition_id end,
    promote_count=coalesce(nullif(p_patch->>'promote_count','')::integer,promote_count),relegate_count=coalesce(nullif(p_patch->>'relegate_count','')::integer,relegate_count),
    blackout_ranges=coalesce(p_patch->'blackout_ranges',blackout_ranges),allow_draws=coalesce((p_patch->>'allow_draws')::boolean,allow_draws),
    points_win=coalesce(nullif(p_patch->>'points_win','')::integer,points_win),points_draw=coalesce(nullif(p_patch->>'points_draw','')::integer,points_draw),
    points_loss=coalesce(nullif(p_patch->>'points_loss','')::integer,points_loss),banner_url=case when p_patch ? 'banner_url' then nullif(p_patch->>'banner_url','') else banner_url end
  where id=p_competition_id;
  if p_patch->>'access'='private' and p_patch ? 'access_code' then
    insert into public.competition_secrets(competition_id,access_code) values(p_competition_id,p_patch->>'access_code')
    on conflict(competition_id) do update set access_code=excluded.access_code;
  elsif p_patch->>'access'='open' then delete from public.competition_secrets where competition_id=p_competition_id;
  end if;
  return p_competition_id;
end;
$$;

create or replace function public.join_competition(p_competition_id uuid,p_team_id uuid,p_code text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare c public.competitions%rowtype; t public.teams%rowtype; member_count integer; entry_id uuid; next_status text;
begin
  select * into c from public.competitions where id=p_competition_id for update;
  if not found or c.status<>'enrolling' then raise exception 'competition is not accepting teams' using errcode='23514'; end if;
  select * into t from public.teams where id=p_team_id and active;
  if not found or not public.user_is_team_captain(p_team_id) then raise exception 'active team captain required' using errcode='42501'; end if;
  if c.access='private' and not exists(select 1 from public.competition_secrets s where s.competition_id=c.id and s.access_code=trim(coalesce(p_code,''))) then
    raise exception 'invalid competition code' using errcode='42501'; end if;
  if t.sport<>c.sport or (c.gender<>'mixed' and t.gender<>c.gender) or t.zone<>c.zone or abs(t.level-c.level)>c.level_tolerance then
    raise exception 'team is not eligible for this competition' using errcode='23514'; end if;
  select id into entry_id from public.competition_entries where competition_id=c.id and team_id=t.id and status in('pending','accepted');
  if entry_id is not null then return entry_id; end if;
  select count(*) into member_count from public.competition_entries where competition_id=c.id and status in('pending','accepted');
  if member_count>=c.max_teams then raise exception 'competition is full' using errcode='23514'; end if;
  next_status:=case when c.requires_approval or c.access='private' then 'pending' else 'accepted' end;
  insert into public.competition_entries(competition_id,team_id,status,requested_by) values(c.id,t.id,next_status,auth.uid())
  returning id into entry_id;
  return entry_id;
end;
$$;

create or replace function public.resolve_competition_entry(p_entry_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare e public.competition_entries%rowtype; c public.competitions%rowtype;
begin
  select * into e from public.competition_entries where id=p_entry_id for update;
  if not found then raise exception 'entry not found' using errcode='P0002'; end if;
  select * into c from public.competitions where id=e.competition_id for update;
  if c.organizer_id is distinct from auth.uid() then raise exception 'only organizer can resolve entries' using errcode='42501'; end if;
  if e.status<>'pending' then raise exception 'entry is not pending' using errcode='23514'; end if;
  if p_accept and (select count(*) from public.competition_entries where competition_id=c.id and status='accepted')>=c.max_teams then
    raise exception 'competition is full' using errcode='23514'; end if;
  update public.competition_entries set status=case when p_accept then 'accepted' else 'rejected' end where id=e.id;
end;
$$;

create or replace function public.withdraw_competition_entry(p_competition_id uuid,p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not public.user_is_team_captain(p_team_id) then raise exception 'team captain required' using errcode='42501'; end if;
  update public.competition_entries set status='withdrawn' where competition_id=p_competition_id and team_id=p_team_id and status in('pending','accepted');
end;
$$;

revoke all on function public.create_competition(jsonb),public.update_competition(uuid,jsonb),public.join_competition(uuid,uuid,text),public.resolve_competition_entry(uuid,boolean),public.withdraw_competition_entry(uuid,uuid) from public,anon;
grant execute on function public.create_competition(jsonb),public.update_competition(uuid,jsonb),public.join_competition(uuid,uuid,text),public.resolve_competition_entry(uuid,boolean),public.withdraw_competition_entry(uuid,uuid) to authenticated;

commit;
