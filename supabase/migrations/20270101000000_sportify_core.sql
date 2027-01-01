begin;

-- Sports and zones are domain constants. Private fields/codes are separated from public records.
create table public.profiles(
 id uuid primary key default gen_random_uuid(), auth_user_id uuid unique references auth.users(id) on delete set null,
 name text not null default '', avatar_url text, is_guest boolean not null default false,
 managed_by uuid references public.profiles(id) on delete set null, deleted_at timestamptz,
 created_at timestamptz not null default now(),
 check((is_guest and auth_user_id is null and managed_by is not null) or (not is_guest and managed_by is null))
);
create table public.profile_details(
 profile_id uuid primary key references public.profiles(id) on delete cascade,
 email text not null default '', phone text, language text not null default 'es',
 zone text check(zone is null or zone in('valencia','paterna')), city text, position text,
 birthdate date, gender text, push_enabled boolean not null default false, updated_at timestamptz not null default now()
);
create table public.profile_sports(
 profile_id uuid not null references public.profiles(id) on delete cascade,
 sport text not null check(sport in('padel','tennis')), level numeric(3,2), primary key(profile_id,sport),
 check(level is null or (sport='padel' and level between 2 and 5 and mod(level*4,1)=0)
   or (sport='tennis' and level between 1 and 4 and level=trunc(level)))
);
create table public.sport_centers(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>=2),
 address text not null default '', city text not null check(length(trim(city))>=2),
 zone text not null check(zone in('valencia','paterna')), phone text not null default '',
 website text not null default '', google_maps_url text not null default '',
 created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now()
);
create unique index sport_centers_name_city_unique on public.sport_centers(lower(trim(name)),lower(trim(city)));

create table public.teams(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>=2),
 sport text not null check(sport in('padel','tennis')), gender text not null check(gender in('male','female','mixed')),
 level numeric(3,2) not null, zone text check(zone is null or zone in('valencia','paterna')),
 center_id uuid not null references public.sport_centers(id) on delete restrict,
 image text, captain_id uuid not null references public.profiles(id) on delete restrict,
 active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((sport='padel' and level between 2 and 5 and mod(level*4,1)=0)
   or (sport='tennis' and level between 1 and 4 and level=trunc(level)))
);
create index teams_search_idx on public.teams(active,sport,gender,level,zone);
create index teams_center_idx on public.teams(center_id);
create table public.team_secrets(
 team_id uuid primary key references public.teams(id) on delete cascade,
 invite_code text not null unique check(invite_code ~ '^[0-9]{6}$')
);
create table public.team_availability(
 team_id uuid not null references public.teams(id) on delete cascade,
 day_key text not null check(day_key in('mon','tue','wed','thu','fri','sat','sun')),
 enabled boolean not null default false, morning_start time, morning_end time, afternoon_start time, afternoon_end time,
 primary key(team_id,day_key),
 check((morning_start is null and morning_end is null) or (morning_start is not null and morning_end is not null and morning_end>morning_start)),
 check((afternoon_start is null and afternoon_end is null) or (afternoon_start is not null and afternoon_end is not null and afternoon_end>afternoon_start))
);
create table public.team_members(
 team_id uuid not null references public.teams(id) on delete cascade,
 player_id uuid not null references public.profiles(id) on delete restrict,
 role text not null default 'player' check(role in('captain','player')),
 status text not null check(status in('pending','active','rejected','left')),
 created_at timestamptz not null default now(), primary key(team_id,player_id)
);
create index team_members_player_status_idx on public.team_members(player_id,status);
create index team_members_team_status_idx on public.team_members(team_id,status);

