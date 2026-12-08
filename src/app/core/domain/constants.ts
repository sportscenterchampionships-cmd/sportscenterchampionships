import { DayKey, Gender, Level, SportKey, ZoneKey } from '../../models/app.interface';

export interface SportDef {
  key: SportKey | 'basket' | 'football';
  name: string;
  image: string;
  color: string;
  active: boolean;
}

export const SPORTS: SportDef[] = [
  { key: 'padel', name: 'Pádel', image: 'assets/images/sports/padel/padel-player-man.jpeg', color: 'color-padel', active: true },
  { key: 'tennis', name: 'Tenis', image: 'assets/images/sports/tennis/tennis-player-woman.jpeg', color: 'color-tenis', active: true },
  { key: 'basket', name: 'Baloncesto', image: 'assets/images/sports/basket/basket-player-man.jpeg', color: 'color-baloncesto', active: false },
  { key: 'football', name: 'Fútbol', image: 'assets/images/sports/football/football-player-woman.jpeg', color: 'color-futbol', active: false },
];

export const ACTIVE_SPORTS = SPORTS.filter((s) => s.active) as (SportDef & { key: SportKey })[];

export const SPORT_LABEL: Record<SportKey, string> = { padel: 'Pádel', tennis: 'Tenis' };

export const SPORT_IMAGE: Record<SportKey, string> = {
  padel: 'assets/images/sports/padel/padel-field-1.jpeg',
  tennis: 'assets/images/sports/tennis/tennis-field-1.jpeg',
};

/* ------------------------------- Niveles -------------------------------
 * Pádel: de 2 a 5 en pasos de 0,25.   Tenis: 1 Principiante · 2 Intermedio · 3 Avanzado · 4 Competición.
 */
export const LEVEL_SCALE: Record<SportKey, { min: number; max: number; step: number }> = {
  padel: { min: 2, max: 5, step: 0.25 },
  tennis: { min: 1, max: 4, step: 1 },
};

export const TENNIS_LEVEL_LABEL: Record<number, string> = { 1: 'Principiante', 2: 'Intermedio', 3: 'Avanzado', 4: 'Competición' };

export interface LevelDef {
  value: number;
  label: string;
}

const fmtNum = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function levelLabel(sport: SportKey, level: number): string {
  return sport === 'tennis' ? TENNIS_LEVEL_LABEL[level] ?? String(level) : fmtNum(level);
}

export function levelOptions(sport: SportKey): LevelDef[] {
  const { min, max, step } = LEVEL_SCALE[sport];
  const out: LevelDef[] = [];
  for (let v = min; v <= max + 1e-9; v += step) {
    const value = Math.round(v * 100) / 100;
    out.push({ value, label: levelLabel(sport, value) });
  }
  return out;
}

export function isValidLevel(sport: SportKey, level: unknown): level is number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return false;
  const { min, max, step } = LEVEL_SCALE[sport];
  if (level < min || level > max) return false;
  return Math.abs(Math.round((level - min) / step) * step - (level - min)) < 1e-9;
}

/** Diferencia máxima de nivel permitida por defecto al apuntarse. */
export function defaultTolerance(sport: SportKey): number {
  return sport === 'padel' ? 0.5 : 0;
}

export function toleranceOptions(sport: SportKey): LevelDef[] {
  return sport === 'padel'
    ? [0, 0.25, 0.5, 0.75, 1].map((v) => ({ value: v, label: v === 0 ? 'Nivel exacto' : `± ${fmtNum(v)}` }))
    : [0, 1].map((v) => ({ value: v, label: v === 0 ? 'Nivel exacto' : '± 1 nivel' }));
}

export function isValidTolerance(sport: SportKey, t: unknown): t is number {
  return typeof t === 'number' && toleranceOptions(sport).some((o) => Math.abs(o.value - t) < 1e-9);
}

/** Texto del rango admitido: «Intermedio» o «entre 3,00 y 4,00». */
export function levelRangeText(sport: SportKey, level: number, tolerance: number): string {
  if (tolerance <= 0) return levelLabel(sport, level);
  const { min, max } = LEVEL_SCALE[sport];
  return `entre ${levelLabel(sport, Math.max(min, level - tolerance))} y ${levelLabel(sport, Math.min(max, level + tolerance))}`;
}

export const GENDERS: { value: Gender; label: string }[] = [
  { value: 'mixed', label: 'Mixto' },
  { value: 'male', label: 'Masculino' },
  { value: 'female', label: 'Femenino' },
];

