import { inject, Injectable } from '@angular/core';
import { Competition, Game, GameAction, GameDetail, GameResult, GameView, Postponement, SetScore, Team } from '../../models/app.interface';
import { CompetitionsRepository, GamesRepository, ProfilesRepository, TeamsRepository } from '../../core/data/repositories';
import { Clock } from '../../core/data/clock';
import { RULES } from '../../core/domain/constants';
import { computeOverlap } from '../../core/logic/availability';
import { addDays, parseLocal, toDateStr, weekEnd } from '../../core/logic/dates';
import { isBlackoutDay } from '../../core/logic/schedule';
import { fmtDate, fmtDateTime } from '../../core/logic/format';
import {
  AutoTransition,
  availableActions,
  dueAutoTransitions,
  dueReminders,
  noShowStrikes,
  postponeDeadline,
  postponeOptions,
  ReminderKind,
  shouldExpel,
} from '../../core/logic/game-flow';
import { formatSets, validateSets, walkoverSets } from '../../core/logic/result';
import { AuthService } from '../auth/auth.service';
import { CompetitionService } from '../competition/competition.service';
import { AppError } from '../core/errors';
import { NotificationService } from '../notification/notification.service';

export interface BookingInput {
  center_id: string | null;
  center_name: string;
  court: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
}

export interface PostponeInput {
  to_week: string; // lunes de la nueva semana
  reason_type: 'injury' | 'schedule' | 'other';
  reason: string;
}

export type OrganizerResultInput = { sets: SetScore[] } | { walkover_absent: 'home' | 'away' };

interface Ctx {
  game: Game;
  comp: Competition;
  home: Team;
  away: Team;
  myTeamId: string | null;
  isOrg: boolean;
  uid: string;
}

/**
 * Todo el ciclo de vida de un partido: reserva de pista, aceptación, resultado, disputas,
 * incomparecencias y los procesos automáticos (avisos y aceptaciones por falta de respuesta).
 *
 * [BACKEND] Las acciones de jugador se convertirán en llamadas RPC (funciones de Postgres) que validan
 * el estado y los permisos; el proceso processDue() pasará a pg_cron. La lógica es la de core/logic.
 */
@Injectable({ providedIn: 'root' })
export class GameService {
  private games = inject(GamesRepository);
  private teams = inject(TeamsRepository);
  private comps = inject(CompetitionsRepository);
  private profiles = inject(ProfilesRepository);
  private competitionService = inject(CompetitionService);
  private auth = inject(AuthService);
  private notifs = inject(NotificationService);
  private clock = inject(Clock);

  private link(id: string) {
    return `/game/${id}`;
  }

  private async members(teamId: string): Promise<string[]> {
    return (await this.teams.listMembers(teamId)).filter((m) => m.status === 'active').map((m) => m.player_id);
  }

  private async myTeamIds(): Promise<Set<string>> {
    const uid = this.auth.userId();
    if (!uid) return new Set();
    return new Set((await this.teams.listMembershipsOfPlayer(uid)).filter((m) => m.status === 'active').map((m) => m.team_id));
  }

  /* ================================================================= vistas */

  private async toViews(list: Game[]): Promise<GameView[]> {
    if (!list.length) return [];
    const uid = this.auth.userId();
    const mine = await this.myTeamIds();
    const teams = await this.teams.getMany([...new Set(list.flatMap((g) => [g.home_team_id, g.away_team_id]))]);
    const comps = await this.comps.getMany([...new Set(list.map((g) => g.competition_id))]);
    const now = this.clock.now();

    return list.map((g): GameView => {
      const home = teams.find((t) => t.id === g.home_team_id);
      const away = teams.find((t) => t.id === g.away_team_id);
      const comp = comps.find((c) => c.id === g.competition_id);
      const myTeamId = mine.has(g.home_team_id) ? g.home_team_id : mine.has(g.away_team_id) ? g.away_team_id : null;
      const isOrg = !!uid && comp?.organizer_id === uid;
      const b = g.booking;
      return {
        game: g,
        home: { id: g.home_team_id, name: home?.name ?? 'Equipo', image: home?.image ?? null },
        away: { id: g.away_team_id, name: away?.name ?? 'Equipo', image: away?.image ?? null },
        competition_name: comp?.name ?? 'Competición',
        sport: comp?.sport ?? 'padel',
        my_team_id: myTeamId,
        actions:
          comp?.status === 'running' || comp?.status === 'finished'
            ? availableActions(g, { myTeamId, isOrganizer: isOrg, bookingMode: comp.booking_mode, blackouts: comp.blackout_ranges }, now)
            : [],
        location: b ? (b.court ? `${b.center_name} · ${b.court}` : b.center_name) : null,
        starts_at: b?.starts_at ?? null,
      };
    });
  }

