import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { InstallGuideComponent } from '../components/install-guide/install-guide.component';
import { SportsSelectorComponent } from '../components/sports-selector/sports-selector.component';
import { ZONES } from '../../core/domain/constants';
import { SportLevel, ZoneKey } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { InviteService } from '../../services/invite/invite.service';
import { PushService } from '../../services/notification/push.service';

interface ProfileForm {
  name: string;
  phone: string;
  language: string;
  birthdate: string;
  gender: string;
  position: string;
  city: string;
  zone: string;
  push_enabled: boolean;
}

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [FormsModule, SportsSelectorComponent, BackButtonComponent, InstallGuideComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css'],
})
export class UserProfileComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private push = inject(PushService);
  private invites = inject(InviteService);

  readonly zones = ZONES;
  readonly email = this.auth.user()?.email ?? '';
  readonly onboarding = this.route.snapshot.queryParamMap.has('onboarding');

  form: ProfileForm = { name: '', phone: '', language: 'es', birthdate: '', gender: '', position: '', city: '', zone: '', push_enabled: false };
  initialSports: SportLevel[] = [];
  private sports: SportLevel[] = [];

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly pushHint = signal<string | null>(null);

  avatarFile: File | null = null;
  previewUrl: string | null = null;

  get currentAvatarSrc(): string {
    return this.previewUrl || this.auth.profile()?.avatar_url || 'assets/images/default-avatar.jpg';
  }

  ngOnInit(): void {
    const p = this.auth.profile();
    if (p) {
      this.form = {
        name: p.name,
        phone: p.phone ?? '',
        language: p.language,
        birthdate: p.birthdate ?? '',
        gender: p.gender ?? '',
        position: p.position ?? '',
        city: p.city ?? '',
        zone: p.zone ?? '',
        push_enabled: p.push_enabled,
      };
      this.initialSports = p.sports;
      this.sports = p.sports;
    }
  }

  onAvatarSelected(event: Event): void {
    const file = (event.target as HTMLInputElement | null)?.files?.[0];
    if (!file) return;
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.avatarFile = file;
    this.previewUrl = URL.createObjectURL(file);
  }

  onSportsSelected(sports: SportLevel[]): void {
    this.sports = sports;
  }

  async onPushToggle(): Promise<void> {
    this.pushHint.set(null);
    if (!this.form.push_enabled) return;
    try {
      if (await this.push.requestPermission()) return;
      this.form.push_enabled = false;
      this.pushHint.set(
        this.push.supported
          ? 'El navegador tiene bloqueadas las notificaciones. Actívalas en los ajustes del sitio y vuelve a intentarlo.'
          : 'Este navegador no admite notificaciones. En iPhone, instala primero la app en la pantalla de inicio.',
      );
    } catch {
      this.form.push_enabled = false;
      this.pushHint.set('No se pudieron activar las notificaciones. Comprueba la conexión e inténtalo de nuevo.');
    }
  }

  async saveProfile(): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    this.loading.set(true);
    try {
      const avatar_url = this.avatarFile ? await this.auth.uploadAvatar(this.avatarFile) : undefined;
      await this.auth.saveProfile({
        name: this.form.name,
        phone: this.form.phone,
        language: this.form.language,
        birthdate: this.form.birthdate,
        gender: this.form.gender,
        position: this.form.position || null,
        city: this.form.city,
        zone: (this.form.zone || null) as ZoneKey | null,
        push_enabled: this.form.push_enabled,
        sports: this.sports,
        ...(avatar_url ? { avatar_url } : {}),
      });
      if (!this.form.push_enabled) await this.push.disableCurrentDevice();
      this.avatarFile = null;
      if (this.onboarding) {
        const invite = await this.invites.consume();
        await this.router.navigateByUrl(invite ?? '/dashboard');
      } else {
        this.success.set('Perfil guardado correctamente.');
      }
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  skip(): void {
    void this.router.navigateByUrl('/dashboard');
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }

  async deleteAccount(): Promise<void> {
    if (!confirm('¿Seguro que quieres borrar tu cuenta? Saldrás de tus equipos y se eliminarán tus datos. No se puede deshacer.')) return;
    try {
      await this.auth.deleteAccount();
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  ngOnDestroy(): void {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
  }
}