create table public.competitions(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>=3),
 sport text not null check(sport in('padel','tennis')), type text not null check(type in('league','tournament')),
 gender text not null check(gender in('male','female','mixed')), level numeric(3,2) not null,
 zone text not null check(zone in('valencia','paterna')), access text not null check(access in('open','private')),
 requires_approval boolean not null default false, level_tolerance numeric(3,2) not null default 0,
 booking_mode text not null default 'teams' check(booking_mode in('teams','organizer')),
 min_teams integer not null, max_teams integer not null, double_round boolean not null default false,
 start_date date not null, end_date date, center_id uuid references public.sport_centers(id) on delete set null,
 organizer_id uuid not null references public.profiles(id) on delete restrict,
 organizer_name text not null, organizer_email text not null default '', organizer_phone text not null default '',
 description text not null default '', rules text not null default '',
 upper_competition_id uuid references public.competitions(id) on delete set null,
 promote_count integer not null default 0 check(promote_count>=0), relegate_count integer not null default 0 check(relegate_count>=0),
 season integer not null default 1 check(season>=1), blackout_ranges jsonb not null default '[]'::jsonb check(jsonb_typeof(blackout_ranges)='array'),
 allow_draws boolean not null default false, points_win integer not null default 3,
 points_draw integer not null default 0, points_loss integer not null default 1, banner_url text,
 status text not null default 'enrolling' check(status in('enrolling','running','finished','cancelled')),
 flags jsonb not null default '{}'::jsonb check(jsonb_typeof(flags)='object'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((sport='padel' and level between 2 and 5 and mod(level*4,1)=0)
   or (sport='tennis' and level between 1 and 4 and level=trunc(level))),
 check((sport='padel' and level_tolerance between 0 and 1 and mod(level_tolerance*4,1)=0)
   or (sport='tennis' and level_tolerance in(0,1))),
 check((type='league' and min_teams between 2 and 32 and max_teams between min_teams and 32)
   or (type='tournament' and min_teams between 4 and 16 and max_teams between min_teams and 16)),
 check(type='league' or not double_round), check(end_date is null or end_date>=start_date),
 check(points_win between 0 and 10 and points_draw between 0 and 10 and points_loss between 0 and 10
   and points_win>=points_draw and points_win>=points_loss)
);
create index competitions_search_idx on public.competitions(access,status,sport,type,gender,level,zone);
create index competitions_organizer_idx on public.competitions(organizer_id,status);
create index competitions_upper_idx on public.competitions(upper_competition_id);
create table public.competition_secrets(
 competition_id uuid primary key references public.competitions(id) on delete cascade,
 access_code text not null unique check(access_code ~ '^[0-9]{6}$')
);
create table public.competition_entries(
 id uuid primary key default gen_random_uuid(), competition_id uuid not null references public.competitions(id) on delete cascade,
 team_id uuid not null references public.teams(id) on delete cascade,
 status text not null check(status in('pending','accepted','rejected','withdrawn','expelled')),
 requested_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index competition_entries_live_team_unique on public.competition_entries(competition_id,team_id) where status in('pending','accepted');
create index competition_entries_comp_status_idx on public.competition_entries(competition_id,status);
create index competition_entries_team_idx on public.competition_entries(team_id,status);

create table public.games(
 id uuid primary key default gen_random_uuid(), competition_id uuid not null references public.competitions(id) on delete cascade,
 round integer not null check(round>=1), slot integer not null default 0 check(slot>=0), leg integer not null default 1 check(leg in(1,2)),
 week_start date not null, original_week_start date not null,
 postponements jsonb not null default '[]'::jsonb check(jsonb_typeof(postponements)='array'),
 postponed_by_team_id uuid references public.teams(id) on delete set null,
 home_team_id uuid not null references public.teams(id) on delete restrict,
 away_team_id uuid not null references public.teams(id) on delete restrict,
 status text not null default 'scheduled' check(status in('scheduled','booking_proposed','booked','result_reported','finished','disputed','no_show_reported','walkover','rest')),
 booking jsonb, result jsonb, no_show jsonb, flags jsonb not null default '{}'::jsonb check(jsonb_typeof(flags)='object'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(home_team_id<>away_team_id), check(booking is null or jsonb_typeof(booking)='object'),
 check(result is null or jsonb_typeof(result)='object'), check(no_show is null or jsonb_typeof(no_show)='object')
);
create unique index games_league_fixture_unique on public.games(competition_id,round,home_team_id,away_team_id,leg) where slot=0;
create unique index games_tournament_slot_unique on public.games(competition_id,round,slot,leg) where slot>0;
create index games_comp_status_idx on public.games(competition_id,status);
create index games_week_idx on public.games(week_start);
create index games_home_team_idx on public.games(home_team_id);
create index games_away_team_idx on public.games(away_team_id);

create table public.notifications(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 type text not null, title text not null, body text not null, link text, push boolean not null default false,
 read boolean not null default false, created_at timestamptz not null default now()
);
create index notifications_inbox_idx on public.notifications(user_id,read,created_at desc);
-- Reserved for FCM; delivery is intentionally disabled until the Firebase stage.
create table public.push_devices(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references public.profiles(id) on delete cascade,
 fcm_token text not null unique, platform text not null default 'web' check(platform in('web','ios','android')),
 enabled boolean not null default true, last_seen_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index push_devices_profile_idx on public.push_devices(profile_id,enabled);
create table public.push_delivery_queue(
 id uuid primary key default gen_random_uuid(), notification_id uuid not null references public.notifications(id) on delete cascade,
 device_id uuid not null references public.push_devices(id) on delete cascade,
 attempts integer not null default 0 check(attempts>=0), available_at timestamptz not null default now(),
 sent_at timestamptz, last_error text, created_at timestamptz not null default now(), unique(notification_id,device_id)
);
create index push_delivery_pending_idx on public.push_delivery_queue(available_at) where sent_at is null;

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path=''
as $$ begin new.updated_at:=now(); return new; end $$;
create trigger profile_details_touch before update on public.profile_details for each row execute function public.touch_updated_at();
create trigger teams_touch before update on public.teams for each row execute function public.touch_updated_at();
create trigger competitions_touch before update on public.competitions for each row execute function public.touch_updated_at();
create trigger competition_entries_touch before update on public.competition_entries for each row execute function public.touch_updated_at();
create trigger games_touch before update on public.games for each row execute function public.touch_updated_at();

create or replace function public.handle_new_auth_user() returns trigger language plpgsql security definer set search_path=''
as $$
declare profile_name text;
begin
 profile_name:=coalesce(nullif(trim(new.raw_user_meta_data->>'name'),''),nullif(trim(new.raw_user_meta_data->>'full_name'),''),'');
 insert into public.profiles(id,auth_user_id,name,avatar_url) values(new.id,new.id,profile_name,nullif(new.raw_user_meta_data->>'avatar_url',''))
   on conflict(id) do update set auth_user_id=excluded.auth_user_id;
 insert into public.profile_details(profile_id,email) values(new.id,coalesce(new.email,''))
   on conflict(profile_id) do update set email=excluded.email;
 return new;
end $$;
revoke all on function public.handle_new_auth_user() from public,anon,authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();
insert into public.profiles(id,auth_user_id,name)
 select u.id,u.id,coalesce(nullif(trim(u.raw_user_meta_data->>'name'),''),nullif(trim(u.raw_user_meta_data->>'full_name'),''),'') from auth.users u
 on conflict(id) do nothing;
insert into public.profile_details(profile_id,email) select u.id,coalesce(u.email,'') from auth.users u on conflict(profile_id) do nothing;

create or replace function public.user_is_active_team_member(p_team_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.team_members m where m.team_id=p_team_id and m.player_id=auth.uid() and m.status='active') $$;
create or replace function public.user_is_team_captain(p_team_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.teams t join public.team_members m on m.team_id=t.id and m.player_id=auth.uid() where t.id=p_team_id and t.captain_id=auth.uid() and m.role='captain' and m.status='active') $$;
create or replace function public.user_is_competition_organizer(p_competition_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.competitions c where c.id=p_competition_id and c.organizer_id=auth.uid()) $$;
create or replace function public.user_is_competition_member(p_competition_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.competition_entries e join public.team_members m on m.team_id=e.team_id where e.competition_id=p_competition_id and e.status='accepted' and m.player_id=auth.uid() and m.status='active') $$;
create or replace function public.user_can_access_team(p_team_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select public.user_is_active_team_member(p_team_id) or exists(select 1 from public.competitions c join public.competition_entries e on e.competition_id=c.id where e.team_id=p_team_id and e.status='accepted' and (c.organizer_id=auth.uid() or public.user_is_competition_member(c.id))) $$;
create or replace function public.user_can_view_profile(p_profile_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.profiles p where p.id=p_profile_id and (p.auth_user_id=auth.uid() or p.managed_by=auth.uid()
 or exists(select 1 from public.team_members mine join public.team_members target on target.team_id=mine.team_id where mine.player_id=auth.uid() and mine.status='active' and target.player_id=p.id and target.status in('active','pending'))
 or exists(select 1 from public.competitions c join public.competition_entries e on e.competition_id=c.id and e.status='accepted' join public.team_members target on target.team_id=e.team_id and target.player_id=p.id and target.status='active' where c.organizer_id=auth.uid()))) $$;
create or replace function public.user_can_access_game(p_game_id uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.games g join public.competitions c on c.id=g.competition_id where g.id=p_game_id and (c.organizer_id=auth.uid() or public.user_is_active_team_member(g.home_team_id) or public.user_is_active_team_member(g.away_team_id))) $$;
revoke all on function public.user_is_active_team_member(uuid),public.user_is_team_captain(uuid),public.user_is_competition_organizer(uuid),public.user_is_competition_member(uuid),public.user_can_access_team(uuid),public.user_can_view_profile(uuid),public.user_can_access_game(uuid) from public,anon;
grant execute on function public.user_is_active_team_member(uuid),public.user_is_team_captain(uuid),public.user_is_competition_organizer(uuid),public.user_is_competition_member(uuid),public.user_can_access_team(uuid),public.user_can_view_profile(uuid),public.user_can_access_game(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;
alter table public.profile_sports enable row level security;
alter table public.sport_centers enable row level security;
alter table public.teams enable row level security;
alter table public.team_secrets enable row level security;
alter table public.team_availability enable row level security;
alter table public.team_members enable row level security;
alter table public.competitions enable row level security;
alter table public.competition_secrets enable row level security;
alter table public.competition_entries enable row level security;
alter table public.games enable row level security;
alter table public.notifications enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_delivery_queue enable row level security;
revoke all on public.profiles,public.profile_details,public.profile_sports,public.sport_centers,public.teams,public.team_secrets,public.team_availability,public.team_members,public.competitions,public.competition_secrets,public.competition_entries,public.games,public.notifications,public.push_devices,public.push_delivery_queue from anon,authenticated;
grant select(id,name,avatar_url,is_guest,managed_by,deleted_at,created_at) on public.profiles to authenticated;
grant select on public.sport_centers to authenticated;
grant insert(name,address,city,zone,phone,website,google_maps_url,created_by) on public.sport_centers to authenticated;
grant select on public.teams,public.team_secrets,public.team_availability,public.team_members to authenticated;
grant select on public.competitions,public.competition_entries,public.games to authenticated;
grant select,delete on public.notifications to authenticated;
grant update(read) on public.notifications to authenticated;
grant select on public.push_devices to authenticated;
grant insert(profile_id,fcm_token,platform,enabled,last_seen_at) on public.push_devices to authenticated;
grant update(fcm_token,enabled,last_seen_at) on public.push_devices to authenticated;
grant delete on public.push_devices to authenticated;

create policy profiles_visible_cards on public.profiles for select to authenticated using(public.user_can_view_profile(id));
create policy profile_details_owner_read on public.profile_details for select to authenticated using(exists(select 1 from public.profiles p where p.id=profile_id and (p.auth_user_id=auth.uid() or p.managed_by=auth.uid())));
create policy profile_sports_owner_read on public.profile_sports for select to authenticated using(exists(select 1 from public.profiles p where p.id=profile_id and (p.auth_user_id=auth.uid() or p.managed_by=auth.uid())));
create policy centers_authenticated_read on public.sport_centers for select to authenticated using(true);
create policy centers_authenticated_insert on public.sport_centers for insert to authenticated with check(created_by=auth.uid());
create policy teams_related_read on public.teams for select to authenticated using(public.user_can_access_team(id));
create policy team_secrets_member_read on public.team_secrets for select to authenticated using(public.user_is_active_team_member(team_id));
create policy team_availability_member_read on public.team_availability for select to authenticated using(public.user_is_active_team_member(team_id));
create policy team_members_related_read on public.team_members for select to authenticated using(player_id=auth.uid() or public.user_can_access_team(team_id));
create policy competitions_visible_read on public.competitions for select to authenticated using((access='open' and status='enrolling') or organizer_id=auth.uid() or public.user_is_competition_member(id));
create policy competition_secrets_organizer_read on public.competition_secrets for select to authenticated using(public.user_is_competition_organizer(competition_id));
create policy competition_entries_related_read on public.competition_entries for select to authenticated using(public.user_is_competition_organizer(competition_id)
 or (status='accepted' and public.user_is_competition_member(competition_id))
 or exists(select 1 from public.team_members m where m.team_id=competition_entries.team_id and m.player_id=auth.uid() and m.status in('active','pending')));
create policy games_participant_read on public.games for select to authenticated using(public.user_can_access_game(id));
create policy notifications_owner_read on public.notifications for select to authenticated using(user_id=auth.uid());
create policy notifications_owner_update on public.notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy notifications_owner_delete on public.notifications for delete to authenticated using(user_id=auth.uid());
create policy push_devices_owner_read on public.push_devices for select to authenticated using(profile_id=auth.uid());
create policy push_devices_owner_insert on public.push_devices for insert to authenticated with check(profile_id=auth.uid());
create policy push_devices_owner_update on public.push_devices for update to authenticated using(profile_id=auth.uid()) with check(profile_id=auth.uid());
create policy push_devices_owner_delete on public.push_devices for delete to authenticated using(profile_id=auth.uid());

commit;
