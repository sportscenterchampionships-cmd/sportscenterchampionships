import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';

@Component({
  selector: 'app-password-recovery',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './password-recovery.component.html',
  styleUrls: ['./password-recovery.component.css'],
})
export class PasswordRecoveryComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly mode = inject(ActivatedRoute).snapshot.data['mode'] as 'request' | 'update';

  email = '';
  password = '';
  confirmation = '';
  readonly loading = signal(false);
  readonly sent = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);

  async requestReset(): Promise<void> {
    this.error.set(null);
    if (!this.email.trim()) {
      this.error.set('Escribe el email de tu cuenta.');
      return;
    }
    this.loading.set(true);
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}#/reset-password`;
      await this.auth.requestPasswordReset(this.email, redirectTo);
      this.sent.set(true);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  async savePassword(): Promise<void> {
    this.error.set(null);
    if (this.password.length < 6) {
      this.error.set('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (this.password !== this.confirmation) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.updatePassword(this.password);
      this.saved.set(true);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  async continueToApp(): Promise<void> {
    await this.router.navigateByUrl('/dashboard');
  }
}
