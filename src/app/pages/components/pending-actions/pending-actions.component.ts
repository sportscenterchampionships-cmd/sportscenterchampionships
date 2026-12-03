import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PendingAction } from '../../../models/app.interface';

/** "Pendiente de ti": lo que el usuario tiene que hacer ahora (reservar, aceptar, confirmar, resolver). */
@Component({
  selector: 'app-pending-actions',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="py-3">
      <div class="container">
        <div class="section-header mb-2">
          <h2 class="h5 fw-bold m-0">Pendiente de ti</h2>
          @if (actions.length) {
            <span class="pending-count">{{ actions.length }}</span>
          }
        </div>

        @if (actions.length) {
          <ul class="pending-list">
            @for (a of actions; track a.id) {
              <li>
                <a class="pending-item app-card" [class]="'tone-' + a.tone" [routerLink]="a.link">
                  <span class="pending-icon" aria-hidden="true">{{ a.icon }}</span>
                  <span class="pending-text">
                    <strong>{{ a.text }}</strong>
                    <small>{{ a.detail }}</small>
                  </span>
                  <span class="pending-go" aria-hidden="true">›</span>
                </a>
              </li>
            }
          </ul>
        } @else {
          <div class="empty-card app-card p-3">
            <p class="mb-0 fw-semibold">Todo al día ✅</p>
            <small class="text-muted">Cuando tengas que reservar pista, aceptar una reserva o confirmar un resultado, aparecerá aquí.</small>
          </div>
        }
      </div>
    </section>
  `,
})
export class PendingActionsComponent {
  @Input() actions: PendingAction[] = [];
}
