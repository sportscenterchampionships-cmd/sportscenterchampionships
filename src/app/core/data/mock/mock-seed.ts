import {
  AppNotification,
  AuthUser,
  Competition,
  CompetitionEntry,
  DayAvailability,
  Game,
  GameResult,
  Profile,
  SetScore,
  SportCenter,
  SportKey,
  Team,
  TeamMember,
  ZoneKey,
} from '../../../models/app.interface';
import { defaultAvailability } from '../../logic/availability';
import { addDays, pad, startOfDay, toDateStr, toLocalIso } from '../../logic/dates';
import { validateSets } from '../../logic/result';
import { buildLeagueGames, Rng } from '../../logic/schedule';

export interface MockCredential extends AuthUser {
  password: string;
}

export interface DbShape {
  version: number;
  credentials: MockCredential[];
  profiles: Profile[];
  centers: SportCenter[];
  teams: Team[];
  members: TeamMember[];
  competitions: Competition[];
  entries: CompetitionEntry[];
  games: Game[];
  notifications: AppNotification[];
}

export const DB_VERSION = 3;
export const DEMO_PASSWORD = 'demo1234';

const seededRng = (seed: number): Rng => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export function buildSeed(now: Date): DbShape {
  const iso = now.toISOString();
  const today = startOfDay(now);
  const day = (n: number) => toDateStr(addDays(today, n));

  /* ------------------------------ Usuarios ------------------------------ */
  const people: [string, string, ZoneKey, SportKey[]][] = [
    ['ana', 'Ana García', 'valencia', ['padel']],
    ['luis', 'Luis Martínez', 'valencia', ['padel']],
    ['marta', 'Marta Soler', 'valencia', ['padel']],
    ['pablo', 'Pablo Ferrer', 'valencia', ['padel', 'tennis']],
    ['sofia', 'Sofía Gil', 'valencia', ['padel']],
    ['javi', 'Javi Navarro', 'valencia', ['padel', 'tennis']],
    ['carla', 'Carla Ruiz', 'valencia', ['padel']],
    ['dani', 'Dani Moreno', 'valencia', ['padel']],
  ];

  const credentials: MockCredential[] = people.map(([k]) => ({ id: `u-${k}`, email: `${k}@demo.es`, password: DEMO_PASSWORD }));

  const profiles: Profile[] = people.map(([k, name, zone, sports], i) => ({
    id: `u-${k}`,
    name,
    email: `${k}@demo.es`,
    phone: `+34 600 00${pad(i + 10)}${pad(i + 20)}`,
    language: 'es',
    avatar_url: null,
    zone,
    city: 'Valencia',
    position: i % 2 ? 'reves' : 'drive',
    birthdate: null,
    gender: null,
    sports: sports.map((sport) => ({ sport, level: sport === 'padel' ? 3.5 : 2 })),
    push_enabled: false,
    is_guest: false,
    managed_by: null,
    created_at: iso,
  }));

  // compañero ficticio (sin cuenta) gestionado por la capitana de Ace Valencia
  profiles.push({
    id: 'g-ruben',
    name: 'Rubén (sin cuenta)',
    email: '',
    phone: null,
    language: 'es',
    avatar_url: null,
    zone: 'valencia',
    city: null,
    position: null,
    birthdate: null,
    gender: null,
    sports: [],
    push_enabled: false,
    is_guest: true,
    managed_by: 'u-sofia',
    created_at: iso,
  });

  /* ------------------------------- Centros ------------------------------ */
  const center = (id: string, name: string, address: string, city: string, zone: ZoneKey, n: number): SportCenter => ({
    id,
    name,
    address,
    city,
    zone,
    phone: `+34 960 000 0${pad(n)}`,
    website: `https://example.com/${id}`,
    google_maps_url: `https://maps.google.com/?q=${encodeURIComponent(name + ' ' + city)}`,
    created_by: null,
    created_at: iso,
  });
  const centers: SportCenter[] = [
    center('c-turia', 'Club Pádel Turia', 'Av. de Aragón 12', 'Valencia', 'valencia', 11),
    center('c-ruzafa', 'Tenis Club Ruzafa', 'C/ Sueca 40', 'Valencia', 'valencia', 12),
    center('c-paterna', 'Pádel Parc Paterna', 'Camí de Vera 3', 'Paterna', 'paterna', 13),
    center('c-canyada', 'Centro Deportivo La Cañada', 'Av. Vicente Mortes 8', 'Paterna', 'paterna', 14),
  ];

  /* -------------------------------- Equipos ----------------------------- */
  const av = (): DayAvailability[] => defaultAvailability();
  const team = (
    id: string, name: string, sport: SportKey, gender: Team['gender'], centerId: string,
    captain: string, code: string,
  ): Team => ({
    id,
    name,
    sport,
    gender,
    level: sport === 'padel' ? 3.5 : 2,
    zone: centers.find((c) => c.id === centerId)?.zone ?? null,
    center_id: centerId,
    image: null,
    captain_id: `u-${captain}`,
    invite_code: code,
    availability: av(),
    active: true,
    created_at: iso,
    updated_at: iso,
  });
  const teams: Team[] = [
    team('t-smashers', 'Los Smashers', 'padel', 'mixed', 'c-turia', 'ana', '111111'),
    team('t-vibora', 'Vibora Team', 'padel', 'mixed', 'c-turia', 'marta', '222222'),
    team('t-ace', 'Ace Valencia', 'padel', 'mixed', 'c-turia', 'sofia', '333333'),
    team('t-rednet', 'Red Net', 'padel', 'mixed', 'c-turia', 'carla', '444444'),
    team('t-solo', 'Ace Solo', 'tennis', 'male', 'c-ruzafa', 'javi', '555555'),
  ];

  const member = (team_id: string, who: string, role: TeamMember['role'], status: TeamMember['status'] = 'active'): TeamMember => ({
    team_id,
    player_id: `u-${who}`,
    role,
    status,
    created_at: iso,
  });
  const members: TeamMember[] = [
    member('t-smashers', 'ana', 'captain'),
    member('t-smashers', 'luis', 'player'),
    member('t-vibora', 'marta', 'captain'),
    member('t-vibora', 'pablo', 'player'),
    member('t-vibora', 'dani', 'player', 'pending'), // solicitud pendiente de aceptar por la capitana
    member('t-ace', 'sofia', 'captain'),
    member('t-ace', 'javi', 'player'),
    { team_id: 't-ace', player_id: 'g-ruben', role: 'player', status: 'active', created_at: iso },
    member('t-rednet', 'carla', 'captain'),
    member('t-rednet', 'dani', 'player'),
    member('t-solo', 'javi', 'captain'),
  ];

  /* ---------------------------- Competiciones --------------------------- */
  const base = (over: Partial<Competition> & Pick<Competition, 'id' | 'name' | 'organizer_id'>): Competition => ({
    sport: 'padel',
    type: 'league',
    gender: 'mixed',
    level: 3.5,
    level_tolerance: 0.5,
    booking_mode: 'teams',
    zone: 'valencia',
    access: 'open',
    access_code: null,
    requires_approval: false,
    min_teams: 4,
    max_teams: 8,
    double_round: false,
    start_date: day(7),
    end_date: null,
    center_id: 'c-turia',
    organizer_name: '',
    organizer_email: '',
    organizer_phone: '',
    description: '',
    rules: '',
    upper_competition_id: null,
    promote_count: 1,
    relegate_count: 1,
    season: 1,
    blackout_ranges: [],
    allow_draws: false,
    points_win: 3,
    points_draw: 0,
    points_loss: 1,
    banner_url: null,
    status: 'enrolling',
    flags: {},
    created_at: iso,
    updated_at: iso,
    ...over,
  });
  const org = (k: string) => {
    const p = profiles.find((x) => x.id === `u-${k}`)!;
    return { organizer_id: p.id, organizer_name: p.name, organizer_email: p.email, organizer_phone: p.phone ?? '' };
  };

  const running = base({
    id: 'comp-otono',
    name: 'Liga Pádel Valencia · Otoño',
    ...org('ana'),
    status: 'running',
    double_round: true,
    min_teams: 4,
    max_teams: 4,
    start_date: day(-20),
    description: 'Liga de pádel mixto nivel intermedio. Una jornada por semana, ida y vuelta.',
    rules: 'Partidos al mejor de 3 sets (el tercero puede ser súper tie-break a 10). El equipo local reserva pista en el horario común. Si hay desacuerdo, hablad con la organizadora.',
  });
  const enrolling = base({
    id: 'comp-invierno',
    name: 'Liga Pádel Valencia · Invierno',
    ...org('luis'),
    start_date: day(5),
    blackout_ranges: [{ from: day(20), to: day(40), label: 'Navidad' }],
    description: 'Nueva liga de invierno, solo ida. ¡Faltan equipos!',
    rules: 'Los equipos deben tener 2 jugadores activos. Un partido por semana.',
  });
  const priv = base({
    id: 'comp-amigos',
    name: 'Copa Amigos (privada)',
    ...org('marta'),
    access: 'private',
    access_code: '123456',
    booking_mode: 'organizer',
    min_teams: 2,
    max_teams: 6,
    start_date: day(10),
    description: 'Liga cerrada: solo se entra con el código de invitación.',
  });
  const tennis = base({
    id: 'comp-tenis',
    name: 'Liga Tenis Valencia',
    ...org('pablo'),
    sport: 'tennis',
    gender: 'male',
    level: 2,
    level_tolerance: 0,
    center_id: 'c-ruzafa',
    min_teams: 2,
    max_teams: 8,
    start_date: day(14),
    requires_approval: true,
    description: 'Liga individual masculina. Las inscripciones las aprueba el organizador.',
  });
  const lower = base({
    id: 'comp-segunda',
    name: 'Liga Pádel Valencia · Segunda división',
    ...org('ana'),
    level: 3,
    level_tolerance: 0.5,
    upper_competition_id: 'comp-otono',
    promote_count: 1,
    relegate_count: 1,
    min_teams: 4,
    max_teams: 6,
    start_date: day(20),
    description: 'Segunda división de la Liga Otoño: el primero asciende y el último de Primera desciende.',
  });
  const cup = base({
    id: 'comp-copa',
    name: 'Copa Pádel Valencia (eliminatorias)',
    ...org('marta'),
    type: 'tournament',
    booking_mode: 'organizer',
    min_teams: 4,
    max_teams: 16,
    start_date: day(2),
    description: 'Torneo de partido único: ganas y pasas, pierdes y quedas eliminado.',
  });
  const competitions = [running, enrolling, priv, tennis, lower, cup];

  const entry = (competition_id: string, team_id: string, status: CompetitionEntry['status'] = 'accepted'): CompetitionEntry => ({
    id: `e-${competition_id}-${team_id}`,
    competition_id,
    team_id,
    status,
    requested_by: teams.find((t) => t.id === team_id)!.captain_id,
    created_at: iso,
    updated_at: iso,
  });
  const entries: CompetitionEntry[] = [
    ...['t-smashers', 't-vibora', 't-ace', 't-rednet'].map((t) => entry('comp-otono', t)),
    ...['t-smashers', 't-vibora', 't-ace'].map((t) => entry('comp-invierno', t)), // falta 1 para el mínimo
    ...['t-smashers', 't-vibora', 't-ace', 't-rednet'].map((t) => entry('comp-copa', t)),
  ];

  /* ------------------------------- Partidos ----------------------------- */
  const drafts = buildLeagueGames(
    { id: running.id, start_date: running.start_date, double_round: running.double_round, type: 'league' },
    ['t-smashers', 't-vibora', 't-ace', 't-rednet'],
    seededRng(11),
  );
  const games: Game[] = drafts.map((d, i) => ({ ...d, id: `g-${i + 1}`, created_at: iso, updated_at: iso }));

  const result = (g: Game, sets: [number, number][], byHome: boolean, reportedAt: string, confirmed: boolean): GameResult => {
    const sc: SetScore[] = sets.map(([home, away]) => ({ home, away }));
    const v = validateSets(sc);
    return {
      sets: sc,
      winner_team_id: v.winner === 'home' ? g.home_team_id : g.away_team_id,
      walkover: false,
      walkover_reason: null,
      reported_by_team_id: byHome ? g.home_team_id : g.away_team_id,
      reported_at: reportedAt,
      confirmed_at: confirmed ? reportedAt : null,
      confirmed_by: confirmed ? 'rival' : null,
      dispute_reason: null,
    };
  };

  const scripts: [number, number][][] = [
    [[6, 3], [6, 4]],
    [[4, 6], [6, 3], [10, 7]],
    [[6, 2], [6, 1]],
    [[7, 5], [3, 6], [10, 8]],
    [[6, 4], [7, 6]],
    [[3, 6], [4, 6]],
  ];
  const allFlags = { announced_at: iso, booking_reminder_at: iso, match_reminder_at: iso, result_reminder_at: iso };
  const booking = (g: Game, startsAt: string, accepted: boolean, proposedAt: string) => ({
    center_id: 'c-turia',
    center_name: 'Club Pádel Turia',
    court: 'Pista 3',
    starts_at: startsAt,
    proposed_by_team_id: g.home_team_id,
    proposed_at: proposedAt,
    accepted_at: accepted ? proposedAt : null,
    accepted_by: accepted ? ('rival' as const) : null,
  });

  let s = 0;
  for (const g of games) {
    const weekStart = new Date(g.week_start + 'T00:00:00');
    const sameRound = games.filter((x) => x.round === g.round);
    const first = sameRound[0] === g;
    const played = toLocalIso(new Date(weekStart.getTime() + 2 * 86_400_000 + 20 * 3_600_000));

    if (g.round === 1 || (g.round === 2 && first)) {
      g.status = 'finished';
      g.booking = booking(g, played, true, iso);
      g.result = result(g, scripts[s++ % scripts.length], true, iso, true);
      g.flags = { ...allFlags };
    } else if (g.round === 2) {
      // jugado hace ~1 día; el local informó el resultado y el rival aún no lo ha confirmado
      const startedAt = toLocalIso(new Date(now.getTime() - 26 * 3_600_000));
      g.status = 'result_reported';
      g.booking = booking(g, startedAt, true, iso);
      g.result = result(g, scripts[s++ % scripts.length], true, new Date(now.getTime() - 20 * 3_600_000).toISOString(), false);
      g.flags = { ...allFlags };
    } else if (g.round === 3 && first) {
      g.status = 'booked';
      g.booking = booking(g, toLocalIso(new Date(weekStart.getTime() + 3 * 86_400_000 + 20 * 3_600_000)), true, iso);
    } else if (g.round === 3) {
      g.status = 'booking_proposed';
      g.booking = booking(g, toLocalIso(new Date(weekStart.getTime() + 4 * 86_400_000 + 19.5 * 3_600_000)), false, new Date(now.getTime() - 5 * 3_600_000).toISOString());
    }
  }

  const notifications: AppNotification[] = [];

  return { version: DB_VERSION, credentials, profiles, centers, teams, members, competitions, entries, games, notifications };
}