  /** Mis partidos (con cualquiera de mis equipos). */
  async listMine(): Promise<GameView[]> {
    const ids = [...(await this.myTeamIds())];
    return this.toViews(await this.games.listByTeams(ids));
  }

  async listByCompetition(competitionId: string): Promise<GameView[]> {
    return this.toViews(await this.games.listByCompetition(competitionId));
  }

  /** Partidos que requieren una acción del organizador (disputas, incomparecencias y reservas si le corresponden). */
  async listNeedingOrganizer(): Promise<GameView[]> {
    const out: Game[] = [];
    for (const c of await this.competitionService.organizedRunning()) {
      const announced = addDays(this.clock.now(), RULES.ANNOUNCE_DAYS_BEFORE).getTime();
      out.push(
        ...(await this.games.listByCompetition(c.id)).filter(
          (g) =>
            g.status === 'disputed' ||
            g.status === 'no_show_reported' ||
            // si reserva el organizador, los partidos anunciados sin pista le tocan a él
            (c.booking_mode === 'organizer' && g.status === 'scheduled' && parseLocal(g.week_start).getTime() <= announced),
        ),
      );
    }
    return this.toViews(out);
  }

  async get(id: string): Promise<GameDetail> {
    const game = await this.games.get(id);
    if (!game) throw new AppError('Partido no encontrado.');
    const comp = await this.comps.get(game.competition_id);
    if (!comp) throw new AppError('Competición no encontrada.');
    const [home, away] = await Promise.all([this.teams.get(game.home_team_id), this.teams.get(game.away_team_id)]);
    if (!home || !away) throw new AppError('Equipo no encontrado.');

    const uid = this.auth.userId();
    const mine = await this.myTeamIds();
    const myTeamId = mine.has(home.id) ? home.id : mine.has(away.id) ? away.id : null;
    const isOrg = !!uid && comp.organizer_id === uid;

    if (!myTeamId && !isOrg) {
      const entries = await this.comps.listEntries(comp.id);
      const participates = entries.some((e) => (e.status === 'accepted' || e.status === 'withdrawn') && mine.has(e.team_id));
      if (!participates) throw new AppError('No tienes acceso a este partido.');
    }

    const view = (await this.toViews([game]))[0];
    let rivalPhone: string | null = null;
    if (myTeamId) {
      const rival = myTeamId === home.id ? away : home;
      rivalPhone = (await this.profiles.get(rival.captain_id))?.phone ?? null;
    }
    return {
      ...view,
      competition: comp,
      home_team: home,
      away_team: away,
      rival_phone: rivalPhone,
      is_organizer: isOrg,
      booking_mode: comp.booking_mode,
      postpone_options: postponeOptions(game, comp.blackout_ranges, this.clock.now()),
      postpone_deadline: toDateStr(postponeDeadline(game)),
      overlap: computeOverlap(home.availability, away.availability),
    };
  }

  /* ========================================================== acciones de jugador */

  private async prep(gameId: string, action: GameAction): Promise<Ctx> {
    const uid = this.auth.requireUserId();
    const game = await this.games.get(gameId);
    if (!game) throw new AppError('Partido no encontrado.');
    const comp = await this.comps.get(game.competition_id);
    if (!comp) throw new AppError('Competición no encontrada.');
    const [home, away] = await Promise.all([this.teams.get(game.home_team_id), this.teams.get(game.away_team_id)]);
    if (!home || !away) throw new AppError('Equipo no encontrado.');

    const mine = await this.myTeamIds();
    const myTeamId = mine.has(home.id) ? home.id : mine.has(away.id) ? away.id : null;
    const isOrg = comp.organizer_id === uid;

    const editable = comp.status === 'running' || (comp.status === 'finished' && isOrg && action === 'organizer_set_result');
    if (!editable) throw new AppError('La competición no está en curso.');

    if (!availableActions(game, { myTeamId, isOrganizer: isOrg, bookingMode: comp.booking_mode, blackouts: comp.blackout_ranges }, this.clock.now()).includes(action)) {
      throw new AppError('Esta acción no está disponible ahora mismo.');
    }
    return { game, comp, home, away, myTeamId, isOrg, uid };
  }

