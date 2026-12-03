import { inject, Injectable } from '@angular/core';
import {
  Competition,
  CompetitionDetail,
  CompetitionEntry,
  CompetitionFilter,
  CompetitionInput,
  CompetitionSummary,
  Game,
  StandingRow,
  Team,
  TeamRef,
} from '../../models/app.interface';
import { CentersRepository, CompetitionsRepository, GamesRepository, TeamsRepository } from '../../core/data/repositories';
import { Clock } from '../../core/data/clock';
import { MIN_PLAYERS } from '../../core/domain/constants';
import { addDays, newCode, startOfDay, toDateStr, weekEnd } from '../../core/logic/dates';
import { checkEligibility, Eligibility } from '../../core/logic/eligibility';
import { buildLeagueGames } from '../../core/logic/schedule';
import { computeStandings } from '../../core/logic/standings';
import { CompetitionStats, competitionStats } from '../../core/logic/stats';
import { AuthService } from '../auth/auth.service';
import { AppError } from '../core/errors';
import { NotificationService } from '../notification/notification.service';

const LIVE = ['accepted', 'pending'] as const;
const isLive = (e: CompetitionEntry) => (LIVE as readonly string[]).includes(e.status);
const CLOSED_GAME = ['finished', 'walkover', 'rest'];

export interface JoinResult {
  status: 'accepted' | 'pending';
}

@Injectable({ providedIn: 'root' })
export class CompetitionService {
  private comps = inject(CompetitionsRepository);
  private teams = inject(TeamsRepository);
  private games = inject(GamesRepository);
  private centers = inject(CentersRepository);
  private auth = inject(AuthService);
  private notifs = inject(NotificationService);
  private clock = inject(Clock);

  /* ================================================================ helpers */

  private link(id: string): string {
    return `/competition/${id}`;
  }

  private async activeMembers(teamId: string): Promise<string[]> {
    return (await this.teams.listMembers(teamId)).filter((m) => m.status === 'active').map((m) => m.player_id);
  }

  /** Jugadores activos de todos los equipos con inscripción aceptada. */
  async participantIds(competitionId: string): Promise<string[]> {
    const entries = (await this.comps.listEntries(competitionId)).filter((e) => e.status === 'accepted');
    const members = await this.teams.listMembersOf(entries.map((e) => e.team_id));
    return [...new Set(members.filter((m) => m.status === 'active').map((m) => m.player_id))];
  }

  private async mustGet(id: string): Promise<Competition> {
    const c = await this.comps.get(id);
    if (!c) throw new AppError('Competición no encontrada.');
    return c;
  }

  private assertOrganizer(c: Competition): string {
    const uid = this.auth.requireUserId();
    if (c.organizer_id !== uid) throw new AppError('Solo el organizador puede hacer esto.');
    return uid;
  }

  /* ============================================================ validación */

  private validate(i: CompetitionInput, isNew: boolean): string | null {
    const today = toDateStr(startOfDay(this.clock.now()));
    if (i.name.trim().length < 3) return 'Escribe el nombre de la competición (mínimo 3 letras).';
    if (i.type !== 'league') return 'Los torneos de eliminatorias estarán disponibles próximamente. Crea una liga.';
    if (!i.sport || !i.gender || !i.level || !i.zone) return 'Indica deporte, categoría, nivel y zona.';
    if (!Number.isInteger(i.min_teams) || i.min_teams < 2) return 'El mínimo es de 2 equipos.';
    if (!Number.isInteger(i.max_teams) || i.max_teams < i.min_teams) return 'El máximo de equipos no puede ser menor que el mínimo.';
    if (i.max_teams > 32) return 'El máximo es de 32 equipos.';
    if (!i.start_date) return 'Indica la fecha de inicio.';
    if (isNew && i.start_date < today) return 'La fecha de inicio no puede estar en el pasado.';
    if (i.end_date && i.end_date < i.start_date) return 'La fecha de fin no puede ser anterior al inicio.';
    for (const p of [i.points_win, i.points_draw, i.points_loss]) {
      if (!Number.isInteger(p) || p < 0 || p > 10) return 'Los puntos deben ser números enteros entre 0 y 10.';
    }
    if (i.points_win < i.points_draw || i.points_draw < i.points_loss) return 'Los puntos deben cumplir: victoria ≥ empate ≥ derrota.';
    if (i.organizer_name.trim().length < 2) return 'Indica el nombre del organizador.';
    if (!/^\S+@\S+\.\S+$/.test(i.organizer_email.trim())) return 'Indica un email de contacto válido.';
    if (!/^[+\d][\d\s-]{7,}$/.test(i.organizer_phone.trim())) return 'Indica un teléfono de contacto válido.';
    if (i.access === 'private' && !/^\d{6}$/.test((i.access_code ?? '').trim())) return 'El código de acceso debe tener 6 cifras.';
    return null;
  }

