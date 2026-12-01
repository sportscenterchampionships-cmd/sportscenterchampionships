# SportsCenter
ng build -c production
git add .
git commit -m ""
git push origin main --force

# Definición
TABLA LEVEL:
he pensado que el nivel debe ser por deporte. Así, tendre una tabla que sea id_level, sport_id, level_name. 

# DATA BASE
-- =========================
-- ENUMS
-- =========================

CREATE TYPE gender_enum AS ENUM ('male', 'female', 'mixed');

CREATE TYPE game_status_enum AS ENUM ('scheduled', 'pending', 'completed');

CREATE TYPE notification_type_enum AS ENUM ('info', 'success', 'warning', 'error');

CREATE TYPE competition_status_enum AS ENUM ('en_espera', 'iniciada', 'finalizada');

-- =========================
-- SPORTS
-- =========================

CREATE TABLE sports (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  image TEXT,
  color TEXT,
  active BOOLEAN NOT NULL DEFAULT true
);

-- =========================
-- SPORT CENTERS
-- =========================

CREATE TABLE sport_centers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  google_maps_url TEXT,
  address TEXT,
  city TEXT,
  phone TEXT,
  website TEXT
);

CREATE TABLE sport_center_zones (
  id BIGSERIAL PRIMARY KEY,
  sport_center_id BIGINT NOT NULL REFERENCES sport_centers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT
);

-- =========================
-- COMPETITIONS
-- =========================

CREATE TABLE competitions (
  id BIGSERIAL PRIMARY KEY,
  sport_id TEXT REFERENCES sports(key),
  name TEXT NOT NULL,
  image TEXT,
  type INTEGER,
  level INTEGER,
  min_teams INTEGER,
  max_teams INTEGER,
  min_players_per_team INTEGER,
  max_players_per_team INTEGER,
  start_date DATE,
  end_date DATE,
  location BIGINT REFERENCES sport_centers(id),
  timezone TEXT,
  organizer_name TEXT,
  organizer_email TEXT,
  organizer_phone TEXT,
  is_open BOOLEAN NOT NULL DEFAULT false,
  status competition_status_enum NOT NULL,
  back_to_back BOOLEAN,
  allow_draws BOOLEAN NOT NULL DEFAULT false,
  points_win INTEGER NOT NULL DEFAULT 3,
  points_draw INTEGER NOT NULL DEFAULT 1,
  points_loss INTEGER NOT NULL DEFAULT 0,
  fee_amount NUMERIC,
  fee_currency TEXT,
  description TEXT,
  rules_url TEXT,
  prizes TEXT,
  banner_url TEXT,
  is_public BOOLEAN NOT NULL DEFAULT true,
  is_private BOOLEAN DEFAULT false,
  access_code TEXT
);

-- =========================
-- TEAMS
-- =========================

CREATE TABLE teams (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  sport_id TEXT NOT NULL REFERENCES sports(key),
  image TEXT,
  gender gender_enum,
  active BOOLEAN NOT NULL DEFAULT true,
  captain_name TEXT,
  captain_phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id)
);

-- =========================
-- PLAYERS (PROFILE)
-- =========================

