import { inject, Injectable } from '@angular/core';
import {
  Competition,
  MemberRole,
  MemberStatus,
  SportCenter,
  Team,
  TeamFilter,
  TeamInput,
  TeamMemberView,
  TeamSummary,
} from '../../models/app.interface';
import { CentersRepository, CompetitionsRepository, ProfilesRepository, TeamsRepository } from '../../core/data/repositories';
import { Clock } from '../../core/data/clock';
import { ACTIVE_SPORTS, isValidLevel } from '../../core/domain/constants';
import { validateAvailability } from '../../core/logic/availability';
import { newCode, newId } from '../../core/logic/dates';
import { AuthService } from '../auth/auth.service';
import { AppError } from '../core/errors';
import { CompetitionService } from '../competition/competition.service';
import { NotificationService } from '../notification/notification.service';

export interface TeamDetail {
  team: Team;
  center: SportCenter | null;
  members: TeamMemberView[];
  /** Solicitudes pendientes (solo las ve el capitán). */
  requests: TeamMemberView[];
  my_role: MemberRole;
  competitions: { id: string; name: string; status: Competition['status'] }[];
}

@Injectable({ providedIn: 'root' })
export class TeamService {
  private teams = inject(TeamsRepository);
  private centers = inject(CentersRepository);
  private profiles = inject(ProfilesRepository);
  private comps = inject(CompetitionsRepository);
  private competitionService = inject(CompetitionService);
  private auth = inject(AuthService);
  private notifs = inject(NotificationService);
  private clock = inject(Clock);

  private link(id: string) {
    return `/team/${id}`;
  }

  private async mustGet(id: string): Promise<Team> {
    const t = await this.teams.get(id);
    if (!t) throw new AppError('Equipo no encontrado.');
    return t;
  }

  private async activeIds(teamId: string): Promise<string[]> {
    return (await this.teams.listMembers(teamId)).filter((m) => m.status === 'active').map((m) => m.player_id);
  }

  private assertCaptain(t: Team): string {
    const uid = this.auth.requireUserId();
    if (t.captain_id !== uid) throw new AppError('Solo el capitán puede hacer esto.');
    return uid;
  }

  private async views(teamId: string, status: MemberStatus): Promise<TeamMemberView[]> {
    const members = (await this.teams.listMembers(teamId)).filter((m) => m.status === status);
    const profiles = await this.profiles.getMany(members.map((m) => m.player_id));
    return members
      .map((m) => {
        const p = profiles.find((x) => x.id === m.player_id);
        return { ...m, is_guest: p?.is_guest ?? false, name: p?.name ?? 'Jugador', avatar_url: p?.avatar_url ?? null, phone: p?.phone ?? null };
      })
      .sort((a, b) => (a.role === 'captain' ? -1 : b.role === 'captain' ? 1 : a.name.localeCompare(b.name, 'es')));
  }

  private async summarize(teams: Team[], myStatus: Map<string, { status: MemberStatus; role: MemberRole }>): Promise<TeamSummary[]> {
    const members = await this.teams.listMembersOf(teams.map((t) => t.id));
    const centers = await this.centers.getMany(teams.map((t) => t.center_id).filter((x): x is string => !!x));
    return teams.map((t) => ({
      ...t,
      membership: myStatus.get(t.id)?.status ?? null,
      my_role: myStatus.get(t.id)?.role ?? null,
      members_count: members.filter((m) => m.team_id === t.id && m.status === 'active').length,
      center_name: centers.find((c) => c.id === t.center_id)?.name ?? null,
    }));
  }

  /* =============================================================== consultas */

  /** Mis equipos: activos y también aquellos en los que tengo una solicitud pendiente. */
  async mine(): Promise<TeamSummary[]> {
    const uid = this.auth.requireUserId();
    const memberships = (await this.teams.listMembershipsOfPlayer(uid)).filter((m) => m.status === 'active' || m.status === 'pending');
    const teams = (await this.teams.getMany(memberships.map((m) => m.team_id))).filter((t) => t.active);
    const my = new Map(memberships.map((m) => [m.team_id, { status: m.status, role: m.role }]));
    const list = await this.summarize(teams, my);
    return list.sort((a, b) => Number(a.membership === 'pending') - Number(b.membership === 'pending') || a.name.localeCompare(b.name, 'es'));
  }

