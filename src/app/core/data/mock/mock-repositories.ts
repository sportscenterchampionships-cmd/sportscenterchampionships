import { inject, Injectable } from '@angular/core';
import {
  AppNotification,
  AuthUser,
  Competition,
  CompetitionEntry,
  CompetitionFilter,
  CompetitionStatus,
  Game,
  GameDraft,
  Profile,
  SportCenter,
  SportCenterInput,
  SportsCenterFilter,
  Team,
  TeamFilter,
  TeamMember,
} from '../../../models/app.interface';
import { newId } from '../../logic/dates';
import { Clock } from '../clock';
import {
  AuthRepository,
  CentersRepository,
  CompetitionsRepository,
  GamesRepository,
  NotificationsRepository,
  ProfilesRepository,
  TeamsRepository,
} from '../repositories';
import { MockDb } from './mock-db';

const clone = <T>(x: T): T => structuredClone(x);
const norm = (s: string | undefined | null) => (s ?? '').toLowerCase().trim();

/* ------------------------------------------------------------------ Auth */

@Injectable()
export class MockAuthRepository extends AuthRepository {
  private db = inject(MockDb);
  private listeners = new Set<(u: AuthUser | null) => void>();

  private emit(u: AuthUser | null) {
    this.listeners.forEach((cb) => cb(u));
  }

  private userOf(id: string | null): AuthUser | null {
    const c = this.db.d.credentials.find((x) => x.id === id);
    return c ? { id: c.id, email: c.email } : null;
  }

  async getSession(): Promise<AuthUser | null> {
    return this.userOf(this.db.getSession());
  }

  onChange(cb: (user: AuthUser | null) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async signUp(email: string, password: string): Promise<AuthUser> {
    const e = norm(email);
    if (!/^\S+@\S+\.\S+$/.test(e)) throw new Error('Introduce un email válido.');
    if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
    if (this.db.d.credentials.some((c) => c.email === e)) throw new Error('Ya existe una cuenta con ese email.');
    const cred = { id: newId(), email: e, password };
    this.db.d.credentials.push(cred);
    this.db.save();
    this.db.setSession(cred.id);
    const u = { id: cred.id, email: cred.email };
    this.emit(u);
    return u;
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const cred = this.db.d.credentials.find((c) => c.email === norm(email) && c.password === password);
    if (!cred) throw new Error('Email o contraseña incorrectos.');
    this.db.setSession(cred.id);
    const u = { id: cred.id, email: cred.email };
    this.emit(u);
    return u;
  }

  async requestPasswordReset(_email: string, _redirectTo: string): Promise<void> {
    throw new Error('La recuperación por correo necesita una cuenta de Supabase.');
  }

  async updatePassword(password: string): Promise<void> {
    const id = this.db.getSession();
    const credential = this.db.d.credentials.find((item) => item.id === id);
    if (!credential) throw new Error('Inicia sesión para continuar.');
    credential.password = password;
    this.db.save();
  }

  /** En modo mock "Google" entra con una cuenta de demostración. */
  async signInWithGoogle(): Promise<void> {
    const email = 'google.demo@demo.es';
    let cred = this.db.d.credentials.find((c) => c.email === email);
    if (!cred) {
      cred = { id: newId(), email, password: newId() };
      this.db.d.credentials.push(cred);
      this.db.save();
    }
    this.db.setSession(cred.id);
    this.emit({ id: cred.id, email: cred.email });
  }

  async signOut(): Promise<void> {
    this.db.setSession(null);
    this.emit(null);
  }

  /** Solo para la página /dev: cambia de usuario sin contraseña. */
  switchTo(userId: string): void {
    const u = this.userOf(userId);
    if (!u) return;
    this.db.setSession(userId);
    this.emit(u);
  }
}

/* -------------------------------------------------------------- Profiles */

@Injectable()
export class MockProfilesRepository extends ProfilesRepository {
  private db = inject(MockDb);

  async get(id: string): Promise<Profile | null> {
    const p = this.db.d.profiles.find((x) => x.id === id);
    return p ? clone(p) : null;
  }

