import { Competition, GameDraft } from '../../models/app.interface';
import { RULES } from '../domain/constants';
import { addDays, mondayOnOrAfter, parseLocal, toDateStr } from './dates';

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

/** Lunes de la primera jornada: al menos una semana después de la fecha de inicio (aviso con antelación). */
export function firstRoundWeekStart(startDate: string): string {
  const earliest = addDays(parseLocal(startDate), RULES.ANNOUNCE_DAYS_BEFORE);
  return toDateStr(mondayOnOrAfter(earliest));
}

export function weekStartOfRound(firstWeek: string, round: number): string {
  return toDateStr(addDays(parseLocal(firstWeek), 7 * (round - 1)));
}

/** Genera los partidos (sin id) de una liga a partir de los equipos inscritos. */
export function buildLeagueGames(
  competition: Pick<Competition, 'id' | 'start_date' | 'double_round' | 'type'>,
  teamIds: string[],
  rng?: Rng,
): GameDraft[] {
  if (competition.type !== 'league') {
    throw new Error('Por ahora solo se pueden generar calendarios de liga.');
  }
  const rounds = roundRobin(teamIds, competition.double_round, rng);
  const firstWeek = firstRoundWeekStart(competition.start_date);

  return rounds.flatMap((rd) =>
    rd.pairings.map(
      (p): GameDraft => ({
        competition_id: competition.id,
        round: rd.round,
        leg: p.leg,
        week_start: weekStartOfRound(firstWeek, rd.round),
        home_team_id: p.home,
        away_team_id: p.away,
        status: 'scheduled',
        booking: null,
        result: null,
        no_show: null,
        flags: {},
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
