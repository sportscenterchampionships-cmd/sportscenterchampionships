import { Injector } from '@angular/core';
import { Clock } from '../core/data/clock';
import { provideData } from '../core/data/data.providers';
import { MockAuthRepository } from '../core/data/mock/mock-repositories';
import { MockDb } from '../core/data/mock/mock-db';
import { AuthService } from './auth/auth.service';
import { CompetitionService } from './competition/competition.service';
import { GameService } from './game/game.service';
import { NotificationService } from './notification/notification.service';
import { PushService } from './notification/push.service';
import { TeamService } from './team/team.service';
import { toDateStr } from '../core/logic/dates';

const DAY = 86_400_000;

describe('Ciclo de vida completo (servicios + datos simulados)', () => {
  let auth: AuthService;
  let teams: TeamService;
  let comps: CompetitionService;
  let games: GameService;
  let notifs: NotificationService;
  let clock: Clock;

  const login = (k: string) => auth.signIn(`${k}@demo.es`, 'demo1234');
  const inbox = async (k: string) => {
    await login(k);
    await notifs.refresh();
    return notifs.items();
  };

  beforeEach(() => {
    // Injector independiente (sin TestBed): sirve igual en Karma y en Node
    const injector = Injector.create({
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

  it('inscribe un 4º equipo, inicia la liga, se juega y se cierra con clasificación', async () => {
    // Red Net (capitana: carla) entra en la liga de invierno, que tiene 3 equipos
    await login('carla');
    const options = await comps.eligibleTeams('comp-invierno');
    expect(options.find((o) => o.team.id === 't-rednet')!.eligibility.ok).toBeTrue();
    expect((await comps.join('comp-invierno', 't-rednet')).status).toBe('accepted');
    expect((await inbox('luis')).some((n) => n.type === 'competition_team_joined')).toBeTrue();

    // el organizador (luis) la inicia
    await comps.start('comp-invierno');
    let detail = await comps.get('comp-invierno');
    expect(detail.competition.status).toBe('running');

    const all = await games.listByCompetition('comp-invierno');
    expect(all.length).toBe(6); // 4 equipos, solo ida
    expect(new Set(all.map((v) => v.game.round)).size).toBe(3);

    // aviso con 7 días de antelación
    clock.advance(DAY * 8);
    await games.processDue();
    const ana = await inbox('ana');
    expect(ana.some((n) => n.type === 'competition_started')).toBeTrue();
    expect(ana.some((n) => n.type === 'game_announced')).toBeTrue();

    // flujo completo de un partido: reserva -> aceptación -> resultado -> confirmación
    const first = (await games.listByCompetition('comp-invierno'))[0];
    const g = first.game;
    const homeCaptain = (await teams.mine()).length; // sin uso: solo comprueba que no falla
    expect(homeCaptain).toBeGreaterThan(0);

    const captainOf = (teamId: string) => ({ 't-smashers': 'ana', 't-vibora': 'marta', 't-ace': 'sofia', 't-rednet': 'carla' } as Record<string, string>)[teamId];
    await login(captainOf(g.away_team_id));
    await expectAsync(games.proposeBooking(g.id, { center_id: null, center_name: 'X', court: '', date: g.week_start, time: '20:00' })).toBeRejected();

    await login(captainOf(g.home_team_id));
    const day = toDateStr(new Date(new Date(g.week_start + 'T00:00:00').getTime() + 2 * DAY));
    await games.proposeBooking(g.id, { center_id: 'c-turia', center_name: 'Club Pádel Turia', court: 'Pista 2', date: day, time: '20:00' });
    expect((await games.get(g.id)).game.status).toBe('booking_proposed');

    await login(captainOf(g.away_team_id));
    expect((await inbox(captainOf(g.away_team_id))).some((n) => n.type === 'booking_proposed')).toBeTrue();
    await games.respondBooking(g.id, true);
    expect((await games.get(g.id)).game.status).toBe('booked');

    // todavía no se puede informar el resultado (el partido no se ha jugado)
    await expectAsync(games.reportResult(g.id, [{ home: 6, away: 4 }, { home: 6, away: 3 }])).toBeRejected();

    clock.advance(DAY * 10);
    await login(captainOf(g.home_team_id));
    await expectAsync(games.reportResult(g.id, [{ home: 6, away: 5 }])).toBeRejected(); // marcador inválido
    await games.reportResult(g.id, [{ home: 6, away: 4 }, { home: 6, away: 3 }]);

    await login(captainOf(g.away_team_id));
    await games.confirmResult(g.id);
    expect((await games.get(g.id)).game.status).toBe('finished');

    // el organizador cierra el resto de partidos
    await login('luis');
    for (const v of await games.listByCompetition('comp-invierno')) {
      if (v.game.status === 'finished') continue;
      await games.organizerSetResult(v.game.id, { sets: [{ home: 6, away: 2 }, { home: 6, away: 3 }] });
    }
    detail = await comps.get('comp-invierno');
    expect(detail.competition.status).toBe('finished');

    const table = await comps.standings('comp-invierno');
    expect(table.length).toBe(4);
    expect(table.every((r) => r.played === 3)).toBeTrue();
    expect(table.reduce((s, r) => s + r.points, 0)).toBe(6 * 4); // 6 partidos x (3 victoria + 1 derrota)
    expect((await comps.stats('comp-invierno')).progress_pct).toBe(100);
    expect((await inbox('sofia')).some((n) => n.type === 'competition_finished')).toBeTrue();
  });

  it('no inicia la liga si faltan equipos y avisa una vez al día al organizador', async () => {
    clock.advance(DAY * 6); // pasa la fecha de inicio (comp-invierno: 3 equipos, mínimo 4)
    await login('luis');
    expect(await comps.processDue()).toBe(1); // solo arranca la Copa (4 equipos); Invierno sigue sin empezar
    expect(await comps.processDue()).toBe(0);
    const missing = (await inbox('luis')).filter((n) => n.type === 'competition_min_teams_missing');
    expect(missing.length).toBe(1);
    expect((await comps.get('comp-invierno')).competition.status).toBe('enrolling');
  });

  it('competición privada: entra directo con el código y rechaza uno incorrecto', async () => {
    await login('ana');
    await expectAsync(comps.join('comp-amigos', 't-smashers', '000000')).toBeRejectedWithError(/incorrecto/);
    expect((await comps.join('comp-amigos', 't-smashers', '123456')).status).toBe('accepted');
    expect((await comps.searchOpen({})).some((c) => c.id === 'comp-amigos')).toBeFalse(); // no sale en búsquedas
    expect((await comps.findByCode('123456'))!.id).toBe('comp-amigos');
  });

  it('abierta con aprobación: queda pendiente y el organizador la acepta', async () => {
    await login('javi'); // capitán de Ace Solo (tenis, masculino, nivel 2)
    expect((await comps.join('comp-tenis', 't-solo')).status).toBe('pending');
    expect((await inbox('pablo')).some((n) => n.type === 'competition_join_request')).toBeTrue();
    const entry = (await comps.get('comp-tenis')).entries[0];
    await comps.resolveEntry(entry.id, true);
    expect((await comps.get('comp-tenis')).entries[0].status).toBe('accepted');
  });

  it('valida nivel, categoría y jugadores mínimos al inscribirse', async () => {
    await login('javi');
    const tennisInWrongComp = await comps.eligibleTeams('comp-invierno');
    expect(tennisInWrongComp.find((o) => o.team.id === 't-solo')!.eligibility.ok).toBeFalse();
    await expectAsync(comps.join('comp-invierno', 't-solo')).toBeRejected();
  });

  it('solicitud de ingreso a un equipo: el capitán la acepta y avisan a los compañeros', async () => {
    expect((await inbox('marta')).length).toBe(0);
    await login('carla');
    await teams.requestJoin('t-vibora');
    expect((await teams.mine()).find((t) => t.id === 't-vibora')!.membership).toBe('pending');
    await expectAsync(teams.get('t-vibora')).toBeRejectedWithError(/acceso/); // pendiente: no ve nada

    await login('marta');
    const requests = await teams.pendingRequests();
    expect(requests[0].names.length).toBe(2); // dani (seed) + carla
    await teams.resolveRequest('t-vibora', 'u-carla', true);
    expect((await inbox('pablo')).some((n) => n.type === 'team_new_member')).toBeTrue();
    await login('carla');
    expect((await teams.get('t-vibora')).members.length).toBe(3);
  });

  it('con la liga en curso: aceptación automática de reserva y de resultado por falta de respuesta', async () => {
    clock.advance(DAY * 2);
    await login('ana');
    await games.processDue();
    const all = (await games.listByCompetition('comp-otono')).map((v) => v.game);
    expect(all.filter((g) => g.status === 'booking_proposed').length).toBe(0);
    expect(all.some((g) => g.booking?.accepted_by === 'auto')).toBeTrue();
    expect(all.filter((g) => g.round === 2).every((g) => g.status === 'finished')).toBeTrue();
  });

  it('baja de un equipo a mitad de liga: sus rivales descansan y se conserva lo jugado', async () => {
    await login('carla');
    await comps.withdraw('comp-otono', 't-rednet');
    const games1 = (await games.listByCompetition('comp-otono')).map((v) => v.game);
    const mine = games1.filter((g) => g.home_team_id === 't-rednet' || g.away_team_id === 't-rednet');
    expect(mine.some((g) => g.status === 'rest')).toBeTrue();
    expect(mine.some((g) => g.status === 'finished')).toBeTrue(); // ronda 1 ya jugada
    const table = await comps.standings('comp-otono');
    expect(table.find((r) => r.team_id === 't-rednet')!.exit).toBe('withdrawn');
  });

  it('disputa e incomparecencia las resuelve el organizador', async () => {
    const cap = { 't-smashers': 'ana', 't-vibora': 'marta', 't-ace': 'sofia', 't-rednet': 'carla' } as Record<string, string>;
    await login('ana'); // organizadora de comp-otono
    const pending = (await games.listByCompetition('comp-otono')).find((v) => v.game.status === 'result_reported')!;
    const reporter = pending.game.result!.reported_by_team_id!;
    const rival = reporter === pending.game.home_team_id ? pending.game.away_team_id : pending.game.home_team_id;

    await login(cap[rival]);
    await games.disputeResult(pending.game.id, 'No fue así');
    expect((await games.get(pending.game.id)).game.status).toBe('disputed');
    // avisa al equipo que informó (y a la organizadora si no es quien discute)
    expect((await inbox(cap[reporter])).some((n) => n.type === 'result_disputed') || cap[reporter] === cap[rival]).toBeTrue();

    await login('ana');
    expect((await games.listNeedingOrganizer()).length).toBe(1);
    await games.organizerSetResult(pending.game.id, { sets: [{ home: 6, away: 4 }, { home: 7, away: 5 }] });
    expect((await games.get(pending.game.id)).game.status).toBe('finished');
  });

  it('incomparecencia: la denuncia el rival y el organizador la confirma (derrota 0-6 0-6)', async () => {
    const cap = { 't-smashers': 'ana', 't-vibora': 'marta', 't-ace': 'sofia', 't-rednet': 'carla' } as Record<string, string>;
    clock.advance(DAY * 30);
    await login('ana');
    await games.processDue(); // los partidos sin reserva siguen "scheduled"
    const target = (await games.listByCompetition('comp-otono')).find((v) => v.game.status === 'scheduled' && v.game.home_team_id !== 't-smashers' && v.game.away_team_id !== 't-smashers')!;
    const reporterTeam = target.game.away_team_id;
    await login(cap[reporterTeam]);
    await games.reportNoShow(target.game.id);
    expect((await games.get(target.game.id)).game.status).toBe('no_show_reported');

    await login('ana');
    await games.confirmNoShow(target.game.id);
    const done = (await games.get(target.game.id)).game;
    expect(done.status).toBe('walkover');
    expect(done.result!.winner_team_id).toBe(reporterTeam);
  });
});