  async search(filter: TeamFilter): Promise<TeamSummary[]> {
    const uid = this.auth.requireUserId();
    const memberships = await this.teams.listMembershipsOfPlayer(uid);
    const my = new Map(memberships.map((m) => [m.team_id, { status: m.status, role: m.role }]));

    let found = (await this.teams.search(filter)).filter((t) => my.get(t.id)?.status !== 'active');
    if (filter.center?.trim()) {
      const ids = new Set((await this.centers.list({ q: filter.center })).map((c) => c.id));
      found = found.filter((t) => t.center_id && ids.has(t.center_id));
    }
    return this.summarize(found, my);
  }

  /** Ficha del equipo. Solo la ven los jugadores activos: con la solicitud pendiente no se ve nada. */
  async get(id: string): Promise<TeamDetail> {
    const uid = this.auth.requireUserId();
    const team = await this.mustGet(id);
    const mine = (await this.teams.listMembers(id)).find((m) => m.player_id === uid);
    if (!mine || mine.status !== 'active') throw new AppError('No tienes acceso a este equipo.');

    const [members, requests, center, entries] = await Promise.all([
      this.views(id, 'active'),
      mine.role === 'captain' ? this.views(id, 'pending') : Promise.resolve([]),
      team.center_id ? this.centers.get(team.center_id) : Promise.resolve(null),
      this.comps.listEntriesByTeams([id]),
    ]);
    const live = entries.filter((e) => e.status === 'accepted' || e.status === 'pending');
    const comps = await this.comps.getMany(live.map((e) => e.competition_id));

    return {
      team,
      center,
      members,
      requests,
      my_role: mine.role,
      competitions: comps.map((c) => ({ id: c.id, name: c.name, status: c.status })),
    };
  }

  /** Solicitudes de ingreso pendientes en los equipos que capitaneo. */
  async pendingRequests(): Promise<{ team: Team; names: string[] }[]> {
    const uid = this.auth.requireUserId();
    const captain = (await this.teams.listMembershipsOfPlayer(uid)).filter((m) => m.status === 'active' && m.role === 'captain');
    const teams = (await this.teams.getMany(captain.map((m) => m.team_id))).filter((t) => t.active);
    const out: { team: Team; names: string[] }[] = [];
    for (const t of teams) {
      const pending = await this.views(t.id, 'pending');
      if (pending.length) out.push({ team: t, names: pending.map((p) => p.name) });
    }
    return out;
  }

  /* ================================================================ altas/edit */

  private async validate(i: TeamInput): Promise<{ error: string | null; center: SportCenter | null }> {
    if (i.name.trim().length < 2) return { error: 'El nombre del equipo es obligatorio (mínimo 2 letras).', center: null };
    if (!ACTIVE_SPORTS.some((s) => s.key === i.sport)) return { error: 'Elige pádel o tenis.', center: null };
    if (!i.gender) return { error: 'Elige la categoría del equipo (mixto, masculino o femenino).', center: null };
    if (!isValidLevel(i.sport, i.level)) return { error: 'Elige un nivel válido para el deporte del equipo.', center: null };
    if (!i.center_id) return { error: 'Elige el centro de juego donde jugará como local.', center: null };
    const center = await this.centers.get(i.center_id);
    if (!center) return { error: 'El centro seleccionado no existe.', center: null };
    const av = validateAvailability(i.availability);
    if (av) return { error: av, center };
    return { error: null, center };
  }

  async create(input: TeamInput): Promise<Team> {
    const uid = this.auth.requireUserId();
    this.auth.requireProfile();
    const { error, center } = await this.validate(input);
    if (error || !center) throw new AppError(error ?? 'Datos no válidos.');

    const team = await this.teams.create({
      name: input.name.trim(),
      sport: input.sport,
      gender: input.gender,
      level: input.level,
      center_id: center.id,
      zone: center.zone,
      image: input.image,
      captain_id: uid,
      invite_code: newCode(),
      availability: input.availability,
      active: true,
    });
    await this.teams.upsertMember({ team_id: team.id, player_id: uid, role: 'captain', status: 'active', created_at: this.clock.iso() });
    return team;
  }

