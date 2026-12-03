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

export const LEVELS: { value: Level; label: string }[] = [
  { value: 1, label: 'Principiante' },
  { value: 2, label: 'Intermedio' },
  { value: 3, label: 'Avanzado' },
  { value: 4, label: 'Competición' },
];

export const LEVEL_LABEL: Record<Level, string> = { 1: 'Principiante', 2: 'Intermedio', 3: 'Avanzado', 4: 'Competición' };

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
  /** 0 = el nivel del equipo debe coincidir exactamente con el de la competición. */
  LEVEL_TOLERANCE: 0,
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

export const COMPETITION_TYPE_LABEL = { league: 'Liga', tournament: 'Torneo' } as const;