  private teamName(c: Ctx, teamId: string | null): string {
    return teamId === c.home.id ? c.home.name : c.away.name;
  }

  private async save(g: Game): Promise<void> {
    await this.games.update(g);
  }

  /** Valida el día y la hora de una reserva: futura, dentro de la semana (más margen) y fuera de las fechas sin juego. */
  private validateBooking(c: Ctx, input: BookingInput): { place: string; starts_at: string } {
    const place = input.center_name.trim();
    if (!place) throw new AppError('Indica el club donde está reservada la pista.');
    if (!input.date || !input.time) throw new AppError('Indica el día y la hora de la reserva.');

    const starts_at = `${input.date}T${input.time}`;
    const when = parseLocal(starts_at);
    if (Number.isNaN(when.getTime())) throw new AppError('Fecha u hora no válidas.');
    if (when.getTime() <= this.clock.now().getTime()) throw new AppError('La reserva debe ser en el futuro.');
    const from = parseLocal(c.game.week_start);
    const to = addDays(weekEnd(c.game.week_start), RULES.GRACE_DAYS);
    if (when < from || when > to) throw new AppError(`La reserva debe estar entre el ${fmtDate(c.game.week_start)} y el ${fmtDate(toDateStr(to))}.`);
    if (isBlackoutDay(input.date, c.comp.blackout_ranges)) throw new AppError('Ese día la competición no se juega (periodo sin juego).');
    return { place, starts_at };
  }

  /** El equipo local informa de la reserva; el rival debe aceptarla. */
  async proposeBooking(gameId: string, input: BookingInput): Promise<void> {
    const c = await this.prep(gameId, 'propose_booking');
    const { place, starts_at } = this.validateBooking(c, input);

    const g = c.game;
    g.booking = {
      center_id: input.center_id,
      center_name: place,
      court: input.court.trim() || null,
      starts_at,
      proposed_by_team_id: c.home.id,
      proposed_at: this.clock.iso(),
      accepted_at: null,
      accepted_by: null,
    };
    g.status = 'booking_proposed';
    delete g.flags.last_booking_rejection;
    await this.save(g);
    await this.notifs.notify(await this.members(c.away.id), 'booking_proposed', { rival: c.home.name, place, date: fmtDateTime(starts_at) }, this.link(g.id), [c.uid]);
  }

  /** Reserva hecha directamente por el organizador (modo "el organizador reserva"): queda confirmada. */
  async organizerBook(gameId: string, input: BookingInput): Promise<void> {
    const c = await this.prep(gameId, 'organizer_book');
    const { place, starts_at } = this.validateBooking(c, input);
    const now = this.clock.iso();

    const g = c.game;
    g.booking = {
      center_id: input.center_id,
      center_name: place,
      court: input.court.trim() || null,
      starts_at,
      proposed_by_team_id: c.home.id,
      proposed_at: now,
      accepted_at: now,
      accepted_by: 'organizer',
    };
    g.status = 'booked';
    // si se cambia la reserva, los recordatorios del partido vuelven a enviarse
    delete g.flags.match_reminder_at;
    delete g.flags.result_reminder_at;
    await this.save(g);
    const where = input.court.trim() ? `${place} · ${input.court.trim()}` : place;
    for (const [mine, other] of [[c.home, c.away], [c.away, c.home]] as const) {
      await this.notifs.notify(await this.members(mine.id), 'booking_assigned', { team: mine.name, rival: other.name, place: where, date: fmtDateTime(starts_at) }, this.link(g.id), [c.uid]);
    }
  }

