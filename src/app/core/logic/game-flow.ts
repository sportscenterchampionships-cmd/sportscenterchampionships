import { Game, GameAction, GameStatus } from '../../models/app.interface';
import { RULES } from '../domain/constants';
import { addDays, addHours, hoursBetween, parseLocal, weekEnd } from './dates';

/**
 * Máquina de estados de un partido (funciones puras, sin acceso a datos).
 *
 *  scheduled ──propose_booking──▶ booking_proposed ──accept_booking──▶ booked
 *      ▲                               │ reject_booking                  │
 *      └───────────────────────────────┘                                 │ report_result
 *  (48 h sin respuesta: aceptación automática)                           ▼
 *                                                           result_reported
 *                                    confirm_result (o 48 h) ──▶ finished   ◀── dispute_result ──▶ disputed
 *  report_no_show ──▶ no_show_reported ──confirm (o 72 h)──▶ walkover
 *  El organizador puede fijar/corregir cualquier resultado (organizer_set_result).
 */

export interface ViewerContext {
  /** Equipo del usuario que juega este partido (null si solo es organizador u observador). */
  myTeamId: string | null;
  isOrganizer: boolean;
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

export function availableActions(g: Game, ctx: ViewerContext, now: Date): GameAction[] {
  if (g.status === 'rest') return [];

  const out: GameAction[] = [];
  const isHome = ctx.myTeamId !== null && ctx.myTeamId === g.home_team_id;
  const isAway = ctx.myTeamId !== null && ctx.myTeamId === g.away_team_id;
  const participant = isHome || isAway;

  if (isHome && (g.status === 'scheduled' || g.status === 'booking_proposed')) out.push('propose_booking');
  if (isAway && g.status === 'booking_proposed') out.push('accept_booking', 'reject_booking');
  if (participant && canReportResult(g, now)) out.push('report_result');
  if (participant && g.status === 'result_reported' && g.result && g.result.reported_by_team_id !== ctx.myTeamId) {
    out.push('confirm_result', 'dispute_result');
  }
  if (participant && canReportNoShow(g, now)) out.push('report_no_show');

  if (ctx.isOrganizer) {
    out.push('organizer_set_result');
    if (g.status === 'no_show_reported') out.push('confirm_no_show', 'reject_no_show');
  }
  return out;
}

/* ---------------------------- Transiciones automáticas ---------------------------- */

export type AutoTransition = 'auto_accept_booking' | 'auto_confirm_result' | 'auto_confirm_no_show';

export function dueAutoTransitions(g: Game, now: Date): AutoTransition[] {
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

export type ReminderKind = 'announce' | 'booking_reminder' | 'match_reminder' | 'result_reminder' | 'overdue';

export function dueReminders(g: Game, now: Date): ReminderKind[] {
  const out: ReminderKind[] = [];
  const t = now.getTime();
  const week = parseLocal(g.week_start);

  if (isOpen(g) && !g.flags.announced_at && t >= addDays(week, -RULES.ANNOUNCE_DAYS_BEFORE).getTime()) {
    out.push('announce');
  }
  if (g.status === 'scheduled' && !g.flags.booking_reminder_at && t >= addDays(week, -RULES.BOOKING_REMINDER_DAYS_BEFORE).getTime()) {
    out.push('booking_reminder');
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
  confirm_no_show: 'Confirmar incomparecencia',
  reject_no_show: 'Rechazar incomparecencia',
};

const PRIORITY: GameAction[] = [
  'accept_booking',
  'confirm_result',
  'propose_booking',
  'report_result',
  'confirm_no_show',
];

/** Acción principal que se destaca en las tarjetas (solo acciones "de jugador" o de resolución). */
export function primaryAction(actions: GameAction[]): GameAction | null {
  return PRIORITY.find((a) => actions.includes(a)) ?? null;
}
