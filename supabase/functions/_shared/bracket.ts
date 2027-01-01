import type { BracketInfo, Game, GameStatus } from '../../../src/app/models/app.interface.ts';
import { roundName } from './schedule.ts';
import type { KnockoutPair } from './schedule.ts';

export interface BracketMatch {
  slot: number;
  home: string | null;
  away: string | null;
  game_id: string | null;
  status: GameStatus | 'pending' | 'bye';
  winner: string | null;
}

export interface BracketRound {
  round: number;
  name: string;
  matches: BracketMatch[];
}

/** Equipo que pasa de ronda en un partido ya resuelto (o por descanso del rival). */
export function gameWinner(g: Game): string | null {
  if ((g.status === 'finished' || g.status === 'walkover') && g.result) return g.result.winner_team_id;
  if (g.status === 'rest') return g.flags.advances_team_id ?? null;
  return null;
}

/** Cuadro completo (rondas con sus partidos, incluidas las futuras por determinar). */
export function buildBracket(info: BracketInfo, games: Game[]): BracketRound[] {
  const totalRounds = Math.log2(info.size);
  const rounds: BracketRound[] = [];
  let prev: BracketMatch[] = [];

  for (let r = 1; r <= totalRounds; r++) {
    const count = info.size / 2 ** r;
    const matches: BracketMatch[] = [];

    for (let slot = 0; slot < count; slot++) {
      if (r === 1) {
        const bye = info.byes.find((b) => b.slot === slot);
        if (bye) {
          matches.push({ slot, home: bye.team_id, away: null, game_id: null, status: 'bye', winner: bye.team_id });
          continue;
        }
      }
      const game = games.find((g) => g.round === r && g.slot === slot);
      const fromHome = r > 1 ? prev[2 * slot]?.winner ?? null : null;
      const fromAway = r > 1 ? prev[2 * slot + 1]?.winner ?? null : null;
      matches.push({
        slot,
        home: game?.home_team_id ?? fromHome,
        away: game?.away_team_id ?? fromAway,
        game_id: game?.id ?? null,
        status: game ? game.status : 'pending',
        winner: game ? gameWinner(game) : null,
      });
    }

    rounds.push({ round: r, name: roundName(r, totalRounds), matches });
    prev = matches;
  }
  return rounds;
}

/** Ronda más avanzada que ya tiene partidos creados. */
export function currentRound(games: Game[]): number {
  return games.reduce((m, g) => Math.max(m, g.round), 0);
}

/**
 * Si la ronda `round` está completamente resuelta devuelve los emparejamientos de la siguiente
 * (o null si todavía falta algún partido, o si era la final).
 */
export function nextRoundPairs(info: BracketInfo, games: Game[], round: number): KnockoutPair[] | null {
  const rounds = buildBracket(info, games);
  const cur = rounds[round - 1];
  if (!cur || round >= rounds.length) return null;
  if (cur.matches.some((m) => m.winner === null)) return null;
  const pairs: KnockoutPair[] = [];
  for (let j = 0; j < cur.matches.length / 2; j++) {
    pairs.push({ slot: j, home: cur.matches[2 * j].winner!, away: cur.matches[2 * j + 1].winner! });
  }
  return pairs;
}

/** Ganador del torneo (si la final está resuelta). */
export function champion(info: BracketInfo, games: Game[]): string | null {
  const rounds = buildBracket(info, games);
  return rounds[rounds.length - 1]?.matches[0]?.winner ?? null;
}

/** Equipos eliminados al cerrarse una ronda: los participantes de la ronda que no pasan. */
export function eliminatedInRound(info: BracketInfo, games: Game[], round: number): string[] {
  const m = buildBracket(info, games)[round - 1]?.matches ?? [];
  return m.flatMap((x) => [x.home, x.away]).filter((t): t is string => !!t && !m.some((y) => y.winner === t));
}
