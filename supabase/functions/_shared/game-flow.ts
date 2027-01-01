import type { BlackoutRange, BookingMode, Game, GameAction, GameStatus } from '../../../src/app/models/app.interface.ts';
import { RULES } from './rules.ts';
import { addDays, addHours, hoursBetween, parseLocal, toDateStr, weekEnd } from './dates.ts';
import { nextPlayableWeek } from './schedule.ts';

/**
 * Máquina de estados de un partido (funciones puras, sin acceso a datos).
 *
 *  scheduled ──propose_booking (local)──▶ booking_proposed ──accept_booking──▶ booked
 *      │  ▲                                     │ reject_booking                  │
 *      │  └─────────────────────────────────────┘                                 │ report_result
 *      └──organizer_book (si reserva el organizador)──────────────────────────▶ booked
 *                                                                                  ▼
 *                                                                          result_reported
 *                                    confirm_result (o 48 h) ──▶ finished   ◀── dispute_result ──▶ disputed
 *  report_no_show ──▶ no_show_reported ──confirm (o 72 h)──▶ walkover
 *  postpone: mueve el partido a otra semana (máx. 30 días tras la fecha original); si se pasa del
 *            plazo, pierde el equipo que aplazó (postponement_forfeit).
 *  El organizador puede fijar/corregir cualquier resultado (organizer_set_result).
 */

export interface ViewerContext {
  /** Equipo del usuario que juega este partido (null si solo es organizador u observador). */
  myTeamId: string | null;
  isOrganizer: boolean;
  /** Quién reserva las pistas en esta competición (por defecto, los equipos). */
  bookingMode?: BookingMode;
  /** Fechas sin juego de la competición. */
  blackouts?: readonly BlackoutRange[];
}

export function startsAt(g: Game): Date | null {
  return g.booking ? parseLocal(g.booking.starts_at) : null;
}

const OPEN: GameStatus[] = ['scheduled', 'booking_proposed', 'booked'];

export function isOpen(g: Game): boolean {
  return OPEN.includes(g.status);
}

export function isClosed(g: Game): boolean {
  return g.status === 'finished' || g.status === 'walkover' || g.status === 'rest';
}

export function canReportResult(g: Game, now: Date): boolean {
  if (!isOpen(g)) return false;
  const ref = startsAt(g) ?? parseLocal(g.week_start);
  return now.getTime() >= ref.getTime();
}

export function canReportNoShow(g: Game, now: Date): boolean {
  if (g.status === 'booked' && g.booking) {
    return now.getTime() >= addHours(parseLocal(g.booking.starts_at), RULES.NO_SHOW_WAIT_MINUTES / 60).getTime();
  }
  if (g.status === 'scheduled' || g.status === 'booking_proposed') {
    return now.getTime() > weekEnd(g.week_start).getTime();
  }
  return false;
}

/* ------------------------------- Aplazamientos ------------------------------- */

/** Último instante en que puede jugarse un partido aplazado: 30 días tras su semana original. */
export function postponeDeadline(g: Game): Date {
  const d = addDays(parseLocal(g.original_week_start), RULES.POSTPONE_MAX_DAYS);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
}

/** Semanas (lunes) a las que se puede mover el partido, sin pasar del plazo máximo. */
export function postponeOptions(g: Game, blackouts: readonly BlackoutRange[], now: Date): string[] {
  const deadline = postponeDeadline(g).getTime();
  const out: string[] = [];
  let week = nextPlayableWeek(toDateStr(addDays(parseLocal(g.week_start), 7)), blackouts);
  for (let guard = 0; guard < 12 && parseLocal(week).getTime() <= deadline; guard++) {
    if (weekEnd(week).getTime() >= now.getTime()) out.push(week);
    week = nextPlayableWeek(toDateStr(addDays(parseLocal(week), 7)), blackouts);
  }
  return out;
}