  async getMany(ids: string[]): Promise<Profile[]> {
    return clone(this.db.d.profiles.filter((p) => ids.includes(p.id)));
  }

  async save(profile: Profile): Promise<Profile> {
    const list = this.db.d.profiles;
    const i = list.findIndex((p) => p.id === profile.id);
    if (i >= 0) list[i] = clone(profile);
    else list.push(clone(profile));
    this.db.save();
    return clone(profile);
  }

  async remove(id: string): Promise<void> {
    const d = this.db.d;
    d.profiles = d.profiles.filter((p) => p.id !== id);
    d.credentials = d.credentials.filter((c) => c.id !== id);
    d.members = d.members.map((m) => (m.player_id === id ? { ...m, status: 'left' as const } : m));
    d.notifications = d.notifications.filter((n) => n.user_id !== id);
    this.db.setSession(null);
    this.db.save();
  }

  /** En el mock la imagen se guarda como data URL (en Supabase será Storage). */
  async uploadAvatar(_userId: string, file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      r.readAsDataURL(file);
    });
  }
}

/* --------------------------------------------------------------- Centers */

@Injectable()
export class MockCentersRepository extends CentersRepository {
  private db = inject(MockDb);
  private clock = inject(Clock);

  async list(filter?: SportsCenterFilter): Promise<SportCenter[]> {
    const q = norm(filter?.q);
    const city = norm(filter?.city);
    const zone = filter?.zone ?? '';
    return clone(
      this.db.d.centers
        .filter(
          (c) =>
            (!q || norm(c.name).includes(q) || norm(c.address).includes(q)) &&
            (!city || norm(c.city).includes(city)) &&
            (!zone || c.zone === zone),
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    );
  }

  async get(id: string): Promise<SportCenter | null> {
    const c = this.db.d.centers.find((x) => x.id === id);
    return c ? clone(c) : null;
  }

  async getMany(ids: string[]): Promise<SportCenter[]> {
    return clone(this.db.d.centers.filter((c) => ids.includes(c.id)));
  }

  async create(input: SportCenterInput, userId: string): Promise<SportCenter> {
    const c: SportCenter = { ...input, id: newId(), created_by: userId, created_at: this.clock.iso() };
    this.db.d.centers.push(c);
    this.db.save();
    return clone(c);
  }
}

/* ----------------------------------------------------------------- Teams */

@Injectable()
export class MockTeamsRepository extends TeamsRepository {
  private db = inject(MockDb);
  private clock = inject(Clock);

  async get(id: string): Promise<Team | null> {
    const t = this.db.d.teams.find((x) => x.id === id);
    return t ? clone(t) : null;
  }

  async getMany(ids: string[]): Promise<Team[]> {
    return clone(this.db.d.teams.filter((t) => ids.includes(t.id)));
  }

  async search(f: TeamFilter): Promise<Team[]> {
    const name = norm(f.name);
    return clone(
      this.db.d.teams.filter(
        (t) =>
          t.active &&
          (!name || norm(t.name).includes(name)) &&
          (!f.sport || t.sport === f.sport) &&
          (!f.level || Math.abs(t.level - Number(f.level)) < 1e-9) &&
          (!f.gender || t.gender === f.gender),
      ),
    );
  }

  async findByInviteCode(code: string): Promise<Team | null> {
    const t = this.db.d.teams.find((x) => x.active && x.invite_code === code.trim());
    return t ? clone(t) : null;
  }

  async joinByInviteCode(code: string): Promise<Team> {
    const team = await this.findByInviteCode(code);
    if (!team) throw new Error('El código de invitación no es válido o ha caducado.');
    const userId = this.db.getSession();
    if (!userId) throw new Error('Inicia sesión para continuar.');
    await this.upsertMember({ team_id: team.id, player_id: userId, role: 'player', status: 'active', created_at: this.clock.iso() });
    return team;
  }

  async create(team: Omit<Team, 'id' | 'created_at' | 'updated_at'>): Promise<Team> {
    const now = this.clock.iso();
    const t: Team = { ...clone(team), id: newId(), created_at: now, updated_at: now };
    this.db.d.teams.push(t);
    this.db.save();
    return clone(t);
  }

