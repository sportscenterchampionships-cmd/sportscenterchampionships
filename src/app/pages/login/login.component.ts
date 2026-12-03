import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/app.environment';
import { safeRedirect } from '../../core/guards/auth.guard';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { InviteService } from '../../services/invite/invite.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  protected invites = inject(InviteService);

  email = '';
  password = '';
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  /** Usuarios de demostración (solo con datos simulados). */
  readonly demoUsers = environment.useMock
    ? [
        { email: 'ana@demo.es', label: 'Ana · organizadora de la liga en curso' },
        { email: 'luis@demo.es', label: 'Luis · organizador (liga sin empezar)' },
        { email: 'carla@demo.es', label: 'Carla · capitana de Red Net' },
        { email: 'marta@demo.es', label: 'Marta · capitana con solicitud pendiente' },
      ]
    : [];

  get hasInvite(): boolean {
    return !!this.invites.pending();
  }

  fillDemo(email: string): void {
    this.email = email;
    this.password = 'demo1234';
  }

  async submit(): Promise<void> {
    this.error.set(null);
    if (!this.email.trim() || !this.password) {
      this.error.set('Introduce tu email y contraseña.');
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.signIn(this.email, this.password);
      await this.afterLogin();
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  async google(): Promise<void> {
    this.error.set(null);
    this.loading.set(true);
    try {
      await this.auth.signInWithGoogle();
      await this.afterLogin();
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  private async afterLogin(): Promise<void> {
    if (!this.auth.profile()?.name) {
      await this.router.navigate(['/user-profile'], { queryParams: { onboarding: 1 } });
      return;
    }
    const invite = await this.invites.consume();
    const redirect = safeRedirect(this.route.snapshot.queryParamMap.get('redirect'));
    await this.router.navigateByUrl(invite ?? redirect ?? '/dashboard');
  }
}
