import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthUser, Profile } from '../../models/app.interface';
import { AuthRepository, ProfilesRepository } from '../../core/data/repositories';
import { Clock } from '../../core/data/clock';
import { environment } from '../../../environments/app.environment';
import { AppError } from '../core/errors';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private repo = inject(AuthRepository);
  private profiles = inject(ProfilesRepository);
  private clock = inject(Clock);

  readonly user = signal<AuthUser | null>(null);
  readonly profile = signal<Profile | null>(null);
  /** true cuando ya se ha comprobado la sesión al arrancar la app. */
  readonly ready = signal(false);
  private applyVersion = 0;

  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly userId = computed(() => this.user()?.id ?? null);
  readonly displayName = computed(() => this.profile()?.name?.trim() || this.user()?.email.split('@')[0] || 'Jugador');
  readonly avatar = computed(() => this.profile()?.avatar_url || 'assets/images/default-avatar.jpg');

  /** Se ejecuta una vez al arrancar (APP_INITIALIZER). */
  async init(): Promise<void> {
    if (this.ready()) return;
    this.repo.onChange((u) => void this.apply(u).catch((e) => console.error('[auth] No se pudo actualizar la sesión.', e)));
    await this.apply(await this.repo.getSession());
    this.ready.set(true);
  }

  private async apply(u: AuthUser | null): Promise<void> {
    const version = ++this.applyVersion;
    if (this.user()?.id !== u?.id) this.profile.set(null);
    this.user.set(u);
    if (!u) {
      this.profile.set(null);
      return;
    }
    const profile = await this.profiles.get(u.id);
    // Evita que una respuesta lenta de un usuario anterior reemplace el perfil de la sesión actual.
    if (version === this.applyVersion && this.user()?.id === u.id) this.profile.set(profile);
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.apply(await this.repo.signIn(email, password));
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    await this.repo.requestPasswordReset(email, redirectTo);
  }

  async updatePassword(password: string): Promise<void> {
    this.requireUserId();
    await this.repo.updatePassword(password);
  }

  async signUp(email: string, password: string): Promise<void> {
    await this.apply(await this.repo.signUp(email, password));
  }

  /** Con Supabase redirige a Google y la sesión se aplica al volver (onChange). */
  async signInWithGoogle(): Promise<void> {
    await this.repo.signInWithGoogle();
  }

  async signOut(): Promise<void> {
    await this.repo.signOut();
    await this.apply(null);
  }

  requireUserId(): string {
    const id = this.userId();
    if (!id) throw new AppError('Inicia sesión para continuar.');
    return id;
  }

  /** Perfil completo (con nombre) necesario para jugar. */
  requireProfile(): Profile {
    this.requireUserId();
    const p = this.profile();
    if (!p || !p.name.trim()) throw new AppError('Completa tu perfil para continuar.');
    return p;
  }

  async saveProfile(data: Partial<Profile>): Promise<Profile> {
    const user = this.user();
    if (!user) throw new AppError('Inicia sesión para continuar.');

    const name = (data.name ?? this.profile()?.name ?? '').trim();
    if (name.length < 2) throw new AppError('Escribe tu nombre (mínimo 2 letras).');

    const phone = (data.phone ?? '').toString().trim();
    if (phone && !/^[+\d][\d\s-]{7,}$/.test(phone)) throw new AppError('El teléfono no parece válido.');

    const current = this.profile();
    const profile: Profile = {
      id: user.id,
      email: user.email,
      name,
      phone: phone || null,
      language: data.language ?? current?.language ?? 'es',
      avatar_url: data.avatar_url ?? current?.avatar_url ?? null,
      zone: data.zone ?? current?.zone ?? null,
      city: (data.city ?? current?.city ?? '')?.toString().trim() || null,
      position: data.position ?? current?.position ?? null,
      birthdate: data.birthdate || null,
      gender: data.gender || null,
      sports: data.sports ?? current?.sports ?? [],
      push_enabled: data.push_enabled ?? current?.push_enabled ?? false,
      is_guest: false,
      managed_by: null,
      created_at: current?.created_at ?? this.clock.iso(),
    };
    const saved = await this.profiles.save(profile);
    this.profile.set(saved);
    return saved;
  }

  async uploadAvatar(file: File): Promise<string> {
    if (!file.type.startsWith('image/')) throw new AppError('El archivo debe ser una imagen.');
    // con datos simulados la imagen se guarda en localStorage, que tiene poco espacio
    const max = environment.useMock ? 600 * 1024 : 3 * 1024 * 1024;
    if (file.size > max) throw new AppError(`La imagen no puede superar los ${environment.useMock ? '600 KB' : '3 MB'}.`);
    return this.profiles.uploadAvatar(this.requireUserId(), file);
  }

  /** Borra el perfil y la cuenta (botón "Borrar cuenta"). */
  async deleteAccount(): Promise<void> {
    const id = this.requireUserId();
    await this.profiles.remove(id);
    await this.repo.signOut();
    await this.apply(null);
  }
}