export const GENDER_LABEL: Record<Gender, string> = { mixed: 'Mixto', male: 'Masculino', female: 'Femenino' };

export const ZONES: { key: ZoneKey; label: string }[] = [
  { key: 'valencia', label: 'Valencia' },
  { key: 'paterna', label: 'Paterna y alrededores' },
];

export const ZONE_LABEL: Record<ZoneKey, string> = { valencia: 'Valencia', paterna: 'Paterna y alrededores' };

export const DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Lunes' },
  { key: 'tue', label: 'Martes' },
  { key: 'wed', label: 'Miércoles' },
  { key: 'thu', label: 'Jueves' },
  { key: 'fri', label: 'Viernes' },
  { key: 'sat', label: 'Sábado' },
  { key: 'sun', label: 'Domingo' },
];

/** Jugadores mínimos para que un equipo pueda inscribirse en una competición. */
export const MIN_PLAYERS: Record<SportKey, number> = { padel: 2, tennis: 1 };

/**
 * Reglas de negocio con los valores por defecto acordados.
 * Estas mismas constantes las usará más adelante el backend (pg_cron / Edge Functions).
 */
export const RULES = {
  /** Días de antelación con los que se avisa de cada partido (y mínimo entre inicio de liga y 1ª jornada). */
  ANNOUNCE_DAYS_BEFORE: 7,
  /** Recordatorio al equipo local si aún no ha informado de la reserva. */
  BOOKING_REMINDER_DAYS_BEFORE: 3,
  /** Si el rival no responde a la reserva, se da por aceptada pasadas estas horas. */
  BOOKING_AUTO_ACCEPT_HOURS: 48,
  /** Si el rival no confirma ni discute el resultado, se da por bueno pasadas estas horas. */
  RESULT_AUTO_CONFIRM_HOURS: 48,
  /** Una incomparecencia denunciada se confirma sola pasadas estas horas si el organizador no actúa. */
  NO_SHOW_AUTO_CONFIRM_HOURS: 72,
  /** Aviso el día anterior al partido. */
  MATCH_REMINDER_HOURS_BEFORE: 24,
  /** Horas tras el inicio del partido en que se recuerda introducir el resultado. */
  RESULT_REMINDER_HOURS_AFTER: 2,
  /** Minutos de cortesía antes de poder denunciar una incomparecencia. */
  NO_SHOW_WAIT_MINUTES: 15,
  /** Días de margen tras terminar la semana de la jornada antes de avisar al organizador. */
  GRACE_DAYS: 7,
  /** Solape mínimo entre disponibilidades para proponer un hueco. */
  MIN_OVERLAP_MINUTES: 90,
  /** Aplazar un partido: como máximo hasta este nº de días después de su semana original. */
  POSTPONE_MAX_DAYS: 30,
  /** Incomparecencias seguidas que expulsan a un equipo de la competición. */
  NO_SHOW_CONSECUTIVE_LIMIT: 2,
  /** Incomparecencias totales que expulsan a un equipo de la competición. */
  NO_SHOW_TOTAL_LIMIT: 3,
  /** Disponibilidad mínima de un equipo. */
  MIN_AVAILABILITY_DAYS: 3,
  MIN_AVAILABILITY_MINUTES: 120,
  /** Torneos de eliminatorias. */
  TOURNAMENT_MIN_TEAMS: 4,
  TOURNAMENT_MAX_TEAMS: 16,
  MAX_BLACKOUT_RANGES: 10,
  /** Mejor de 3 sets (el tercero puede ser un súper tie-break). */
  BEST_OF: 3,
  /** Puntuación del walkover (derrota por incomparecencia). */
  WALKOVER_SETS: 2,
} as const;

export const COMPETITION_STATUS_LABEL = {
  enrolling: 'Inscripción abierta',
  running: 'En curso',
  finished: 'Finalizada',
  cancelled: 'Cancelada',
} as const;

/** Puntos por defecto de una liga: victoria 3 · empate 0 · derrota 1. */
export const DEFAULT_POINTS = { win: 3, draw: 0, loss: 1 } as const;

export const BOOKING_MODE_LABEL = { teams: 'Los equipos (el local reserva)', organizer: 'El organizador reserva' } as const;

export const COMPETITION_TYPE_LABEL = { league: 'Liga', tournament: 'Torneo' } as const;
