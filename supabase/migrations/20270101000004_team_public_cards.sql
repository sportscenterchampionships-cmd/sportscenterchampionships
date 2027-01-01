begin;

create or replace function public.team_public_card(p_team_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('id',t.id,'name',t.name,'sport',t.sport,'gender',t.gender,'level',t.level,
    'zone',t.zone,'center_id',t.center_id,'center_name',c.name,'image',t.image)
  from public.teams t left join public.sport_centers c on c.id=t.center_id
  where t.id=p_team_id and t.active;
$$;

create or replace function public.search_team_cards(p_filter jsonb default '{}'::jsonb)
returns setof jsonb language sql stable security definer set search_path=''
as $$
  select public.team_public_card(t.id)
  from public.teams t join public.sport_centers c on c.id=t.center_id
  where t.active
    and (nullif(trim(p_filter->>'name'),'') is null or t.name ilike '%'||trim(p_filter->>'name')||'%')
    and (nullif(p_filter->>'sport','') is null or t.sport=p_filter->>'sport')
    and (nullif(p_filter->>'gender','') is null or t.gender=p_filter->>'gender')
    and (nullif(p_filter->>'level','') is null or t.level=(p_filter->>'level')::numeric)
    and (nullif(trim(p_filter->>'center'),'') is null or c.name ilike '%'||trim(p_filter->>'center')||'%')
  order by t.name;
$$;

create or replace function public.preview_team_invite(p_code text)
returns jsonb language sql stable security definer set search_path=''
as $$
  select public.team_public_card(s.team_id)
  from public.team_secrets s join public.teams t on t.id=s.team_id
  where s.invite_code=trim(coalesce(p_code,'')) and t.active
  limit 1;
$$;

create or replace function public.request_team_join(p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare team_row public.teams%rowtype; player_name text; existing_status text;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='28000'; end if;
  select * into team_row from public.teams where id=p_team_id and active;
  if not found then raise exception 'team is inactive or missing' using errcode='P0002'; end if;
  if team_row.captain_id=auth.uid() then raise exception 'captain is already a team member' using errcode='23514'; end if;
  select status into existing_status from public.team_members where team_id=p_team_id and player_id=auth.uid() for update;
  if existing_status='active' then raise exception 'already a member' using errcode='23505'; end if;
  if existing_status='pending' then raise exception 'request already pending' using errcode='23505'; end if;
  insert into public.team_members(team_id,player_id,role,status) values(p_team_id,auth.uid(),'player','pending')
    on conflict(team_id,player_id) do update set role='player',status='pending';
  select name into player_name from public.profiles where id=auth.uid();
  insert into public.notifications(user_id,type,title,body,link,push)
  values(team_row.captain_id,'team_join_request','Nueva solicitud de equipo',coalesce(player_name,'Un jugador')||' quiere unirse a '||team_row.name,
    '/team/'||p_team_id::text,true);
end;
$$;

revoke all on function public.team_public_card(uuid),public.search_team_cards(jsonb),public.preview_team_invite(text),public.request_team_join(uuid) from public,anon;
grant execute on function public.team_public_card(uuid),public.search_team_cards(jsonb),public.preview_team_invite(text),public.request_team_join(uuid) to authenticated;

commit;
