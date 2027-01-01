import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const allowedTypes = new Set([
  'team_join_request','team_join_accepted','team_join_rejected','team_new_member','team_member_left','team_captain_changed',
  'competition_join_request','competition_join_accepted','competition_join_rejected','competition_team_joined','competition_team_withdrawn',
  'competition_team_removed','competition_min_teams_missing','competition_started','competition_finished','competition_cancelled',
  'game_announced','booking_reminder','booking_proposed','booking_accepted','booking_auto_accepted','booking_rejected','match_reminder',
  'result_reminder','result_reported','result_confirmed','result_auto_confirmed','result_disputed','result_set_by_organizer',
  'no_show_reported','no_show_confirmed','no_show_rejected','game_overdue','game_rest','booking_assigned','organizer_booking_needed',
  'game_postponed','postponement_forfeit','team_expelled','tournament_advanced','tournament_eliminated','competition_reopened',
  'division_promoted','division_relegated','division_stays',
]);

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return reply('ok');
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.replace(/^Bearer\s+/i, '');
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey || !token) return reply({ error: 'server_not_configured_or_unauthorized' }, 401);
  const systemCall = token === serviceKey;
  const userDb = createClient(url, anonKey, { auth: { persistSession: false }, global: { headers: { Authorization: authorization } } });
  let actorId: string | null = null;
  if (!systemCall) {
    const { data: userData, error: userError } = await userDb.auth.getUser(token);
    if (userError || !userData.user) return reply({ error: 'unauthorized' }, 401);
    actorId = userData.user.id;
  }
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const body = await request.json();
    if (body?.action !== 'add' || !Array.isArray(body.items) || body.items.length > 100) return reply({ error: 'invalid_request' }, 400);
    const items = body.items as Array<Record<string, unknown>>;
    const recipientIds = [...new Set(items.map((item) => String(item.user_id ?? '')))];
    if (!recipientIds.length || recipientIds.some((id) => !id)) return reply({ error: 'invalid_recipients' }, 400);
    if (!systemCall) {
      const link = items[0]?.link;
      if (typeof link !== 'string' || items.some((item) => item.link !== link)) return reply({ error: 'one_authorized_resource_per_request_required' }, 403);
      const scope = await notificationScope(admin, actorId!, link);
      if (!scope.actorAllowed || recipientIds.some((id) => !scope.recipients.has(id))) return reply({ error: 'notification_scope_denied' }, 403);
    }
    for (const item of items) {
      if (!allowedTypes.has(String(item.type)) || typeof item.title !== 'string' || typeof item.body !== 'string'
        || item.title.length > 160 || item.body.length > 1000 || typeof item.push !== 'boolean') {
        return reply({ error: 'invalid_notification' }, 400);
      }
    }
    const rows = items.map((item) => ({
      user_id: String(item.user_id), type: String(item.type), title: String(item.title), body: String(item.body),
      link: typeof item.link === 'string' ? item.link : null, push: item.push, read: false,
    }));
    const { data, error } = await admin.from('notifications').insert(rows).select('*');
    if (error) return reply({ error: error.message }, 400);
    return reply({ data: data ?? [] });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : 'invalid_request' }, 400);
  }
});

async function notificationScope(admin: ReturnType<typeof createClient>, actor: string, link: string): Promise<{ actorAllowed: boolean; recipients: Set<string> }> {
  const pathname = new URL(link, 'https://sportify.invalid').pathname;
  const target = pathname.match(/^\/(team|competition|game)\/([0-9a-f-]{36})(?:\/|$)/i);
  if (!target) return { actorAllowed: false, recipients: new Set() };
  const [, kind, id] = target;
  if (kind === 'team') {
    const { data: team } = await admin.from('teams').select('id,captain_id').eq('id', id).maybeSingle();
    if (!team) return { actorAllowed: false, recipients: new Set() };
    const { data: members } = await admin.from('team_members').select('player_id,status').eq('team_id', id);
    const rows = members ?? [];
    return {
      actorAllowed: team.captain_id === actor || rows.some((row) => row.player_id === actor && ['active','pending','left'].includes(row.status)),
      recipients: new Set([team.captain_id, ...rows.filter((row) => row.status === 'active').map((row) => row.player_id)]),
    };
  }
  if (kind === 'competition') {
    const { data: competition } = await admin.from('competitions').select('id,organizer_id').eq('id', id).maybeSingle();
    if (!competition) return { actorAllowed: false, recipients: new Set() };
    const { data: entries } = await admin.from('competition_entries').select('team_id,status').eq('competition_id', id)
      .in('status', ['pending','accepted','withdrawn','expelled']);
    const teamIds = [...new Set((entries ?? []).map((entry) => entry.team_id))];
    const { data: members } = teamIds.length
      ? await admin.from('team_members').select('player_id,team_id,status').in('team_id', teamIds).in('status', ['active','pending'])
      : { data: [] };
    const rows = members ?? [];
    return {
      actorAllowed: competition.organizer_id === actor || rows.some((row) => row.player_id === actor),
      recipients: new Set([competition.organizer_id, ...rows.filter((row) => row.status === 'active').map((row) => row.player_id)]),
    };
  }
  const { data: game } = await admin.from('games').select('id,competition_id,home_team_id,away_team_id').eq('id', id).maybeSingle();
  if (!game) return { actorAllowed: false, recipients: new Set() };
  const [{ data: competition }, { data: members }] = await Promise.all([
    admin.from('competitions').select('organizer_id').eq('id', game.competition_id).maybeSingle(),
    admin.from('team_members').select('player_id,status').in('team_id', [game.home_team_id, game.away_team_id]).eq('status', 'active'),
  ]);
  const rows = members ?? [];
  return {
    actorAllowed: competition?.organizer_id === actor || rows.some((row) => row.player_id === actor),
    recipients: new Set([competition?.organizer_id ?? '', ...rows.map((row) => row.player_id)]),
  };
}

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