  /**
   * Aplaza el partido a otra semana (lesión, falta de coincidencia de horarios...). Como máximo hasta 30 días
   * después de su semana original: si no se juega a tiempo, pierde el equipo que aplazó.
   */
  async postpone(gameId: string, input: PostponeInput): Promise<void> {
    const c = await this.prep(gameId, 'postpone');
    const options = postponeOptions(c.game, c.comp.blackout_ranges, this.clock.now());
    if (!options.includes(input.to_week)) {
      throw new AppError(`Solo puedes aplazarlo a una de estas semanas: ${options.map(fmtDate).join(', ')} (máximo ${RULES.POSTPONE_MAX_DAYS} días tras la fecha original).`);
    }
    const reason = input.reason.trim();
    if (input.reason_type === 'other' && reason.length < 3) throw new AppError('Explica brevemente el motivo del aplazamiento.');

    const g = c.game;
    const byTeam = c.myTeamId;
    const entry: Postponement = {
      requested_at: this.clock.iso(),
      by: byTeam ? 'team' : 'organizer',
      team_id: byTeam,
      reason_type: input.reason_type,
      reason: reason || (input.reason_type === 'injury' ? 'Lesión' : 'Sin coincidencia de horarios'),
      from_week: g.week_start,
      to_week: input.to_week,
    };
    g.postponements = [...g.postponements, entry];
    if (byTeam) g.postponed_by_team_id = byTeam;
    g.week_start = input.to_week;
    g.booking = null;
    g.status = 'scheduled';
    // el partido vuelve a empezar su ciclo de avisos
    g.flags = g.flags.advances_team_id ? { advances_team_id: g.flags.advances_team_id } : {};
    await this.save(g);

    const params = { team: c.home.name, rival: c.away.name, date: fmtDate(input.to_week), reason: entry.reason };
    const who = byTeam
      ? [c.comp.organizer_id, ...(await this.members(byTeam === c.home.id ? c.away.id : c.home.id))]
      : [...(await this.members(c.home.id)), ...(await this.members(c.away.id))];
    await this.notifs.notify(who, 'game_postponed', params, this.link(g.id), [c.uid]);
  }

  async respondBooking(gameId: string, accept: boolean, reason = ''): Promise<void> {
    const c = await this.prep(gameId, accept ? 'accept_booking' : 'reject_booking');
    const g = c.game;
    const b = g.booking!;
    const place = b.court ? `${b.center_name} · ${b.court}` : b.center_name;

    if (accept) {
      g.booking = { ...b, accepted_at: this.clock.iso(), accepted_by: 'rival' };
      g.status = 'booked';
      await this.save(g);
      await this.notifs.notify(await this.members(c.home.id), 'booking_accepted', { rival: c.away.name, place, date: fmtDateTime(b.starts_at) }, this.link(g.id), [c.uid]);
    } else {
      g.flags.last_booking_rejection = reason.trim() || undefined;
      g.booking = null;
      g.status = 'scheduled';
      await this.save(g);
      await this.notifs.notify(await this.members(c.home.id), 'booking_rejected', { rival: c.away.name, reason: reason.trim() }, this.link(g.id), [c.uid]);
    }
  }

  /** Cualquiera de los dos equipos informa del resultado; el rival lo confirma o lo discute. */
  async reportResult(gameId: string, sets: SetScore[]): Promise<void> {
    const c = await this.prep(gameId, 'report_result');
    const v = validateSets(sets);
    if (!v.ok) throw new AppError(v.error ?? 'Resultado no válido.');
    const g = c.game;
    g.result = {
      sets,
      winner_team_id: v.winner === 'home' ? g.home_team_id : g.away_team_id,
      walkover: false,
      walkover_reason: null,
      reported_by_team_id: c.myTeamId,
      reported_at: this.clock.iso(),
      confirmed_at: null,
      confirmed_by: null,
      dispute_reason: null,
    };
    g.status = 'result_reported';
    await this.save(g);
    const rivalId = c.myTeamId === c.home.id ? c.away.id : c.home.id;
    await this.notifs.notify(await this.members(rivalId), 'result_reported', { rival: this.teamName(c, c.myTeamId), result: formatSets(sets) }, this.link(g.id), [c.uid]);
  }

