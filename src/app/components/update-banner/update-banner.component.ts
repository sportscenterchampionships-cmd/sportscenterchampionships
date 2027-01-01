import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { UpdateService } from '../../services/update/update.service';

/** «Hay una nueva versión de la app»: aparece cuando el service worker tiene una versión lista. */
@Component({
  selector: 'app-update-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (update.available()) {
      <div class="update-banner" role="status" aria-live="polite">
        <span><strong>Nueva versión disponible.</strong> Actualiza para tener las últimas mejoras.</span>
        <span class="actions">
          <button type="button" class="btn btn-light btn-sm fw-semibold" (click)="update.apply()">Actualizar</button>
          <button type="button" class="btn btn-link btn-sm text-white" (click)="update.dismiss()">Más tarde</button>
        </span>
      </div>
    }
  `,
  styles: `
    .update-banner {
      position: fixed;
      left: 0.75rem;
      right: 0.75rem;
      bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
      z-index: 2000;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      max-width: 560px;
      margin: 0 auto;
      padding: 0.75rem 1rem;
      border-radius: 16px;
      background: #1f2a3a;
      color: #fff;
      box-shadow: 0 12px 30px rgba(10, 16, 28, 0.4);
    }
    .actions {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
  `,
})
export class UpdateBannerComponent {
  protected update = inject(UpdateService);
}