  async update(id: string, patch: Partial<Team>): Promise<Team> {
    const i = this.db.d.teams.findIndex((t) => t.id === id);
    if (i < 0) throw new Error('Equipo no encontrado.');
    this.db.d.teams[i] = { ...this.db.d.teams[i], ...clone(patch), id, updated_at: this.clock.iso() };
    this.db.save();
    return clone(this.db.d.teams[i]);
  }

  async listMembers(teamId: string): Promise<TeamMember[]> {
    return clone(this.db.d.members.filter((m) => m.team_id === teamId));
  }

  async listMembersOf(teamIds: string[]): Promise<TeamMember[]> {
    return clone(this.db.d.members.filter((m) => teamIds.includes(m.team_id)));
  }

  async listMembershipsOfPlayer(playerId: string): Promise<TeamMember[]> {
    return clone(this.db.d.members.filter((m) => m.player_id === playerId));
  }

  async upsertMember(member: TeamMember): Promise<TeamMember> {
    const list = this.db.d.members;
    const i = list.findIndex((m) => m.team_id === member.team_id && m.player_id === member.player_id);
    if (i >= 0) list[i] = clone(member);
    else list.push(clone(member));
    this.db.save();
    return clone(member);
  }
}

/* ---------------------------------------------------------- Competitions */

@Injectable()
export class MockCompetitionsRepository extends CompetitionsRepository {
  private db = inject(MockDb);
  private clock = inject(Clock);

  async get(id: string): Promise<Competition | null> {
    const c = this.db.d.competitions.find((x) => x.id === id);
    return c ? clone(c) : null;
  }

  async getMany(ids: string[]): Promise<Competition[]> {
    return clone(this.db.d.competitions.filter((c) => ids.includes(c.id)));
  }

  async searchOpen(f: CompetitionFilter): Promise<Competition[]> {
    const name = norm(f.name);
    return clone(
      this.db.d.competitions
        .filter(
          (c) =>
            c.access === 'open' &&
            c.status === 'enrolling' &&
            (!name || norm(c.name).includes(name)) &&
            (!f.sport || c.sport === f.sport) &&
            (!f.type || c.type === f.type) &&
            (!f.level || Math.abs(c.level - Number(f.level)) < 1e-9) &&
            (!f.gender || c.gender === f.gender) &&
            (!f.zone || c.zone === f.zone),
        )
        .sort((a, b) => a.start_date.localeCompare(b.start_date)),
    );
  }

  async findByCode(code: string): Promise<Competition | null> {
    const c = this.db.d.competitions.find((x) => x.access === 'private' && x.access_code === code.trim());
    return c ? clone(c) : null;
  }

  async listByOrganizer(userId: string): Promise<Competition[]> {
    return clone(this.db.d.competitions.filter((c) => c.organizer_id === userId));
  }

  async listByStatus(status: CompetitionStatus): Promise<Competition[]> {
    return clone(this.db.d.competitions.filter((c) => c.status === status));
  }

  async listByUpper(upperId: string): Promise<Competition[]> {
    return clone(this.db.d.competitions.filter((c) => c.upper_competition_id === upperId));
  }

  async create(c: Omit<Competition, 'id' | 'created_at' | 'updated_at'>): Promise<Competition> {
    const now = this.clock.iso();
    const item: Competition = { ...clone(c), id: newId(), created_at: now, updated_at: now };
    this.db.d.competitions.push(item);
    this.db.save();
    return clone(item);
  }

  async update(id: string, patch: Partial<Competition>): Promise<Competition> {
    const i = this.db.d.competitions.findIndex((c) => c.id === id);
    if (i < 0) throw new Error('Competición no encontrada.');
    this.db.d.competitions[i] = { ...this.db.d.competitions[i], ...clone(patch), id, updated_at: this.clock.iso() };
    this.db.save();
    return clone(this.db.d.competitions[i]);
  }

  async listEntries(competitionId: string): Promise<CompetitionEntry[]> {
    return clone(this.db.d.entries.filter((e) => e.competition_id === competitionId));
  }

