import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Database } from '../../core/data/database.types';
import { environment } from '../../../environments/app.environment';

/**
 * Cliente central de Supabase. Se inyecta desde los Supabase*Repository y solo se
 * registrará en la app cuando el provider de todos los dominios esté completo.
 *
 * - La URL y la anon key salen de environment (no se escriben en el código).
 * - flowType 'pkce': con rutas por hash (#/...) el login con Google devuelve ?code=...
 *   en lugar de #access_token=..., que chocaría con el router.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private _client?: SupabaseClient<Database>;

  get client(): SupabaseClient<Database> {
    if (!this._client) {
      const { url, anonKey } = environment.supabase;
      if (!url || !anonKey) {
        throw new Error('Configura environment.supabase.url y anonKey antes de usar Supabase.');
      }
      this._client = createClient<Database>(url, anonKey, {
        auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
      });
    }
    return this._client;
  }
}