  private clean(i: CompetitionInput): CompetitionInput {
    return {
      ...i,
      name: i.name.trim(),
      organizer_name: i.organizer_name.trim(),
      organizer_email: i.organizer_email.trim(),
      organizer_phone: i.organizer_phone.trim(),
      description: i.description.trim(),
      rules: i.rules.trim(),
      access_code: i.access === 'private' ? (i.access_code ?? '').trim() || newCode() : null,
      requires_approval: i.access === 'open' ? i.requires_approval : false,
      end_date: i.end_date || null,
    };
  }

  /* ============================================================== altas/edit */

  async create(input: CompetitionInput): Promise<Competition> {
    const uid = this.auth.requireUserId();
    this.auth.requireProfile();
    const cleaned = this.clean({ ...input, access_code: input.access === 'private' ? input.access_code || newCode() : null });
    const err = this.validate(cleaned, true);
    if (err) throw new AppError(err);
    return this.comps.create({ ...cleaned, organizer_id: uid, status: 'enrolling', flags: {} });
  }

  /**
   * Edición. Antes de empezar se puede cambiar casi todo (salvo formato/categoría si ya hay equipos).
   * Con la competición en curso solo se pueden cambiar textos y datos de contacto.
   */
  async update(id: string, input: CompetitionInput): Promise<Competition> {
    const current = await this.mustGet(id);
    this.assertOrganizer(current);

    if (current.status === 'finished' || current.status === 'cancelled') {
      throw new AppError('Esta competición ya ha terminado y no se puede editar.');
    }

    if (current.status === 'running') {
      const c = this.clean({ ...input, access_code: current.access_code });
      if (c.organizer_name.length < 2 || !/^\S+@\S+\.\S+$/.test(c.organizer_email) || !/^[+\d][\d\s-]{7,}$/.test(c.organizer_phone)) {
        throw new AppError('Revisa los datos de contacto del organizador.');
      }
      return this.comps.update(id, {
        description: c.description,
        rules: c.rules,
        organizer_name: c.organizer_name,
        organizer_email: c.organizer_email,
        organizer_phone: c.organizer_phone,
        banner_url: c.banner_url,
      });
    }

    const entries = (await this.comps.listEntries(id)).filter(isLive);
    const cleaned = this.clean({ ...input, access_code: input.access === 'private' ? input.access_code || current.access_code || newCode() : null });
    const err = this.validate(cleaned, false);
    if (err) throw new AppError(err);

    const accepted = entries.filter((e) => e.status === 'accepted').length;
    if (cleaned.max_teams < accepted) throw new AppError(`Ya hay ${accepted} equipos inscritos: el máximo no puede ser menor.`);
    if (entries.length && (cleaned.sport !== current.sport || cleaned.gender !== current.gender || cleaned.level !== current.level || cleaned.zone !== current.zone)) {
      throw new AppError('Con equipos inscritos no se pueden cambiar deporte, categoría, nivel ni zona.');
    }
    return this.comps.update(id, cleaned);
  }

  async regenerateCode(id: string): Promise<string> {
    const c = await this.mustGet(id);
    this.assertOrganizer(c);
    if (c.access !== 'private') throw new AppError('Solo las competiciones privadas tienen código.');
    const code = newCode();
    await this.comps.update(id, { access_code: code });
    return code;
  }

  /* ============================================================== consultas */