  async listEntriesByTeams(teamIds: string[]): Promise<CompetitionEntry[]> {
    return clone(this.db.d.entries.filter((e) => teamIds.includes(e.team_id)));
  }

  async getEntry(id: string): Promise<CompetitionEntry | null> {
    const e = this.db.d.entries.find((x) => x.id === id);
    return e ? clone(e) : null;
  }

  async createEntry(e: Omit<CompetitionEntry, 'id' | 'created_at' | 'updated_at'>, _privateCode?: string): Promise<CompetitionEntry> {
    const now = this.clock.iso();
    const item: CompetitionEntry = { ...clone(e), id: newId(), created_at: now, updated_at: now };
    this.db.d.entries.push(item);
    this.db.save();
    return clone(item);
  }

  async updateEntry(id: string, patch: Partial<CompetitionEntry>): Promise<CompetitionEntry> {
    const i = this.db.d.entries.findIndex((e) => e.id === id);
    if (i < 0) throw new Error('Inscripción no encontrada.');
    this.db.d.entries[i] = { ...this.db.d.entries[i], ...clone(patch), id, updated_at: this.clock.iso() };
    this.db.save();
    return clone(this.db.d.entries[i]);
  }
}

/* ----------------------------------------------------------------- Games */

@Injectable()
export class MockGamesRepository extends GamesRepository {
  private db = inject(MockDb);
  private clock = inject(Clock);

  async get(id: string): Promise<Game | null> {
    const g = this.db.d.games.find((x) => x.id === id);
    return g ? clone(g) : null;
  }

  async listByCompetition(competitionId: string): Promise<Game[]> {
    return clone(
      this.db.d.games.filter((g) => g.competition_id === competitionId).sort((a, b) => a.round - b.round),
    );
  }

  async listByTeams(teamIds: string[]): Promise<Game[]> {
    return clone(this.db.d.games.filter((g) => teamIds.includes(g.home_team_id) || teamIds.includes(g.away_team_id)));
  }

  async listOpen(): Promise<Game[]> {
    const open = ['scheduled', 'booking_proposed', 'booked', 'result_reported', 'no_show_reported'];
    return clone(this.db.d.games.filter((g) => open.includes(g.status)));
  }

  async createMany(drafts: GameDraft[]): Promise<Game[]> {
    const now = this.clock.iso();
    const items = drafts.map((d): Game => ({ ...clone(d), id: newId(), created_at: now, updated_at: now }));
    this.db.d.games.push(...items);
    this.db.save();
    return clone(items);
  }

  async update(game: Game): Promise<Game> {
    const i = this.db.d.games.findIndex((g) => g.id === game.id);
    if (i < 0) throw new Error('Partido no encontrado.');
    this.db.d.games[i] = { ...clone(game), updated_at: this.clock.iso() };
    this.db.save();
    return clone(this.db.d.games[i]);
  }
}

/* --------------------------------------------------------- Notifications */

@Injectable()
export class MockNotificationsRepository extends NotificationsRepository {
  private db = inject(MockDb);
  private clock = inject(Clock);

  async listFor(userId: string): Promise<AppNotification[]> {
    return clone(
      this.db.d.notifications.filter((n) => n.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }

  async add(items: Omit<AppNotification, 'id' | 'created_at'>[]): Promise<AppNotification[]> {
    const now = this.clock.iso();
    const created = items.map((i): AppNotification => ({ ...i, id: newId(), created_at: now }));
    this.db.d.notifications.push(...created);
    this.db.save();
    return clone(created);
  }

  async markRead(userId: string, ids: string[] | 'all'): Promise<void> {
    for (const n of this.db.d.notifications) {
      if (n.user_id === userId && (ids === 'all' || ids.includes(n.id))) n.read = true;
    }
    this.db.save();
  }

  async remove(userId: string, id: string): Promise<void> {
    this.db.d.notifications = this.db.d.notifications.filter((n) => !(n.user_id === userId && n.id === id));
    this.db.save();
  }

  async clear(userId: string): Promise<void> {
    this.db.d.notifications = this.db.d.notifications.filter((n) => n.user_id !== userId);
    this.db.save();
  }
}
