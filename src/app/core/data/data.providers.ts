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

/**
 * Selecciona la implementación de datos.
 *
 * FASE SIGUIENTE (Supabase): crear Supabase*Repository (mismos contratos) y devolverlos aquí
 * cuando environment.useMock sea false.
 */
export function provideData(): Provider[] {
  if (!environment.useMock) {
    throw new Error(
      'environment.useMock = false pero todavía no hay repositorios de Supabase. ' +
        'Impleméntalos en core/data/supabase/ y regístralos en data.providers.ts.',
    );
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
