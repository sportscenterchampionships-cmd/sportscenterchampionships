import { Injectable, inject } from '@angular/core';
import { Game, GameDraft } from '../../../models/app.interface';
import { GamesRepository } from '../repositories';
import { SupabaseService } from '../../../services/core/supabase.service';

const throwIfError = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

@Injectable()
export class SupabaseGamesRepository extends GamesRepository {
  private readonly sb = inject(SupabaseService).client;

  async get(id: string): Promise<Game | null> {
    const { data, error } = await this.sb.from('games').select('*').eq('id', id).maybeSingle();
    throwIfError(error);
    return data as unknown as Game | null;
  }

  async listByCompetition(competitionId: string): Promise<Game[]> {
    const { data, error } = await this.sb.from('games').select('*').eq('competition_id', competitionId)
      .order('round').order('week_start').order('slot').order('leg');
    throwIfError(error);
    return (data ?? []) as unknown as Game[];
  }

  async listByTeams(teamIds: string[]): Promise<Game[]> {
    if (!teamIds.length) return [];
    const { data, error } = await this.sb.from('games').select('*')
      .or(`home_team_id.in.(${teamIds.join(',')}),away_team_id.in.(${teamIds.join(',')})`)
      .order('week_start');
    throwIfError(error);
    return (data ?? []) as unknown as Game[];
  }

  async listOpen(): Promise<Game[]> {
    const { data, error } = await this.sb.from('games').select('*')
      .in('status', ['scheduled', 'booking_proposed', 'booked', 'result_reported', 'disputed', 'no_show_reported'])
      .order('week_start');
    throwIfError(error);
    return (data ?? []) as unknown as Game[];
  }

  async createMany(drafts: GameDraft[]): Promise<Game[]> {
    if (!drafts.length) return [];
    const { data, error } = await this.sb.functions.invoke('game-commands', {
      body: { action: 'create_many', games: drafts },
    });
    throwIfError(error);
    if (!Array.isArray(data?.data)) throw new Error('El servidor no devolvió los partidos creados.');
    return data.data as Game[];
  }

  async update(game: Game): Promise<Game> {
    const { data, error } = await this.sb.functions.invoke('game-commands', {
      body: { action: 'update', game },
    });
    throwIfError(error);
    const updated = await this.get(String(data?.data ?? game.id));
    if (!updated) throw new Error('Partido no encontrado después de actualizarlo.');
    return updated;
  }
}
