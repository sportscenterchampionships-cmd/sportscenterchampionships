begin;

create or replace function public.update_competition(p_competition_id uuid,p_patch jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  current_comp public.competitions%rowtype;
  requested_status text;
  organizer boolean;
  service_call boolean:=auth.role()='service_role';
  can_finish boolean;
begin
  select * into current_comp from public.competitions where id=p_competition_id for update;
  if not found then raise exception 'competition not found' using errcode='P0002'; end if;
  organizer:=current_comp.organizer_id=auth.uid();
  requested_status:=coalesce(p_patch->>'status',current_comp.status);
  if requested_status not in('enrolling','running','finished','cancelled') then raise exception 'invalid competition status' using errcode='22023'; end if;
  if requested_status<>current_comp.status then
    if requested_status='running' then
      if current_comp.status='cancelled' then
        if not (organizer or service_call) then raise exception 'only organizer can reopen competition' using errcode='42501'; end if;
      elsif not (organizer or service_call) or current_comp.status<>'enrolling'
        or not exists(select 1 from public.games where competition_id=p_competition_id)
        or (select count(*) from public.competition_entries where competition_id=p_competition_id and status='accepted')<current_comp.min_teams then
        raise exception 'competition cannot start without an organizer, calendar and minimum teams' using errcode='42501';
      end if;
    elsif requested_status='cancelled' then
      if not (organizer or service_call) or current_comp.status not in('enrolling','running') then raise exception 'only an open competition can be cancelled by its organizer' using errcode='42501'; end if;
    elsif requested_status='enrolling' or requested_status='running' then
      if not (organizer or service_call) or current_comp.status<>'cancelled' then raise exception 'only the organizer can reopen a cancelled competition' using errcode='42501'; end if;
    elsif requested_status='finished' then
      select exists(select 1 from public.games where competition_id=p_competition_id)
        and not exists(select 1 from public.games where competition_id=p_competition_id and status not in('finished','walkover','rest')) into can_finish;
      if current_comp.status<>'running' or not can_finish or (not organizer and not service_call and not public.user_is_competition_member(p_competition_id)) then
        raise exception 'competition can finish only after all games are resolved' using errcode='42501';
      end if;
    end if;
  elsif requested_status<>'running' and current_comp.status in('finished','cancelled') and not (organizer or service_call) then
    raise exception 'only organizer can edit a closed competition' using errcode='42501';
  end if;

  if not organizer and not service_call and not (requested_status='finished' and p_patch ? 'status'
      and (select count(*) from jsonb_object_keys(p_patch))<=2 and (p_patch - 'status' - 'flags')='{}'::jsonb) then
    raise exception 'only organizer can edit competition details' using errcode='42501';
  end if;
  if current_comp.status='running' and not organizer and not service_call and requested_status<>'finished' then
    raise exception 'running competition cannot be edited by participants' using errcode='42501';
  end if;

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
    points_loss=coalesce(nullif(p_patch->>'points_loss','')::integer,points_loss),banner_url=case when p_patch ? 'banner_url' then nullif(p_patch->>'banner_url','') else banner_url end,
    status=requested_status,flags=coalesce(p_patch->'flags',flags)
  where id=p_competition_id;
  if p_patch->>'access'='private' and p_patch ? 'access_code' then
    insert into public.competition_secrets(competition_id,access_code) values(p_competition_id,p_patch->>'access_code')
    on conflict(competition_id) do update set access_code=excluded.access_code;
  elsif p_patch->>'access'='open' then delete from public.competition_secrets where competition_id=p_competition_id;
  end if;
  return p_competition_id;
end;
$$;

revoke all on function public.update_competition(uuid,jsonb) from public,anon;
grant execute on function public.update_competition(uuid,jsonb) to authenticated,service_role;

commit;
