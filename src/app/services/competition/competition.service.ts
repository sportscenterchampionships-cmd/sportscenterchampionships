import { inject, Injectable } from '@angular/core';
import {
  Competition,
  CompetitionDetail,
  CompetitionEntry,
  CompetitionFilter,
  CompetitionInput,
  CompetitionRef,
  CompetitionSummary,
  EntryStatus,
  ExitReason,
  Game,
  StandingRow,
  Team,
  TeamRef,
} from '../../models/app.interface';
import { CentersRepository, CompetitionsRepository, GamesRepository, TeamsRepository } from '../../core/data/repositories';
import { Clock } from '../../core/data/clock';
import { DEFAULT_POINTS, isValidLevel, isValidTolerance, MIN_PLAYERS, RULES } from '../../core/domain/constants';
import { BracketRound, buildBracket, champion, currentRound, eliminatedInRound, nextRoundPairs } from '../../core/logic/bracket';
import { addDays, mondayOnOrAfter, newCode, parseLocal, startOfDay, toDateStr, weekEnd } from '../../core/logic/dates';
import { nextSeasonName, orderLadder, planSeason, wouldCreateCycle } from '../../core/logic/divisions';
import { checkEligibility, Eligibility } from '../../core/logic/eligibility';
import {
  buildKnockoutGames,
  buildLeagueGames,
  firstRoundWeekStart,
  nextPlayableWeek,
  planBracket,
  playableWeeks,
  roundName,
} from '../../core/logic/schedule';
import { computeStandings } from '../../core/logic/standings';
import { CompetitionStats, competitionStats } from '../../core/logic/stats';
import { AuthService } from '../auth/auth.service';
import { AppError } from '../core/errors';
import { NotificationService } from '../notification/notification.service';
import { environment } from '../../../environments/app.environment';

const LIVE = ['accepted', 'pending'] as const;
const isLive = (e: CompetitionEntry) => (LIVE as readonly string[]).includes(e.status);
const isExit = (s: EntryStatus): s is ExitReason => s === 'withdrawn' || s === 'expelled';
const CLOSED_GAME = ['finished', 'walkover', 'rest'];
const ref = (c: Competition): CompetitionRef => ({ id: c.id, name: c.name, level: c.level, status: c.status, season: c.season });
const quarter = (n: number) => Math.round(n * 4);

export interface JoinResult {
  status: 'accepted' | 'pending';
}

export interface BracketView {
  rounds: {
    round: number;
    name: string;
    matches: { slot: number; home: TeamRef | null; away: TeamRef | null; game_id: string | null; status: string; winner_id: string | null }[];
  }[];
  champion: TeamRef | null;
}

export interface LadderInfo {
  ladder: CompetitionRef[];
  all_finished: boolean;
  next_season_started: boolean;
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

  private async mustGet(id: string, privateCode?: string): Promise<Competition> {
    const c = await this.comps.get(id, privateCode);
    if (!c) throw new AppError('Competición no encontrada.');
    return c;
  }

  private assertOrganizer(c: Competition): string {
    const uid = this.auth.requireUserId();
    if (c.organizer_id !== uid) throw new AppError('Solo el organizador puede hacer esto.');
    return uid;
  }

  private today(): string {
    return toDateStr(startOfDay(this.clock.now()));
  }

  /* ============================================================ validación */

