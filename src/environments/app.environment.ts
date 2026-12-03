/**
 * Configuración de la app.
 *
 * useMock = true  -> todo funciona con datos simulados en el navegador (localStorage).
 * useMock = false -> se usará Supabase (fase siguiente). Rellena entonces url y anonKey.
 *
 * La anon key de Supabase es pública por diseño, pero solo es segura si el RLS está bien
 * configurado. NUNCA pongas aquí la service_role key.
 */
export const environment = {
  useMock: true,
  supabase: {
    url: '',
    anonKey: '',
  },
};