CREATE TABLE players (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  language TEXT DEFAULT 'es',
  avatar_url TEXT,
  zone TEXT,
  city TEXT,
  position TEXT,
  birthdate DATE,
  gender TEXT,
  notifications BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =========================
-- TEAM PLAYERS (N:M)
-- =========================

CREATE TABLE team_players (
  team_id BIGINT REFERENCES teams(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (team_id, player_id)
);

-- =========================
-- GAMES
-- =========================

CREATE TABLE games (
  id BIGSERIAL PRIMARY KEY,
  competition_id BIGINT REFERENCES competitions(id) ON DELETE SET NULL,
  team1_id BIGINT REFERENCES teams(id) ON DELETE SET NULL,
  team2_id BIGINT REFERENCES teams(id) ON DELETE SET NULL,
  winner_team_id BIGINT REFERENCES teams(id),
  sport_id TEXT REFERENCES sports(key),
  date TIMESTAMPTZ,
  captain_phone TEXT,
  type TEXT,
  level INTEGER,
  result TEXT,
  matchday INTEGER,
  video_url TEXT,
  status game_status_enum DEFAULT 'scheduled',
  location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  CONSTRAINT different_teams CHECK (team1_id IS DISTINCT FROM team2_id)
);

-- =========================
-- NOTIFICATIONS
-- =========================

CREATE TABLE notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  type notification_type_enum DEFAULT 'info',
  read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =========================
-- DAY AVAILABILITY
-- =========================

CREATE TABLE day_availability (
  id BIGSERIAL PRIMARY KEY,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  day_key TEXT CHECK (day_key IN ('mon','tue','wed','thu','fri','sat','sun')),
  enabled BOOLEAN DEFAULT false,
  morning_start TIME,
  morning_end TIME,
  afternoon_start TIME,
  afternoon_end TIME,
  UNIQUE (player_id, day_key)
);


# Roles asumidos

  admin → usuarios con app_metadata.role = 'admin'

  player → usuario autenticado normal

  anon → no autenticado

# 👉 El rol se guarda en auth.users.raw_app_meta_data.role

# 🔐 Reglas generales

  Admins: acceso total

  Players:

  Pueden leer datos públicos

  Solo pueden modificar sus propios datos

  Anon:

  Solo lectura pública (cuando aplique)

-- =========================
-- HELPERS
-- =========================

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
  SELECT auth.jwt() -> 'app_metadata' ->> 'role' = 'admin';
$$ LANGUAGE sql STABLE;

-- =========================
-- SPORTS (public read)
-- =========================

ALTER TABLE sports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read sports"
ON sports
FOR SELECT
USING (active = true);

CREATE POLICY "Admin full access sports"
ON sports
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- SPORT CENTERS
-- =========================

ALTER TABLE sport_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sport_center_zones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read sport centers"
ON sport_centers
FOR SELECT
USING (true);

CREATE POLICY "Public read sport center zones"
ON sport_center_zones
FOR SELECT
USING (true);

CREATE POLICY "Admin full access sport centers"
ON sport_centers
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

CREATE POLICY "Admin full access sport center zones"
ON sport_center_zones
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- COMPETITIONS
-- =========================

ALTER TABLE competitions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read competitions"
ON competitions
FOR SELECT
USING (is_public = true);

CREATE POLICY "Admin full access competitions"
ON competitions
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- TEAMS
-- =========================

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read teams"
ON teams
FOR SELECT
USING (active = true);

CREATE POLICY "Admin full access teams"
ON teams
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- PLAYERS (own profile)
-- =========================

ALTER TABLE players ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Player read own profile"
ON players
FOR SELECT
USING (id = auth.uid() OR is_admin());

CREATE POLICY "Player update own profile"
ON players
FOR UPDATE
USING (id = auth.uid() OR is_admin())
WITH CHECK (id = auth.uid() OR is_admin());

CREATE POLICY "Admin insert players"
ON players
FOR INSERT
WITH CHECK (is_admin());

-- =========================
-- TEAM PLAYERS
-- =========================

ALTER TABLE team_players ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Player read team memberships"
ON team_players
FOR SELECT
USING (true);

CREATE POLICY "Admin manage team players"
ON team_players
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- GAMES
-- =========================

ALTER TABLE games ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read games"
ON games
FOR SELECT
USING (true);

CREATE POLICY "Admin full access games"
ON games
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- NOTIFICATIONS
-- =========================

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "User read own notifications"
ON notifications
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "User update own notifications"
ON notifications
FOR UPDATE
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Admin manage notifications"
ON notifications
FOR ALL
USING (is_admin())
WITH CHECK (is_admin());

-- =========================
-- DAY AVAILABILITY
-- =========================

ALTER TABLE day_availability ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Player read own availability"
ON day_availability
FOR SELECT
USING (player_id = auth.uid());

CREATE POLICY "Player manage own availability"
ON day_availability
FOR ALL
USING (player_id = auth.uid())
WITH CHECK (player_id = auth.uid());





# ASIGNAR ROL ADMIN:
UPDATE auth.users
SET raw_app_meta_data = jsonb_set(
  raw_app_meta_data,
  '{role}',
  '"admin"'
)
WHERE email = 'admin@email.com';
