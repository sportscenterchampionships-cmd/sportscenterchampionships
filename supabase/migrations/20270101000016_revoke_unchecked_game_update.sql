begin;

revoke all on function public.update_game_unchecked(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.update_game(jsonb) to authenticated, service_role;

commit;
