import { Competition, CompetitionEntry, SportCenter, Team } from '../../models/app.interface';
import { GENDER_LABEL, levelLabel, levelRangeText, MIN_PLAYERS, SPORT_LABEL, ZONE_LABEL } from '../domain/constants';

export interface EligibilityInput {
  team: Team;
  activeMemberIds: string[];
  competition: Competition;
  /** Inscripciones vigentes (pending/accepted) de la competición. */
  entries: CompetitionEntry[];
  /** Jugadores activos de cada equipo inscrito: teamId -> playerIds. */
  membersByTeam: ReadonlyMap<string, string[]>;
}

export interface Eligibility {
  ok: boolean;
  reasons: string[];
}

/** Compara en cuartos de punto para evitar errores de decimales. */
export function isLevelCompatible(teamLevel: number, competitionLevel: number, tolerance: number): boolean {
  return Math.round(Math.abs(teamLevel - competitionLevel) * 4) <= Math.round(tolerance * 4);
}

/**
 * Comprueba si un equipo puede inscribirse en una competición.
 * Se evalúan TODAS las reglas para devolver todos los motivos a la vez.
 */
export function checkEligibility(i: EligibilityInput): Eligibility {
  const { team, competition: c } = i;
  const reasons: string[] = [];

  if (c.status !== 'enrolling') reasons.push('La competición ya no admite inscripciones.');
  if (!team.active) reasons.push('El equipo está inactivo.');
  if (team.sport !== c.sport) reasons.push(`Es una competición de ${SPORT_LABEL[c.sport]}.`);
  if (team.sport === c.sport && !isLevelCompatible(team.level, c.level, c.level_tolerance)) {
    reasons.push(
      `El nivel del equipo (${levelLabel(team.sport, team.level)}) no encaja: la competición admite ${levelRangeText(c.sport, c.level, c.level_tolerance)}.`,
    );
  }
  // Una competición mixta es abierta a equipos mixtos, masculinos y femeninos.
  if (c.gender !== 'mixed' && team.gender !== c.gender) {
    reasons.push(`La categoría es ${GENDER_LABEL[c.gender].toLowerCase()}.`);
  }
  if (team.zone !== c.zone) reasons.push(`La zona de la competición es ${ZONE_LABEL[c.zone]}.`);

  const min = MIN_PLAYERS[team.sport];
  if (i.activeMemberIds.length < min) {
    reasons.push(`El equipo necesita al menos ${min} jugador${min > 1 ? 'es' : ''} activo${min > 1 ? 's' : ''}.`);
  }

  const live = i.entries.filter((e) => e.competition_id === c.id && (e.status === 'accepted' || e.status === 'pending'));
  if (live.some((e) => e.team_id === team.id)) reasons.push('El equipo ya está inscrito o tiene una solicitud pendiente.');

  const accepted = live.filter((e) => e.status === 'accepted').length;
  if (accepted >= c.max_teams) reasons.push('No quedan plazas.');

  // un jugador no puede estar en dos equipos de la misma competición
  const mine = new Set(i.activeMemberIds);
  const conflict = live.some(
    (e) => e.team_id !== team.id && (i.membersByTeam.get(e.team_id) ?? []).some((p) => mine.has(p)),
  );
  if (conflict) reasons.push('Alguno de los jugadores ya participa con otro equipo en esta competición.');

  return { ok: reasons.length === 0, reasons };
}

/** La zona de un equipo se deriva de su centro de juego. */
export function zoneOfCenter(center: SportCenter | null | undefined): Team['zone'] {
  return center?.zone ?? null;
}