  async get(id: string): Promise<CompetitionDetail> {
    const c = await this.mustGet(id);
    const uid = this.auth.userId();
    const isOrganizer = !!uid && c.organizer_id === uid;

    const entries = (await this.comps.listEntries(id)).filter(isLive);
    const teamIds = entries.map((e) => e.team_id);
    const [teams, members, center] = await Promise.all([
      this.teams.getMany(teamIds),
      this.teams.listMembersOf(teamIds),
      c.center_id ? this.centers.get(c.center_id) : Promise.resolve(null),
    ]);

    const myTeamIds = new Set(members.filter((m) => m.player_id === uid && m.status === 'active').map((m) => m.team_id));
    const myTeams = teams.filter((t) => myTeamIds.has(t.id));
    const hasAccepted = entries.some((e) => e.status === 'accepted' && myTeamIds.has(e.team_id));

    const visible = entries.filter((e) => isOrganizer || e.status === 'accepted' || myTeamIds.has(e.team_id));

    return {
      competition: c,
      is_organizer: isOrganizer,
      organizer_visible: isOrganizer || hasAccepted,
      my_teams: myTeams,
      my_captain_teams: teams.filter((t) => t.captain_id === uid),
      center,
      entries: visible.map((e) => {
        const t = teams.find((x) => x.id === e.team_id);
        return {
          ...e,
          team: { id: e.team_id, name: t?.name ?? 'Equipo', image: t?.image ?? null },
          team_gender: t?.gender ?? 'mixed',
          members: members.filter((m) => m.team_id === e.team_id && m.status === 'active').length,
        };
      }),
    };
  }

  private async summarize(list: Competition[], myTeams: Team[] = [], uid: string | null = null): Promise<CompetitionSummary[]> {
    const out: CompetitionSummary[] = [];
    for (const c of list) {
      const entries = await this.comps.listEntries(c.id);
      const accepted = entries.filter((e) => e.status === 'accepted');
      const mine = myTeams.filter((t) => entries.some((e) => isLive(e) && e.team_id === t.id));
      out.push({ ...c, teams_count: accepted.length, my_team_names: mine.map((t) => t.name), is_organizer: !!uid && c.organizer_id === uid });
    }
    return out;
  }

  /** Competiciones en las que participo (con alguno de mis equipos) o que organizo. */
  async mine(): Promise<CompetitionSummary[]> {
    const uid = this.auth.requireUserId();
    const memberships = (await this.teams.listMembershipsOfPlayer(uid)).filter((m) => m.status === 'active');
    const myTeams = await this.teams.getMany(memberships.map((m) => m.team_id));
    const entries = (await this.comps.listEntriesByTeams(myTeams.map((t) => t.id))).filter(isLive);
    const organized = await this.comps.listByOrganizer(uid);
    const ids = [...new Set([...entries.map((e) => e.competition_id), ...organized.map((c) => c.id)])];
    const list = await this.comps.getMany(ids);
    const order = { running: 0, enrolling: 1, finished: 2, cancelled: 3 } as const;
    const sorted = list.sort((a, b) => order[a.status] - order[b.status] || a.start_date.localeCompare(b.start_date));
    return this.summarize(sorted, myTeams, uid);
  }

  /** Búsqueda de competiciones abiertas sin empezar (las privadas solo se encuentran por código). */
  async searchOpen(filter: CompetitionFilter): Promise<CompetitionSummary[]> {
    return this.summarize(await this.comps.searchOpen(filter), [], this.auth.userId());
  }

  async findByCode(code: string): Promise<CompetitionSummary | null> {
    if (!/^\d{6}$/.test(code.trim())) throw new AppError('El código tiene 6 cifras.');
    const c = await this.comps.findByCode(code);
    return c ? (await this.summarize([c], [], this.auth.userId()))[0] : null;
  }

  async standings(id: string): Promise<StandingRow[]> {
    const c = await this.mustGet(id);
    const [entries, games] = await Promise.all([this.comps.listEntries(id), this.games.listByCompetition(id)]);
    const inGames = new Set(games.flatMap((g) => [g.home_team_id, g.away_team_id]));
    const teamIds = [...new Set(entries.filter((e) => e.status === 'accepted' || (e.status === 'withdrawn' && inGames.has(e.team_id))).map((e) => e.team_id))];
    const teams = await this.teams.getMany(teamIds);
    const withdrawn = new Set(entries.filter((e) => e.status === 'withdrawn').map((e) => e.team_id));
    return computeStandings(this.refs(teams), games, c, withdrawn);
  }

