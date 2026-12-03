import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/app.environment';

/**
 * Cliente de Supabase (FASE SIGUIENTE). Hoy ningún servicio lo usa, así que Angular no
 * lo incluye en el bundle. Se inyectará únicamente desde los Supabase*Repository.
 *
 * - La URL y la anon key salen de environment (no se escriben en el código).
 * - flowType 'pkce': con rutas por hash (#/...) el login con Google devuelve ?code=...
 *   en lugar de #access_token=..., que chocaría con el router.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private _client?: SupabaseClient;

  get client(): SupabaseClient {
    if (!this._client) {
      const { url, anonKey } = environment.supabase;
      if (!url || !anonKey) {
        throw new Error('Configura environment.supabase.url y anonKey antes de usar Supabase.');
      }
      this._client = createClient(url, anonKey, {
        auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
      });
    }
    return this._client;
  }
}
