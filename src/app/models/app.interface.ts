/* =====================================================================
 * MODELO DE DOMINIO
 * Los nombres de campos van en snake_case para mapear 1:1 con las tablas
 * de Supabase cuando se conecte la base de datos.
 * Fechas: 'YYYY-MM-DD' (date) · 'YYYY-MM-DDTHH:mm' (hora local de partido)
 *         ISO UTC (timestamps de auditoría: created_at, etc.)
 * ===================================================================== */

export type SportKey = 'padel' | 'tennis';
export type Gender = 'male' | 'female' | 'mixed';
/** Pádel: de 2 a 5 en pasos de 0,25. Tenis: 1 Principiante · 2 Intermedio · 3 Avanzado · 4 Competición. */
export type Level = number;
export type ZoneKey = 'valencia' | 'paterna';

export type CompetitionType = 'league' | 'tournament';
export type CompetitionAccess = 'open' | 'private';
export type CompetitionStatus = 'enrolling' | 'running' | 'finished' | 'cancelled';

export type MemberRole = 'captain' | 'player';
export type MemberStatus = 'pending' | 'active' | 'rejected' | 'left';
export type EntryStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expelled';
export type BookingMode = 'teams' | 'organizer';
export type ExitReason = 'withdrawn' | 'expelled';

export type GameStatus =
  | 'scheduled' //        programado: el local debe reservar pista
  | 'booking_proposed' // reserva informada: el rival debe aceptarla
  | 'booked' //           reserva aceptada: a jugar
  | 'result_reported' //  resultado informado: el rival debe confirmarlo
  | 'finished' //         cerrado con resultado
  | 'disputed' //         resultado discutido: decide el organizador
  | 'no_show_reported' // un equipo denuncia que el rival no se presentó
  | 'walkover' //         derrota por incomparecencia confirmada
  | 'rest'; //            descansa (equipo de baja o jornada libre)

/* ------------------------------ Usuario ------------------------------ */

export interface AuthUser {
  id: string;
  email: string;
}

export interface SportLevel {
  sport: SportKey;
  level: Level | null;
}

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  language: string;
  avatar_url: string | null;
  zone: ZoneKey | null;
  city: string | null;
  position: string | null;
  birthdate: string | null;
  gender: string | null;
  sports: SportLevel[];
  push_enabled: boolean;
  /** Compañero ficticio: sin cuenta ni acceso a la app, lo gestiona el capitán de su equipo. */
  is_guest: boolean;
  managed_by: string | null;
  created_at: string;
}

/* ------------------------------ Centros ------------------------------ */

export interface SportCenter {
  id: string;
  name: string;
  address: string;
  city: string;
  zone: ZoneKey | null;
  phone: string;
  website: string;
  google_maps_url: string;
  created_by: string | null;
  created_at: string;
}

export type SportCenterInput = Omit<SportCenter, 'id' | 'created_by' | 'created_at'>;

export interface SportsCenterFilter {
  q?: string;
  city?: string;
  zone?: ZoneKey | '';
}

/* ----------------------------- Disponibilidad ------------------------ */