  async stats(id: string): Promise<CompetitionStats> {
    const c = await this.mustGet(id);
    const [rows, games] = await Promise.all([this.standings(id), this.games.listByCompetition(id)]);
    const refs: TeamRef[] = rows.map((r) => ({ id: r.team_id, name: r.team, image: r.image }));
    return competitionStats(refs, games, rows, c);
  }

  private refs(teams: Team[]): TeamRef[] {
    return teams.map((t) => ({ id: t.id, name: t.name, image: t.image }));
  }

  /* =============================================================== inscripción */

  private async eligibility(c: Competition, team: Team, ignoreEntryId?: string): Promise<Eligibility> {
    const entries = (await this.comps.listEntries(c.id)).filter((e) => e.id !== ignoreEntryId);
    const live = entries.filter(isLive);
    const allIds = [...new Set([team.id, ...live.map((e) => e.team_id)])];
    const members = (await this.teams.listMembersOf(allIds)).filter((m) => m.status === 'active');
    const byTeam = new Map<string, string[]>();
    for (const m of members) byTeam.set(m.team_id, [...(byTeam.get(m.team_id) ?? []), m.player_id]);
    return checkEligibility({ team, activeMemberIds: byTeam.get(team.id) ?? [], competition: c, entries, membersByTeam: byTeam });
  }

  /** Equipos que capitaneo y si pueden inscribirse en la competición (con los motivos si no). */
  async eligibleTeams(competitionId: string): Promise<{ team: Team; eligibility: Eligibility }[]> {
    const uid = this.auth.requireUserId();
    const c = await this.mustGet(competitionId);
    const memberships = (await this.teams.listMembershipsOfPlayer(uid)).filter((m) => m.status === 'active' && m.role === 'captain');
    const teams = (await this.teams.getMany(memberships.map((m) => m.team_id))).filter((t) => t.active);
    const out: { team: Team; eligibility: Eligibility }[] = [];
    for (const team of teams) out.push({ team, eligibility: await this.eligibility(c, team) });
    return out;
  }

  /**
   * Inscribe un equipo (solo su capitán).
   *  - Con el código de una competición privada se entra directamente, sin solicitud.
   *  - En una abierta con aprobación se crea una solicitud para el organizador.
   */
  async join(competitionId: string, teamId: string, code?: string): Promise<JoinResult> {
    const uid = this.auth.requireUserId();
    const c = await this.mustGet(competitionId);
    const team = await this.teams.get(teamId);
    if (!team) throw new AppError('Equipo no encontrado.');
    if (team.captain_id !== uid) throw new AppError('Solo el capitán puede inscribir al equipo.');

    if (c.access === 'private' && (code ?? '').trim() !== c.access_code) throw new AppError('Código de acceso incorrecto.');

    const el = await this.eligibility(c, team);
    if (!el.ok) throw new AppError(el.reasons.join(' '));

    const direct = c.access === 'private' || !c.requires_approval;
    const status = direct ? 'accepted' : 'pending';
    await this.comps.createEntry({ competition_id: c.id, team_id: team.id, status, requested_by: uid });

    if (direct) {
      await this.notifs.notify(await this.activeMembers(team.id), 'competition_join_accepted', { team: team.name, competition: c.name }, this.link(c.id), [uid]);
      const count = (await this.comps.listEntries(c.id)).filter((e) => e.status === 'accepted').length;
      await this.notifs.notify([c.organizer_id], 'competition_team_joined', { team: team.name, competition: c.name, count }, this.link(c.id), [uid]);
    } else {
      await this.notifs.notify([c.organizer_id], 'competition_join_request', { team: team.name, competition: c.name }, this.link(c.id), [uid]);
    }
    return { status };
  }

  async resolveEntry(entryId: string, accept: boolean): Promise<void> {
    const entry = await this.comps.getEntry(entryId);
    if (!entry || entry.status !== 'pending') throw new AppError('La solicitud ya no está pendiente.');
    const c = await this.mustGet(entry.competition_id);
    const uid = this.assertOrganizer(c);
    const team = await this.teams.get(entry.team_id);
    if (!team) throw new AppError('Equipo no encontrado.');

    if (accept) {
      const el = await this.eligibility(c, team, entry.id);
      if (!el.ok) throw new AppError(el.reasons.join(' '));
    }
    await this.comps.updateEntry(entry.id, { status: accept ? 'accepted' : 'rejected' });
    await this.notifs.notify(
      await this.activeMembers(team.id),
      accept ? 'competition_join_accepted' : 'competition_join_rejected',
      { team: team.name, competition: c.name },
      this.link(c.id),
      [uid],
    );
  }

