import { Injectable } from '@angular/core';
import { environment } from '../../../environments/app.environment';

const KEY = 'sc_clock_offset_ms';

/**
 * Reloj de la app. En modo mock permite "viajar en el tiempo" (página /dev) para probar
 * avisos, aceptaciones automáticas y cambios de jornada sin esperar días.
 * En producción el desplazamiento es siempre 0.
 */
@Injectable({ providedIn: 'root' })
export class Clock {
  private offsetMs = 0;

  constructor() {
    if (environment.useMock) {
      try {
        this.offsetMs = Number(globalThis.localStorage?.getItem(KEY) ?? 0) || 0;
      } catch {
        this.offsetMs = 0;
      }
    }
  }

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  iso(): string {
    return this.now().toISOString();
  }

  get offsetDays(): number {
    return Math.round((this.offsetMs / 86_400_000) * 100) / 100;
  }

  advance(ms: number): void {
    if (!environment.useMock) return;
    this.offsetMs += ms;
    this.persist();
  }

  reset(): void {
    this.offsetMs = 0;
    this.persist();
  }

  private persist(): void {
    try {
      globalThis.localStorage?.setItem(KEY, String(this.offsetMs));
    } catch {
      /* sin almacenamiento */
    }
  }
}
