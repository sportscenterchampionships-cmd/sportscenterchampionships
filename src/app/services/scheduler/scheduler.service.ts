import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/app.environment';
import { CompetitionService } from '../competition/competition.service';
import { GameService } from '../game/game.service';
import { NotificationService } from '../notification/notification.service';

/**
 * Simula en el navegador lo que en producción hará el servidor (pg_cron / Edge Functions):
 *   1. iniciar las competiciones cuya fecha de inicio ha llegado (y generar el calendario),
 *   2. aceptar automáticamente reservas y resultados sin respuesta,
 *   3. enviar los avisos programados (partido en 7 días, recordatorios...).
 *
 * Solo se activa con environment.useMock. Con Supabase estos procesos no se ejecutan en el cliente.
 */
@Injectable({ providedIn: 'root' })
export class SchedulerService {
  private competitions = inject(CompetitionService);
  private games = inject(GameService);
  private notifs = inject(NotificationService);

  private running = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Arranca el proceso periódico (solo modo mock). Lo llama AppComponent al iniciar sesión. */
  start(): void {
    if (!environment.useMock || this.timer) return;
    void this.runDue();
    this.timer = setInterval(() => void this.runDue(), 30_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Ejecuta ya todos los procesos pendientes. Devuelve cuántas cosas han cambiado. */
  async runDue(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const started = await this.competitions.processDue();
      const changed = await this.games.processDue();
      await this.notifs.refresh();
      return started + changed;
    } catch (e) {
      console.error('[scheduler]', e);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
