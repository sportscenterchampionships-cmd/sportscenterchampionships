import type { BlackoutRange, Competition, GameDraft } from '../../../src/app/models/app.interface.ts';
import { RULES } from './rules.ts';
import { addDays, mondayOnOrAfter, parseLocal, toDateStr } from './dates.ts';

export interface Pairing {
  home: string;
  away: string;
  leg: 1 | 2;
}

export interface Round {
  round: number;
  pairings: Pairing[];
  rest: string | null; // equipo que descansa en la jornada (nº impar de equipos)
}

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ============================ Fechas sin juego ============================ */

/** ¿La fecha 'YYYY-MM-DD' cae dentro de algún rango sin juego? */
export function isBlackoutDay(date: string, blackouts: readonly BlackoutRange[]): boolean {
  return blackouts.some((b) => b.from <= date && date <= b.to);
}

/** Una semana (lunes a domingo) se salta del calendario si TODOS sus días están en rangos sin juego. */
export function isWeekBlocked(weekStart: string, blackouts: readonly BlackoutRange[]): boolean {
  if (!blackouts.length) return false;
  const start = parseLocal(weekStart);
  for (let i = 0; i < 7; i++) {
    if (!isBlackoutDay(toDateStr(addDays(start, i)), blackouts)) return false;
  }
  return true;
}

/** Primera semana jugable igual o posterior a `fromWeekStart`. */
export function nextPlayableWeek(fromWeekStart: string, blackouts: readonly BlackoutRange[]): string {
  let week = fromWeekStart;
  for (let guard = 0; guard < 400 && isWeekBlocked(week, blackouts); guard++) {
    week = toDateStr(addDays(parseLocal(week), 7));
  }
  return week;
}

/** Las n primeras semanas jugables a partir de `firstWeek`. */
export function playableWeeks(firstWeek: string, count: number, blackouts: readonly BlackoutRange[]): string[] {
  const out: string[] = [];
  let week = nextPlayableWeek(firstWeek, blackouts);
  for (let i = 0; i < count; i++) {
    out.push(week);
    week = nextPlayableWeek(toDateStr(addDays(parseLocal(week), 7)), blackouts);
  }
  return out;
}

/** Lunes de la primera jornada: al menos una semana después del inicio (aviso con antelación) y jugable. */
export function firstRoundWeekStart(startDate: string, blackouts: readonly BlackoutRange[] = []): string {
  const earliest = addDays(parseLocal(startDate), RULES.ANNOUNCE_DAYS_BEFORE);
  return nextPlayableWeek(toDateStr(mondayOnOrAfter(earliest)), blackouts);
}

/* ================================== Liga =================================== */

/**
 * Calendario "todos contra todos" por el método del círculo.
 * - Con nº impar de equipos, uno descansa cada jornada.
 * - Con ida y vuelta, la segunda vuelta repite las jornadas invirtiendo local/visitante.
 * - Si se pasa rng, el orden inicial de los equipos se baraja (sorteo).
 */
export function roundRobin(teamIds: string[], doubleRound: boolean, rng?: Rng): Round[] {
  if (teamIds.length < 2) return [];
  const base: (string | null)[] = rng ? shuffle(teamIds, rng) : [...teamIds];
  if (base.length % 2 === 1) base.push(null);

  const n = base.length;
  const rounds: Round[] = [];
  let arr = [...base];

  for (let r = 0; r < n - 1; r++) {
    const pairings: Pairing[] = [];
    let rest: string | null = null;

    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === null || b === null) {
        rest = a ?? b;
        continue;
      }
      // alterna local/visitante para equilibrar
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
      pairings.push(swap ? { home: b, away: a, leg: 1 } : { home: a, away: b, leg: 1 });
    }

    rounds.push({ round: r + 1, pairings, rest });
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  if (!doubleRound) return rounds;

  const second: Round[] = rounds.map((rd) => ({
    round: rd.round + (n - 1),
    pairings: rd.pairings.map((p) => ({ home: p.away, away: p.home, leg: 2 as const })),
    rest: rd.rest,
  }));
  return [...rounds, ...second];
}

/** Semana (lunes) de la ronda `round` (1 = primera), saltando las semanas sin juego. */
export function weekStartOfRound(firstWeek: string, round: number, blackouts: readonly BlackoutRange[] = []): string {
  return playableWeeks(firstWeek, round, blackouts)[round - 1];
}

