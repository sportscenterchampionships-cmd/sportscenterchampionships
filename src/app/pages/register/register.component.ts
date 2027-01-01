import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.component.html',
  styleUrls: ['../login/login.component.css'],
})
export class RegisterComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  name = '';
  email = '';
  password = '';
  password2 = '';
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.error.set(null);
    if (this.name.trim().length < 2) return this.error.set('Escribe tu nombre.');
    if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) return this.error.set('Introduce un email válido.');
    if (this.password.length < 6) return this.error.set('La contraseña debe tener al menos 6 caracteres.');
    if (this.password !== this.password2) return this.error.set('Las contraseñas no coinciden.');

    this.loading.set(true);
    try {
      await this.auth.signUp(this.email, this.password);
      await this.auth.saveProfile({ name: this.name });
      await this.router.navigate(['/user-profile'], { queryParams: { onboarding: 1 } });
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
      await this.router.navigate(['/user-profile'], { queryParams: { onboarding: 1 } });
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
