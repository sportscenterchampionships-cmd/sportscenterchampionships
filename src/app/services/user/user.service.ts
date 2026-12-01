import { inject, Injectable } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import { Player } from '../../models/app.interface';

@Injectable({
  providedIn: 'root'
})
export class UserService {

  sb = inject(SupabaseService);
  constructor() { }

  async createUser(profile: Player) {
    const user = await this.sb.getUser();
    if (!user) throw new Error('User not authenticated');

    if (!profile.name) throw new Error('Name is required');

    // Prepare payload matching players table schema, using auth user id/email
    const payload = {
      id: user.id,
      name: profile.name,
      email: (user.email || profile.email),
      phone: profile.phone ?? null,
      language: profile.language ?? 'es',
      avatar_url: profile.avatar_url ?? null,
      zone: profile.zone ?? null,
      city: profile.city ?? null,
      position: profile.position ?? null,
      birthdate: profile.birthdate ?? null,
      gender: profile.gender ?? null,
      notifications: profile.notifications ?? true,
    };

    const { error } = await this.sb.supabase
      .from('players')
      .insert(payload);

    if (error) throw error;
  }

  async updateUser(profile: Partial<Player>) {
    const user = await this.sb.getUser();
    if (!user) throw new Error('User not authenticated');

    // Only update allowed columns in players table
    const updatable: Partial<Player> = {
      name: profile.name,
      phone: profile.phone,
      language: profile.language,
      avatar_url: profile.avatar_url,
      zone: profile.zone,
      city: profile.city,
      position: profile.position,
      birthdate: profile.birthdate,
      gender: profile.gender,
      notifications: profile.notifications,
    };

    const { error } = await this.sb.supabase
      .from('players')
      .update(updatable)
      .eq('id', user.id);

    if (error) throw error;
  }

  async deleteUserProfile() {
    const user = await this.sb.getUser();
    if (!user) throw new Error('User not authenticated');

    const { error } = await this.sb.supabase
      .from('players')
      .delete()
      .eq('id', user.id);

    if (error) throw error;
  }

  async getUserTeams(userId: number) {
    return this.sb.supabase
      .from('teams')
      .select('id, name, image, gender')
      .eq('active', true);
  }

  async getUpcomingGames() {
    return this.sb.supabase
      .from('games')
      .select(`
        id,
        date,
        type,
        team1:team1_id ( id, name, image ),
        team2:team2_id ( id, name, image )
      `)
      .order('date', { ascending: true });
  }

}