export function canPostpone(g: Game, blackouts: readonly BlackoutRange[], now: Date): boolean {
  return isOpen(g) && postponeOptions(g, blackouts, now).length > 0;
}

/* ------------------------------- Incomparecencias ------------------------------- */

export interface Strikes {
  consecutive: number;
  total: number;
}

/** Incomparecencias confirmadas de un equipo, en orden de jornada. */
export function noShowStrikes(games: Game[], teamId: string): Strikes {
  const closed = games
    .filter((g) => (g.home_team_id === teamId || g.away_team_id === teamId) && (g.status === 'finished' || g.status === 'walkover'))
    .sort((a, b) => a.round - b.round || a.week_start.localeCompare(b.week_start));
  let consecutive = 0;
  let total = 0;
  for (const g of closed) {
    const strike = g.status === 'walkover' && g.result?.walkover_reason === 'no_show' && g.result.winner_team_id !== teamId;
    if (strike) {
      total++;
      consecutive++;
    } else {
      consecutive = 0;
    }
  }
  return { consecutive, total };
}

/** Dos incomparecencias seguidas, o tres en total, expulsan al equipo de la competición. */
export function shouldExpel(s: Strikes): boolean {
  return s.consecutive >= RULES.NO_SHOW_CONSECUTIVE_LIMIT || s.total >= RULES.NO_SHOW_TOTAL_LIMIT;
}

/* ---------------------------------- Acciones ---------------------------------- */

export function availableActions(g: Game, ctx: ViewerContext, now: Date): GameAction[] {
  if (g.status === 'rest') return [];

  const mode = ctx.bookingMode ?? 'teams';
  const blackouts = ctx.blackouts ?? [];
  const out: GameAction[] = [];
  const isHome = ctx.myTeamId !== null && ctx.myTeamId === g.home_team_id;
  const isAway = ctx.myTeamId !== null && ctx.myTeamId === g.away_team_id;
  const participant = isHome || isAway;

  if (mode === 'teams') {
    if (isHome && (g.status === 'scheduled' || g.status === 'booking_proposed')) out.push('propose_booking');
    if (isAway && g.status === 'booking_proposed') out.push('accept_booking', 'reject_booking');
  }
  if (participant && canReportResult(g, now)) out.push('report_result');
  if (participant && g.status === 'result_reported' && g.result && g.result.reported_by_team_id !== ctx.myTeamId) {
    out.push('confirm_result', 'dispute_result');
  }
  if (participant && canReportNoShow(g, now)) out.push('report_no_show');
  if ((participant || ctx.isOrganizer) && canPostpone(g, blackouts, now)) out.push('postpone');

  if (ctx.isOrganizer) {
    if (mode === 'organizer') {
      const s = startsAt(g);
      if (g.status === 'scheduled' || (g.status === 'booked' && s && s.getTime() > now.getTime())) out.push('organizer_book');
    }
    out.push('organizer_set_result');
    if (g.status === 'no_show_reported') out.push('confirm_no_show', 'reject_no_show');
  }
  return out;
}

/* ---------------------------- Transiciones automáticas ---------------------------- */

export type AutoTransition = 'auto_accept_booking' | 'auto_confirm_result' | 'auto_confirm_no_show' | 'postponement_forfeit';

export function dueAutoTransitions(g: Game, now: Date): AutoTransition[] {
  // un partido aplazado que no se juega en el plazo máximo lo pierde el equipo que aplazó
  if (isOpen(g) && g.postponed_by_team_id && now.getTime() > postponeDeadline(g).getTime()) {
    return ['postponement_forfeit'];
  }
  const out: AutoTransition[] = [];
  if (g.status === 'booking_proposed' && g.booking && hoursBetween(g.booking.proposed_at, now) >= RULES.BOOKING_AUTO_ACCEPT_HOURS) {
    out.push('auto_accept_booking');
  }
  if (g.status === 'result_reported' && g.result && hoursBetween(g.result.reported_at, now) >= RULES.RESULT_AUTO_CONFIRM_HOURS) {
    out.push('auto_confirm_result');
  }
  if (g.status === 'no_show_reported' && g.no_show && hoursBetween(g.no_show.reported_at, now) >= RULES.NO_SHOW_AUTO_CONFIRM_HOURS) {
    out.push('auto_confirm_no_show');
  }
  return out;
}

