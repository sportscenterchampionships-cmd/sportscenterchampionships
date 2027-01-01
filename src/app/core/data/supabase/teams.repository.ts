import { Injectable, inject } from '@angular/core';
import {
  DayAvailability,
  Team,
  TeamFilter,
  TeamMember,
} from '../../../models/app.interface';
import { DAYS } from '../../domain/constants';
import { TeamsRepository } from '../repositories';
import { SupabaseService } from '../../../services/core/supabase.service';

const throwIfError = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

@Injectable()
export class SupabaseTeamsRepository extends TeamsRepository {
  private readonly sb = inject(SupabaseService).client;

  private async publicCard(id: string): Promise<Team | null> {
    const { data, error } = await this.sb.rpc('team_public_card', { p_team_id: id });
    throwIfError(error);
    return data ? this.mapCard(data as unknown as Record<string, unknown>) : null;
  }

  private mapCard(row: Record<string, unknown>): Team {
    return {
      id: String(row['id']), name: String(row['name']), sport: row['sport'] as Team['sport'],
      gender: row['gender'] as Team['gender'], level: Number(row['level']), zone: row['zone'] as Team['zone'],
      center_id: row['center_id'] ? String(row['center_id']) : null, image: row['image'] ? String(row['image']) : null,
      captain_id: '', invite_code: '', availability: [], active: true, created_at: '', updated_at: '',
    };
  }

  async get(id: string): Promise<Team | null> {
    const { data, error } = await this.sb.from('teams').select('*').eq('id', id).maybeSingle();
    throwIfError(error);
    if (!data) return this.publicCard(id);
    const [secret, days] = await Promise.all([
      this.sb.from('team_secrets').select('invite_code').eq('team_id', id).maybeSingle(),
      this.sb.from('team_availability').select('*').eq('team_id', id),
    ]);
    throwIfError(secret.error);
    throwIfError(days.error);
    const availability = DAYS.map((d): DayAvailability => {
      const row = days.data?.find((x) => x.day_key === d.key);
      return {
        key: d.key, label: d.label, enabled: row?.enabled ?? false,
        morning: { start: row?.morning_start?.slice(0, 5) ?? null, end: row?.morning_end?.slice(0, 5) ?? null },
        afternoon: { start: row?.afternoon_start?.slice(0, 5) ?? null, end: row?.afternoon_end?.slice(0, 5) ?? null },
      };
    });
    return {
      id: data.id, name: data.name, sport: data.sport as Team['sport'], gender: data.gender as Team['gender'],
      level: Number(data.level), zone: data.zone as Team['zone'], center_id: data.center_id, image: data.image,
      captain_id: data.captain_id, invite_code: secret.data?.invite_code ?? '', availability, active: data.active,
      created_at: data.created_at, updated_at: data.updated_at,
    };
  }

  async getMany(ids: string[]): Promise<Team[]> {
    const result = await Promise.all([...new Set(ids)].map((id) => this.get(id)));
    return result.filter((team): team is Team => team !== null);
  }

  async search(filter: TeamFilter): Promise<Team[]> {
    const { data, error } = await this.sb.rpc('search_team_cards', { p_filter: filter as never });
    throwIfError(error);
    return (data ?? []).map((row) => this.mapCard(row as unknown as Record<string, unknown>));
  }

  async findByInviteCode(code: string): Promise<Team | null> {
    const { data, error } = await this.sb.rpc('preview_team_invite', { p_code: code.trim() });
    throwIfError(error);
    return data ? this.mapCard(data as unknown as Record<string, unknown>) : null;
  }

  async joinByInviteCode(code: string): Promise<Team> {
    const { data, error } = await this.sb.functions.invoke('team-commands', { body: { action: 'join_by_invite', code: code.trim() } });
    throwIfError(error);
    if (!data?.data) throw new Error('El código de invitación no es válido o ha caducado.');
    const team = await this.get(String(data.data));
    if (!team) throw new Error('No se pudo cargar el equipo al que te has unido.');
    return team;
  }

  async create(team: Omit<Team, 'id' | 'created_at' | 'updated_at'>): Promise<Team> {
    const { data, error } = await this.sb.functions.invoke('team-commands', { body: { action: 'create', team } });
    throwIfError(error);
    if (!data?.data) throw new Error('No se pudo crear el equipo.');
    const created = await this.get(String(data.data));
    if (!created) throw new Error('No se pudo cargar el equipo creado.');
    return created;
  }

  async update(id: string, patch: Partial<Team>): Promise<Team> {
    const { data, error } = await this.sb.functions.invoke('team-commands', { body: { action: 'update', team_id: id, patch } });
    throwIfError(error);
    const updated = await this.get(String(data?.data ?? id));
    if (!updated) throw new Error('Equipo no encontrado.');
    return updated;
  }

  async listMembers(teamId: string): Promise<TeamMember[]> {
    const { data, error } = await this.sb.from('team_members').select('*').eq('team_id', teamId);
    throwIfError(error);
    return (data ?? []) as TeamMember[];
  }

  async listMembersOf(teamIds: string[]): Promise<TeamMember[]> {
    if (!teamIds.length) return [];
    const { data, error } = await this.sb.from('team_members').select('*').in('team_id', teamIds);
    throwIfError(error);
    return (data ?? []) as TeamMember[];
  }

  async listMembershipsOfPlayer(playerId: string): Promise<TeamMember[]> {
    const { data, error } = await this.sb.from('team_members').select('*').eq('player_id', playerId);
    throwIfError(error);
    return (data ?? []) as TeamMember[];
  }

  async upsertMember(member: TeamMember): Promise<TeamMember> {
    const ownJoinRequest = member.player_id === (await this.sb.auth.getUser()).data.user?.id
      && member.role === 'player' && member.status === 'pending';
    const { data, error } = await this.sb.functions.invoke('team-commands', {
      body: ownJoinRequest
        ? { action: 'request_join', team_id: member.team_id }
        : { action: 'member', ...member },
    });
    throwIfError(error);
    return member;
  }
}
