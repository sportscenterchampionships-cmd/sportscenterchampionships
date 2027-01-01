import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return reply('ok');
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) return reply({ error: 'server_not_configured' }, 500);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  try {
    const body = await request.json();
    let result;
    if (body?.action === 'create_many' && Array.isArray(body.games)) {
      result = await db.rpc('create_games', { p_games: body.games });
    } else if (body?.action === 'update' && body.game?.id) {
      result = await db.rpc('update_game', { p_game: body.game });
    } else {
      return reply({ error: 'unknown_action' }, 400);
    }
    if (result.error) return reply({ error: result.error.message, code: result.error.code }, 400);
    return reply({ data: result.data ?? null });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : 'invalid_request' }, 400);
  }
});

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
