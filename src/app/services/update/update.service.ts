import { inject, Injectable, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';

/**
 * Aviso de nueva versión de la app (PWA). Comprueba si hay versión nueva al abrir, cada 30 minutos y
 * cuando la app vuelve a primer plano; cuando está lista, `available` pasa a true y el banner ofrece actualizar.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private sw = inject(SwUpdate, { optional: true });

  readonly available = signal(false);

  constructor() {
    if (!this.sw?.isEnabled) return; // en desarrollo el service worker está desactivado
    this.sw.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY')).subscribe(() => this.available.set(true));

    const check = () => void this.sw?.checkForUpdate().catch(() => undefined);
    check();
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  }

  /** Activa la versión nueva y recarga. */
  async apply(): Promise<void> {
    try {
      await this.sw?.activateUpdate();
    } finally {
      location.reload();
    }
  }

  dismiss(): void {
    this.available.set(false);
  }
}
