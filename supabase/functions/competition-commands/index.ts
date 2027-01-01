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
    switch (body?.action) {
      case 'create': result = await db.rpc('create_competition', { p_competition: body.competition }); break;
      case 'update': result = await db.rpc('update_competition', { p_competition_id: body.competition_id, p_patch: body.patch }); break;
      case 'join': result = await db.rpc('join_competition', { p_competition_id: body.competition_id, p_team_id: body.team_id, p_code: body.code ?? null }); break;
      case 'lookup_private_code': result = await db.rpc('get_competition_by_code', { p_code: body.code }); break;
      case 'resolve_entry': result = await db.rpc('resolve_competition_entry', { p_entry_id: body.entry_id, p_accept: body.accept === true }); break;
      case 'withdraw': result = await db.rpc('withdraw_competition_entry', { p_competition_id: body.competition_id, p_team_id: body.team_id }); break;
      case 'expel_entry': result = await db.rpc('expel_competition_entry', { p_entry_id: body.entry_id }); break;
      case 'start_next_season': result = await db.rpc('start_next_season', {
        p_ladder_ids: body.ladder_ids, p_start_date: body.start_date, p_plan: body.plan,
      }); break;
      default: return reply({ error: 'unknown_action' }, 400);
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
