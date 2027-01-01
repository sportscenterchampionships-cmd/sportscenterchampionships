begin;

alter function public.update_game(jsonb) rename to update_game_unchecked;

create function public.update_game(p_game jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare current_updated_at timestamptz; game_id uuid:=(p_game->>'id')::uuid;
begin
  select updated_at into current_updated_at from public.games where id=game_id for update;
  if not found then raise exception 'game not found' using errcode='P0002'; end if;
  if nullif(p_game->>'updated_at','')::timestamptz is distinct from current_updated_at then
    raise exception 'game was changed by another request; reload and retry' using errcode='40001';
  end if;
  return public.update_game_unchecked(p_game);
end;
$$;

revoke all on function public.update_game(jsonb),public.update_game_unchecked(jsonb) from public,anon;
grant execute on function public.update_game(jsonb) to authenticated,service_role;

commit;
