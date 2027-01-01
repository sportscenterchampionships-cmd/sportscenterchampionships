import { Competition, StandingRow } from '../../models/app.interface';

/**
 * DIVISIONES (ligas relacionadas)
 *
 * Una liga puede ser la división INFERIOR de otra (`upper_competition_id`). En la liga inferior se configura:
 *   - promote_count : cuántos equipos suyos ascienden a la superior
 *   - relegate_count: cuántos equipos de la superior descienden a ella
 * Una "escalera" es la cadena Primera → Segunda → Tercera... ordenada de arriba a abajo.
 */

export interface LadderEntry {
  competition: Competition;
  standings: StandingRow[];
}

export interface SeasonMove {
  team_id: string;
  kind: 'promoted' | 'relegated' | 'stays';
}

export interface SeasonPlan {
  competition_id: string;
  teams: SeasonMove[];
}

/** Ordena una lista de ligas relacionadas de la división más alta a la más baja. */
export function orderLadder(all: Competition[], anyId: string): Competition[] {
  const byId = new Map(all.map((c) => [c.id, c]));
  const start = byId.get(anyId);
  if (!start) return [];

  // subir hasta la división más alta
  let top = start;
  const seen = new Set<string>([top.id]);
  while (top.upper_competition_id && byId.has(top.upper_competition_id) && !seen.has(top.upper_competition_id)) {
    top = byId.get(top.upper_competition_id)!;
    seen.add(top.id);
  }

  // bajar por la cadena
  const out: Competition[] = [top];
  const visited = new Set<string>([top.id]);
  let cur = top;
  for (let guard = 0; guard < 50; guard++) {
    const lower = all.find((c) => c.upper_competition_id === cur.id && !visited.has(c.id));
    if (!lower) break;
    out.push(lower);
    visited.add(lower.id);
    cur = lower;
  }
  return out;
}

/** ¿Crearía un ciclo enlazar `lowerId` bajo `upperId`? */
export function wouldCreateCycle(all: Competition[], lowerId: string, upperId: string): boolean {
  const byId = new Map(all.map((c) => [c.id, c]));
  let cur = byId.get(upperId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    if (cur.id === lowerId) return true;
    seen.add(cur.id);
    cur = cur.upper_competition_id ? byId.get(cur.upper_competition_id) : undefined;
  }
  return false;
}

/**
 * Plan de la nueva temporada a partir de las clasificaciones finales (de arriba a abajo).
 * Los equipos expulsados o de baja no pasan a la temporada siguiente.
 */
export function planSeason(ladder: LadderEntry[]): SeasonPlan[] {
  const active = ladder.map((l) => l.standings.filter((r) => !r.exit).map((r) => r.team_id));

  const relegated = ladder.map((_, i) => {
    const lower = ladder[i + 1]?.competition;
    if (!lower) return [] as string[];
    const n = Math.min(lower.relegate_count, Math.max(0, active[i].length - 1));
    return n > 0 ? active[i].slice(-n) : [];
  });
  const promoted = ladder.map((entry, i) => {
    if (i === 0) return [] as string[];
    const n = Math.min(entry.competition.promote_count, Math.max(0, active[i].length - 1));
    return n > 0 ? active[i].slice(0, n) : [];
  });

  return ladder.map((entry, i) => {
    const stays = active[i].filter((t) => !relegated[i].includes(t) && !promoted[i].includes(t));
    return {
      competition_id: entry.competition.id,
      teams: [
        ...(promoted[i + 1] ?? []).map((team_id): SeasonMove => ({ team_id, kind: 'promoted' })),
        ...stays.map((team_id): SeasonMove => ({ team_id, kind: 'stays' })),
        ...(relegated[i - 1] ?? []).map((team_id): SeasonMove => ({ team_id, kind: 'relegated' })),
      ],
    };
  });
}

/** Nombre de la nueva temporada: «Liga X (T2)». */
export function nextSeasonName(name: string, nextSeason: number): string {
  return `${name.replace(/\s*\(T\d+\)\s*$/, '')} (T${nextSeason})`;
}
