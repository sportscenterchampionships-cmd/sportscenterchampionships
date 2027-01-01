begin;

create or replace function public.join_competition(p_competition_id uuid,p_team_id uuid,p_code text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare c public.competitions%rowtype; t public.teams%rowtype; live_count integer; entry_id uuid; next_status text;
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
  select count(*) into live_count from public.competition_entries where competition_id=c.id and status in('pending','accepted');
  if live_count>=c.max_teams then raise exception 'competition is full' using errcode='23514'; end if;
  next_status:=case when c.requires_approval then 'pending' else 'accepted' end;
  insert into public.competition_entries(competition_id,team_id,status,requested_by) values(c.id,t.id,next_status,auth.uid())
  returning id into entry_id;
  return entry_id;
end;
$$;

revoke all on function public.join_competition(uuid,uuid,text) from public,anon;
grant execute on function public.join_competition(uuid,uuid,text) to authenticated;

commit;
