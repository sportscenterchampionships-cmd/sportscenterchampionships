create or replace function public.register_push_device(p_fcm_token text, p_platform text default 'web')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  device_id uuid;
begin
  if caller is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_fcm_token is null or length(trim(p_fcm_token)) < 20 or length(p_fcm_token) > 4096 then
    raise exception 'invalid_fcm_token' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('web','ios','android') then raise exception 'invalid_platform' using errcode = '22023'; end if;

  insert into public.push_devices(profile_id, fcm_token, platform, enabled, last_seen_at)
  values (caller, p_fcm_token, p_platform, true, now())
  on conflict (fcm_token) do update
    set profile_id = excluded.profile_id, platform = excluded.platform, enabled = true, last_seen_at = now()
  returning id into device_id;
  return device_id;
end;
$$;

create or replace function public.unregister_push_device(p_fcm_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  delete from public.push_devices where profile_id = auth.uid() and fcm_token = p_fcm_token;
end;
$$;

revoke all on function public.register_push_device(text,text) from public, anon;
revoke all on function public.unregister_push_device(text) from public, anon;
grant execute on function public.register_push_device(text,text) to authenticated;
grant execute on function public.unregister_push_device(text) to authenticated;

create or replace function public.enqueue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.push and exists (
    select 1 from public.profile_details d
    where d.profile_id = new.user_id and d.push_enabled
  ) then
    insert into public.push_delivery_queue(notification_id, device_id)
    select new.id, device.id
    from public.push_devices device
    where device.profile_id = new.user_id and device.enabled
    on conflict (notification_id, device_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger notifications_enqueue_push
after insert on public.notifications
for each row execute function public.enqueue_notification_push();

revoke all on function public.enqueue_notification_push() from public, anon, authenticated;
