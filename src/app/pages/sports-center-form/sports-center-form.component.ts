import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { ZONES } from '../../core/domain/constants';
import { SportCenterInput, ZoneKey } from '../../models/app.interface';
import { toMessage } from '../../services/core/errors';
import { SportsCenterService } from '../../services/sports-center/sports-center.service';

@Component({
  selector: 'app-sports-center-form',
  standalone: true,
  imports: [FormsModule, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './sports-center-form.component.html',
  styleUrls: ['./sports-center-form.component.css'],
})
export class SportsCenterFormComponent {
  private svc = inject(SportsCenterService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly zones = ZONES;
  /** Si venimos de otro formulario (equipo, competición), al guardar volvemos allí con el centro elegido. */
  private returnTo = this.route.snapshot.queryParamMap.get('returnTo');

  center: Omit<SportCenterInput, 'zone'> & { zone: ZoneKey | '' } = {
    name: '',
    google_maps_url: '',
    address: '',
    city: 'Valencia',
    zone: '',
    phone: '',
    website: '',
  };

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.error.set(null);
    this.saving.set(true);
    try {
      const saved = await this.svc.create({ ...this.center, zone: this.center.zone || null });
      if (this.returnTo && this.returnTo.startsWith('/')) {
        await this.router.navigate([this.returnTo], { queryParams: { center: saved.id } });
      } else {
        await this.router.navigateByUrl('/dashboard');
      }
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
