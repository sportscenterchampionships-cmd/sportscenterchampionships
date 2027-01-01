import { computed, inject, Injectable, signal } from '@angular/core';
import { AppNotification, NotificationType } from '../../models/app.interface';
import { NotificationsRepository, ProfilesRepository } from '../../core/data/repositories';
import { buildNotification, NotifParams } from '../../core/logic/notifications';
import { AuthService } from '../auth/auth.service';
import { PushService } from './push.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private repo = inject(NotificationsRepository);
  private profiles = inject(ProfilesRepository);
  private auth = inject(AuthService);
  private push = inject(PushService);

  readonly items = signal<AppNotification[]>([]);
  readonly unread = computed(() => this.items().filter((n) => !n.read).length);

  private known: Set<string> | null = null;
  private refreshVersion = 0;

  /** Se llama al cambiar de usuario (lo hace AppComponent): olvida lo ya visto y recarga la bandeja. */
  async reset(): Promise<void> {
    this.known = null;
    await this.refresh();
  }

  async refresh(): Promise<void> {
    const version = ++this.refreshVersion;
    const uid = this.auth.userId();
    if (!uid) {
      this.items.set([]);
      return;
    }
    const list = await this.repo.listFor(uid);
    // Una consulta que termina tarde no debe cargar avisos de una sesión anterior.
    if (version !== this.refreshVersion || this.auth.userId() !== uid) return;
    if (this.known) {
      const known = this.known;
      list.filter((n) => !known.has(n.id) && !n.read && n.push).forEach((n) => void this.push.showLocal(n));
    }
    this.known = new Set(list.map((n) => n.id));
    this.items.set(list);
  }

  async markRead(id: string): Promise<void> {
    const uid = this.auth.requireUserId();
    await this.repo.markRead(uid, [id]);
    if (this.auth.userId() !== uid) return;
    this.items.update((l) => l.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }

  async markAllRead(): Promise<void> {
    const uid = this.auth.requireUserId();
    await this.repo.markRead(uid, 'all');
    if (this.auth.userId() !== uid) return;
    this.items.update((l) => l.map((n) => ({ ...n, read: true })));
  }

  async remove(id: string): Promise<void> {
    const uid = this.auth.requireUserId();
    await this.repo.remove(uid, id);
    if (this.auth.userId() !== uid) return;
    this.items.update((l) => l.filter((n) => n.id !== id));
  }

  async clear(): Promise<void> {
    const uid = this.auth.requireUserId();
    await this.repo.clear(uid);
    if (this.auth.userId() !== uid) return;
    this.items.set([]);
  }

  /**
   * Crea una notificación para cada usuario indicado (sin duplicados y sin el "actor").
   *
   * [BACKEND] Con Supabase, las notificaciones destinadas a OTROS usuarios no podrán insertarse
   * desde el cliente (RLS): este método pasará a ser un trigger / función de base de datos que se
   * dispara con cada cambio de estado. La matriz de textos y destinatarios es la misma.
   */
  async notify(
    users: Iterable<string>,
    type: NotificationType,
    params: NotifParams,
    link: string | null,
    exclude: (string | null | undefined)[] = [],
  ): Promise<void> {
    const skip = new Set(exclude.filter((x): x is string => !!x));
    let ids = [...new Set(users)].filter((id) => !skip.has(id));
    if (!ids.length) return;
    // los compañeros ficticios (sin cuenta) no reciben avisos
    const guests = new Set((await this.profiles.getMany(ids)).filter((p) => p.is_guest).map((p) => p.id));
    ids = ids.filter((id) => !guests.has(id));
    if (!ids.length) return;
    const built = buildNotification(type, params);
    await this.repo.add(ids.map((user_id) => ({ user_id, type, title: built.title, body: built.body, link, push: built.push, read: false })));
    const me = this.auth.userId();
    if (me && ids.includes(me)) await this.refresh();
  }
}
