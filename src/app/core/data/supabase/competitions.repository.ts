import { Injectable, inject } from '@angular/core';
import {
  Competition,
  CompetitionEntry,
  CompetitionFilter,
  CompetitionStatus,
} from '../../../models/app.interface';
import { CompetitionsRepository } from '../repositories';
import { SupabaseService } from '../../../services/core/supabase.service';

const throwIfError = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

@Injectable()
export class SupabaseCompetitionsRepository extends CompetitionsRepository {
  private readonly sb = inject(SupabaseService).client;

  async get(id: string, privateCode?: string): Promise<Competition | null> {
    const { data, error } = await this.sb.from('competitions').select('*').eq('id', id).maybeSingle();
    throwIfError(error);
    if (!data) return privateCode ? this.findByCode(privateCode).then((c) => c?.id === id ? c : null) : null;
    let accessCode: string | null = null;
    if (data.access === 'private') {
      const { data: secret, error: secretError } = await this.sb.from('competition_secrets').select('access_code').eq('competition_id', id).maybeSingle();
      throwIfError(secretError);
      accessCode = secret?.access_code ?? null;
      if (privateCode && !accessCode) {
        const byCode = await this.findByCode(privateCode);
        if (byCode?.id === id) return byCode;
      }
    }
    return { ...data, access_code: accessCode } as unknown as Competition;
  }

  async getMany(ids: string[]): Promise<Competition[]> {
    if (!ids.length) return [];
    const { data, error } = await this.sb.from('competitions').select('*').in('id', ids);
    throwIfError(error);
    const rows = data ?? [];
    const codes = await Promise.all(rows.map(async (row) => {
      if (row.access !== 'private') return null;
      const { data: secret, error: secretError } = await this.sb.from('competition_secrets').select('access_code').eq('competition_id', row.id).maybeSingle();
      throwIfError(secretError);
      return secret?.access_code ?? null;
    }));
    return rows.map((row, i) => ({ ...row, access_code: codes[i] }) as unknown as Competition);
  }

  async searchOpen(filter: CompetitionFilter): Promise<Competition[]> {
    let query = this.sb.from('competitions').select('*').eq('access', 'open').eq('status', 'enrolling').order('start_date');
    if (filter.name?.trim()) query = query.ilike('name', `%${filter.name.trim()}%`);
    if (filter.sport) query = query.eq('sport', filter.sport);
    if (filter.type) query = query.eq('type', filter.type);
    if (filter.level !== '' && filter.level != null) query = query.eq('level', filter.level);
    if (filter.gender) query = query.eq('gender', filter.gender);
    if (filter.zone) query = query.eq('zone', filter.zone);
    const { data, error } = await query;
    throwIfError(error);
    return (data ?? []).map((row) => ({ ...row, access_code: null }) as unknown as Competition);
  }

  async findByCode(code: string): Promise<Competition | null> {
    const { data, error } = await this.sb.functions.invoke('competition-commands', {
      body: { action: 'lookup_private_code', code: code.trim() },
    });
    throwIfError(error);
    return data?.data ? data.data as Competition : null;
  }

  async listByOrganizer(userId: string): Promise<Competition[]> {
    const { data, error } = await this.sb.from('competitions').select('*').eq('organizer_id', userId).order('start_date', { ascending: false });
    throwIfError(error);
    return this.addMissingCodes(data ?? []);
  }

  async listByStatus(status: CompetitionStatus): Promise<Competition[]> {
    const { data, error } = await this.sb.from('competitions').select('*').eq('status', status);
    throwIfError(error);
    return this.addMissingCodes(data ?? []);
  }

  async listByUpper(upperId: string): Promise<Competition[]> {
    const { data, error } = await this.sb.from('competitions').select('*').eq('upper_competition_id', upperId).order('level');
    throwIfError(error);
    return this.addMissingCodes(data ?? []);
  }

  private async addMissingCodes(rows: { id: string; access: string; [key: string]: unknown }[]): Promise<Competition[]> {
    const codes = await Promise.all(rows.map(async (row) => {
      if (row.access !== 'private') return null;
      const { data, error } = await this.sb.from('competition_secrets').select('access_code').eq('competition_id', row.id).maybeSingle();
      throwIfError(error);
      return data?.access_code ?? null;
    }));
    return rows.map((row, index) => ({ ...row, access_code: codes[index] }) as unknown as Competition);
  }

