import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { Clock } from '../../core/data/clock';
import { MockDb } from '../../core/data/mock/mock-db';
import { MockAuthRepository } from '../../core/data/mock/mock-repositories';
import { DEMO_PASSWORD } from '../../core/data/mock/mock-seed';
import { AuthService } from '../../services/auth/auth.service';
import { SchedulerService } from '../../services/scheduler/scheduler.service';

/** Herramientas para probar la app sin backend: cambiar de usuario, avanzar el reloj y ejecutar procesos. */
@Component({
  selector: 'app-dev',
  standalone: true,
  imports: [BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <section class="page-shell">
      <div class="container">
        <header class="page-top-bar">
          <app-back-button ariaLabel="Volver" [iconOnly]="true"></app-back-button>
          <div>
            <h1 class="h4 fw-bold m-0">Herramientas de prueba</h1>
            <small class="text-muted">Solo disponibles con datos simulados</small>
          </div>
        </header>

        <div class="row justify-content-center">
          <div class="col-12 col-lg-8">
            @if (msg(); as m) {
              <div class="alert alert-success py-2 px-3 small">{{ m }}</div>
            }

            <div class="panel">
              <h2 class="panel-title">Reloj simulado</h2>
              <p class="mb-2">Ahora mismo: <strong>{{ now() }}</strong> <span class="text-muted">({{ offset() }} días de desfase)</span></p>
              <div class="d-flex flex-wrap gap-2 mb-2">
                <button class="btn btn-outline-primary btn-sm" type="button" (click)="advance(1)">+1 hora</button>
                <button class="btn btn-outline-primary btn-sm" type="button" (click)="advance(24)">+1 día</button>
                <button class="btn btn-outline-primary btn-sm" type="button" (click)="advance(24 * 3)">+3 días</button>
                <button class="btn btn-outline-primary btn-sm" type="button" (click)="advance(24 * 7)">+7 días</button>
                <button class="btn btn-outline-secondary btn-sm" type="button" (click)="resetClock()">Volver a la hora real</button>
              </div>
              <button class="btn btn-primary btn-sm fw-semibold" type="button" (click)="runDue()">Ejecutar procesos automáticos ahora</button>
              <small class="d-block text-muted mt-2">
                Los procesos (inicio de ligas, avisos, aceptaciones automáticas) también se ejecutan solos cada 30 s.
              </small>
            </div>

            <div class="panel">
              <h2 class="panel-title">Entrar como...</h2>
              @for (u of users; track u.id) {
                <div class="row-item">
                  <div class="grow"><strong>{{ u.name }}</strong><small>{{ u.email }}</small></div>
                  <button class="btn btn-sm btn-outline-primary" type="button" [disabled]="auth.userId() === u.id" (click)="switchTo(u.id)">
                    {{ auth.userId() === u.id ? 'Sesión actual' : 'Entrar' }}
                  </button>
                </div>
              }
              <small class="text-muted d-block mt-2">Contraseña de todos: {{ password }}</small>
            </div>

            <div class="panel">
              <h2 class="panel-title">Datos</h2>
              <button class="btn btn-outline-danger" type="button" (click)="reset()">Restaurar datos de demostración</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class DevComponent {
  protected auth = inject(AuthService);
  private clock = inject(Clock);
  private db = inject(MockDb);
  private authRepo = inject(MockAuthRepository);
  private scheduler = inject(SchedulerService);
  private router = inject(Router);

  readonly password = DEMO_PASSWORD;
  readonly users = this.db.d.profiles.map((p) => ({ id: p.id, name: p.name, email: p.email }));

  readonly msg = signal<string | null>(null);
  readonly now = signal(this.fmt());
  readonly offset = signal(this.clock.offsetDays);

  private fmt(): string {
    return this.clock.now().toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' });
  }

  private refresh(): void {
    this.now.set(this.fmt());
    this.offset.set(this.clock.offsetDays);
  }

  advance(hours: number): void {
    this.clock.advance(hours * 3_600_000);
    this.refresh();
    void this.runDue();
  }

  resetClock(): void {
    this.clock.reset();
    this.refresh();
    this.msg.set('Reloj restablecido.');
  }

  async runDue(): Promise<void> {
    const n = await this.scheduler.runDue();
    this.msg.set(n ? `Procesos ejecutados: ${n} cambio(s).` : 'Procesos ejecutados: sin cambios.');
  }

  switchTo(id: string): void {
    this.authRepo.switchTo(id);
    this.msg.set('Has cambiado de usuario.');
  }

  async reset(): Promise<void> {
    if (!confirm('Se perderán todos los datos de prueba. ¿Continuar?')) return;
    this.db.reset();
    await this.router.navigateByUrl('/');
    location.reload();
  }
}
