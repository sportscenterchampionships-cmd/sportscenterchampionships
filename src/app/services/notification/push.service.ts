import { effect, inject, Injectable } from '@angular/core';
import { getMessaging, getToken, isSupported, onMessage, Messaging } from 'firebase/messaging';
import { AppNotification } from '../../models/app.interface';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../core/supabase.service';
import { environment, firebaseApp, firebaseVapidKey } from '../../../environments/app.environment';

/**
 * Registro del dispositivo web y visualización de notificaciones FCM.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private auth = inject(AuthService);
  private sb = inject(SupabaseService);
  private messagingPromise: Promise<Messaging | null> | null = null;
  private foregroundListenerStarted = false;

  constructor() {
    effect(() => {
      if (!environment.useMock && this.auth.profile()?.push_enabled && this.permission === 'granted') {
        void this.registerCurrentDevice().catch((error) => console.error('[push] No se pudo renovar el dispositivo FCM.', error));
      }
    });
  }

  get supported(): boolean {
    return typeof Notification !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator &&
      (typeof window === 'undefined' || window.isSecureContext);
  }

  get permission(): NotificationPermission | 'unsupported' {
    return this.supported ? Notification.permission : 'unsupported';
  }

  /** Pide permiso al usuario. Devuelve true si queda concedido. */
  async requestPermission(): Promise<boolean> {
    if (!this.supported) return false;
    if (Notification.permission === 'granted') return environment.useMock || await this.registerCurrentDevice();
    if (Notification.permission === 'denied') return false;
    if ((await Notification.requestPermission()) !== 'granted') return false;
    return environment.useMock || await this.registerCurrentDevice();
  }

  async disableCurrentDevice(): Promise<void> {
    if (environment.useMock) return;
    const messaging = await this.messaging();
    if (!messaging) return;
    const registration = await this.messagingRegistration();
    const token = await getToken(messaging, { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration });
    if (token) {
      const { error } = await this.sb.client.rpc('unregister_push_device', { p_fcm_token: token });
      if (error) throw new Error(error.message);
      await (await import('firebase/messaging')).deleteToken(messaging);
    }
  }

  private async registerCurrentDevice(): Promise<boolean> {
    if (!this.auth.userId()) return false;
    const messaging = await this.messaging();
    if (!messaging) return false;
    const registration = await this.messagingRegistration();
    const token = await getToken(messaging, { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration });
    if (!token) return false;
    const { error } = await this.sb.client.rpc('register_push_device', { p_fcm_token: token, p_platform: 'web' });
    if (error) throw new Error(error.message);
    this.startForegroundListener(messaging, registration);
    return true;
  }

  private async messaging(): Promise<Messaging | null> {
    if (!this.messagingPromise) {
      this.messagingPromise = isSupported().then((supported) => supported ? getMessaging(firebaseApp) : null).catch(() => null);
    }
    return this.messagingPromise;
  }

  private async messagingRegistration(): Promise<ServiceWorkerRegistration> {
    const base = new URL(document.baseURI);
    const workerUrl = new URL('firebase-messaging-sw.js', base);
    const scope = new URL('fcm-push-scope/', base).pathname;
    const existing = await navigator.serviceWorker.getRegistration(scope);
    return existing ?? navigator.serviceWorker.register(workerUrl.href, { scope });
  }

  private startForegroundListener(messaging: Messaging, registration: ServiceWorkerRegistration): void {
    if (this.foregroundListenerStarted) return;
    this.foregroundListenerStarted = true;
    onMessage(messaging, (payload) => {
      const data = payload.data ?? {};
      void registration.showNotification(data['title'] || 'Sportify', {
        body: data['body'] || '',
        icon: 'assets/icons/pwa/icon-192x192.png',
        tag: data['notification_id'] || undefined,
        data: { link: data['link'] || '/dashboard' },
      });
    });
  }

  async showLocal(n: AppNotification): Promise<void> {
    if (!environment.useMock) return;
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
