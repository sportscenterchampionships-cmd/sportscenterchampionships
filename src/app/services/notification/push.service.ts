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
    const token = await this.getFcmToken(messaging, registration);
    if (!token) return false;
    const { error } = await this.sb.client.rpc('register_push_device', { p_fcm_token: token, p_platform: 'web' });
    if (error) throw new Error(error.message);
    this.startForegroundListener(messaging, registration);
    return true;
  }

  private async getFcmToken(messaging: Messaging, registration: ServiceWorkerRegistration): Promise<string> {
    const options = { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration };
    try {
      return await getToken(messaging, options);
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      if (!message.includes('registration failed - push service error')) throw error;

      // Chrome can retain an incomplete subscription after a failed first attempt.
      // Clear only the FCM worker's subscription and retry once.
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      return getToken(messaging, options);
    }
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
    const scopeUrl = new URL('fcm-push-scope/', base);
    // getRegistration(url) returns any worker whose broader scope matches this URL;
    // Angular's root ngsw worker would otherwise win before the dedicated FCM worker exists.
    const registrations = await navigator.serviceWorker.getRegistrations();
    const registration = registrations.find((candidate) => candidate.scope === scopeUrl.href) ??
      await navigator.serviceWorker.register(workerUrl.href, { scope: scopeUrl.pathname });
    await this.waitForActiveWorker(registration);
    return registration;
  }

  private waitForActiveWorker(registration: ServiceWorkerRegistration): Promise<void> {
    if (registration.active?.state === 'activated') return Promise.resolve();
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) return Promise.reject(new Error('El service worker de FCM no tiene un worker activo.'));

    return new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => finish(new Error('El service worker de FCM tardó demasiado en activarse.')), 15_000);
      const check = () => {
        if (registration.active?.state === 'activated') finish();
        else if (worker.state === 'redundant') finish(new Error('El service worker de FCM no pudo activarse.'));
      };
      const finish = (error?: Error) => {
        window.clearTimeout(timeout);
        worker.removeEventListener('statechange', check);
        if (error) reject(error);
        else resolve();
      };
      worker.addEventListener('statechange', check);
      check();
    });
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