  async confirmResult(gameId: string): Promise<void> {
    const c = await this.prep(gameId, 'confirm_result');
    const g = c.game;
    g.result = { ...g.result!, confirmed_at: this.clock.iso(), confirmed_by: 'rival' };
    g.status = 'finished';
    await this.save(g);
    await this.notifs.notify(await this.members(g.result.reported_by_team_id ?? g.home_team_id), 'result_confirmed', { rival: this.teamName(c, c.myTeamId), result: formatSets(g.result.sets) }, this.link(g.id), [c.uid]);
    await this.competitionService.checkFinish(c.comp.id);
  }

  async disputeResult(gameId: string, reason: string): Promise<void> {
    const c = await this.prep(gameId, 'dispute_result');
    const g = c.game;
    g.result = { ...g.result!, dispute_reason: reason.trim() || null };
    g.status = 'disputed';
    await this.save(g);
    const reporter = g.result.reported_by_team_id ?? g.home_team_id;
    const who = [c.comp.organizer_id, ...(await this.members(reporter))];
    await this.notifs.notify(who, 'result_disputed', { team: c.home.name, rival: c.away.name, competition: c.comp.name, reason: reason.trim() }, this.link(g.id), [c.uid]);
  }

  /** Un equipo denuncia que el rival no se presentó; el organizador lo confirma (o pasadas 72 h se confirma solo). */
  async reportNoShow(gameId: string): Promise<void> {
    const c = await this.prep(gameId, 'report_no_show');
    const absent = c.myTeamId === c.home.id ? c.away : c.home;
    const g = c.game;
    g.no_show = { absent_team_id: absent.id, reported_by_team_id: c.myTeamId!, reported_at: this.clock.iso() };
    g.status = 'no_show_reported';
    await this.save(g);
    const who = [c.comp.organizer_id, ...(await this.members(absent.id))];
    await this.notifs.notify(who, 'no_show_reported', { team: this.teamName(c, c.myTeamId), rival: absent.name, competition: c.comp.name }, this.link(g.id), [c.uid]);
  }

  /* ========================================================== acciones del organizador */

  async organizerSetResult(gameId: string, input: OrganizerResultInput): Promise<void> {
    const c = await this.prep(gameId, 'organizer_set_result');
    const g = c.game;
    const now = this.clock.iso();
    let result: GameResult;

    if ('walkover_absent' in input) {
      const absentHome = input.walkover_absent === 'home';
      result = {
        sets: walkoverSets(input.walkover_absent),
        winner_team_id: absentHome ? g.away_team_id : g.home_team_id,
        walkover: true,
        walkover_reason: 'no_show',
        reported_by_team_id: null,
        reported_at: now,
        confirmed_at: now,
        confirmed_by: 'organizer',
        dispute_reason: null,
      };
      g.status = 'walkover';
    } else {
      const v = validateSets(input.sets);
      if (!v.ok) throw new AppError(v.error ?? 'Resultado no válido.');
      result = {
        sets: input.sets,
        winner_team_id: v.winner === 'home' ? g.home_team_id : g.away_team_id,
        walkover: false,
        walkover_reason: null,
        reported_by_team_id: null,
        reported_at: now,
        confirmed_at: now,
        confirmed_by: 'organizer',
        dispute_reason: null,
      };
      g.status = 'finished';
    }
    g.result = result;
    g.no_show = null;
    await this.save(g);

    const text = result.walkover ? 'derrota por no presentarse' : formatSets(result.sets);
    for (const [mine, other] of [[c.home, c.away], [c.away, c.home]] as const) {
      await this.notifs.notify(await this.members(mine.id), 'result_set_by_organizer', { team: mine.name, rival: other.name, result: text }, this.link(g.id), [c.uid]);
    }
    if (result.walkover) await this.enforceNoShowLimits(c.comp, result.winner_team_id === g.home_team_id ? g.away_team_id : g.home_team_id);
    await this.competitionService.checkFinish(c.comp.id);
  }

  async confirmNoShow(gameId: string): Promise<void> {
    const c = await this.prep(gameId, 'confirm_no_show');
    await this.applyNoShow(c.game, c.comp, c.home, c.away, 'organizer', c.uid);
  }

