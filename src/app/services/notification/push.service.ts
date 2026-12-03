import { inject, Injectable } from '@angular/core';
import { AppNotification } from '../../models/app.interface';
import { AuthService } from '../auth/auth.service';

/**
 * Notificaciones del sistema (push).
 *
 * MODO MOCK: solo muestra avisos locales del navegador mientras la app está abierta.
 * FASE SIGUIENTE: se añadirá la suscripción Web Push (VAPID) y el envío desde una Edge Function
 * de Supabase; el método showLocal dejará de usarse.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private auth = inject(AuthService);

  get supported(): boolean {
    return typeof Notification !== 'undefined';
  }

  get permission(): NotificationPermission | 'unsupported' {
    return this.supported ? Notification.permission : 'unsupported';
  }

  /** Pide permiso al usuario. Devuelve true si queda concedido. */
  async requestPermission(): Promise<boolean> {
    if (!this.supported) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    return (await Notification.requestPermission()) === 'granted';
  }

  async showLocal(n: AppNotification): Promise<void> {
    if (!this.supported || Notification.permission !== 'granted') return;
    if (!this.auth.profile()?.push_enabled) return;
    const options: NotificationOptions = { body: n.body, icon: 'assets/icons/pwa/icon-192x192.png', tag: n.id };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(n.title, options);
      else new Notification(n.title, options);
    } catch {
      /* el navegador no permite mostrarla */
    }
  }
}