  async update(id: string, input: TeamInput): Promise<Team> {
    const current = await this.mustGet(id);
    this.assertCaptain(current);
    const { error, center } = await this.validate(input);
    if (error || !center) throw new AppError(error ?? 'Datos no válidos.');

    const entries = (await this.comps.listEntriesByTeams([id])).filter((e) => e.status === 'accepted' || e.status === 'pending');
    if (entries.length) {
      const comps = await this.comps.getMany(entries.map((e) => e.competition_id));
      const busy = comps.some((c) => c.status === 'enrolling' || c.status === 'running');
      if (busy && (input.sport !== current.sport || input.gender !== current.gender || input.level !== current.level || center.zone !== current.zone)) {
        throw new AppError('Mientras el equipo esté inscrito en una competición no se puede cambiar deporte, categoría, nivel ni la zona del centro.');
      }
    }
    return this.teams.update(id, {
      name: input.name.trim(),
      sport: input.sport,
      gender: input.gender,
      level: input.level,
      center_id: center.id,
      zone: center.zone,
      image: input.image,
      availability: input.availability,
    });
  }

  async regenerateInviteCode(id: string): Promise<string> {
    this.assertCaptain(await this.mustGet(id));
    const code = newCode();
    await this.teams.update(id, { invite_code: code });
    return code;
  }

  /* ================================================================ membresía */

  /** Solicitud de ingreso: llega notificación (y push) al capitán. */
  async requestJoin(teamId: string): Promise<void> {
    const uid = this.auth.requireUserId();
    const profile = this.auth.requireProfile();
    const team = await this.mustGet(teamId);
    if (!team.active) throw new AppError('El equipo ya no está activo.');

    const mine = (await this.teams.listMembers(teamId)).find((m) => m.player_id === uid);
    if (mine?.status === 'active') throw new AppError('Ya formas parte de este equipo.');
    if (mine?.status === 'pending') throw new AppError('Ya has enviado una solicitud a este equipo.');

    await this.teams.upsertMember({ team_id: teamId, player_id: uid, role: 'player', status: 'pending', created_at: this.clock.iso() });
    await this.notifs.notify([team.captain_id], 'team_join_request', { player: profile.name, team: team.name }, this.link(teamId), [uid]);
  }

  async resolveRequest(teamId: string, playerId: string, accept: boolean): Promise<void> {
    const team = await this.mustGet(teamId);
    const uid = this.assertCaptain(team);
    const member = (await this.teams.listMembers(teamId)).find((m) => m.player_id === playerId && m.status === 'pending');
    if (!member) throw new AppError('La solicitud ya no está pendiente.');
    const profile = await this.profiles.get(playerId);

    await this.teams.upsertMember({ ...member, status: accept ? 'active' : 'rejected' });
    await this.notifs.notify([playerId], accept ? 'team_join_accepted' : 'team_join_rejected', { team: team.name }, this.link(teamId), [uid]);
    if (accept) {
      await this.notifs.notify(await this.activeIds(teamId), 'team_new_member', { player: profile?.name ?? 'Un jugador', team: team.name }, this.link(teamId), [uid, playerId]);
    }
  }

  /** Entrada directa con el código/enlace de invitación del equipo. */
  async joinByInvite(code: string): Promise<Team> {
    const uid = this.auth.requireUserId();
    const profile = this.auth.requireProfile();
    const team = await this.teams.findByInviteCode(code);
    if (!team) throw new AppError('El código de invitación no es válido o ha caducado.');

    const mine = (await this.teams.listMembers(team.id)).find((m) => m.player_id === uid);
    if (mine?.status === 'active') return team;

    await this.teams.upsertMember({ team_id: team.id, player_id: uid, role: 'player', status: 'active', created_at: this.clock.iso() });
    await this.notifs.notify(await this.activeIds(team.id), 'team_new_member', { player: profile.name, team: team.name }, this.link(team.id), [uid]);
    return team;
  }

