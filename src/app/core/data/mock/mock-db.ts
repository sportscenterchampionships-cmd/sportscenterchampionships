import { inject, Injectable } from '@angular/core';
import { Clock } from '../clock';
import { buildSeed, DB_VERSION, DbShape } from './mock-seed';

const DB_KEY = 'sc_mock_db_v2';
const SESSION_KEY = 'sc_mock_session';

/**
 * Base de datos simulada en memoria con persistencia en localStorage.
 * Solo la usan las implementaciones "Mock*Repository".
 */
@Injectable({ providedIn: 'root' })
export class MockDb {
  private clock = inject(Clock);
  private data: DbShape;

  constructor() {
    this.data = this.load() ?? buildSeed(this.clock.now());
    this.save();
  }

  get d(): DbShape {
    return this.data;
  }

  save(): void {
    try {
      globalThis.localStorage?.setItem(DB_KEY, JSON.stringify(this.data));
    } catch {
      /* sin almacenamiento disponible */
    }
  }

  /** Vuelve a los datos de demostración y al reloj real. */
  reset(): void {
    this.clock.reset();
    this.data = buildSeed(this.clock.now());
    this.setSession(null);
    this.save();
  }

  getSession(): string | null {
    try {
      return globalThis.localStorage?.getItem(SESSION_KEY) ?? null;
    } catch {
      return null;
    }
  }

  setSession(id: string | null): void {
    try {
      if (id) globalThis.localStorage?.setItem(SESSION_KEY, id);
      else globalThis.localStorage?.removeItem(SESSION_KEY);
    } catch {
      /* sin almacenamiento disponible */
    }
  }

  private load(): DbShape | null {
    try {
      const raw = globalThis.localStorage?.getItem(DB_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DbShape;
      return parsed.version === DB_VERSION ? parsed : null;
    } catch {
      return null;
    }
  }
}