/* -------------------------------- Recordatorios -------------------------------- */

export type ReminderKind = 'announce' | 'booking_reminder' | 'organizer_booking_needed' | 'match_reminder' | 'result_reminder' | 'overdue';

export function dueReminders(g: Game, now: Date, mode: BookingMode = 'teams'): ReminderKind[] {
  const out: ReminderKind[] = [];
  const t = now.getTime();
  const week = parseLocal(g.week_start);

  if (isOpen(g) && !g.flags.announced_at && t >= addDays(week, -RULES.ANNOUNCE_DAYS_BEFORE).getTime()) {
    out.push('announce');
  }
  if (g.status === 'scheduled' && !g.flags.booking_reminder_at && t >= addDays(week, -RULES.BOOKING_REMINDER_DAYS_BEFORE).getTime()) {
    out.push(mode === 'organizer' ? 'organizer_booking_needed' : 'booking_reminder');
  }
  const s = startsAt(g);
  if (g.status === 'booked' && s) {
    if (!g.flags.match_reminder_at && t >= addHours(s, -RULES.MATCH_REMINDER_HOURS_BEFORE).getTime() && t < s.getTime()) {
      out.push('match_reminder');
    }
    if (!g.flags.result_reminder_at && t >= addHours(s, RULES.RESULT_REMINDER_HOURS_AFTER).getTime()) {
      out.push('result_reminder');
    }
  }
  if (isOpen(g) && !g.flags.overdue_at && t > addDays(weekEnd(g.week_start), RULES.GRACE_DAYS).getTime()) {
    out.push('overdue');
  }
  return out;
}

/* ------------------------------------ Textos ------------------------------------ */

export const STATUS_LABEL: Record<GameStatus, string> = {
  scheduled: 'Pendiente de reserva',
  booking_proposed: 'Reserva por aceptar',
  booked: 'Reservado',
  result_reported: 'Resultado por confirmar',
  finished: 'Finalizado',
  disputed: 'Resultado en disputa',
  no_show_reported: 'No presentado (por confirmar)',
  walkover: 'No presentado',
  rest: 'Descansa',
};

export function statusBadgeClass(s: GameStatus): string {
  switch (s) {
    case 'finished':
    case 'walkover':
      return 'badge-completed';
    case 'booked':
    case 'booking_proposed':
      return 'badge-scheduled';
    case 'disputed':
      return 'badge-danger';
    case 'rest':
      return 'badge-muted';
    default:
      return 'badge-pending';
  }
}

export const ACTION_LABEL: Record<GameAction, string> = {
  propose_booking: 'Informar de la reserva',
  accept_booking: 'Responder a la reserva',
  reject_booking: 'Rechazar reserva',
  report_result: 'Introducir resultado',
  confirm_result: 'Confirmar resultado',
  dispute_result: 'Discutir resultado',
  report_no_show: 'Rival no presentado',
  organizer_set_result: 'Fijar resultado',
  organizer_book: 'Reservar pista',
  postpone: 'Aplazar partido',
  confirm_no_show: 'Confirmar incomparecencia',
  reject_no_show: 'Rechazar incomparecencia',
};

const PRIORITY: GameAction[] = ['accept_booking', 'confirm_result', 'propose_booking', 'report_result', 'confirm_no_show'];

/** Acción principal que se destaca en las tarjetas (solo acciones "de jugador" o de resolución). */
export function primaryAction(actions: GameAction[]): GameAction | null {
  return PRIORITY.find((a) => actions.includes(a)) ?? null;
}
