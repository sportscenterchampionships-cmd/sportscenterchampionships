import type { NotificationTone, NotificationType } from '../../../src/app/models/app.interface.ts';

export interface NotifParams {
  team?: string;
  rival?: string;
  player?: string;
  competition?: string;
  round?: number;
  date?: string;
  place?: string;
  result?: string;
  reason?: string;
  count?: number;
  min?: number;
  isLocal?: boolean;
  organizerBooks?: boolean;
  roundName?: string;
}

export interface NotificationMeta {
  tone: NotificationTone;
  /** Si además de quedar registrada en la bandeja se envía push. */
  push: boolean;
  /** A quién se envía (documentación / matriz de notificaciones). */
  audience: string;
  title: (p: NotifParams) => string;
  body: (p: NotifParams) => string;
}

const withReason = (r?: string) => (r ? ` Motivo: ${r}.` : '');

/**
 * MATRIZ DE NOTIFICACIONES
 * Regla general: cada usuario solo recibe lo que afecta a SUS equipos o a SUS competiciones.
 *  - Gestión (solicitudes, bajas, disputas)  -> capitán / organizador
 *  - Información del partido                 -> todos los jugadores activos de los dos equipos
 */
export const NOTIFICATION_META: Record<NotificationType, NotificationMeta> = {
  team_join_request: {
    tone: 'info', push: true, audience: 'Capitán del equipo',
    title: () => 'Solicitud para unirse al equipo',
    body: (p) => `${p.player} quiere unirse a ${p.team}.`,
  },
  team_join_accepted: {
    tone: 'success', push: true, audience: 'Jugador solicitante',
    title: () => 'Solicitud aceptada',
    body: (p) => `Ya formas parte de ${p.team}.`,
  },
  team_join_rejected: {
    tone: 'warning', push: false, audience: 'Jugador solicitante',
    title: () => 'Solicitud rechazada',
    body: (p) => `${p.team} no ha aceptado tu solicitud.`,
  },
  team_new_member: {
    tone: 'info', push: true, audience: 'Jugadores activos del equipo',
    title: () => 'Nuevo compañero',
    body: (p) => `${p.player} se ha unido a ${p.team}.`,
  },
  team_member_left: {
    tone: 'warning', push: false, audience: 'Capitán del equipo',
    title: () => 'Baja en el equipo',
    body: (p) => `${p.player} ha dejado ${p.team}.`,
  },
  team_captain_changed: {
    tone: 'info', push: false, audience: 'Jugadores activos del equipo',
    title: () => 'Nuevo capitán',
    body: (p) => `${p.player} es ahora el capitán de ${p.team}.`,
  },
  competition_join_request: {
    tone: 'info', push: true, audience: 'Organizador',
    title: () => 'Solicitud de inscripción',
    body: (p) => `${p.team} solicita unirse a ${p.competition}.`,
  },
  competition_join_accepted: {
    tone: 'success', push: true, audience: 'Jugadores activos del equipo',
    title: () => 'Inscripción confirmada',
    body: (p) => `${p.team} ya está inscrito en ${p.competition}.`,
  },
  competition_join_rejected: {
    tone: 'warning', push: true, audience: 'Jugadores activos del equipo',
    title: () => 'Inscripción rechazada',
    body: (p) => `${p.team} no ha sido aceptado en ${p.competition}.`,
  },
  competition_team_joined: {
    tone: 'info', push: false, audience: 'Organizador',
    title: () => 'Nuevo equipo inscrito',
    body: (p) => `${p.team} se ha inscrito en ${p.competition} (${p.count} equipos).`,
  },
  competition_team_withdrawn: {
    tone: 'warning', push: true, audience: 'Organizador y equipos rivales afectados',
    title: () => 'Baja en la competición',
    body: (p) => `${p.team} se ha dado de baja de ${p.competition}.`,
  },
  competition_team_removed: {
    tone: 'warning', push: true, audience: 'Jugadores activos del equipo retirado',
    title: () => 'Equipo retirado de la competición',
    body: (p) => `${p.team} ya no participa en ${p.competition}.${withReason(p.reason)}`,
  },
  competition_min_teams_missing: {
    tone: 'warning', push: true, audience: 'Organizador',
    title: () => 'Faltan equipos para empezar',
    body: (p) => `${p.competition} debía empezar, pero hay ${p.count} equipos y el mínimo es ${p.min}. Empezará cuando se alcance.`,
  },
  competition_started: {
    tone: 'success', push: true, audience: 'Jugadores de todos los equipos inscritos',
    title: () => '¡Empieza la competición!',
    body: (p) => `${p.competition} ya tiene calendario. Consulta tus jornadas.`,
  },
  competition_finished: {
    tone: 'success', push: true, audience: 'Jugadores de todos los equipos inscritos',
    title: () => 'Competición finalizada',
    body: (p) => `${p.competition} ha terminado. Consulta la clasificación final.`,
  },
  competition_cancelled: {
    tone: 'error', push: true, audience: 'Jugadores de todos los equipos inscritos',
    title: () => 'Competición cancelada',
    body: (p) => `${p.competition} ha sido cancelada por el organizador.`,
  },
  game_announced: {
    tone: 'info', push: true, audience: 'Jugadores activos de los dos equipos',
    title: (p) => `Próximo partido · jornada ${p.round}`,
    body: (p) =>
      `${p.team} vs ${p.rival}, semana del ${p.date}. ` +
      (p.organizerBooks
        ? 'El organizador reservará la pista y os avisará.'
        : p.isLocal
          ? 'Eres local: reserva pista en el horario común y regístralo en la app.'
          : 'El equipo local reservará la pista.'),
  },
  booking_reminder: {
    tone: 'warning', push: true, audience: 'Jugadores del equipo local',
    title: () => 'Reserva pendiente',
    body: (p) => `Aún no has informado de la pista para ${p.team} vs ${p.rival} (jornada ${p.round}).`,
  },
  booking_proposed: {
    tone: 'warning', push: true, audience: 'Jugadores del equipo visitante',
    title: () => 'Reserva por confirmar',
    body: (p) => `${p.rival} ha reservado en ${p.place} el ${p.date}. Acéptala o propón otra.`,
  },
  booking_accepted: {
    tone: 'success', push: true, audience: 'Jugadores del equipo local',
    title: () => 'Reserva aceptada',
    body: (p) => `${p.rival} ha aceptado la reserva del ${p.date} en ${p.place}.`,
  },
  booking_auto_accepted: {
    tone: 'info', push: false, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Reserva aceptada automáticamente',
    body: (p) => `Sin respuesta del rival, se da por aceptada la reserva del ${p.date} en ${p.place}.`,
  },
  booking_rejected: {
    tone: 'warning', push: true, audience: 'Jugadores del equipo local',
    title: () => 'Reserva rechazada',
    body: (p) => `${p.rival} no acepta la reserva.${withReason(p.reason)} Propón otro horario.`,
  },
  match_reminder: {
    tone: 'info', push: true, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Partido mañana',
    body: (p) => `${p.team} vs ${p.rival} · ${p.date} · ${p.place}.`,
  },
  result_reminder: {
    tone: 'warning', push: true, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Introduce el resultado',
    body: (p) => `¿Cómo fue ${p.team} vs ${p.rival}? Cualquiera de los dos equipos puede informar.`,
  },
  result_reported: {
    tone: 'warning', push: true, audience: 'Jugadores del equipo que no informó',
    title: () => 'Resultado por confirmar',
    body: (p) => `${p.rival} informa: ${p.result}. Confírmalo o discútelo.`,
  },
  result_confirmed: {
    tone: 'success', push: false, audience: 'Jugadores del equipo que informó',
    title: () => 'Resultado confirmado',
    body: (p) => `${p.rival} ha confirmado el resultado (${p.result}).`,
  },
  result_auto_confirmed: {
    tone: 'info', push: false, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Resultado confirmado automáticamente',
    body: (p) => `Sin respuesta del rival, se da por bueno ${p.result} en ${p.team} vs ${p.rival}.`,
  },
  result_disputed: {
    tone: 'error', push: true, audience: 'Organizador y equipo que informó',
    title: () => 'Resultado en disputa',
    body: (p) => `Hay desacuerdo en ${p.team} vs ${p.rival} (${p.competition}).${withReason(p.reason)}`,
  },
  result_set_by_organizer: {
    tone: 'info', push: true, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Resultado fijado por el organizador',
    body: (p) => `${p.team} vs ${p.rival}: ${p.result}.`,
  },
  no_show_reported: {
    tone: 'warning', push: true, audience: 'Organizador y equipo denunciado',
    title: () => 'Incomparecencia denunciada',
    body: (p) => `${p.team} denuncia que ${p.rival} no se presentó (${p.competition}).`,
  },
  no_show_confirmed: {
    tone: 'error', push: true, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Incomparecencia confirmada',
    body: (p) => `${p.team} vs ${p.rival}: derrota por no presentarse.`,
  },
  no_show_rejected: {
    tone: 'info', push: false, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Incomparecencia no aceptada',
    body: (p) => `El organizador no da por válida la incomparecencia en ${p.team} vs ${p.rival}.`,
  },
  game_overdue: {
    tone: 'warning', push: true, audience: 'Organizador',
    title: () => 'Partido fuera de plazo',
    body: (p) => `${p.team} vs ${p.rival} (jornada ${p.round}, ${p.competition}) sigue sin jugarse.`,
  },
  game_rest: {
    tone: 'info', push: false, audience: 'Equipos rivales de un equipo dado de baja',
    title: () => 'Descansas esta jornada',
    body: (p) => `${p.rival} se ha dado de baja: en la jornada ${p.round} no juegas.`,
  },
  booking_assigned: {
    tone: 'success', push: true, audience: 'Jugadores activos de los dos equipos',
    title: () => 'Pista asignada',
    body: (p) => `El organizador ha reservado ${p.place} el ${p.date} para ${p.team} vs ${p.rival}.`,
  },
  organizer_booking_needed: {
    tone: 'warning', push: true, audience: 'Organizador',
    title: () => 'Partido sin pista',
    body: (p) => `${p.team} vs ${p.rival} (jornada ${p.round}, ${p.competition}) necesita reserva.`,
  },
  game_postponed: {
    tone: 'warning', push: true, audience: 'Equipo rival y organizador (los dos equipos si lo aplaza el organizador)',
    title: () => 'Partido aplazado',
    body: (p) => `${p.team} vs ${p.rival} pasa a la semana del ${p.date}.${withReason(p.reason)}`,
  },
  postponement_forfeit: {
    tone: 'error', push: true, audience: 'Jugadores de los dos equipos y organizador',
    title: () => 'Derrota por aplazamiento',
    body: (p) => `${p.team} pierde contra ${p.rival}: aplazó el partido y no se jugó dentro del plazo de un mes.`,
  },
  team_expelled: {
    tone: 'error', push: true, audience: 'Jugadores del equipo expulsado y organizador',
    title: () => 'Equipo expulsado',
    body: (p) => `${p.team} queda fuera de ${p.competition}: ${p.reason ?? 'demasiadas incomparecencias'}.`,
  },
  tournament_advanced: {
    tone: 'success', push: true, audience: 'Jugadores del equipo que pasa de ronda',
    title: () => '¡Pasáis de ronda!',
    body: (p) => `${p.team} avanza en ${p.competition}: ${p.roundName}.`,
  },
  tournament_eliminated: {
    tone: 'info', push: true, audience: 'Jugadores del equipo eliminado',
    title: () => 'Eliminados',
    body: (p) => `${p.team} queda eliminado de ${p.competition}.`,
  },
  competition_reopened: {
    tone: 'info', push: true, audience: 'Jugadores de todos los equipos inscritos',
    title: () => 'Competición reabierta',
    body: (p) => `${p.competition} se ha reabierto.`,
  },
  division_promoted: {
    tone: 'success', push: true, audience: 'Jugadores del equipo que asciende',
    title: () => '¡Ascenso!',
    body: (p) => `${p.team} asciende y jugará en ${p.competition}.`,
  },
  division_relegated: {
    tone: 'warning', push: true, audience: 'Jugadores del equipo que desciende',
    title: () => 'Descenso',
    body: (p) => `${p.team} desciende y jugará en ${p.competition}.`,
  },
  division_stays: {
    tone: 'info', push: false, audience: 'Jugadores del equipo que continúa',
    title: () => 'Nueva temporada',
    body: (p) => `${p.team} continúa en ${p.competition}.`,
  },
};

export function buildNotification(type: NotificationType, params: NotifParams) {
  const meta = NOTIFICATION_META[type];
  return { title: meta.title(params), body: meta.body(params), push: meta.push, tone: meta.tone };
}

export const notificationTone = (type: NotificationType): NotificationTone => NOTIFICATION_META[type].tone;