export interface TimeRange {
  start: string | null; // 'HH:mm'
  end: string | null;
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface DayAvailability {
  key: DayKey;
  label: string;
  enabled: boolean;
  morning: TimeRange;
  afternoon: TimeRange;
}

/* ------------------------------- Equipos ----------------------------- */

export interface Team {
  id: string;
  name: string;
  sport: SportKey;
  gender: Gender;
  level: Level;
  zone: ZoneKey | null; // se deriva del centro de juego
  center_id: string | null; // centro por defecto donde juega de local
  image: string | null;
  captain_id: string;
  invite_code: string; // 6 cifras para invitar compañeros
  availability: DayAvailability[];
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type TeamInput = Pick<Team, 'name' | 'sport' | 'gender' | 'level' | 'center_id' | 'image' | 'availability'>;

export interface TeamMember {
  team_id: string;
  player_id: string;
  role: MemberRole;
  status: MemberStatus;
  created_at: string;
}

export interface TeamMemberView extends TeamMember {
  is_guest: boolean;
  name: string;
  avatar_url: string | null;
  phone: string | null;
}

export interface TeamSummary extends Team {
  membership: MemberStatus | null; // relación del usuario actual con el equipo
  my_role: MemberRole | null;
  members_count: number;
  center_name: string | null;
}

export interface TeamRef {
  id: string;
  name: string;
  image: string | null;
}

export interface TeamFilter {
  name?: string;
  sport?: SportKey | '';
  level?: Level | '' | null;
  gender?: Gender | '';
  center?: string;
}

/* ----------------------------- Competiciones ------------------------- */

export interface Competition {
  id: string;
  name: string;
  sport: SportKey;
  type: CompetitionType;
  gender: Gender;
  level: Level;
  zone: ZoneKey;
  access: CompetitionAccess;
  access_code: string | null; // 6 cifras, solo en privadas
  requires_approval: boolean; // el organizador aprueba cada inscripción
  /** Diferencia máxima de nivel entre el equipo y la competición para poder apuntarse (0 = exacto). */
  level_tolerance: number;
  /** Quién reserva las pistas: los equipos (el local) o el organizador. */
  booking_mode: BookingMode;
  min_teams: number;
  max_teams: number;
  double_round: boolean; // ida y vuelta (solo ligas)
  start_date: string;
  end_date: string | null;
  center_id: string | null; // sede de referencia (opcional)
  organizer_id: string;
  organizer_name: string;
  organizer_email: string;
  organizer_phone: string;
  description: string;
  rules: string;
  /** Divisiones: esta liga es la división INFERIOR de `upper_competition_id`. */
  upper_competition_id: string | null;
  /** Equipos de esta liga que ascienden a la superior al acabar la temporada. */
  promote_count: number;
  /** Equipos de la superior que descienden a esta liga. */
  relegate_count: number;
  season: number;
  /** Rangos de fechas en los que no se juega (semanas completas se saltan en el calendario). */
  blackout_ranges: BlackoutRange[];
  allow_draws: boolean;
  points_win: number;
  points_draw: number;
  points_loss: number;
  banner_url: string | null;
  status: CompetitionStatus;
  flags: CompetitionFlags;
  created_at: string;
  updated_at: string;
}

export interface BlackoutRange {
  from: string; // 'YYYY-MM-DD' (incluido)
  to: string; // 'YYYY-MM-DD' (incluido)
  label: string;
}

export interface BracketInfo {
  size: number; // potencia de 2 ≥ nº de equipos
  byes: { slot: number; team_id: string }[]; // equipos que pasan directos a la 2.ª ronda
}

export interface CompetitionFlags {
  min_teams_notified_on?: string;
  bracket?: BracketInfo;
  champion_team_id?: string;
  cancelled_from?: 'enrolling' | 'running';
  next_season_started?: boolean;
}

export type CompetitionInput = Omit<
  Competition,
  'id' | 'status' | 'flags' | 'created_at' | 'updated_at' | 'organizer_id'
>;

export interface CompetitionFilter {
  name?: string;
  sport?: SportKey | '';
  type?: CompetitionType | '';
  level?: Level | '' | null;
  gender?: Gender | '';
  zone?: ZoneKey | '';
}

export interface CompetitionEntry {
  id: string;
  competition_id: string;
  team_id: string;
  status: EntryStatus;
  requested_by: string;
  created_at: string;
  updated_at: string;
}

export interface CompetitionRef {
  id: string;
  name: string;
  level: Level;
  status: CompetitionStatus;
  season: number;
}

export interface CompetitionSummary extends Competition {
  my_team_names: string[];
  is_organizer: boolean;
  teams_count: number;
}

/* -------------------------------- Partidos --------------------------- */

export interface SetScore {
  home: number;
  away: number;
}

export interface Booking {
  center_id: string | null;
  center_name: string;
  court: string | null;
  starts_at: string; // 'YYYY-MM-DDTHH:mm'
  proposed_by_team_id: string;
  proposed_at: string;
  accepted_at: string | null;
  accepted_by: 'rival' | 'auto' | 'organizer' | null;
}

export type WalkoverReason = 'no_show' | 'postponement';

export interface Postponement {
  requested_at: string;
  by: 'team' | 'organizer';
  team_id: string | null;
  reason_type: 'injury' | 'schedule' | 'other';
  reason: string;
  from_week: string;
  to_week: string;
}

export interface GameResult {
  sets: SetScore[];
  winner_team_id: string | null; // null = empate
  walkover: boolean;
  walkover_reason: WalkoverReason | null;
  reported_by_team_id: string | null; // null cuando lo fija el organizador
  reported_at: string;
  confirmed_at: string | null;
  confirmed_by: 'rival' | 'auto' | 'organizer' | null;
  dispute_reason: string | null;
}

export interface NoShow {
  absent_team_id: string;
  reported_by_team_id: string;
  reported_at: string;
}

export interface GameFlags {
  announced_at?: string;
  booking_reminder_at?: string;
  match_reminder_at?: string;
  result_reminder_at?: string;
  overdue_at?: string;
  last_booking_rejection?: string;
  /** Eliminatorias: equipo que pasa de ronda cuando el rival se retira. */
  advances_team_id?: string;
}

export interface Game {
  id: string;
  competition_id: string;
  round: number; // jornada (liga) o ronda (torneo)
  slot: number; // posición dentro de la ronda (torneos); 0 en ligas
  leg: 1 | 2; // 1 = ida, 2 = vuelta
  week_start: string; // lunes de la jornada (cambia si se aplaza)
  original_week_start: string; // semana original, para el límite de aplazamiento
  postponements: Postponement[];
  postponed_by_team_id: string | null; // equipo que aplazó por última vez (pierde si se pasa del plazo)
  home_team_id: string;
  away_team_id: string;
  status: GameStatus;
  booking: Booking | null;
  result: GameResult | null;
  no_show: NoShow | null;
  flags: GameFlags;
  created_at: string;
  updated_at: string;
}

export type GameDraft = Omit<Game, 'id' | 'created_at' | 'updated_at'>;

export type GameAction =
  | 'propose_booking'
  | 'accept_booking'
  | 'reject_booking'
  | 'report_result'
  | 'confirm_result'
  | 'dispute_result'
  | 'report_no_show'
  | 'organizer_set_result'
  | 'organizer_book'
  | 'postpone'
  | 'confirm_no_show'
  | 'reject_no_show';

/** Partido con los datos necesarios para pintarlo. */
export interface GameView {
  game: Game;
  home: TeamRef;
  away: TeamRef;
  competition_name: string;
  sport: SportKey;
  my_team_id: string | null; // equipo del usuario que participa en este partido
  actions: GameAction[];
  location: string | null;
  starts_at: string | null;
}

export interface GameDetail extends GameView {
  competition: Competition;
  home_team: Team;
  away_team: Team;
  rival_phone: string | null;
  is_organizer: boolean;
  booking_mode: BookingMode;
  /** Semanas (lunes) a las que se puede aplazar el partido. */
  postpone_options: string[];
  postpone_deadline: string;
  overlap: { day: DayKey; label: string; start: string; end: string; minutes: number }[];
}

/* ----------------------------- Clasificación ------------------------- */

export interface StandingRow {
  position: number;
  team_id: string;
  team: string;
  image: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  sets_for: number;
  sets_against: number;
  games_for: number;
  games_against: number;
  exit: ExitReason | null;
  form: ('W' | 'D' | 'L')[];
}

export interface CompetitionDetail {
  competition: Competition;
  organizer_visible: boolean; // contacto visible solo para participantes y organizador
  is_organizer: boolean;
  my_teams: Team[]; // equipos del usuario inscritos (o pendientes)
  my_captain_teams: Team[]; // equipos que el usuario capitanea
  entries: (CompetitionEntry & { team: TeamRef; team_gender: Gender; members: number })[];
  center: SportCenter | null;
  upper: CompetitionRef | null;
  lower: CompetitionRef | null;
}

/* ----------------------------- Notificaciones ------------------------ */

export type NotificationTone = 'info' | 'success' | 'warning' | 'error';

export type NotificationType =
  | 'team_join_request'
  | 'team_join_accepted'
  | 'team_join_rejected'
  | 'team_new_member'
  | 'team_member_left'
  | 'team_captain_changed'
  | 'competition_join_request'
  | 'competition_join_accepted'
  | 'competition_join_rejected'
  | 'competition_team_joined'
  | 'competition_team_withdrawn'
  | 'competition_team_removed'
  | 'competition_min_teams_missing'
  | 'competition_started'
  | 'competition_finished'
  | 'competition_cancelled'
  | 'game_announced'
  | 'booking_reminder'
  | 'booking_proposed'
  | 'booking_accepted'
  | 'booking_auto_accepted'
  | 'booking_rejected'
  | 'match_reminder'
  | 'result_reminder'
  | 'result_reported'
  | 'result_confirmed'
  | 'result_auto_confirmed'
  | 'result_disputed'
  | 'result_set_by_organizer'
  | 'no_show_reported'
  | 'no_show_confirmed'
  | 'no_show_rejected'
  | 'game_overdue'
  | 'game_rest'
  | 'booking_assigned'
  | 'organizer_booking_needed'
  | 'game_postponed'
  | 'postponement_forfeit'
  | 'team_expelled'
  | 'tournament_advanced'
  | 'tournament_eliminated'
  | 'competition_reopened'
  | 'division_promoted'
  | 'division_relegated'
  | 'division_stays';

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  push: boolean;
  read: boolean;
  created_at: string;
}

/* ------------------------------- UI helpers -------------------------- */

export interface SportCard {
  key: string;
  name: string;
  image: string;
  color: string;
  selected: boolean;
  level: Level | null;
  disabled?: boolean;
}

export interface PendingAction {
  id: string;
  icon: string;
  text: string;
  detail: string;
  link: string;
  tone: NotificationTone;
}
