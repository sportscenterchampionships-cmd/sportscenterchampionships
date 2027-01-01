import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import type { Competition, Game, NotificationType, Team } from '../../../src/app/models/app.interface.ts';
import { buildKnockoutGames, buildLeagueGames, firstRoundWeekStart, nextPlayableWeek, planBracket, playableWeeks } from '../_shared/schedule.ts';
import { champion, currentRound, eliminatedInRound, nextRoundPairs } from '../_shared/bracket.ts';
import { dueAutoTransitions, dueReminders, shouldExpel, noShowStrikes } from '../_shared/game-flow.ts';
import { buildNotification, type NotifParams } from '../_shared/notifications.ts';
import { walkoverSets } from '../_shared/result.ts';
import { addDays, mondayOnOrAfter, parseLocal, toDateStr, weekEnd } from '../_shared/dates.ts';
import { RULES } from '../_shared/rules.ts';

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const expected = Deno.env.get('SCHEDULER_SECRET');
  if (!expected || request.headers.get('x-scheduler-secret') !== expected) return reply({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return reply({ error: 'server_not_configured' }, 500);
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: claimed, error: lockError } = await db.rpc('claim_scheduled_tasks');
  if (lockError) return reply({ error: 'scheduler_lock_failed' }, 500);
  if (!claimed) return reply({ data: { skipped: 'already_running' } }, 202);
  try {
    const now = new Date();
    const counters = {
      competitions_started: await startDueCompetitions(db, now),
      games_updated: await processGames(db, now),
      teams_expelled: await processNoShowExpulsions(db),
      tournaments_advanced: await advanceTournaments(db, now),
      competitions_finished: await finishCompetitions(db),
      push: await deliverPushQueue(db, now),
    };
    return reply({ data: counters });
  } catch (error) {
    console.error('[scheduled-tasks]', error);
    return reply({ error: error instanceof Error ? error.message : 'scheduler_failed' }, 500);
  } finally {
    const { error } = await db.rpc('release_scheduled_tasks');
    if (error) console.error('[scheduled-tasks] failed to release lease', error);
  }
});

let cachedGoogleToken: { value: string; expiresAt: number } | null = null;

async function deliverPushQueue(db: ReturnType<typeof createClient>, now: Date): Promise<{ configured: boolean; sent: number; failed: number }> {
  if (!Deno.env.get('FIREBASE_SERVICE_ACCOUNT_B64')) return { configured: false, sent: 0, failed: 0 };
  const { data: rows, error } = await db.from('push_delivery_queue')
    .select('id,notification_id,attempts,notification:notifications(title,body,link,push),device:push_devices(id,fcm_token,enabled)')
    .is('sent_at', null).lte('available_at', now.toISOString()).lt('attempts', 8).order('available_at').limit(100);
  if (error) throw error;
  let sent = 0;
  let failed = 0;
  for (const row of rows ?? []) {
    const notification = Array.isArray(row.notification) ? row.notification[0] : row.notification;
    const device = Array.isArray(row.device) ? row.device[0] : row.device;
    if (!notification || !device?.enabled || !notification.push) {
      const { error: updateError } = await db.from('push_delivery_queue').update({ sent_at: now.toISOString(), last_error: 'not_deliverable' }).eq('id', row.id);
      if (updateError) throw updateError;
      continue;
    }
    try {
      const accessToken = await firebaseAccessToken();
      const projectId = firebaseServiceAccount().project_id;
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: {
          token: device.fcm_token,
          data: {
            title: notification.title,
            body: notification.body,
            link: notification.link || '/dashboard',
            notification_id: row.notification_id,
          },
          webpush: { headers: { Urgency: 'high' } },
        } }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = body?.error?.details?.find?.((d: { errorCode?: string }) => d.errorCode)?.errorCode || body?.error?.status || `http_${response.status}`;
        if (code === 'UNREGISTERED' || code === 'NOT_FOUND') {
          await db.from('push_devices').update({ enabled: false }).eq('id', device.id);
          const { error: terminalError } = await db.from('push_delivery_queue').update({ sent_at: now.toISOString(), attempts: row.attempts + 1, last_error: code }).eq('id', row.id);
          if (terminalError) throw terminalError;
        } else {
          await retryPush(db, row.id, row.attempts, String(code), now);
        }
        failed++;
        continue;
      }
      const { error: updateError } = await db.from('push_delivery_queue').update({ sent_at: now.toISOString(), attempts: row.attempts + 1, last_error: null }).eq('id', row.id);
      if (updateError) throw updateError;
      sent++;
    } catch (error) {
      await retryPush(db, row.id, row.attempts, error instanceof Error ? error.message.slice(0, 120) : 'send_failed', now);
      failed++;
    }
  }
  return { configured: true, sent, failed };
}

