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
} from '../../models/app.interface';

/**
 * CONTRATOS DE ACCESO A DATOS
 *
 * La app solo habla con estas clases abstractas. Hoy las implementa el "mock"
 * (datos en el navegador); en la siguiente fase se escribirán implementaciones
 * con Supabase (SupabaseTeamsRepository, etc.) y se cambiará el provider en
 * data.providers.ts SIN tocar servicios ni componentes.
 */

export abstract class AuthRepository {
  abstract getSession(): Promise<AuthUser | null>;
  /** Devuelve una función para cancelar la suscripción. */
  abstract onChange(cb: (user: AuthUser | null) => void): () => void;
  abstract signUp(email: string, password: string): Promise<AuthUser>;
  abstract signIn(email: string, password: string): Promise<AuthUser>;
  abstract requestPasswordReset(email: string, redirectTo: string): Promise<void>;
  abstract updatePassword(password: string): Promise<void>;
  abstract signInWithGoogle(): Promise<void>;
  abstract signOut(): Promise<void>;
}

export abstract class ProfilesRepository {
  abstract get(id: string): Promise<Profile | null>;
  abstract getMany(ids: string[]): Promise<Profile[]>;
  /** Crea o actualiza (upsert) el perfil. */
  abstract save(profile: Profile): Promise<Profile>;
  abstract remove(id: string): Promise<void>;
  /** Sube el avatar y devuelve su URL pública. */
  abstract uploadAvatar(userId: string, file: File): Promise<string>;
}

export abstract class CentersRepository {
  abstract list(filter?: SportsCenterFilter): Promise<SportCenter[]>;
  abstract get(id: string): Promise<SportCenter | null>;
  abstract getMany(ids: string[]): Promise<SportCenter[]>;
  abstract create(input: SportCenterInput, userId: string): Promise<SportCenter>;
}

export abstract class TeamsRepository {
  abstract get(id: string): Promise<Team | null>;
  abstract getMany(ids: string[]): Promise<Team[]>;
  /** Equipos activos que cumplen el filtro (el filtro por nombre de centro se resuelve en el servicio). */
  abstract search(filter: TeamFilter): Promise<Team[]>;
  abstract findByInviteCode(code: string): Promise<Team | null>;
  /** Canjea el código en una única transacción y devuelve el equipo ya incorporado. */
  abstract joinByInviteCode(code: string): Promise<Team>;
  abstract create(team: Omit<Team, 'id' | 'created_at' | 'updated_at'>): Promise<Team>;
  abstract update(id: string, patch: Partial<Team>): Promise<Team>;
  abstract listMembers(teamId: string): Promise<TeamMember[]>;
  abstract listMembersOf(teamIds: string[]): Promise<TeamMember[]>;
  abstract listMembershipsOfPlayer(playerId: string): Promise<TeamMember[]>;
  abstract upsertMember(member: TeamMember): Promise<TeamMember>;
}

export abstract class CompetitionsRepository {
  abstract get(id: string, privateCode?: string): Promise<Competition | null>;
  abstract getMany(ids: string[]): Promise<Competition[]>;
  /** Solo competiciones abiertas (access = open) en estado 'enrolling'. */
  abstract searchOpen(filter: CompetitionFilter): Promise<Competition[]>;
  abstract findByCode(code: string): Promise<Competition | null>;
  abstract listByOrganizer(userId: string): Promise<Competition[]>;
  abstract listByStatus(status: CompetitionStatus): Promise<Competition[]>;
  /** Ligas que son la división inferior de la indicada. */
  abstract listByUpper(upperId: string): Promise<Competition[]>;
  abstract create(c: Omit<Competition, 'id' | 'created_at' | 'updated_at'>): Promise<Competition>;
  abstract update(id: string, patch: Partial<Competition>): Promise<Competition>;

  abstract listEntries(competitionId: string): Promise<CompetitionEntry[]>;
  abstract listEntriesByTeams(teamIds: string[]): Promise<CompetitionEntry[]>;
  abstract getEntry(id: string): Promise<CompetitionEntry | null>;
  abstract createEntry(e: Omit<CompetitionEntry, 'id' | 'created_at' | 'updated_at'>, privateCode?: string): Promise<CompetitionEntry>;
  abstract updateEntry(id: string, patch: Partial<CompetitionEntry>): Promise<CompetitionEntry>;
  async startNextSeason(
    _ladderIds: string[],
    _startDate: string,
    _plan: Array<{ competition_id: string; teams: Array<{ team_id: string; kind: 'promoted' | 'relegated' | 'stays' }> }>,
  ): Promise<Competition[]> {
    throw new Error('La creación de temporadas no está disponible en este repositorio.');
  }
}

export abstract class GamesRepository {
  abstract get(id: string): Promise<Game | null>;
  abstract listByCompetition(competitionId: string): Promise<Game[]>;
  abstract listByTeams(teamIds: string[]): Promise<Game[]>;
  /** Partidos aún abiertos (para el proceso automático de avisos y transiciones). */
  abstract listOpen(): Promise<Game[]>;
  abstract createMany(drafts: GameDraft[]): Promise<Game[]>;
  abstract update(game: Game): Promise<Game>;
}

export abstract class NotificationsRepository {
  abstract listFor(userId: string): Promise<AppNotification[]>;
  abstract add(items: Omit<AppNotification, 'id' | 'created_at'>[]): Promise<AppNotification[]>;
  abstract markRead(userId: string, ids: string[] | 'all'): Promise<void>;
  abstract remove(userId: string, id: string): Promise<void>;
  abstract clear(userId: string): Promise<void>;
}
