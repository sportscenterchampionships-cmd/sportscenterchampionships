import { Injectable, signal } from '@angular/core';

export type Platform = 'ios' | 'android' | 'desktop';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Estado de instalación de la PWA. Las notificaciones push solo llegan si la app está instalada
 * en el móvil (en iPhone es imprescindible: iOS 16.4 o superior y app añadida a la pantalla de inicio).
 */
@Injectable({ providedIn: 'root' })
export class InstallService {
  readonly platform: Platform = this.detect();
  /** true cuando la app se ha abierto desde el icono instalado. */
  readonly standalone = signal(this.isStandalone());
  /** true cuando el navegador permite instalar con un botón (Chrome/Edge en Android y escritorio). */
  readonly canPrompt = signal(false);

  private deferred: BeforeInstallPromptEvent | null = null;

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this.canPrompt.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.deferred = null;
      this.canPrompt.set(false);
      this.standalone.set(true);
    });
    window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => this.standalone.set(this.isStandalone()));
  }

  /** Lanza el diálogo de instalación del navegador. Devuelve true si el usuario acepta. */
  async prompt(): Promise<boolean> {
    if (!this.deferred) return false;
    await this.deferred.prompt();
    const choice = await this.deferred.userChoice;
    this.deferred = null;
    this.canPrompt.set(false);
    return choice.outcome === 'accepted';
  }

  private isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = navigator as Navigator & { standalone?: boolean };
    return !!window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
  }

  private detect(): Platform {
    if (typeof navigator === 'undefined') return 'desktop';
    const ua = navigator.userAgent;
    const iPadOS = /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
    if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return 'desktop';
  }
}