async function retryPush(db: ReturnType<typeof createClient>, id: string, attempts: number, code: string, now: Date): Promise<void> {
  const nextAttempts = attempts + 1;
  const terminal = nextAttempts >= 8;
  const delaySeconds = Math.min(60 * 60, 30 * 2 ** Math.min(nextAttempts, 7));
  const { error } = await db.from('push_delivery_queue').update({
    attempts: nextAttempts,
    available_at: new Date(now.getTime() + delaySeconds * 1000).toISOString(),
    last_error: code.slice(0, 160),
    ...(terminal ? { sent_at: now.toISOString() } : {}),
  }).eq('id', id);
  if (error) throw error;
}

function firebaseServiceAccount(): { project_id: string; client_email: string; private_key: string; token_uri?: string } {
  const encoded = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_B64');
  if (!encoded) throw new Error('firebase_not_configured');
  const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))));
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) throw new Error('firebase_service_account_invalid');
  return parsed;
}

async function firebaseAccessToken(): Promise<string> {
  if (cachedGoogleToken && cachedGoogleToken.expiresAt > Date.now() + 60_000) return cachedGoogleToken.value;
  const account = firebaseServiceAccount();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const encode = (value: string) => btoa(value).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const unsigned = `${encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${encode(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: account.token_uri || 'https://oauth2.googleapis.com/token',
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }))}`;
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const keyBytes = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const assertion = `${unsigned}.${btoa(String.fromCharCode(...signature)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  const tokenUrl = account.token_uri || 'https://oauth2.googleapis.com/token';
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) throw new Error(`google_oauth_${response.status}`);
  cachedGoogleToken = { value: payload.access_token, expiresAt: Date.now() + Number(payload.expires_in || 3600) * 1000 };
  return cachedGoogleToken.value;
}

async function notify(db: ReturnType<typeof createClient>, ids: string[], type: NotificationType, params: NotifParams, link: string): Promise<void> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return;
  const { data: people, error } = await db.from('profiles').select('id,is_guest').in('id', unique);
  if (error) throw error;
  const recipients = unique.filter((id) => !people?.find((p) => p.id === id)?.is_guest);
  if (!recipients.length) return;
  const built = buildNotification(type, params);
  const { error: insertError } = await db.from('notifications').insert(recipients.map((user_id) => ({
    user_id, type, title: built.title, body: built.body, link, push: built.push,
  })));
  if (insertError) throw insertError;
}

async function activeIds(db: ReturnType<typeof createClient>, teamIds: string[]): Promise<string[]> {
  if (!teamIds.length) return [];
  const { data, error } = await db.from('team_members').select('player_id').in('team_id', teamIds).eq('status', 'active');
  if (error) throw error;
  return [...new Set((data ?? []).map((x) => x.player_id))];
}

async function startDueCompetitions(db: ReturnType<typeof createClient>, now: Date): Promise<number> {
  const today = localDate(now);
  const { data: due, error } = await db.from('competitions').select('*').eq('status', 'enrolling').lte('start_date', today).limit(100);
  if (error) throw error;
  let started = 0;
  for (const raw of due ?? []) {
    const comp = raw as unknown as Competition;
    const { data: entries, error: entryError } = await db.from('competition_entries').select('*').eq('competition_id', comp.id).eq('status', 'accepted');
    if (entryError) throw entryError;
    const teamIds = [...new Set((entries ?? []).map((e) => e.team_id))];
    const { data: teams, error: teamError } = teamIds.length
      ? await db.from('teams').select('*').in('id', teamIds)
      : { data: [], error: null };
    if (teamError) throw teamError;
    const { data: members, error: memberError } = teamIds.length
      ? await db.from('team_members').select('team_id,player_id,status').in('team_id', teamIds).eq('status', 'active')
      : { data: [], error: null };
    if (memberError) throw memberError;
    const teamList = (teams ?? []) as unknown as Team[];
    const validTeams = teamList.filter((team) => team.active && (members ?? []).filter((m) => m.team_id === team.id).length >= RULES.MIN_PLAYERS[team.sport]);
    const validIds = new Set(validTeams.map((t) => t.id));
    const invalid = (entries ?? []).filter((e) => !validIds.has(e.team_id));
    if (invalid.length) {
      const { error: removeError } = await db.from('competition_entries').update({ status: 'withdrawn' }).in('id', invalid.map((e) => e.id));
      if (removeError) throw removeError;
      for (const entry of invalid) {
        const team = teamList.find((t) => t.id === entry.team_id);
        if (team) await notify(db, (members ?? []).filter((m) => m.team_id === team.id).map((m) => m.player_id), 'competition_team_removed',
          { team: team.name, competition: comp.name, reason: 'ya no cumple el mínimo de jugadores' }, `/competition/${comp.id}`);
      }
    }
    const minimum = comp.type === 'tournament' ? Math.max(RULES.TOURNAMENT_MIN_TEAMS, comp.min_teams) : Math.max(2, comp.min_teams);
    if (validTeams.length < minimum) {
      if (comp.flags.min_teams_notified_on !== today) {
        const flags = { ...comp.flags, min_teams_notified_on: today };
        const { error: flagsError } = await db.from('competitions').update({ flags }).eq('id', comp.id).eq('status', 'enrolling');
        if (flagsError) throw flagsError;
        await notify(db, [comp.organizer_id], 'competition_min_teams_missing', { competition: comp.name, count: validTeams.length, min: minimum }, `/competition/${comp.id}`);
      }
      continue;
    }
    const acceptedIds = validTeams.map((team) => team.id);
    const firstWeek = firstRoundWeekStart(comp.start_date, comp.blackout_ranges);
    let drafts;
    let flags = { ...comp.flags };
    let endWeek: string;
    if (comp.type === 'tournament') {
      const plan = planBracket(acceptedIds, Math.random);
      drafts = buildKnockoutGames(comp.id, 1, firstWeek, plan.round1);
      flags.bracket = { size: plan.size, byes: plan.byes };
      endWeek = playableWeeks(firstWeek, plan.totalRounds, comp.blackout_ranges)[plan.totalRounds - 1];
    } else {
      drafts = buildLeagueGames({ ...comp, type: 'league' }, acceptedIds, Math.random);
      endWeek = drafts.reduce((max, game) => game.week_start > max ? game.week_start : max, firstWeek);
    }
    const { error: gamesError } = await db.rpc('create_games', { p_games: drafts });
    if (gamesError) {
      // Another cron invocation may have won the race and created the same calendar.
      const { data: existing } = await db.from('games').select('id').eq('competition_id', comp.id).limit(1);
      if (!existing?.length) throw gamesError;
    }
    const { error: updateError } = await db.from('competitions').update({
      status: 'running', end_date: comp.end_date ?? toDateStr(weekEnd(endWeek)), flags,
    }).eq('id', comp.id).eq('status', 'enrolling');
    if (updateError) throw updateError;
    const currentMembers = await activeIds(db, acceptedIds);
    await notify(db, currentMembers, 'competition_started', { competition: comp.name }, `/competition/${comp.id}`);
    if (comp.type === 'tournament') {
      const bracket = flags.bracket as { byes: { team_id: string }[] };
      for (const bye of bracket.byes) {
        const team = validTeams.find((t) => t.id === bye.team_id);
        await notify(db, await activeIds(db, [bye.team_id]), 'tournament_advanced', {
          team: team?.name ?? 'Tu equipo', competition: comp.name, roundName: 'Pasa directamente a la siguiente ronda',
        }, `/competition/${comp.id}`);
      }
    }
    started++;
  }
  return started;
}

async function processGames(db: ReturnType<typeof createClient>, now: Date): Promise<number> {
  const { data: games, error } = await db.from('games').select('*')
    .in('status', ['scheduled','booking_proposed','booked','result_reported','no_show_reported']).limit(500);
  if (error) throw error;
  const compIds = [...new Set((games ?? []).map((g) => g.competition_id))];
  const { data: competitions, error: compError } = compIds.length
    ? await db.from('competitions').select('*').in('id', compIds)
    : { data: [], error: null };
  if (compError) throw compError;
  const compMap = new Map((competitions ?? []).map((c) => [c.id, c as unknown as Competition]));
  const nowMadrid = madridWallClock(now);
  let changed = 0;
  for (const raw of games ?? []) {
    const game = raw as unknown as Game;
    const comp = compMap.get(game.competition_id);
    if (!comp || comp.status !== 'running') continue;
    let dirty = false;
    let automatic: string | null = null;
    for (const transition of dueAutoTransitions(game, now)) {
      if (transition === 'auto_accept_booking' && game.booking) {
        game.booking = { ...game.booking, accepted_at: now.toISOString(), accepted_by: 'auto' };
        game.status = 'booked';
        automatic = transition;
        dirty = true;
      } else if (transition === 'auto_confirm_result' && game.result) {
        game.result = { ...game.result, confirmed_at: now.toISOString(), confirmed_by: 'auto' };
        game.status = 'finished';
        automatic = transition;
        dirty = true;
      } else if (transition === 'auto_confirm_no_show' && game.no_show) {
        game.result = noShowResult(game, now);
        game.status = 'walkover';
        automatic = transition;
        dirty = true;
      } else if (transition === 'postponement_forfeit' && game.postponed_by_team_id) {
        game.result = postponementResult(game, now);
        game.status = 'walkover';
        game.booking = null;
        automatic = transition;
        dirty = true;
      }
    }
    const reminders = dueReminders(game, nowMadrid, comp.booking_mode);
    const homeAway = await getGameTeams(db, game);
    for (const reminder of reminders) {
      const stamped = now.toISOString();
      if (reminder === 'announce') {
        game.flags.announced_at = stamped;
        await notify(db, await activeIds(db, [homeAway.home.id]), 'game_announced', {
          team: homeAway.home.name, rival: homeAway.away.name, round: game.round, date: formatDate(game.week_start), isLocal: true,
          organizerBooks: comp.booking_mode === 'organizer',
        }, `/game/${game.id}`);
        await notify(db, await activeIds(db, [homeAway.away.id]), 'game_announced', {
          team: homeAway.away.name, rival: homeAway.home.name, round: game.round, date: formatDate(game.week_start), isLocal: false,
          organizerBooks: comp.booking_mode === 'organizer',
        }, `/game/${game.id}`);
      } else if (reminder === 'organizer_booking_needed') {
        game.flags.booking_reminder_at = stamped;
        await notify(db, [comp.organizer_id], 'organizer_booking_needed', { team: homeAway.home.name, rival: homeAway.away.name, round: game.round, competition: comp.name }, `/game/${game.id}`);
      } else if (reminder === 'booking_reminder') {
        game.flags.booking_reminder_at = stamped;
        await notify(db, await activeIds(db, [homeAway.home.id]), 'booking_reminder', { team: homeAway.home.name, rival: homeAway.away.name, round: game.round }, `/game/${game.id}`);
      } else if (reminder === 'match_reminder' && game.booking) {
        game.flags.match_reminder_at = stamped;
        const place = game.booking.court ? `${game.booking.center_name} · ${game.booking.court}` : game.booking.center_name;
        for (const [mine, other] of [[homeAway.home, homeAway.away], [homeAway.away, homeAway.home]]) {
          await notify(db, await activeIds(db, [mine.id]), 'match_reminder', { team: mine.name, rival: other.name, date: formatDateTime(game.booking.starts_at), place }, `/game/${game.id}`);
        }
      } else if (reminder === 'result_reminder') {
        game.flags.result_reminder_at = stamped;
        for (const [mine, other] of [[homeAway.home, homeAway.away], [homeAway.away, homeAway.home]]) {
          await notify(db, await activeIds(db, [mine.id]), 'result_reminder', { team: mine.name, rival: other.name }, `/game/${game.id}`);
        }
      } else if (reminder === 'overdue') {
        game.flags.overdue_at = stamped;
        await notify(db, [comp.organizer_id], 'game_overdue', { team: homeAway.home.name, rival: homeAway.away.name, round: game.round, competition: comp.name }, `/game/${game.id}`);
      }
      dirty = true;
    }
    if (!dirty) continue;
    const { error: saveError } = await db.rpc('update_game', { p_game: game });
    if (saveError) continue;
    changed++;
    if (automatic === 'auto_accept_booking' && game.booking) {
      const place = game.booking.court ? `${game.booking.center_name} · ${game.booking.court}` : game.booking.center_name;
      await notify(db, await activeIds(db, [game.home_team_id, game.away_team_id]), 'booking_auto_accepted', { place, date: formatDateTime(game.booking.starts_at) }, `/game/${game.id}`);
    } else if (automatic === 'auto_confirm_result' && game.result) {
      const result = formatSets(game.result.sets);
      for (const [mine, other] of [[homeAway.home, homeAway.away], [homeAway.away, homeAway.home]]) {
        await notify(db, await activeIds(db, [mine.id]), 'result_auto_confirmed', { team: mine.name, rival: other.name, result }, `/game/${game.id}`);
      }
    } else if (automatic === 'auto_confirm_no_show' && game.no_show) {
      await notify(db, await activeIds(db, [game.home_team_id, game.away_team_id]), 'no_show_confirmed', { team: homeAway.home.name, rival: homeAway.away.name }, `/game/${game.id}`);
    } else if (automatic === 'postponement_forfeit' && game.result) {
      const loser = game.postponed_by_team_id === homeAway.home.id ? homeAway.home : homeAway.away;
      const winner = loser.id === homeAway.home.id ? homeAway.away : homeAway.home;
      await notify(db, [...await activeIds(db, [game.home_team_id, game.away_team_id]), comp.organizer_id], 'postponement_forfeit', {
        team: loser.name, rival: winner.name, competition: comp.name,
      }, `/game/${game.id}`);
    }
  }
  return changed;
}

async function advanceTournaments(db: ReturnType<typeof createClient>, now: Date): Promise<number> {
  const { data: comps, error } = await db.from('competitions').select('*').eq('type', 'tournament').eq('status', 'running').limit(100);
  if (error) throw error;
  let count = 0;
  for (const raw of comps ?? []) {
    const comp = raw as unknown as Competition;
    const info = comp.flags.bracket;
    if (!info) continue;
    const { data: gamesRaw, error: gamesError } = await db.from('games').select('*').eq('competition_id', comp.id).order('round').order('slot');
    if (gamesError) throw gamesError;
    const games = (gamesRaw ?? []) as unknown as Game[];
    const round = currentRound(games);
    if (!round) continue;
    const total = Math.log2(info.size);
    if (round >= total) {
      const winner = champion(info, games);
      if (winner) {
        await db.from('competitions').update({ status: 'finished', flags: { ...comp.flags, champion_team_id: winner } }).eq('id', comp.id).eq('status', 'running');
        await notify(db, await competitionPlayers(db, comp.id), 'competition_finished', { competition: comp.name }, `/competition/${comp.id}`);
        count++;
      }
      continue;
    }
    if (games.some((g) => g.round === round + 1)) continue;
    const pairs = nextRoundPairs(info, games, round);
    if (!pairs?.length) continue;
    const previousWeek = games.find((g) => g.round === round)!.week_start;
    const tomorrowMonday = toDateStr(mondayOnOrAfter(addDays(parseLocal(localDate(now)), 1)));
    const afterPrevious = toDateStr(addDays(parseLocal(previousWeek), 7));
    const week = nextPlayableWeek(afterPrevious > tomorrowMonday ? afterPrevious : tomorrowMonday, comp.blackout_ranges);
    const drafts = buildKnockoutGames(comp.id, round + 1, week, pairs);
    const { error: insertError } = await db.rpc('create_games', { p_games: drafts });
    if (insertError) {
      const { data: existing } = await db.from('games').select('id').eq('competition_id', comp.id).eq('round', round + 1).limit(1);
      if (!existing?.length) throw insertError;
      continue;
    }
    const eliminated = eliminatedInRound(info, games, round);
    const teamIds = [...new Set([...pairs.flatMap((p) => [p.home, p.away]), ...eliminated])];
    const { data: teams } = teamIds.length ? await db.from('teams').select('id,name').in('id', teamIds) : { data: [] };
    const names = new Map((teams ?? []).map((t) => [t.id, t.name]));
    for (const pair of pairs) for (const teamId of [pair.home, pair.away]) {
      await notify(db, await activeIds(db, [teamId]), 'tournament_advanced', {
        team: names.get(teamId) ?? 'Tu equipo', competition: comp.name, roundName: roundName(round + 1, total),
      }, `/competition/${comp.id}`);
    }
    for (const teamId of eliminated) await notify(db, await activeIds(db, [teamId]), 'tournament_eliminated', {
      team: names.get(teamId) ?? 'Tu equipo', competition: comp.name,
    }, `/competition/${comp.id}`);
    count++;
  }
  return count;
}

async function finishCompetitions(db: ReturnType<typeof createClient>): Promise<number> {
  const { data: comps, error } = await db.from('competitions').select('id,name').eq('type', 'league').eq('status', 'running').limit(100);
  if (error) throw error;
  let count = 0;
  for (const comp of comps ?? []) {
    const { data: games, error: gamesError } = await db.from('games').select('status').eq('competition_id', comp.id);
    if (gamesError) throw gamesError;
    if (!games?.length || games.some((game) => !['finished','walkover','rest'].includes(game.status))) continue;
    const { data, error: updateError } = await db.from('competitions').update({ status: 'finished' }).eq('id', comp.id).eq('status', 'running').select('id');
    if (updateError) throw updateError;
    if (data?.length) {
      await notify(db, await competitionPlayers(db, comp.id), 'competition_finished', { competition: comp.name }, `/competition/${comp.id}`);
      count++;
    }
  }
  return count;
}

async function competitionPlayers(db: ReturnType<typeof createClient>, competitionId: string): Promise<string[]> {
  const { data: entries, error } = await db.from('competition_entries').select('team_id').eq('competition_id', competitionId).in('status', ['accepted','withdrawn','expelled']);
  if (error) throw error;
  return activeIds(db, [...new Set((entries ?? []).map((e) => e.team_id))]);
}

async function getGameTeams(db: ReturnType<typeof createClient>, game: Game): Promise<{ home: Team; away: Team }> {
  const { data, error } = await db.from('teams').select('*').in('id', [game.home_team_id, game.away_team_id]);
  if (error) throw error;
  const rows = (data ?? []) as unknown as Team[];
  const home = rows.find((t) => t.id === game.home_team_id);
  const away = rows.find((t) => t.id === game.away_team_id);
  if (!home || !away) throw new Error('Partido con equipos no encontrados.');
  return { home, away };
}

function noShowResult(game: Game, now: Date): NonNullable<Game['result']> {
  const noShow = game.no_show!;
  const absentIsHome = noShow.absent_team_id === game.home_team_id;
  const sets = walkoverSets(absentIsHome ? 'home' : 'away');
  const winner_team_id = absentIsHome ? game.away_team_id : game.home_team_id;
  return { sets, winner_team_id, walkover: true, walkover_reason: 'no_show', reported_by_team_id: noShow.reported_by_team_id,
    reported_at: noShow.reported_at, confirmed_at: now.toISOString(), confirmed_by: 'auto', dispute_reason: null };
}

async function processNoShowExpulsions(db: ReturnType<typeof createClient>): Promise<number> {
  const { data: comps, error } = await db.from('competitions').select('id,name,type,flags').eq('status', 'running').limit(100);
  if (error) throw error;
  let expelled = 0;
  for (const comp of comps ?? []) {
    if (comp.type !== 'league') continue;
    const { data: entries, error: entryError } = await db.from('competition_entries').select('id,team_id').eq('competition_id', comp.id).eq('status', 'accepted');
    if (entryError) throw entryError;
    if (!entries?.length) continue;
    const { data: gamesRaw, error: gamesError } = await db.from('games').select('*').eq('competition_id', comp.id);
    if (gamesError) throw gamesError;
    const games = (gamesRaw ?? []) as unknown as Game[];
    for (const entry of entries) {
      if (!shouldExpel(noShowStrikes(games, entry.team_id))) continue;
      const { data: changed, error: expelError } = await db.from('competition_entries').update({ status: 'expelled' }).eq('id', entry.id).eq('status', 'accepted').select('id');
      if (expelError) throw expelError;
      if (!changed?.length) continue;
      const team = await getTeam(db, entry.team_id);
      const open = games.filter((g) => [g.home_team_id, g.away_team_id].includes(entry.team_id) && ['scheduled','booking_proposed','booked'].includes(g.status));
      for (const game of open) {
        const rival = game.home_team_id === entry.team_id ? game.away_team_id : game.home_team_id;
        const flags = comp.type === 'tournament' ? { ...game.flags, advances_team_id: rival } : game.flags;
        game.status = 'rest'; game.booking = null; game.flags = flags;
        const { error: saveError } = await db.rpc('update_game', { p_game: game });
        if (saveError) throw saveError;
        if (comp.type === 'league') {
          await notify(db, await activeIds(db, [rival]), 'game_rest', { rival: team.name, round: game.round }, `/game/${game.id}`);
        }
      }
      await notify(db, await activeIds(db, [entry.team_id]), 'team_expelled', { team: team.name, competition: comp.name, reason: 'ha alcanzado el límite de incomparecencias' }, `/competition/${comp.id}`);
      await notify(db, [comp.organizer_id], 'team_expelled', { team: team.name, competition: comp.name, reason: 'ha alcanzado el límite de incomparecencias' }, `/competition/${comp.id}`);
      expelled++;
    }
  }
  return expelled;
}

async function getTeam(db: ReturnType<typeof createClient>, id: string): Promise<Team> {
  const { data, error } = await db.from('teams').select('*').eq('id', id).single();
  if (error) throw error;
  return data as unknown as Team;
}

function postponementResult(game: Game, now: Date): NonNullable<Game['result']> {
  const absentHome = game.postponed_by_team_id === game.home_team_id;
  const sets = walkoverSets(absentHome ? 'home' : 'away');
  return { sets, winner_team_id: absentHome ? game.away_team_id : game.home_team_id, walkover: true,
    walkover_reason: 'postponement', reported_by_team_id: null, reported_at: now.toISOString(), confirmed_at: now.toISOString(),
    confirmed_by: 'auto', dispute_reason: null };
}

function formatSets(sets: { home: number; away: number }[]): string { return sets.map((set) => `${set.home}-${set.away}`).join(' · '); }
function roundName(round: number, total: number): string {
  const remaining = total - round + 1;
  if (remaining === 1) return 'Final';
  if (remaining === 2) return 'Semifinales';
  if (remaining === 3) return 'Cuartos de final';
  if (remaining === 4) return 'Octavos de final';
  return `Ronda ${round}`;
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' }).format(parseLocal(value));
}
function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(parseLocal(value));
}
function localDate(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
  return parts;
}
function madridWallClock(value: Date): Date {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(value);
  const part = (key: string) => parts.find((p) => p.type === key)?.value ?? '00';
  return parseLocal(`${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`);
}
function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}
