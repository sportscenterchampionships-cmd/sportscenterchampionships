import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return response({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) return response({ error: 'server_not_configured' }, 500);

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });

  try {
    const body = await request.json();
    let result;
    switch (body?.action) {
      case 'create':
        result = await supabase.rpc('create_team', { p_team: body.team });
        break;
      case 'update':
        result = await supabase.rpc('update_team', { p_team_id: body.team_id, p_patch: body.patch });
        break;
      case 'member':
        result = await supabase.rpc('upsert_team_member', {
          p_team_id: body.team_id,
          p_player_id: body.player_id,
          p_role: body.role,
          p_status: body.status,
          p_created_at: body.created_at ?? new Date().toISOString(),
        });
        break;
      case 'join_by_invite':
        result = await supabase.rpc('join_team_by_invite', { p_code: body.code });
        break;
      case 'request_join':
        result = await supabase.rpc('request_team_join', { p_team_id: body.team_id });
        break;
      default:
        return response({ error: 'unknown_action' }, 400);
    }
    if (result.error) return response({ error: result.error.message, code: result.error.code }, 400);
    return response({ data: result.data ?? null });
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : 'invalid_request' }, 400);
  }
});

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
