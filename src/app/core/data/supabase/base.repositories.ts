import { Injectable, inject } from '@angular/core';
import { User } from '@supabase/supabase-js';
import { AuthUser, Profile, SportCenter, SportCenterInput, SportsCenterFilter } from '../../../models/app.interface';
import { AuthRepository, CentersRepository, ProfilesRepository } from '../repositories';
import { SupabaseService } from '../../../services/core/supabase.service';

const fail = (error: { message: string; code?: string } | null): never => {
  if (error) throw new Error(error.message);
  throw new Error('Supabase: operación fallida.');
};
const asAuthUser = (user: User | null): AuthUser | null => user ? { id: user.id, email: user.email ?? '' } : null;

@Injectable()
export class SupabaseAuthRepository extends AuthRepository {
  private readonly sb = inject(SupabaseService).client;

  async getSession(): Promise<AuthUser | null> {
    const { data, error } = await this.sb.auth.getSession();
    if (error) fail(error);
    return asAuthUser(data.session?.user ?? null);
  }
  onChange(cb: (user: AuthUser | null) => void): () => void {
    const { data } = this.sb.auth.onAuthStateChange((_event, session) => cb(asAuthUser(session?.user ?? null)));
    return () => data.subscription.unsubscribe();
  }
  async signUp(email: string, password: string): Promise<AuthUser> {
    const { data, error } = await this.sb.auth.signUp({ email: email.trim().toLowerCase(), password });
    if (error) fail(error);
    if (!data.user) throw new Error('Supabase no devolvió el usuario creado.');
    if (!data.session) throw new Error('Te enviamos un correo para confirmar tu cuenta. Confírmalo y después inicia sesión.');
    return { id: data.user.id, email: data.user.email ?? email };
  }
  async signIn(email: string, password: string): Promise<AuthUser> {
    const { data, error } = await this.sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) fail(error);
    if (!data.user) throw new Error('No se pudo iniciar sesión.');
    return { id: data.user.id, email: data.user.email ?? email };
  }
  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    const { error } = await this.sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
    if (error) fail(error);
  }
  async updatePassword(password: string): Promise<void> {
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) fail(error);
  }
  async signInWithGoogle(): Promise<void> {
    const { error } = await this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });
    if (error) fail(error);
  }
  async signOut(): Promise<void> {
    const { error } = await this.sb.auth.signOut();
    if (error) fail(error);
  }
}

@Injectable()
export class SupabaseProfilesRepository extends ProfilesRepository {
  private readonly sb = inject(SupabaseService).client;

  async get(id: string): Promise<Profile | null> {
    const { data, error } = await this.sb.rpc('get_profile', { p_profile_id: id });
    if (error) fail(error);
    return (data as unknown as Profile | null) ?? null;
  }
  async getMany(ids: string[]): Promise<Profile[]> {
    if (!ids.length) return [];
    const { data, error } = await this.sb.rpc('get_profiles', { p_profile_ids: ids });
    if (error) fail(error);
    return (data ?? []).map((row) => row.profile as unknown as Profile).filter(Boolean);
  }
  async save(profile: Profile): Promise<Profile> {
    const { data, error } = await this.sb.rpc('save_profile', { p_profile: profile as never });
    if (error) fail(error);
    if (!data) throw new Error('Supabase no devolvió el perfil guardado.');
    return data as unknown as Profile;
  }
  async remove(_id: string): Promise<void> {
    const { error } = await this.sb.functions.invoke('delete-account', { body: {} });
    if (error) fail(error);
  }
  async uploadAvatar(userId: string, file: File): Promise<string> {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    // Cada carga usa una ruta UUID nueva; no necesita upsert, que exigiría SELECT/UPDATE
    // sobre storage.objects además del permiso de INSERT que ya tiene el propietario.
    const { error } = await this.sb.storage.from('avatars').upload(path, file, { upsert: false, contentType: file.type });
    if (error) fail(error);
    const { data } = this.sb.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  }
}

@Injectable()
export class SupabaseCentersRepository extends CentersRepository {
  private readonly sb = inject(SupabaseService).client;

  async list(filter: SportsCenterFilter = {}): Promise<SportCenter[]> {
    let query = this.sb.from('sport_centers').select('*').order('name');
    if (filter.q?.trim()) query = query.or(`name.ilike.%${filter.q.trim()}%,address.ilike.%${filter.q.trim()}%`);
    if (filter.city?.trim()) query = query.ilike('city', `%${filter.city.trim()}%`);
    if (filter.zone) query = query.eq('zone', filter.zone);
    const { data, error } = await query;
    if (error) fail(error);
    return (data ?? []) as unknown as SportCenter[];
  }
  async get(id: string): Promise<SportCenter | null> {
    const { data, error } = await this.sb.from('sport_centers').select('*').eq('id', id).maybeSingle();
    if (error) fail(error);
    return data as unknown as SportCenter | null;
  }
  async getMany(ids: string[]): Promise<SportCenter[]> {
    if (!ids.length) return [];
    const { data, error } = await this.sb.from('sport_centers').select('*').in('id', ids);
    if (error) fail(error);
    return (data ?? []) as unknown as SportCenter[];
  }
  async create(input: SportCenterInput, userId: string): Promise<SportCenter> {
    if (!input.zone) throw new Error('Selecciona una zona para el centro.');
    const { data, error } = await this.sb.from('sport_centers').insert({ ...input, zone: input.zone, created_by: userId }).select('*').single();
    if (error) fail(error);
    return data as unknown as SportCenter;
  }
}