  private validate(i: CompetitionInput, isNew: boolean): string | null {
    const today = this.today();
    const tournament = i.type === 'tournament';

    if (i.name.trim().length < 3) return 'Escribe el nombre de la competición (mínimo 3 letras).';
    if (i.type !== 'league' && i.type !== 'tournament') return 'Elige si es una liga o un torneo.';
    if (!i.sport || !i.gender || !i.zone) return 'Indica deporte, categoría y zona.';
    if (!isValidLevel(i.sport, i.level)) return 'Indica un nivel válido para el deporte.';
    if (!isValidTolerance(i.sport, i.level_tolerance)) return 'La diferencia de nivel admitida no es válida.';
    if (i.booking_mode !== 'teams' && i.booking_mode !== 'organizer') return 'Indica quién reserva las pistas.';

    if (tournament) {
      if (!Number.isInteger(i.min_teams) || i.min_teams < RULES.TOURNAMENT_MIN_TEAMS) return `Un torneo necesita al menos ${RULES.TOURNAMENT_MIN_TEAMS} equipos.`;
      if (!Number.isInteger(i.max_teams) || i.max_teams < i.min_teams) return 'El máximo de equipos no puede ser menor que el mínimo.';
      if (i.max_teams > RULES.TOURNAMENT_MAX_TEAMS) return `Un torneo admite como máximo ${RULES.TOURNAMENT_MAX_TEAMS} equipos.`;
    } else {
      if (!Number.isInteger(i.min_teams) || i.min_teams < 2) return 'El mínimo es de 2 equipos.';
      if (!Number.isInteger(i.max_teams) || i.max_teams < i.min_teams) return 'El máximo de equipos no puede ser menor que el mínimo.';
      if (i.max_teams > 32) return 'El máximo es de 32 equipos.';
      for (const p of [i.points_win, i.points_draw, i.points_loss]) {
        if (!Number.isInteger(p) || p < 0 || p > 10) return 'Los puntos deben ser números enteros entre 0 y 10.';
      }
      if (i.points_win < i.points_draw || i.points_win < i.points_loss) return 'La victoria debe dar al menos tantos puntos como el empate y la derrota.';
    }

    if (!i.start_date) return 'Indica la fecha de inicio.';
    if (isNew && i.start_date < today) return 'La fecha de inicio no puede estar en el pasado.';
    if (i.end_date && i.end_date < i.start_date) return 'La fecha de fin no puede ser anterior al inicio.';

    if (i.blackout_ranges.length > RULES.MAX_BLACKOUT_RANGES) return `Como máximo ${RULES.MAX_BLACKOUT_RANGES} periodos sin juego.`;
    for (const b of i.blackout_ranges) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.from) || !/^\d{4}-\d{2}-\d{2}$/.test(b.to)) return 'Indica las fechas de cada periodo sin juego.';
      if (b.to < b.from) return 'En un periodo sin juego, la fecha de fin no puede ser anterior a la de inicio.';
    }

    if (i.organizer_name.trim().length < 2) return 'Indica el nombre del organizador.';
    if (!/^\S+@\S+\.\S+$/.test(i.organizer_email.trim())) return 'Indica un email de contacto válido.';
    if (!/^[+\d][\d\s-]{7,}$/.test(i.organizer_phone.trim())) return 'Indica un teléfono de contacto válido.';
    if (i.access === 'private' && !/^\d{6}$/.test((i.access_code ?? '').trim())) return 'El código de acceso debe tener 6 cifras.';
    return null;
  }

  private clean(i: CompetitionInput): CompetitionInput {
    const tournament = i.type === 'tournament';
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
      blackout_ranges: [...i.blackout_ranges]
        .map((b) => ({ from: b.from, to: b.to, label: b.label.trim() }))
        .sort((a, b) => a.from.localeCompare(b.from)),
      // un torneo es de partido único, sin divisiones ni puntos
      double_round: tournament ? false : i.double_round,
      upper_competition_id: tournament ? null : i.upper_competition_id || null,
      points_win: tournament ? DEFAULT_POINTS.win : i.points_win,
      points_draw: tournament ? DEFAULT_POINTS.draw : i.points_draw,
      points_loss: tournament ? DEFAULT_POINTS.loss : i.points_loss,
      allow_draws: tournament ? false : i.allow_draws,
    };
  }

  /** Reglas de las divisiones: misma categoría, división superior con nivel igual o mayor, sin ciclos. */
  private async validateDivision(i: CompetitionInput, selfId: string | null): Promise<string | null> {
    if (!i.upper_competition_id) return null;
    const upper = await this.comps.get(i.upper_competition_id);
    if (!upper) return 'La división superior no existe.';
    if (upper.id === selfId) return 'Una liga no puede ser su propia división superior.';
    if (upper.type !== 'league') return 'La división superior debe ser una liga.';
    if (upper.status === 'cancelled') return 'La división superior está cancelada.';
    if (upper.organizer_id !== this.auth.userId()) return 'Solo puedes enlazar ligas que organizas tú.';
    if (upper.sport !== i.sport || upper.gender !== i.gender || upper.zone !== i.zone) {
      return 'Las divisiones deben tener el mismo deporte, categoría y zona.';
    }
    if (quarter(upper.level) < quarter(i.level)) return 'La división superior no puede tener menos nivel que esta.';

    const mine = await this.comps.listByOrganizer(upper.organizer_id);
    if (selfId && wouldCreateCycle(mine, selfId, upper.id)) return 'Ese enlace crearía un ciclo entre divisiones.';
    if (mine.some((c) => c.upper_competition_id === upper.id && c.id !== selfId)) return 'Esa división superior ya tiene otra división inferior.';

    if (!Number.isInteger(i.promote_count) || i.promote_count < 1 || i.promote_count >= i.min_teams) {
      return 'Los equipos que ascienden deben ser al menos 1 y menos que el mínimo de equipos de la liga.';
    }
    if (!Number.isInteger(i.relegate_count) || i.relegate_count < 0 || i.relegate_count >= upper.min_teams) {
      return 'Los equipos que descienden de la división superior no pueden ser tantos como su mínimo de equipos.';
    }
    return null;
  }

  /* ============================================================== altas/edit */

  async create(input: CompetitionInput): Promise<Competition> {
    const uid = this.auth.requireUserId();
    this.auth.requireProfile();
    const cleaned = this.clean({ ...input, access_code: input.access === 'private' ? input.access_code || newCode() : null });
    const err = this.validate(cleaned, true) ?? (await this.validateDivision(cleaned, null));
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
    const err = this.validate(cleaned, false) ?? (await this.validateDivision(cleaned, id));
    if (err) throw new AppError(err);

    const accepted = entries.filter((e) => e.status === 'accepted').length;
    if (cleaned.max_teams < accepted) throw new AppError(`Ya hay ${accepted} equipos inscritos: el máximo no puede ser menor.`);
    if (
      entries.length &&
      (cleaned.type !== current.type || cleaned.sport !== current.sport || cleaned.gender !== current.gender || cleaned.zone !== current.zone ||
        quarter(cleaned.level) !== quarter(current.level) || quarter(cleaned.level_tolerance) !== quarter(current.level_tolerance))
    ) {
      throw new AppError('Con equipos inscritos no se pueden cambiar el tipo, deporte, categoría, nivel, margen de nivel ni zona.');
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

  /** Ligas del organizador que pueden ser la división superior de otra liga con estas características. */
  async upperCandidates(filter: { sport: string; gender: string; zone: string; level: number; selfId?: string | null }): Promise<Competition[]> {
    const uid = this.auth.requireUserId();
    const mine = await this.comps.listByOrganizer(uid);
    return mine.filter(
      (c) =>
        c.type === 'league' &&
        c.status !== 'cancelled' &&
        c.id !== filter.selfId &&
        c.sport === filter.sport &&
        c.gender === filter.gender &&
        c.zone === filter.zone &&
        quarter(c.level) >= quarter(filter.level) &&
        !mine.some((o) => o.upper_competition_id === c.id && o.id !== filter.selfId) &&
        !(filter.selfId && wouldCreateCycle(mine, filter.selfId, c.id)),
    );
  }

  /* ============================================================== consultas */

  async get(id: string, privateCode?: string): Promise<CompetitionDetail> {
    const c = await this.mustGet(id, privateCode);
    const uid = this.auth.userId();
    const isOrganizer = !!uid && c.organizer_id === uid;

    const entries = (await this.comps.listEntries(id)).filter(isLive);
    const teamIds = entries.map((e) => e.team_id);
    const [teams, members, center, upper, lowers] = await Promise.all([
      this.teams.getMany(teamIds),
      this.teams.listMembersOf(teamIds),
      c.center_id ? this.centers.get(c.center_id) : Promise.resolve(null),
      c.upper_competition_id ? this.comps.get(c.upper_competition_id) : Promise.resolve(null),
      this.comps.listByUpper(id),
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
      upper: upper ? ref(upper) : null,
      lower: lowers[0] ? ref(lowers[0]) : null,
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

  private exitMap(entries: CompetitionEntry[]): Map<string, ExitReason> {
    return new Map(entries.filter((e) => isExit(e.status)).map((e) => [e.team_id, e.status as ExitReason]));
  }

  async standings(id: string): Promise<StandingRow[]> {
    const c = await this.mustGet(id);
    const [entries, games] = await Promise.all([this.comps.listEntries(id), this.games.listByCompetition(id)]);
    const inGames = new Set(games.flatMap((g) => [g.home_team_id, g.away_team_id]));
    const teamIds = [...new Set(entries.filter((e) => e.status === 'accepted' || (isExit(e.status) && inGames.has(e.team_id))).map((e) => e.team_id))];
    const teams = await this.teams.getMany(teamIds);
    return computeStandings(this.refs(teams), games, c, this.exitMap(entries));
  }

  async stats(id: string): Promise<CompetitionStats> {
    const c = await this.mustGet(id);
    const [rows, games] = await Promise.all([this.standings(id), this.games.listByCompetition(id)]);
    const refs: TeamRef[] = rows.map((r) => ({ id: r.team_id, name: r.team, image: r.image }));
    return competitionStats(refs, games, rows, c);
  }

  /** Cuadro de un torneo de eliminatorias. */
  async bracket(id: string): Promise<BracketView | null> {
    const c = await this.mustGet(id);
    const info = c.flags.bracket;
    if (c.type !== 'tournament' || !info) return null;
    const games = await this.games.listByCompetition(id);
    const rounds: BracketRound[] = buildBracket(info, games);
    const ids = new Set<string>();
    rounds.forEach((r) => r.matches.forEach((m) => [m.home, m.away, m.winner].forEach((t) => t && ids.add(t))));
    const teams = new Map((await this.teams.getMany([...ids])).map((t) => [t.id, { id: t.id, name: t.name, image: t.image } as TeamRef]));
    const get = (t: string | null) => (t ? teams.get(t) ?? { id: t, name: 'Equipo', image: null } : null);
    const champ = champion(info, games);
    return {
      rounds: rounds.map((r) => ({
        round: r.round,
        name: r.name,
        matches: r.matches.map((m) => ({ slot: m.slot, home: get(m.home), away: get(m.away), game_id: m.game_id, status: m.status, winner_id: m.winner })),
      })),
      champion: get(champ),
    };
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
  async eligibleTeams(competitionId: string, privateCode?: string): Promise<{ team: Team; eligibility: Eligibility }[]> {
    const uid = this.auth.requireUserId();
    const c = await this.mustGet(competitionId, privateCode);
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
    const c = await this.mustGet(competitionId, code);
    const team = await this.teams.get(teamId);
    if (!team) throw new AppError('Equipo no encontrado.');
    if (team.captain_id !== uid) throw new AppError('Solo el capitán puede inscribir al equipo.');

    if (c.access === 'private' && (code ?? '').trim() !== c.access_code) throw new AppError('Código de acceso incorrecto.');

    const el = await this.eligibility(c, team);
    if (!el.ok) throw new AppError(el.reasons.join(' '));

    const direct = c.access === 'private' || !c.requires_approval;
    const status = direct ? 'accepted' : 'pending';
    await this.comps.createEntry({ competition_id: c.id, team_id: team.id, status, requested_by: uid }, code);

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
    await this.exitTeam(c, team, entry, 'withdrawn', byOrganizer, uid);
  }

  /** Expulsa a un equipo (incomparecencias). Lo llama el servicio de partidos. */
  async expelTeam(competitionId: string, teamId: string, reason: string): Promise<void> {
    const c = await this.comps.get(competitionId);
    const team = await this.teams.get(teamId);
    if (!c || !team) return;
    const entry = (await this.comps.listEntries(c.id)).find((e) => e.team_id === teamId && e.status === 'accepted');
    if (!entry) return;
    await this.exitTeam(c, team, entry, 'expelled', true, null, reason);
  }

  private async exitTeam(
    c: Competition,
    team: Team,
    entry: CompetitionEntry,
    status: ExitReason,
    byOrganizer: boolean,
    actor: string | null,
    reason?: string,
  ): Promise<void> {
    await this.comps.updateEntry(entry.id, { status });

    if (c.status === 'running') {
      // sus partidos pendientes pasan a "descansa" (en un torneo, el rival pasa de ronda); lo jugado se conserva
      const games = await this.games.listByCompetition(c.id);
      const affected = games.filter((g) => (g.home_team_id === team.id || g.away_team_id === team.id) && ['scheduled', 'booking_proposed', 'booked'].includes(g.status));
      for (const g of affected) {
        const rivalId = g.home_team_id === team.id ? g.away_team_id : g.home_team_id;
        const flags = c.type === 'tournament' ? { ...g.flags, advances_team_id: rivalId } : g.flags;
        await this.games.update({ ...g, status: 'rest', booking: null, flags });
        if (c.type === 'league') {
          await this.notifs.notify(await this.activeMembers(rivalId), 'game_rest', { rival: team.name, round: g.round }, `/game/${g.id}`);
        }
      }
    }

    if (status === 'expelled') {
      const who = [c.organizer_id, ...(await this.activeMembers(team.id))];
      await this.notifs.notify(who, 'team_expelled', { team: team.name, competition: c.name, reason }, this.link(c.id), [actor]);
    } else if (byOrganizer) {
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
      if (c && (c.status === 'enrolling' || c.status === 'running')) await this.exitTeam(c, team, e, 'withdrawn', false, this.auth.userId());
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
    await this.comps.update(id, { status: 'cancelled', flags: { ...c.flags, cancelled_from: c.status } });
    await this.notifs.notify(await this.participantIds(id), 'competition_cancelled', { competition: c.name }, this.link(id), [uid]);
  }

  /** Reabre una competición cancelada: vuelve al estado en el que estaba al cancelarla. */
  async reopen(id: string): Promise<void> {
    const c = await this.mustGet(id);
    const uid = this.assertOrganizer(c);
    if (c.status !== 'cancelled') throw new AppError('Solo se pueden reabrir competiciones canceladas.');
    const back = c.flags.cancelled_from ?? 'enrolling';
    const flags = { ...c.flags };
    delete flags.cancelled_from;
    await this.comps.update(id, { status: back, flags });
    await this.notifs.notify(await this.participantIds(id), 'competition_reopened', { competition: c.name }, this.link(id), [uid]);
  }

  /**
   * Genera el calendario (liga) o el cuadro (torneo) y arranca la competición.
   * [BACKEND] Pasará a ser una función de base de datos / Edge Function (misma lógica).
   */
  private async tryStart(c: Competition, manual: boolean): Promise<{ started: boolean; reason?: string }> {
    if (c.status !== 'enrolling') return { started: false, reason: 'La competición ya ha empezado o terminado.' };
    const today = this.today();
    const tournament = c.type === 'tournament';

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

    const needed = tournament ? Math.max(RULES.TOURNAMENT_MIN_TEAMS, c.min_teams) : Math.max(2, c.min_teams);
    if (entries.length < needed) {
      if (!manual && c.flags.min_teams_notified_on !== today) {
        await this.comps.update(c.id, { flags: { ...c.flags, min_teams_notified_on: today } });
        await this.notifs.notify([c.organizer_id], 'competition_min_teams_missing', { competition: c.name, count: entries.length, min: needed }, this.link(c.id));
      }
      return { started: false, reason: `Hay ${entries.length} equipos y el mínimo es ${needed}.` };
    }

    const startDate = manual && c.start_date > today ? today : c.start_date;
    const teamIds = entries.map((e) => e.team_id);
    const blackouts = c.blackout_ranges;
    const firstWeek = firstRoundWeekStart(startDate, blackouts);
    let flags = c.flags;
    let endWeek: string;

    if (tournament) {
      const plan = planBracket(teamIds, Math.random);
      await this.games.createMany(buildKnockoutGames(c.id, 1, firstWeek, plan.round1));
      flags = { ...c.flags, bracket: { size: plan.size, byes: plan.byes } };
      endWeek = playableWeeks(firstWeek, plan.totalRounds, blackouts)[plan.totalRounds - 1];
      // los equipos exentos pasan directamente a la 2.ª ronda
      for (const b of plan.byes) {
        const t = teams.find((x) => x.id === b.team_id);
        await this.notifs.notify(await this.activeMembers(b.team_id), 'tournament_advanced', { team: t?.name ?? 'Tu equipo', competition: c.name, roundName: roundName(2, plan.totalRounds) }, this.link(c.id));
      }
    } else {
      const drafts = buildLeagueGames({ id: c.id, start_date: startDate, double_round: c.double_round, type: c.type, blackout_ranges: blackouts }, teamIds, Math.random);
      await this.games.createMany(drafts);
      endWeek = drafts.reduce((m, g) => (g.week_start > m ? g.week_start : m), drafts[0]?.week_start ?? firstWeek);
    }

    await this.comps.update(c.id, { status: 'running', start_date: startDate, end_date: c.end_date ?? toDateStr(weekEnd(endWeek)), flags });
    await this.notifs.notify(await this.participantIds(c.id), 'competition_started', { competition: c.name }, this.link(c.id));
    return { started: true };
  }

  /**
   * Comprueba si la competición ha terminado (liga) o toca pasar de ronda (torneo).
   */
  async checkFinish(competitionId: string): Promise<void> {
    const c = await this.comps.get(competitionId);
    if (!c || c.status !== 'running') return;
    const games = await this.games.listByCompetition(competitionId);

    if (c.type === 'tournament') {
      await this.advanceTournament(c, games);
      return;
    }
    if (games.length && games.every((g: Game) => CLOSED_GAME.includes(g.status))) {
      await this.comps.update(c.id, { status: 'finished' });
      await this.notifs.notify(await this.participantIds(c.id), 'competition_finished', { competition: c.name }, `/competition/${c.id}?tab=standings`);
    }
  }

  /** Cierra la ronda si está resuelta: crea la siguiente con los ganadores, o termina el torneo. */
  private async advanceTournament(c: Competition, games: Game[], depth = 0): Promise<void> {
    const info = c.flags.bracket;
    if (!info || depth > 6) return;
    const round = currentRound(games);
    if (round === 0) return;
    const total = Math.log2(info.size);

    if (round >= total) {
      const champ = champion(info, games);
      if (champ) {
        await this.comps.update(c.id, { status: 'finished', flags: { ...c.flags, champion_team_id: champ } });
        await this.notifs.notify(await this.participantIds(c.id), 'competition_finished', { competition: c.name }, this.link(c.id));
      }
      return;
    }

    const pairs = nextRoundPairs(info, games, round);
    if (!pairs) return;

    const prevWeek = games.find((g) => g.round === round)!.week_start;
    const tomorrow = toDateStr(mondayOnOrAfter(addDays(startOfDay(this.clock.now()), 1)));
    const candidate = toDateStr(addDays(parseLocal(prevWeek), 7));
    const week = nextPlayableWeek(candidate > tomorrow ? candidate : tomorrow, c.blackout_ranges);

    const created = await this.games.createMany(buildKnockoutGames(c.id, round + 1, week, pairs));

    // avisos: pasan de ronda / quedan eliminados
    const eliminated = eliminatedInRound(info, games, round);
    const nameOf = new Map((await this.teams.getMany([...pairs.flatMap((p) => [p.home, p.away]), ...eliminated])).map((t) => [t.id, t.name]));
    for (const p of pairs) {
      for (const t of [p.home, p.away]) {
        await this.notifs.notify(await this.activeMembers(t), 'tournament_advanced', { team: nameOf.get(t) ?? 'Tu equipo', competition: c.name, roundName: roundName(round + 1, total) }, this.link(c.id));
      }
    }
    for (const t of eliminated) {
      await this.notifs.notify(await this.activeMembers(t), 'tournament_eliminated', { team: nameOf.get(t) ?? 'Tu equipo', competition: c.name }, this.link(c.id));
    }

    // si algún clasificado ya se había retirado, su rival pasa directamente
    const exits = this.exitMap(await this.comps.listEntries(c.id));
    let changed = false;
    for (const g of created) {
      const homeOut = exits.has(g.home_team_id);
      const awayOut = exits.has(g.away_team_id);
      if (homeOut !== awayOut) {
        await this.games.update({ ...g, status: 'rest', flags: { ...g.flags, advances_team_id: homeOut ? g.away_team_id : g.home_team_id } });
        changed = true;
      }
    }
    if (changed) await this.advanceTournament(c, await this.games.listByCompetition(c.id), depth + 1);
  }

  /** Proceso periódico: inicia las competiciones cuya fecha de inicio ha llegado. */
  async processDue(): Promise<number> {
    const today = this.today();
    let started = 0;
    for (const c of await this.comps.listByStatus('enrolling')) {
      if (c.start_date <= today && (await this.tryStart(c, false)).started) started++;
    }
    return started;
  }

  /* ================================================================ divisiones */

  /** Todas las ligas enlazadas (de la división más alta a la más baja) a la que pertenece `id`. */
  async ladder(id: string): Promise<Competition[]> {
    const start = await this.mustGet(id);
    const all: Competition[] = [start];
    const seen = new Set<string>([start.id]);

    let up: Competition | null = start;
    while (up?.upper_competition_id && !seen.has(up.upper_competition_id)) {
      up = await this.comps.get(up.upper_competition_id);
      if (up) {
        all.push(up);
        seen.add(up.id);
      }
    }
    let queue = [start.id];
    while (queue.length) {
      const next: string[] = [];
      for (const qid of queue) {
        for (const low of await this.comps.listByUpper(qid)) {
          if (!seen.has(low.id)) {
            seen.add(low.id);
            all.push(low);
            next.push(low.id);
          }
        }
      }
      queue = next;
    }
    return orderLadder(all, id);
  }

  async ladderInfo(id: string): Promise<LadderInfo> {
    const ladder = await this.ladder(id);
    return {
      ladder: ladder.map(ref),
      all_finished: ladder.length > 1 && ladder.every((c) => c.status === 'finished'),
      next_season_started: ladder.some((c) => c.flags.next_season_started),
    };
  }

  /**
   * Cierra la temporada de las divisiones enlazadas: crea las ligas de la temporada siguiente con
   * los equipos que se quedan, los que ascienden y los que descienden (según los ajustes de cada liga).
   */
  async startNextSeason(id: string, startDate: string): Promise<Competition[]> {
    const uid = this.auth.requireUserId();
    const ladder = await this.ladder(id);
    if (ladder.length < 2) throw new AppError('Esta liga no está enlazada con otras divisiones.');
    if (ladder.some((c) => c.organizer_id !== uid)) throw new AppError('Solo el organizador de todas las divisiones puede crear la nueva temporada.');
    if (!ladder.every((c) => c.status === 'finished')) throw new AppError('Todas las divisiones deben haber terminado.');
    if (ladder.some((c) => c.flags.next_season_started)) throw new AppError('La nueva temporada ya se ha creado.');
    if (!startDate || startDate < this.today()) throw new AppError('Indica una fecha de inicio que no esté en el pasado.');

    const entries = await Promise.all(ladder.map(async (c) => ({ competition: c, standings: await this.standings(c.id) })));
    const plan = planSeason(entries);

    if (!environment.useMock) {
      const created = await this.comps.startNextSeason(ladder.map((competition) => competition.id), startDate, plan);
      for (let i = 0; i < plan.length; i++) {
        const next = created[i];
        for (const move of plan[i].teams) {
          const team = await this.teams.get(move.team_id);
          const type = move.kind === 'promoted' ? 'division_promoted' : move.kind === 'relegated' ? 'division_relegated' : 'division_stays';
          await this.notifs.notify(await this.activeMembers(move.team_id), type, { team: team?.name ?? 'Tu equipo', competition: next.name }, this.link(next.id), [uid]);
        }
      }
      return created;
    }

    const created: Competition[] = [];
    let upperId: string | null = null;
    for (let i = 0; i < ladder.length; i++) {
      const old = ladder[i];
      const moves = plan[i].teams;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _id, status: _s, flags: _f, created_at: _c, updated_at: _u, ...rest } = old;
      const next = await this.comps.create({
        ...rest,
        name: nextSeasonName(old.name, old.season + 1),
        season: old.season + 1,
        status: 'enrolling',
        start_date: startDate,
        end_date: null,
        upper_competition_id: upperId,
        max_teams: Math.max(old.max_teams, moves.length),
        flags: {},
      });
      for (const m of moves) {
        await this.comps.createEntry({ competition_id: next.id, team_id: m.team_id, status: 'accepted', requested_by: uid });
        const t = await this.teams.get(m.team_id);
        const type = m.kind === 'promoted' ? 'division_promoted' : m.kind === 'relegated' ? 'division_relegated' : 'division_stays';
        await this.notifs.notify(await this.activeMembers(m.team_id), type, { team: t?.name ?? 'Tu equipo', competition: next.name }, this.link(next.id), [uid]);
      }
      created.push(next);
      upperId = next.id;
    }
    for (const old of ladder) await this.comps.update(old.id, { flags: { ...old.flags, next_season_started: true } });
    return created;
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
}