  async rejectNoShow(gameId: string): Promise<void> {
    const c = await this.prep(gameId, 'reject_no_show');
    const g = c.game;
    g.no_show = null;
    g.status = g.booking?.accepted_at ? 'booked' : g.booking ? 'booking_proposed' : 'scheduled';
    await this.save(g);
    for (const [mine, other] of [[c.home, c.away], [c.away, c.home]] as const) {
      await this.notifs.notify(await this.members(mine.id), 'no_show_rejected', { team: mine.name, rival: other.name }, this.link(g.id), [c.uid]);
    }
  }

  /* ============================================== transiciones comunes y automáticas */

  private async applyNoShow(g: Game, comp: Competition, home: Team, away: Team, by: 'organizer' | 'auto', actor: string | null): Promise<void> {
    const ns = g.no_show!;
    const absentSide = ns.absent_team_id === g.home_team_id ? 'home' : 'away';
    const now = this.clock.iso();
    g.result = {
      sets: walkoverSets(absentSide),
      winner_team_id: absentSide === 'home' ? g.away_team_id : g.home_team_id,
      walkover: true,
      walkover_reason: 'no_show',
      reported_by_team_id: ns.reported_by_team_id,
      reported_at: ns.reported_at,
      confirmed_at: now,
      confirmed_by: by === 'organizer' ? 'organizer' : 'auto',
      dispute_reason: null,
    };
    g.status = 'walkover';
    await this.save(g);
    for (const [mine, other] of [[home, away], [away, home]] as const) {
      await this.notifs.notify(await this.members(mine.id), 'no_show_confirmed', { team: mine.name, rival: other.name }, this.link(g.id), [actor]);
    }
    await this.enforceNoShowLimits(comp, ns.absent_team_id);
    await this.competitionService.checkFinish(comp.id);
  }

  /** Dos incomparecencias seguidas, o tres en total, expulsan al equipo de la liga. */
  private async enforceNoShowLimits(comp: Competition, absentTeamId: string): Promise<void> {
    if (comp.type !== 'league') return; // en un torneo, perder ya significa quedar eliminado
    const strikes = noShowStrikes(await this.games.listByCompetition(comp.id), absentTeamId);
    if (!shouldExpel(strikes)) return;
    const why =
      strikes.consecutive >= RULES.NO_SHOW_CONSECUTIVE_LIMIT
        ? `${RULES.NO_SHOW_CONSECUTIVE_LIMIT} incomparecencias seguidas`
        : `${RULES.NO_SHOW_TOTAL_LIMIT} incomparecencias en la competición`;
    await this.competitionService.expelTeam(comp.id, absentTeamId, why);
  }

  private async applyAuto(g: Game, kind: AutoTransition, comp: Competition, home: Team, away: Team): Promise<void> {
    if (kind === 'auto_accept_booking' && g.booking) {
      g.booking = { ...g.booking, accepted_at: this.clock.iso(), accepted_by: 'auto' };
      g.status = 'booked';
      await this.save(g);
      const place = g.booking.court ? `${g.booking.center_name} · ${g.booking.court}` : g.booking.center_name;
      const who = [...(await this.members(home.id)), ...(await this.members(away.id))];
      await this.notifs.notify(who, 'booking_auto_accepted', { place, date: fmtDateTime(g.booking.starts_at) }, this.link(g.id));
    } else if (kind === 'auto_confirm_result' && g.result) {
      g.result = { ...g.result, confirmed_at: this.clock.iso(), confirmed_by: 'auto' };
      g.status = 'finished';
      await this.save(g);
      for (const [mine, other] of [[home, away], [away, home]] as const) {
        await this.notifs.notify(await this.members(mine.id), 'result_auto_confirmed', { team: mine.name, rival: other.name, result: formatSets(g.result.sets) }, this.link(g.id));
      }
      await this.competitionService.checkFinish(comp.id);
    } else if (kind === 'auto_confirm_no_show' && g.no_show) {
      await this.applyNoShow(g, comp, home, away, 'auto', null);
    } else if (kind === 'postponement_forfeit' && g.postponed_by_team_id) {
      const loser = g.postponed_by_team_id === home.id ? home : away;
      const winner = loser === home ? away : home;
      const now = this.clock.iso();
      g.result = {
        sets: walkoverSets(loser === home ? 'home' : 'away'),
        winner_team_id: winner.id,
        walkover: true,
        walkover_reason: 'postponement',
        reported_by_team_id: null,
        reported_at: now,
        confirmed_at: now,
        confirmed_by: 'auto',
        dispute_reason: null,
      };
      g.status = 'walkover';
      g.booking = null;
      await this.save(g);
      const who = [comp.organizer_id, ...(await this.members(home.id)), ...(await this.members(away.id))];
      await this.notifs.notify(who, 'postponement_forfeit', { team: loser.name, rival: winner.name, competition: comp.name }, this.link(g.id));
      await this.competitionService.checkFinish(comp.id);
    }
  }

