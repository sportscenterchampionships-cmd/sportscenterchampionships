import { Injectable, inject } from '@angular/core';
import { AppNotification } from '../../../models/app.interface';
import { NotificationsRepository } from '../repositories';
import { SupabaseService } from '../../../services/core/supabase.service';

const throwIfError = (error: { message: string } | null): void => {
  if (error) throw new Error(error.message);
};

@Injectable()
export class SupabaseNotificationsRepository extends NotificationsRepository {
  private readonly sb = inject(SupabaseService).client;

  async listFor(userId: string): Promise<AppNotification[]> {
    const { data, error } = await this.sb.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false });
    throwIfError(error);
    return (data ?? []) as AppNotification[];
  }

  async add(items: Omit<AppNotification, 'id' | 'created_at'>[]): Promise<AppNotification[]> {
    if (!items.length) return [];
    const { data, error } = await this.sb.functions.invoke('notification-commands', {
      body: { action: 'add', items },
    });
    throwIfError(error);
    return (data?.data ?? []) as AppNotification[];
  }

  async markRead(userId: string, ids: string[] | 'all'): Promise<void> {
    let query = this.sb.from('notifications').update({ read: true }).eq('user_id', userId);
    if (ids !== 'all') {
      if (!ids.length) return;
      query = query.in('id', ids);
    }
    const { error } = await query;
    throwIfError(error);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { error } = await this.sb.from('notifications').delete().eq('user_id', userId).eq('id', id);
    throwIfError(error);
  }

  async clear(userId: string): Promise<void> {
    const { error } = await this.sb.from('notifications').delete().eq('user_id', userId);
    throwIfError(error);
  }
}
