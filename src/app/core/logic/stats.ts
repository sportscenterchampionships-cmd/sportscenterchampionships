import { Game, StandingRow, TeamRef } from '../../models/app.interface';
import { isCounted, Scoring } from './standings';

export interface CompetitionStats {
  total_games: number;
  finished_games: number;
  progress_pct: number;
  home_win_pct: number | null;
  best_attack: { team: string; games_for: number } | null;
  best_defense: { team: string; games_against: number } | null;
  longest_streak: { team: string; length: number } | null;
  /** Puntos acumulados por equipo al final de cada jornada (para el gráfico). */
  points_by_round: { team_id: string; team: string; points: number[] }[];
  rounds: number;
}

export function competitionStats(teams: TeamRef[], games: Game[], rows: StandingRow[], scoring: Scoring): CompetitionStats {
  const playable = games.filter((g) => g.status !== 'rest');
  const counted = playable.filter(isCounted);
  const rounds = games.reduce((m, g) => Math.max(m, g.round), 0);

  const decided = counted.filter((g) => g.result.winner_team_id !== null);
  const homeWins = decided.filter((g) => g.result.winner_team_id === g.home_team_id).length;

  const played = rows.filter((r) => r.played > 0);
  const best = <K extends 'games_for' | 'games_against'>(key: K, dir: 1 | -1) =>
    played.length ? [...played].sort((a, b) => dir * (b[key] - a[key]))[0] : null;
  const attack = best('games_for', 1);
  const defense = played.length ? [...played].sort((a, b) => a.games_against - b.games_against)[0] : null;

  // racha de victorias más larga
  let streak: { team: string; length: number } | null = null;
  for (const t of teams) {
    let run = 0;
    for (const g of [...counted].filter((x) => x.home_team_id === t.id || x.away_team_id === t.id).sort((a, b) => a.round - b.round)) {
      if (g.result.winner_team_id === t.id) {
        run++;
        if (!streak || run > streak.length) streak = { team: t.name, length: run };
      } else run = 0;
    }
  }

  const points_by_round = teams.map((t) => {
    const pts: number[] = [];
    let acc = 0;
    for (let r = 1; r <= rounds; r++) {
      const g = counted.find((x) => x.round === r && (x.home_team_id === t.id || x.away_team_id === t.id));
      if (g) {
        const w = g.result.winner_team_id;
        acc += w === null ? scoring.points_draw : w === t.id ? scoring.points_win : scoring.points_loss;
      }
      pts.push(acc);
    }
    return { team_id: t.id, team: t.name, points: pts };
  });

  return {
    total_games: playable.length,
    finished_games: counted.length,
    progress_pct: playable.length ? Math.round((counted.length / playable.length) * 100) : 0,
    home_win_pct: decided.length ? Math.round((homeWins / decided.length) * 100) : null,
    best_attack: attack ? { team: attack.team, games_for: attack.games_for } : null,
    best_defense: defense ? { team: defense.team, games_against: defense.games_against } : null,
    longest_streak: streak,
    points_by_round,
    rounds,
  };
}