  async create(c: Omit<Competition, 'id' | 'created_at' | 'updated_at'>): Promise<Competition> {
    const { data, error } = await this.sb.functions.invoke('competition-commands', {
      body: { action: 'create', competition: c },
    });
    throwIfError(error);
    const created = await this.get(String(data?.data ?? ''));
    if (!created) throw new Error('No se pudo cargar la competición creada.');
    return created;
  }

  async update(id: string, patch: Partial<Competition>): Promise<Competition> {
    const { data, error } = await this.sb.functions.invoke('competition-commands', {
      body: { action: 'update', competition_id: id, patch },
    });
    throwIfError(error);
    const updated = await this.get(String(data?.data ?? id));
    if (!updated) throw new Error('Competición no encontrada.');
    return updated;
  }

  async listEntries(competitionId: string): Promise<CompetitionEntry[]> {
    const { data, error } = await this.sb.from('competition_entries').select('*').eq('competition_id', competitionId);
    throwIfError(error);
    return (data ?? []) as CompetitionEntry[];
  }

  async listEntriesByTeams(teamIds: string[]): Promise<CompetitionEntry[]> {
    if (!teamIds.length) return [];
    const { data, error } = await this.sb.from('competition_entries').select('*').in('team_id', teamIds);
    throwIfError(error);
    return (data ?? []) as CompetitionEntry[];
  }

  async getEntry(id: string): Promise<CompetitionEntry | null> {
    const { data, error } = await this.sb.from('competition_entries').select('*').eq('id', id).maybeSingle();
    throwIfError(error);
    return data as CompetitionEntry | null;
  }

  async createEntry(e: Omit<CompetitionEntry, 'id' | 'created_at' | 'updated_at'>, privateCode?: string): Promise<CompetitionEntry> {
    const { data, error } = await this.sb.functions.invoke('competition-commands', {
      body: { action: 'join', competition_id: e.competition_id, team_id: e.team_id, code: privateCode ?? null },
    });
    throwIfError(error);
    const created = data?.data ? await this.getEntry(String(data.data)) : null;
    if (!created) throw new Error('No se pudo registrar la inscripción.');
    return created;
  }

  async updateEntry(id: string, patch: Partial<CompetitionEntry>): Promise<CompetitionEntry> {
    const current = await this.getEntry(id);
    if (!current) throw new Error('Inscripción no encontrada.');
    if (patch.status === 'accepted' || patch.status === 'rejected') {
      const { error } = await this.sb.functions.invoke('competition-commands', {
        body: { action: 'resolve_entry', entry_id: id, accept: patch.status === 'accepted' },
      });
      throwIfError(error);
    } else if (patch.status === 'withdrawn') {
      const { error } = await this.sb.functions.invoke('competition-commands', {
        body: { action: 'withdraw', competition_id: current.competition_id, team_id: current.team_id },
      });
      throwIfError(error);
    } else if (patch.status === 'expelled') {
      const { error } = await this.sb.functions.invoke('competition-commands', {
        body: { action: 'expel_entry', entry_id: id },
      });
      throwIfError(error);
    } else {
      throw new Error('La transición de esta inscripción necesita un comando de servidor específico.');
    }
    const updated = await this.getEntry(id);
    if (!updated) throw new Error('No se pudo actualizar la inscripción.');
    return updated;
  }

  override async startNextSeason(
    ladderIds: string[],
    startDate: string,
    plan: Array<{ competition_id: string; teams: Array<{ team_id: string; kind: 'promoted' | 'relegated' | 'stays' }> }>,
  ): Promise<Competition[]> {
    const { data, error } = await this.sb.functions.invoke('competition-commands', {
      body: { action: 'start_next_season', ladder_ids: ladderIds, start_date: startDate, plan },
    });
    throwIfError(error);
    const rows = data?.data as Array<{ id: string }> | undefined;
    if (!Array.isArray(rows) || rows.length !== ladderIds.length) throw new Error('El servidor no devolvió todas las nuevas divisiones.');
    const competitions = await this.getMany(rows.map((row) => row.id));
    if (competitions.length !== rows.length) throw new Error('No se pudieron cargar las nuevas temporadas.');
    return rows.map((row) => competitions.find((competition) => competition.id === row.id)!);
  }
}
