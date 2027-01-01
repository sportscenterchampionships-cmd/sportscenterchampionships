import { ExitReason, Game, GameResult, StandingRow, TeamRef } from '../../models/app.interface';
import { gamesInSet } from './result';

export interface Scoring {
  points_win: number;
  points_draw: number;
  points_loss: number;
}

/** Un partido cuenta para la clasificación si está cerrado con resultado. */
export function isCounted(g: Game): g is Game & { result: GameResult } {
  return (g.status === 'finished' || g.status === 'walkover') && g.result !== null;
}

interface Acc {
  team: TeamRef;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  sets_for: number;
  sets_against: number;
  games_for: number;
  games_against: number;
  form: ('W' | 'D' | 'L')[];
}

function outcome(g: Game & { result: GameResult }, teamId: string): 'W' | 'D' | 'L' {
  if (g.result.winner_team_id === null) return 'D';
  return g.result.winner_team_id === teamId ? 'W' : 'L';
}

/**
 * Clasificación calculada "al vuelo" a partir de los resultados (no se guarda en BD).
 * Desempates: puntos → enfrentamiento directo → diferencia de sets → diferencia de juegos
 *             → juegos a favor → nombre.
 */
export function computeStandings(
  teams: TeamRef[],
  games: Game[],
  scoring: Scoring,
  exits: ReadonlyMap<string, ExitReason> = new Map<string, ExitReason>(),
): StandingRow[] {
  const acc = new Map<string, Acc>();
  for (const t of teams) {
    acc.set(t.id, {
      team: t,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      points: 0,
      sets_for: 0,
      sets_against: 0,
      games_for: 0,
      games_against: 0,
      form: [],
    });
  }

  const counted = games.filter(isCounted).sort((a, b) => a.round - b.round);

  for (const g of counted) {
    const home = acc.get(g.home_team_id);
    const away = acc.get(g.away_team_id);
    if (!home || !away) continue;

    let sh = 0;
    let sa = 0;
    let gh = 0;
    let ga = 0;
    for (const s of g.result.sets) {
      if (s.home > s.away) sh++;
      else if (s.away > s.home) sa++;
      const gi = gamesInSet(s);
      gh += gi.home;
      ga += gi.away;
    }

    const apply = (a: Acc, teamId: string, sf: number, sag: number, gf: number, gag: number) => {
      a.played++;
      a.sets_for += sf;
      a.sets_against += sag;
      a.games_for += gf;
      a.games_against += gag;
      const o = outcome(g, teamId);
      a.form.push(o);
      if (o === 'W') {
        a.won++;
        a.points += scoring.points_win;
      } else if (o === 'D') {
        a.drawn++;
        a.points += scoring.points_draw;
      } else {
        a.lost++;
        a.points += scoring.points_loss;
      }
    };
    apply(home, g.home_team_id, sh, sa, gh, ga);
    apply(away, g.away_team_id, sa, sh, ga, gh);
  }

  const rows = [...acc.values()];

  const headToHead = (group: Acc[]): Map<string, number> => {
    const ids = new Set(group.map((a) => a.team.id));
    const pts = new Map<string, number>(group.map((a) => [a.team.id, 0]));
    for (const g of counted) {
      if (!ids.has(g.home_team_id) || !ids.has(g.away_team_id)) continue;
      for (const id of [g.home_team_id, g.away_team_id]) {
        const o = outcome(g, id);
        const add = o === 'W' ? scoring.points_win : o === 'D' ? scoring.points_draw : scoring.points_loss;
        pts.set(id, (pts.get(id) ?? 0) + add);
      }
    }
    return pts;
  };

  const byPoints = new Map<number, Acc[]>();
  for (const r of rows) byPoints.set(r.points, [...(byPoints.get(r.points) ?? []), r]);

  const h2h = new Map<string, number>();
  for (const group of byPoints.values()) {
    if (group.length > 1) headToHead(group).forEach((v, k) => h2h.set(k, v));
  }

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const hb = h2h.get(b.team.id) ?? 0;
    const ha = h2h.get(a.team.id) ?? 0;
    if (hb !== ha) return hb - ha;
    const sd = b.sets_for - b.sets_against - (a.sets_for - a.sets_against);
    if (sd !== 0) return sd;
    const gd = b.games_for - b.games_against - (a.games_for - a.games_against);
    if (gd !== 0) return gd;
    if (b.games_for !== a.games_for) return b.games_for - a.games_for;
    return a.team.name.localeCompare(b.team.name, 'es');
  });

  return rows.map((r, i) => ({
    position: i + 1,
    team_id: r.team.id,
    team: r.team.name,
    image: r.team.image,
    played: r.played,
    won: r.won,
    drawn: r.drawn,
    lost: r.lost,
    points: r.points,
    sets_for: r.sets_for,
    sets_against: r.sets_against,
    games_for: r.games_for,
    games_against: r.games_against,
    exit: exits.get(r.team.id) ?? null,
    form: r.form.slice(-5),
  }));
}
