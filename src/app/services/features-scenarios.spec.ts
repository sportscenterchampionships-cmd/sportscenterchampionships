import { Injector } from '@angular/core';
import { Clock } from '../core/data/clock';
import { provideData } from '../core/data/data.providers';
import { MockDb } from '../core/data/mock/mock-db';
import { NotificationsRepository } from '../core/data/repositories';
import { CompetitionInput } from '../models/app.interface';
import { addDays, parseLocal, startOfDay, toDateStr } from '../core/logic/dates';
import { firstRoundWeekStart } from '../core/logic/schedule';
import { defaultAvailability } from '../core/logic/availability';
import { AuthService } from './auth/auth.service';
import { CompetitionService } from './competition/competition.service';
import { GameService } from './game/game.service';
import { NotificationService } from './notification/notification.service';
import { PushService } from './notification/push.service';
import { TeamService } from './team/team.service';

const DAY = 86_400_000;
const CAP: Record<string, string> = { 't-smashers': 'ana', 't-vibora': 'marta', 't-ace': 'sofia', 't-rednet': 'carla' };

describe('Funcionalidad ampliada (servicios + datos simulados)', () => {
  let auth: AuthService;
  let teams: TeamService;
  let comps: CompetitionService;
  let games: GameService;
  let notifs: NotificationService;
  let clock: Clock;
  let injector: Injector;

  const login = (k: string) => auth.signIn(`${k}@demo.es`, 'demo1234');
  const inbox = async (k: string) => {
    await login(k);
    await notifs.refresh();
    return notifs.items();
  };
  const day = (n: number) => toDateStr(addDays(startOfDay(clock.now()), n));

  const input = (over: Partial<CompetitionInput> = {}): CompetitionInput => ({
    name: 'Liga de prueba', type: 'league', sport: 'padel', gender: 'mixed', level: 3.5, level_tolerance: 0.5, booking_mode: 'teams',
    zone: 'valencia', access: 'open', access_code: null, requires_approval: false, min_teams: 2, max_teams: 4, double_round: false,
    start_date: day(1), end_date: null, center_id: null, organizer_name: 'Ana', organizer_email: 'ana@demo.es', organizer_phone: '+34 600 111 222',
    description: '', rules: '', upper_competition_id: null, promote_count: 1, relegate_count: 1, season: 1, blackout_ranges: [],
    allow_draws: false, points_win: 3, points_draw: 0, points_loss: 1, banner_url: null, ...over,
  });

  beforeEach(() => {
    injector = Injector.create({
      providers: [...provideData(), Clock, MockDb, PushService, AuthService, NotificationService, TeamService, CompetitionService, GameService],
    });
    injector.get(MockDb).reset();
    auth = injector.get(AuthService);
    teams = injector.get(TeamService);
    comps = injector.get(CompetitionService);
    games = injector.get(GameService);
    notifs = injector.get(NotificationService);
    clock = injector.get(Clock);
  });

  /* --------------------------------------------------------------- validaciones */

  it('valida niveles, márgenes y puntos al crear una competición', async () => {
    await login('ana');
    await expectAsync(comps.create(input({ level: 3.3 }))).toBeRejectedWithError(/nivel válido/);
    await expectAsync(comps.create(input({ level_tolerance: 0.3 }))).toBeRejectedWithError(/diferencia de nivel/);
    await expectAsync(comps.create(input({ points_win: 1, points_draw: 0, points_loss: 3 }))).toBeRejectedWithError(/victoria/);
    const ok = await comps.create(input({ points_win: 3, points_draw: 0, points_loss: 1 }));
    expect(ok.level_tolerance).toBe(0.5);
    expect(ok.status).toBe('enrolling');
  });

  it('un equipo de pádel con nivel fuera del margen no puede apuntarse; con otro margen sí', async () => {
    await login('ana');
    const strict = await comps.create(input({ level: 4.5, level_tolerance: 0.5 })); // admite 4,00 a 5,00; los equipos son 3,50
    const options = await comps.eligibleTeams(strict.id);
    const smashers = options.find((o) => o.team.id === 't-smashers')!;
    expect(smashers.eligibility.ok).toBeFalse();
    expect(smashers.eligibility.reasons.join(' ')).toContain('nivel');
    const wide = await comps.update(strict.id, input({ level: 4.5, level_tolerance: 1 }));
    expect(wide.level_tolerance).toBe(1);
    expect((await comps.eligibleTeams(wide.id)).find((o) => o.team.id === 't-smashers')!.eligibility.ok).toBeTrue();
  });

  /* ------------------------------------------------------------ reservas por el organizador */

  it('si el organizador reserva, los equipos no reservan y la pista queda confirmada', async () => {
    await login('ana');
    await comps.join('comp-amigos', 't-smashers', '123456');
    await login('marta'); // organizadora de la Copa Amigos
    await comps.join('comp-amigos', 't-vibora', '123456');
    await comps.start('comp-amigos');

    const g = (await games.listByCompetition('comp-amigos'))[0].game;
    const homeCap = CAP[g.home_team_id];
    await login(homeCap);
    expect((await games.get(g.id)).actions).not.toContain('propose_booking');
    await expectAsync(games.proposeBooking(g.id, { center_id: null, center_name: 'X', court: '', date: g.week_start, time: '20:00' })).toBeRejected();

    await login('marta');
    const detail = await games.get(g.id);
    expect(detail.actions).toContain('organizer_book');
    const date = toDateStr(addDays(parseLocal(g.week_start), 2));
    await games.organizerBook(g.id, { center_id: 'c-turia', center_name: 'Club Pádel Turia', court: 'Pista 1', date, time: '20:00' });

    const booked = (await games.get(g.id)).game;
    expect(booked.status).toBe('booked');
    expect(booked.booking!.accepted_by).toBe('organizer');
    expect((await inbox('ana')).some((n) => n.type === 'booking_assigned')).toBeTrue();
    expect((await inbox('pablo')).some((n) => n.type === 'booking_assigned')).toBeTrue();
  });

  it('en modo organizador, el organizador recibe el aviso de reservas pendientes y lo ve en pendientes', async () => {
    await login('ana');
    await comps.join('comp-amigos', 't-smashers', '123456');
    await login('marta');
    await comps.join('comp-amigos', 't-vibora', '123456');
    await comps.start('comp-amigos');
    clock.advance(DAY * 8);
    await games.processDue();
    const mine = await inbox('marta');
    expect(mine.some((n) => n.type === 'organizer_booking_needed')).toBeTrue();
    expect((await games.listNeedingOrganizer()).length).toBe(1);
  });

  /* ------------------------------------------------------------------ aplazamientos */

  it('aplazar mueve el partido de semana, avisa y reinicia sus avisos; fuera de plazo pierde quien aplazó', async () => {
    await login('ana');
    const g = (await games.listByCompetition('comp-otono')).map((v) => v.game).find((x) => x.round === 4 && x.status === 'scheduled')!;
    const homeCap = CAP[g.home_team_id];
    const rivalCap = CAP[g.away_team_id];
    await login(homeCap);
    const d = await games.get(g.id);
    expect(d.actions).toContain('postpone');
    expect(d.postpone_options.length).toBeGreaterThan(0);

    await expectAsync(games.postpone(g.id, { to_week: '2000-01-03', reason_type: 'injury', reason: '' })).toBeRejectedWithError(/Solo puedes aplazarlo/);
    await expectAsync(games.postpone(g.id, { to_week: d.postpone_options[0], reason_type: 'other', reason: '' })).toBeRejectedWithError(/motivo/);
    await games.postpone(g.id, { to_week: d.postpone_options[0], reason_type: 'injury', reason: '' });

    const after = (await games.get(g.id)).game;
    expect(after.week_start).toBe(d.postpone_options[0]);
    expect(after.original_week_start).toBe(g.week_start);
    expect(after.postponements.length).toBe(1);
    expect(after.postponed_by_team_id).toBe(g.home_team_id);
    expect(after.status).toBe('scheduled');
    expect((await inbox(rivalCap)).some((n) => n.type === 'game_postponed')).toBeTrue();
    expect((await inbox('ana')).some((n) => n.type === 'game_postponed') || homeCap === 'ana').toBeTrue(); // organizadora (salvo que sea quien aplaza)

    // pasan más de 30 días desde la semana original: pierde el equipo que aplazó
    clock.advance(DAY * 80);
    await login('ana');
    await games.processDue();
    const end = (await games.get(g.id)).game;
    expect(end.status).toBe('walkover');
    expect(end.result!.walkover_reason).toBe('postponement');
    expect(end.result!.winner_team_id).toBe(g.away_team_id);
    expect((await inbox(rivalCap)).some((n) => n.type === 'postponement_forfeit')).toBeTrue();
  });

  /* -------------------------------------------------------------- incomparecencias */

  it('dos incomparecencias seguidas expulsan al equipo de la liga y sus rivales descansan', async () => {
    await login('ana'); // organizadora de Otoño
    const all = (await games.listByCompetition('comp-otono')).map((v) => v.game);
    const mine = all.filter((g) => (g.home_team_id === 't-rednet' || g.away_team_id === 't-rednet') && g.status === 'scheduled').sort((a, b) => a.round - b.round);
    expect(mine.length).toBeGreaterThanOrEqual(3);
    const absent = (g: (typeof all)[0]) => (g.home_team_id === 't-rednet' ? 'home' : 'away') as 'home' | 'away';

    await games.organizerSetResult(mine[0].id, { walkover_absent: absent(mine[0]) });
    expect((await comps.standings('comp-otono')).find((r) => r.team_id === 't-rednet')!.exit).toBeNull(); // una sola: sigue
    await games.organizerSetResult(mine[1].id, { walkover_absent: absent(mine[1]) });

    const table = await comps.standings('comp-otono');
    expect(table.find((r) => r.team_id === 't-rednet')!.exit).toBe('expelled');
    const rest = (await games.listByCompetition('comp-otono')).map((v) => v.game).filter((g) => (g.home_team_id === 't-rednet' || g.away_team_id === 't-rednet') && g.id === mine[2].id);
    expect(rest[0].status).toBe('rest');
    expect((await inbox('carla')).some((n) => n.type === 'team_expelled')).toBeTrue();
  });

  /* --------------------------------------------------------------------- torneos */

  it('valida un torneo: entre 4 y 16 equipos y siempre partido único', async () => {
    await login('ana');
    await expectAsync(comps.create(input({ type: 'tournament', min_teams: 3 }))).toBeRejectedWithError(/al menos 4/);
    await expectAsync(comps.create(input({ type: 'tournament', min_teams: 4, max_teams: 17 }))).toBeRejectedWithError(/como máximo 16/);
    const t = await comps.create(input({ type: 'tournament', min_teams: 4, max_teams: 16, double_round: true }));
    expect(t.double_round).toBeFalse();
    expect(t.upper_competition_id).toBeNull();
  });

  it('torneo completo: sorteo, rondas, eliminados y campeón', async () => {
    await login('marta'); // organizadora de la Copa
    await comps.start('comp-copa');
    expect((await comps.get('comp-copa')).competition.status).toBe('running');

    let view = (await comps.bracket('comp-copa'))!;
    expect(view.rounds.map((r) => r.name)).toEqual(['Semifinales', 'Final']);
    const semis = (await games.listByCompetition('comp-copa')).map((v) => v.game);
    expect(semis.length).toBe(2);

    // la primera semifinal la gana el local; el equipo visitante queda eliminado
    const loser = semis[0].away_team_id;
    for (const s of semis) await games.organizerSetResult(s.id, { sets: [{ home: 6, away: 2 }, { home: 6, away: 3 }] });

    const afterSemis = (await games.listByCompetition('comp-copa')).map((v) => v.game);
    expect(afterSemis.filter((g) => g.round === 2).length).toBe(1); // la final se crea sola
    expect((await inbox(CAP[loser])).some((n) => n.type === 'tournament_eliminated')).toBeTrue();
    const final = afterSemis.find((g) => g.round === 2)!;
    expect([final.home_team_id, final.away_team_id]).not.toContain(loser);
    expect((await inbox(CAP[final.home_team_id])).some((n) => n.type === 'tournament_advanced')).toBeTrue();

    await login('marta');
    await games.organizerSetResult(final.id, { sets: [{ home: 7, away: 5 }, { home: 6, away: 4 }] });
    const done = await comps.get('comp-copa');
    expect(done.competition.status).toBe('finished');
    expect(done.competition.flags.champion_team_id).toBe(final.home_team_id);
    view = (await comps.bracket('comp-copa'))!;
    expect(view.champion!.id).toBe(final.home_team_id);
  });

  it('en un torneo, si un equipo se retira su rival pasa de ronda', async () => {
    await login('marta');
    await comps.start('comp-copa');
    const semis = (await games.listByCompetition('comp-copa')).map((v) => v.game);
    const leaving = semis[0].home_team_id;
    const advancing = semis[0].away_team_id;

    await login(CAP[leaving]);
    await comps.withdraw('comp-copa', leaving);
    await login('marta');
    expect((await games.get(semis[0].id)).game.status).toBe('rest');
    await games.organizerSetResult(semis[1].id, { sets: [{ home: 6, away: 0 }, { home: 6, away: 0 }] });

    const final = (await games.listByCompetition('comp-copa')).map((v) => v.game).find((g) => g.round === 2)!;
    expect([final.home_team_id, final.away_team_id]).toContain(advancing);
    expect([final.home_team_id, final.away_team_id]).not.toContain(leaving);
  });

  /* ------------------------------------------------------------- fechas sin juego */

  it('el calendario salta las semanas sin juego y no admite reservas en ellas', async () => {
    await login('ana');
    const first = firstRoundWeekStart(day(0));
    const blocked = { from: toDateStr(addDays(parseLocal(first), 7)), to: toDateStr(addDays(parseLocal(first), 13)), label: 'Navidad' };
    const c = await comps.create(input({ double_round: true, blackout_ranges: [blocked], start_date: day(0), min_teams: 2 }));
    await comps.join(c.id, 't-smashers');
    await login('marta');
    await comps.join(c.id, 't-vibora');
    await login('ana');
    await comps.start(c.id);

    const weeks = [...new Set((await games.listByCompetition(c.id)).map((v) => v.game.week_start))].sort();
    expect(weeks.length).toBe(2); // 2 equipos con ida y vuelta -> 2 jornadas
    expect(weeks[0]).toBe(first);
    expect(weeks[1]).toBe(toDateStr(addDays(parseLocal(first), 14))); // la semana intermedia se salta

    const g = (await games.listByCompetition(c.id))[0].game;
    await login(CAP[g.home_team_id]);
    clock.advance(DAY * 1);
    await expectAsync(games.proposeBooking(g.id, { center_id: null, center_name: 'Club', court: '', date: g.week_start, time: '20:00' })).not.toBeRejectedWithError(/periodo sin juego/);
  });

  it('valida los periodos sin juego', async () => {
    await login('ana');
    await expectAsync(comps.create(input({ blackout_ranges: [{ from: '2027-02-10', to: '2027-02-01', label: 'x' }] }))).toBeRejectedWithError(/fecha de fin/);
  });

  /* --------------------------------------------------------------------- divisiones */

  it('divisiones: la superior no puede tener menos nivel, y al terminar se asciende y desciende', async () => {
    await login('ana');
    const upper = await comps.create(input({ name: 'Primera', level: 3.5 }));
    await expectAsync(comps.create(input({ name: 'Segunda', level: 4, upper_competition_id: upper.id }))).toBeRejectedWithError(/menos nivel/);
    await expectAsync(comps.create(input({ name: 'Segunda', level: 3, upper_competition_id: upper.id, promote_count: 2, min_teams: 2 }))).toBeRejectedWithError(/ascienden/);
    const lower = await comps.create(input({ name: 'Segunda', level: 3, upper_competition_id: upper.id, promote_count: 1, relegate_count: 1 }));
    await expectAsync(comps.create(input({ name: 'Otra', level: 3, upper_competition_id: upper.id }))).toBeRejectedWithError(/otra división inferior/);

    const detail = await comps.get(lower.id);
    expect(detail.upper!.id).toBe(upper.id);
    expect((await comps.get(upper.id)).lower!.id).toBe(lower.id);
    expect((await comps.upperCandidates({ sport: 'padel', gender: 'mixed', zone: 'valencia', level: 3, selfId: null })).some((c) => c.id === upper.id)).toBeFalse(); // ya tiene inferior

    // Primera: smashers (ana) y vibora (marta). Segunda: ace (sofia) y rednet (carla)
    await comps.join(upper.id, 't-smashers');
    await login('marta'); await comps.join(upper.id, 't-vibora');
    await login('sofia'); await comps.join(lower.id, 't-ace');
    await login('carla'); await comps.join(lower.id, 't-rednet');

    await login('ana');
    await comps.start(upper.id);
    await comps.start(lower.id);
    const gu = (await games.listByCompetition(upper.id))[0].game;
    const gl = (await games.listByCompetition(lower.id))[0].game;
    await expectAsync(comps.startNextSeason(upper.id, day(30))).toBeRejectedWithError(/haber terminado/);

    // gana el local en ambas
    await games.organizerSetResult(gu.id, { sets: [{ home: 6, away: 1 }, { home: 6, away: 1 }] });
    await games.organizerSetResult(gl.id, { sets: [{ home: 6, away: 1 }, { home: 6, away: 1 }] });
    const info = await comps.ladderInfo(upper.id);
    expect(info.all_finished).toBeTrue();
    expect(info.ladder.map((c) => c.name)).toEqual(['Primera', 'Segunda']);

    const created = await comps.startNextSeason(lower.id, day(30));
    expect(created.map((c) => c.name)).toEqual(['Primera (T2)', 'Segunda (T2)']);
    expect(created[1].upper_competition_id).toBe(created[0].id);
    expect(created.every((c) => c.season === 2 && c.status === 'enrolling')).toBeTrue();

    const winnerUp = gu.home_team_id; const loserUp = gu.away_team_id;
    const winnerLow = gl.home_team_id; const loserLow = gl.away_team_id;
    const newUpper = (await comps.get(created[0].id)).entries.map((e) => e.team_id).sort();
    const newLower = (await comps.get(created[1].id)).entries.map((e) => e.team_id).sort();
    expect(newUpper).toEqual([winnerUp, winnerLow].sort()); // se queda el campeón y asciende el campeón de Segunda
    expect(newLower).toEqual([loserUp, loserLow].sort()); // desciende el último de Primera
    expect((await inbox(CAP[winnerLow])).some((n) => n.type === 'division_promoted')).toBeTrue();
    expect((await inbox(CAP[loserUp])).some((n) => n.type === 'division_relegated') || CAP[loserUp] === 'ana').toBeTrue(); // ana es quien crea la temporada y no se avisa a sí misma

    await login('ana');
    await expectAsync(comps.startNextSeason(upper.id, day(31))).toBeRejectedWithError(/ya se ha creado/);
  });

  /* --------------------------------------------------------------- cancelar y reabrir */

  it('el organizador puede reabrir una competición cancelada', async () => {
    await login('luis');
    await comps.cancel('comp-invierno');
    expect((await comps.get('comp-invierno')).competition.status).toBe('cancelled');
    await login('ana');
    await expectAsync(comps.reopen('comp-invierno')).toBeRejectedWithError(/organizador/);
    await login('luis');
    await comps.reopen('comp-invierno');
    expect((await comps.get('comp-invierno')).competition.status).toBe('enrolling');
    await expectAsync(comps.reopen('comp-invierno')).toBeRejectedWithError(/canceladas/);
    expect((await inbox('ana')).some((n) => n.type === 'competition_reopened')).toBeTrue();
  });

  it('reabre una competición que estaba en curso al cancelarla', async () => {
    await login('ana');
    await comps.cancel('comp-otono');
    await comps.reopen('comp-otono');
    expect((await comps.get('comp-otono')).competition.status).toBe('running');
  });

  /* --------------------------------------------------------- compañeros sin cuenta */

  it('el capitán añade compañeros sin cuenta que cuentan para el mínimo y no reciben avisos', async () => {
    await login('carla');
    const team = await teams.create({ name: 'Solo capitán', sport: 'padel', gender: 'mixed', level: 3.5, center_id: 'c-turia', image: null, availability: defaultAvailability() });
    const before = (await comps.eligibleTeams('comp-invierno')).find((o) => o.team.id === team.id)!;
    expect(before.eligibility.ok).toBeFalse();
    expect(before.eligibility.reasons.join(' ')).toContain('al menos 2');

    await teams.addGuest(team.id, { name: 'Marcos', phone: '+34 611 222 333' });
    const after = (await comps.eligibleTeams('comp-invierno')).find((o) => o.team.id === team.id)!;
    expect(after.eligibility.ok).toBeTrue();

    const detail = await teams.get(team.id);
    const guest = detail.members.find((m) => m.is_guest)!;
    expect(guest.name).toBe('Marcos');
    await expectAsync(teams.addGuest(team.id, { name: 'marcos' })).toBeRejectedWithError(/ese nombre/);

    // un compañero sin cuenta no recibe avisos
    await notifs.notify([guest.player_id, 'u-carla'], 'competition_started', { competition: 'X' }, null);
    expect((await injector.get(NotificationsRepository).listFor(guest.player_id)).length).toBe(0);
    expect((await injector.get(NotificationsRepository).listFor('u-carla')).length).toBeGreaterThan(0);

    // no puede ser capitán, y solo el capitán gestiona compañeros sin cuenta
    await expectAsync(teams.transferCaptain(team.id, guest.player_id)).toBeRejectedWithError(/con cuenta/);
    await login('dani');
    await expectAsync(teams.addGuest('t-rednet', { name: 'Intruso' })).toBeRejectedWithError(/capitán/);

    // si el capitán se va y solo quedan compañeros sin cuenta, el equipo se disuelve
    await login('carla');
    await teams.leave(team.id);
    expect((await teams.mine()).some((t) => t.id === team.id)).toBeFalse();
  });

  it('el capitán puede quitar a un compañero sin cuenta, pero no a uno con cuenta', async () => {
    await login('sofia'); // Ace Valencia tiene a Rubén (sin cuenta) y a Javi
    const detail = await teams.get('t-ace');
    expect(detail.members.some((m) => m.is_guest)).toBeTrue();
    await expectAsync(teams.removeGuest('t-ace', 'u-javi')).toBeRejectedWithError(/sin cuenta/);
    await teams.removeGuest('t-ace', 'g-ruben');
    expect((await teams.get('t-ace')).members.some((m) => m.is_guest)).toBeFalse();
  });

  it('la disponibilidad del equipo exige 3 días y 2 horas', async () => {
    await login('carla');
    const av = defaultAvailability().map((d, i) => ({ ...d, enabled: i < 2 }));
    await expectAsync(teams.create({ name: 'Pocos días', sport: 'padel', gender: 'mixed', level: 3.5, center_id: 'c-turia', image: null, availability: av })).toBeRejectedWithError(/3 días/);
    await expectAsync(teams.create({ name: 'Nivel raro', sport: 'padel', gender: 'mixed', level: 3.3, center_id: 'c-turia', image: null, availability: defaultAvailability() })).toBeRejectedWithError(/nivel válido/);
  });
});
