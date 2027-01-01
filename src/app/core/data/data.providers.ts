import { Provider } from '@angular/core';
import { environment } from '../../../environments/app.environment';
import {
  AuthRepository,
  CentersRepository,
  CompetitionsRepository,
  GamesRepository,
  NotificationsRepository,
  ProfilesRepository,
  TeamsRepository,
} from './repositories';
import {
  MockAuthRepository,
  MockCentersRepository,
  MockCompetitionsRepository,
  MockGamesRepository,
  MockNotificationsRepository,
  MockProfilesRepository,
  MockTeamsRepository,
} from './mock/mock-repositories';
import {
  SupabaseAuthRepository,
  SupabaseCentersRepository,
  SupabaseProfilesRepository,
} from './supabase/base.repositories';
import { SupabaseTeamsRepository } from './supabase/teams.repository';
import { SupabaseCompetitionsRepository } from './supabase/competitions.repository';
import { SupabaseGamesRepository } from './supabase/games.repository';
import { SupabaseNotificationsRepository } from './supabase/notifications.repository';

/**
 * Selecciona la implementación de datos.
 *
 * FASE SIGUIENTE (Supabase): crear Supabase*Repository (mismos contratos) y devolverlos aquí
 * cuando environment.useMock sea false.
 */
export function provideData(): Provider[] {
  if (!environment.useMock) {
    return [
      SupabaseAuthRepository,
      { provide: AuthRepository, useExisting: SupabaseAuthRepository },
      { provide: ProfilesRepository, useClass: SupabaseProfilesRepository },
      { provide: CentersRepository, useClass: SupabaseCentersRepository },
      { provide: TeamsRepository, useClass: SupabaseTeamsRepository },
      { provide: CompetitionsRepository, useClass: SupabaseCompetitionsRepository },
      { provide: GamesRepository, useClass: SupabaseGamesRepository },
      { provide: NotificationsRepository, useClass: SupabaseNotificationsRepository },
    ];
  }
  return [
    MockAuthRepository,
    { provide: AuthRepository, useExisting: MockAuthRepository },
    { provide: ProfilesRepository, useClass: MockProfilesRepository },
    { provide: CentersRepository, useClass: MockCentersRepository },
    { provide: TeamsRepository, useClass: MockTeamsRepository },
    { provide: CompetitionsRepository, useClass: MockCompetitionsRepository },
    { provide: GamesRepository, useClass: MockGamesRepository },
    { provide: NotificationsRepository, useClass: MockNotificationsRepository },
  ];
}