type LeagueSource = Pick<Competition, 'id' | 'start_date' | 'double_round' | 'type'> & { blackout_ranges?: BlackoutRange[] };

const baseGame = (competition_id: string): Omit<GameDraft, 'round' | 'slot' | 'leg' | 'week_start' | 'original_week_start' | 'home_team_id' | 'away_team_id'> => ({
  competition_id,
  status: 'scheduled',
  booking: null,
  result: null,
  no_show: null,
  flags: {},
  postponements: [],
  postponed_by_team_id: null,
});

/** Genera los partidos (sin id) de una liga a partir de los equipos inscritos. */
export function buildLeagueGames(competition: LeagueSource, teamIds: string[], rng?: Rng): GameDraft[] {
  if (competition.type !== 'league') {
    throw new Error('Solo se pueden generar calendarios de liga con esta función.');
  }
  const blackouts = competition.blackout_ranges ?? [];
  const rounds = roundRobin(teamIds, competition.double_round, rng);
  const weeks = playableWeeks(firstRoundWeekStart(competition.start_date, blackouts), rounds.length, blackouts);

  return rounds.flatMap((rd) =>
    rd.pairings.map(
      (p): GameDraft => ({
        ...baseGame(competition.id),
        round: rd.round,
        slot: 0,
        leg: p.leg,
        week_start: weeks[rd.round - 1],
        original_week_start: weeks[rd.round - 1],
        home_team_id: p.home,
        away_team_id: p.away,
      }),
    ),
  );
}

/** Número de jornadas que tendrá una liga con n equipos. */
export function roundsCount(teams: number, doubleRound: boolean): number {
  if (teams < 2) return 0;
  const n = teams % 2 === 0 ? teams : teams + 1;
  return (n - 1) * (doubleRound ? 2 : 1);
}

/* ============================ Torneo (eliminatorias) ============================ */

export interface KnockoutPair {
  slot: number;
  home: string;
  away: string;
}

export interface BracketPlan {
  size: number; // potencia de 2 ≥ equipos
  totalRounds: number;
  byes: { slot: number; team_id: string }[];
  round1: KnockoutPair[];
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** Posiciones (parejas de la 1.ª ronda) que pasan directas, repartidas arriba y abajo del cuadro. */
function byeSlots(count: number, pairs: number): number[] {
  return Array.from({ length: count }, (_, i) => (i % 2 === 0 ? Math.floor(i / 2) : pairs - 1 - Math.floor(i / 2)));
}

/**
 * Plan del cuadro de un torneo de partido único.
 * Con un nº de equipos que no es potencia de 2, algunos equipos pasan directos a la 2.ª ronda (exentos).
 */
export function planBracket(teamIds: string[], rng?: Rng): BracketPlan {
  const n = teamIds.length;
  if (n < 2) throw new Error('Un torneo necesita al menos 2 equipos.');
  const size = nextPowerOfTwo(n);
  const pairs = size / 2;
  const order = rng ? shuffle(teamIds, rng) : [...teamIds];

  const byeCount = size - n;
  const slots = byeSlots(byeCount, pairs);
  const byeTeams = order.slice(0, byeCount);
  const playing = order.slice(byeCount);

  const byes = byeTeams.map((team_id, i) => ({ slot: slots[i], team_id }));
  const taken = new Set(slots);
  const round1: KnockoutPair[] = [];
  let k = 0;
  for (let slot = 0; slot < pairs; slot++) {
    if (taken.has(slot)) continue;
    round1.push({ slot, home: playing[k], away: playing[k + 1] });
    k += 2;
  }
  return { size, totalRounds: Math.log2(size), byes, round1 };
}

export function buildKnockoutGames(competitionId: string, round: number, weekStart: string, pairs: KnockoutPair[]): GameDraft[] {
  return pairs.map(
    (p): GameDraft => ({
      ...baseGame(competitionId),
      round,
      slot: p.slot,
      leg: 1,
      week_start: weekStart,
      original_week_start: weekStart,
      home_team_id: p.home,
      away_team_id: p.away,
    }),
  );
}

export function roundName(round: number, totalRounds: number): string {
  const remaining = totalRounds - round + 1;
  if (remaining === 1) return 'Final';
  if (remaining === 2) return 'Semifinales';
  if (remaining === 3) return 'Cuartos de final';
  if (remaining === 4) return 'Octavos de final';
  return `Ronda ${round}`;
}