  /** Baja de un equipo (capitán) o retirada por el organizador. */
  async withdraw(competitionId: string, teamId: string): Promise<void> {
    const uid = this.auth.requireUserId();
    const c = await this.mustGet(competitionId);
    const team = await this.teams.get(teamId);
    if (!team) throw new AppError('Equipo no encontrado.');
    const byOrganizer = c.organizer_id === uid;
    if (!byOrganizer && team.captain_id !== uid) throw new AppError('Solo el capitán o el organizador pueden dar de baja al equipo.');
    const entry = (await this.comps.listEntries(c.id)).find((e) => e.team_id === teamId && isLive(e));
    if (!entry) throw new AppError('El equipo no está inscrito.');
    await this.withdrawEntry(c, team, entry, byOrganizer, uid);
  }

  private async withdrawEntry(c: Competition, team: Team, entry: CompetitionEntry, byOrganizer: boolean, actor: string | null): Promise<void> {
    await this.comps.updateEntry(entry.id, { status: 'withdrawn' });

    if (c.status === 'running') {
      // los partidos pendientes de sus rivales pasan a "descansa"; los ya jugados se mantienen
      const games = await this.games.listByCompetition(c.id);
      const affected = games.filter((g) => (g.home_team_id === team.id || g.away_team_id === team.id) && ['scheduled', 'booking_proposed', 'booked'].includes(g.status));
      for (const g of affected) {
        await this.games.update({ ...g, status: 'rest', booking: null });
        const rivalId = g.home_team_id === team.id ? g.away_team_id : g.home_team_id;
        await this.notifs.notify(await this.activeMembers(rivalId), 'game_rest', { rival: team.name, round: g.round }, `/game/${g.id}`);
      }
    }

    if (byOrganizer) {
      await this.notifs.notify(await this.activeMembers(team.id), 'competition_team_removed', { team: team.name, competition: c.name }, this.link(c.id), [actor]);
    } else {
      await this.notifs.notify([c.organizer_id], 'competition_team_withdrawn', { team: team.name, competition: c.name }, this.link(c.id), [actor]);
    }
    if (c.status === 'running') await this.checkFinish(c.id);
  }

  /** Baja del equipo en todas las competiciones activas (cuando el equipo se disuelve). */
  async leaveAll(teamId: string): Promise<void> {
    const team = await this.teams.get(teamId);
    if (!team) return;
    const entries = (await this.comps.listEntriesByTeams([teamId])).filter(isLive);
    for (const e of entries) {
      const c = await this.comps.get(e.competition_id);
      if (c && (c.status === 'enrolling' || c.status === 'running')) await this.withdrawEntry(c, team, e, false, this.auth.userId());
    }
  }

  /* ================================================== ciclo de vida (organizador) */

  /** Inicio manual por el organizador antes (o en) la fecha prevista. */
  async start(id: string): Promise<void> {
    const c = await this.mustGet(id);
    this.assertOrganizer(c);
    const r = await this.tryStart(c, true);
    if (!r.started) throw new AppError(r.reason ?? 'No se ha podido iniciar la competición.');
  }

  async cancel(id: string): Promise<void> {
    const c = await this.mustGet(id);
    const uid = this.assertOrganizer(c);
    if (c.status !== 'enrolling' && c.status !== 'running') throw new AppError('Esta competición ya no se puede cancelar.');
    await this.comps.update(id, { status: 'cancelled' });
    await this.notifs.notify(await this.participantIds(id), 'competition_cancelled', { competition: c.name }, this.link(id), [uid]);
  }