  private async sendReminder(g: Game, kind: ReminderKind, comp: Competition, home: Team, away: Team): Promise<void> {
    const link = this.link(g.id);
    const now = this.clock.iso();
    const place = g.booking ? (g.booking.court ? `${g.booking.center_name} · ${g.booking.court}` : g.booking.center_name) : '';

    switch (kind) {
      case 'announce': {
        g.flags.announced_at = now;
        const organizerBooks = comp.booking_mode === 'organizer';
        await this.notifs.notify(await this.members(home.id), 'game_announced', { team: home.name, rival: away.name, round: g.round, date: fmtDate(g.week_start), isLocal: true, organizerBooks }, link);
        await this.notifs.notify(await this.members(away.id), 'game_announced', { team: away.name, rival: home.name, round: g.round, date: fmtDate(g.week_start), isLocal: false, organizerBooks }, link);
        break;
      }
      case 'organizer_booking_needed':
        g.flags.booking_reminder_at = now;
        await this.notifs.notify([comp.organizer_id], 'organizer_booking_needed', { team: home.name, rival: away.name, round: g.round, competition: comp.name }, link);
        break;
      case 'booking_reminder':
        g.flags.booking_reminder_at = now;
        await this.notifs.notify(await this.members(home.id), 'booking_reminder', { team: home.name, rival: away.name, round: g.round }, link);
        break;
      case 'match_reminder':
        g.flags.match_reminder_at = now;
        for (const [mine, other] of [[home, away], [away, home]] as const) {
          await this.notifs.notify(await this.members(mine.id), 'match_reminder', { team: mine.name, rival: other.name, date: fmtDateTime(g.booking!.starts_at), place }, link);
        }
        break;
      case 'result_reminder':
        g.flags.result_reminder_at = now;
        for (const [mine, other] of [[home, away], [away, home]] as const) {
          await this.notifs.notify(await this.members(mine.id), 'result_reminder', { team: mine.name, rival: other.name }, link);
        }
        break;
      case 'overdue':
        g.flags.overdue_at = now;
        await this.notifs.notify([comp.organizer_id], 'game_overdue', { team: home.name, rival: away.name, round: g.round, competition: comp.name }, link);
        break;
    }
  }

  /**
   * Proceso periódico: aplica las aceptaciones automáticas por falta de respuesta y envía los avisos.
   * Devuelve el número de partidos modificados.
   *
   * [BACKEND] Se ejecutará en pg_cron / Edge Function (cada pocos minutos).
   */
  async processDue(): Promise<number> {
    const now = this.clock.now();
    const open = await this.games.listOpen();
    if (!open.length) return 0;

    const comps = new Map((await this.comps.getMany([...new Set(open.map((g) => g.competition_id))])).map((c) => [c.id, c]));
    const teams = new Map((await this.teams.getMany([...new Set(open.flatMap((g) => [g.home_team_id, g.away_team_id]))])).map((t) => [t.id, t]));
    let changed = 0;

    for (const game of open) {
      const comp = comps.get(game.competition_id);
      const home = teams.get(game.home_team_id);
      const away = teams.get(game.away_team_id);
      if (!comp || comp.status !== 'running' || !home || !away) continue;

      const before = JSON.stringify(game);
      for (const t of dueAutoTransitions(game, now)) await this.applyAuto(game, t, comp, home, away);
      for (const k of dueReminders(game, now, comp.booking_mode)) await this.sendReminder(game, k, comp, home, away);

      if (JSON.stringify(game) !== before) {
        await this.save(game);
        changed++;
      }
    }
    return changed;
  }
}