  async transferCaptain(teamId: string, newCaptainId: string): Promise<void> {
    const team = await this.mustGet(teamId);
    const uid = this.assertCaptain(team);
    const members = await this.teams.listMembers(teamId);
    const target = members.find((m) => m.player_id === newCaptainId && m.status === 'active');
    if (!target) throw new AppError('El nuevo capitán debe ser un jugador activo del equipo.');
    if ((await this.profiles.get(newCaptainId))?.is_guest) throw new AppError('El capitán debe ser un jugador con cuenta en la app.');
    const old = members.find((m) => m.player_id === uid)!;

    await this.teams.upsertMember({ ...old, role: 'player' });
    await this.teams.upsertMember({ ...target, role: 'captain' });
    await this.teams.update(teamId, { captain_id: newCaptainId });
    const p = await this.profiles.get(newCaptainId);
    await this.notifs.notify(await this.activeIds(teamId), 'team_captain_changed', { player: p?.name ?? 'Un jugador', team: team.name }, this.link(teamId), [uid]);
  }

  /**
   * Salir del equipo. El capitán debe ceder antes la capitanía a un jugador CON CUENTA; si no queda ninguno
   * (solo compañeros sin cuenta), el equipo se disuelve.
   */
  async leave(teamId: string): Promise<void> {
    const uid = this.auth.requireUserId();
    const team = await this.mustGet(teamId);
    const members = await this.teams.listMembers(teamId);
    const me = members.find((m) => m.player_id === uid && m.status === 'active');
    if (!me) throw new AppError('No formas parte de este equipo.');

    const others = members.filter((m) => m.status === 'active' && m.player_id !== uid);
    const guestIds = new Set((await this.profiles.getMany(others.map((m) => m.player_id))).filter((p) => p.is_guest).map((p) => p.id));
    const registered = others.filter((m) => !guestIds.has(m.player_id));

    if (me.role === 'captain' && registered.length) {
      throw new AppError('Antes de salir, cede la capitanía a otro jugador con cuenta del equipo.');
    }

    await this.teams.upsertMember({ ...me, status: 'left' });

    if (!registered.length) {
      // el último jugador con cuenta disuelve el equipo (los compañeros sin cuenta salen con él)
      for (const g of others) await this.teams.upsertMember({ ...g, status: 'left' });
      await this.competitionService.leaveAll(teamId);
      await this.teams.update(teamId, { active: false });
      return;
    }
    const profile = this.auth.profile();
    await this.notifs.notify([team.captain_id], 'team_member_left', { player: profile?.name ?? 'Un jugador', team: team.name }, this.link(teamId), [uid]);
  }

  /* ============================================== compañeros sin cuenta */

  /**
   * El capitán añade a un compañero que no quiere tener cuenta: queda como jugador activo del equipo
   * (cuenta para el mínimo de jugadores), pero no entra en la app ni recibe avisos.
   */
  async addGuest(teamId: string, input: { name: string; phone?: string }): Promise<void> {
    const team = await this.mustGet(teamId);
    const uid = this.assertCaptain(team);
    const name = input.name.trim();
    if (name.length < 2) throw new AppError('Escribe el nombre del compañero (mínimo 2 letras).');
    const phone = (input.phone ?? '').trim();
    if (phone && !/^[+\d][\d\s-]{7,}$/.test(phone)) throw new AppError('El teléfono no parece válido.');

    const existing = await this.views(teamId, 'active');
    if (existing.some((m) => m.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new AppError('Ya hay un jugador con ese nombre en el equipo.');
    }

    const id = newId();
    await this.profiles.save({
      id,
      name,
      email: '',
      phone: phone || null,
      language: 'es',
      avatar_url: null,
      zone: team.zone,
      city: null,
      position: null,
      birthdate: null,
      gender: null,
      sports: [],
      push_enabled: false,
      is_guest: true,
      managed_by: uid,
      created_at: this.clock.iso(),
    });
    await this.teams.upsertMember({ team_id: teamId, player_id: id, role: 'player', status: 'active', created_at: this.clock.iso() });
  }

  /** El capitán quita a un compañero sin cuenta del equipo. */
  async removeGuest(teamId: string, playerId: string): Promise<void> {
    const team = await this.mustGet(teamId);
    this.assertCaptain(team);
    const profile = await this.profiles.get(playerId);
    const member = (await this.teams.listMembers(teamId)).find((m) => m.player_id === playerId && m.status === 'active');
    if (!member || !profile?.is_guest) throw new AppError('Solo puedes quitar compañeros sin cuenta.');
    await this.teams.upsertMember({ ...member, status: 'left' });
  }
}