  /**
   * Genera el calendario y arranca la liga.
   * [BACKEND] Pasará a ser una función de base de datos / Edge Function (misma lógica).
   */
  private async tryStart(c: Competition, manual: boolean): Promise<{ started: boolean; reason?: string }> {
    if (c.status !== 'enrolling') return { started: false, reason: 'La competición ya ha empezado o terminado.' };
    const today = toDateStr(startOfDay(this.clock.now()));

    let entries = (await this.comps.listEntries(c.id)).filter((e) => e.status === 'accepted');
    const teams = await this.teams.getMany(entries.map((e) => e.team_id));
    const members = (await this.teams.listMembersOf(entries.map((e) => e.team_id))).filter((m) => m.status === 'active');

    // equipos que ya no cumplen las condiciones (disueltos o con pocos jugadores) quedan fuera
    for (const e of [...entries]) {
      const t = teams.find((x) => x.id === e.team_id);
      const n = members.filter((m) => m.team_id === e.team_id).length;
      if (!t || !t.active || n < MIN_PLAYERS[t.sport]) {
        await this.comps.updateEntry(e.id, { status: 'withdrawn' });
        entries = entries.filter((x) => x.id !== e.id);
        if (t) {
          await this.notifs.notify(
            members.filter((m) => m.team_id === t.id).map((m) => m.player_id),
            'competition_team_removed',
            { team: t.name, competition: c.name, reason: 'ya no cumple el mínimo de jugadores' },
            this.link(c.id),
          );
        }
      }
    }

    const needed = Math.max(2, c.min_teams);
    if (entries.length < needed) {
      if (!manual && c.flags.min_teams_notified_on !== today) {
        await this.comps.update(c.id, { flags: { ...c.flags, min_teams_notified_on: today } });
        await this.notifs.notify([c.organizer_id], 'competition_min_teams_missing', { competition: c.name, count: entries.length, min: c.min_teams }, this.link(c.id));
      }
      return { started: false, reason: `Hay ${entries.length} equipos y el mínimo es ${needed}.` };
    }

    const startDate = manual && c.start_date > today ? today : c.start_date;
    const drafts = buildLeagueGames({ id: c.id, start_date: startDate, double_round: c.double_round, type: c.type }, entries.map((e) => e.team_id), Math.random);
    await this.games.createMany(drafts);

    const lastWeek = drafts.reduce((m, g) => (g.week_start > m ? g.week_start : m), drafts[0]?.week_start ?? startDate);
    await this.comps.update(c.id, { status: 'running', start_date: startDate, end_date: c.end_date ?? toDateStr(weekEnd(lastWeek)) });
    await this.notifs.notify(await this.participantIds(c.id), 'competition_started', { competition: c.name }, this.link(c.id));
    return { started: true };
  }

  /**
   * Cierra la liga cuando todos los partidos están resueltos (jugados, no presentados o descansos).
   */
  async checkFinish(competitionId: string): Promise<void> {
    const c = await this.comps.get(competitionId);
    if (!c || c.status !== 'running') return;
    const games = await this.games.listByCompetition(competitionId);
    if (games.length && games.every((g: Game) => CLOSED_GAME.includes(g.status))) {
      await this.comps.update(c.id, { status: 'finished' });
      await this.notifs.notify(await this.participantIds(c.id), 'competition_finished', { competition: c.name }, `/competition/${c.id}?tab=standings`);
    }
  }

  /** Proceso periódico: inicia las competiciones cuya fecha de inicio ha llegado. */
  async processDue(): Promise<number> {
    const today = toDateStr(startOfDay(this.clock.now()));
    let started = 0;
    for (const c of await this.comps.listByStatus('enrolling')) {
      if (c.start_date <= today && (await this.tryStart(c, false)).started) started++;
    }
    return started;
  }

  /* ============================================================ pendientes */

  /** Solicitudes de inscripción pendientes en las competiciones que organizo. */
  async pendingRequests(): Promise<{ competition: Competition; count: number }[]> {
    const uid = this.auth.requireUserId();
    const out: { competition: Competition; count: number }[] = [];
    for (const c of (await this.comps.listByOrganizer(uid)).filter((x) => x.status === 'enrolling')) {
      const count = (await this.comps.listEntries(c.id)).filter((e) => e.status === 'pending').length;
      if (count) out.push({ competition: c, count });
    }
    return out;
  }

  /** Competiciones que organizo y que están en curso (para alertas del organizador). */
  async organizedRunning(): Promise<Competition[]> {
    const uid = this.auth.requireUserId();
    return (await this.comps.listByOrganizer(uid)).filter((c) => c.status === 'running');
  }

  /** Fecha estimada de fin para mostrar en el formulario. */
  estimateEnd(startDate: string, weeks: number): string {
    return toDateStr(addDays(new Date(startDate + 'T00:00:00'), 7 + 7 * weeks));
  }
}
