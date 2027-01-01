import { BlackoutRange, Competition, Game, StandingRow } from '../../models/app.interface';
import { defaultTolerance, DEFAULT_POINTS, isValidLevel, isValidTolerance, levelOptions, levelRangeText } from '../domain/constants';
import { cloneAvailability, defaultAvailability, validateAvailability } from './availability';
import { buildBracket, champion, nextRoundPairs } from './bracket';
import { isLevelCompatible } from './eligibility';
import { availableActions, dueAutoTransitions, dueReminders, noShowStrikes, postponeDeadline, postponeOptions, shouldExpel } from './game-flow';
import { nextSeasonName, orderLadder, planSeason, wouldCreateCycle } from './divisions';
import { buildKnockoutGames, buildLeagueGames, firstRoundWeekStart, isBlackoutDay, isWeekBlocked, nextPlayableWeek, planBracket, playableWeeks, roundName } from './schedule';

const range = (from: string, to: string, label = 'x'): BlackoutRange => ({ from, to, label });
const seeded = (seed = 5) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function game(over: Partial<Game> & Pick<Game, 'home_team_id' | 'away_team_id'>): Game {
  return {
    id: 'g' + Math.random(), competition_id: 'c1', round: 1, slot: 0, leg: 1,
    week_start: '2027-01-11', original_week_start: '2027-01-11', postponements: [], postponed_by_team_id: null,
    status: 'scheduled', booking: null, result: null, no_show: null, flags: {}, created_at: '', updated_at: '', ...over,
  };
}

function done(home: string, away: string, winner: string, opts: { round?: number; slot?: number; reason?: 'no_show' | 'postponement' | null } = {}): Game {
  const walkover = !!opts.reason;
  return game({
    home_team_id: home, away_team_id: away, round: opts.round ?? 1, slot: opts.slot ?? 0,
    status: walkover ? 'walkover' : 'finished',
    result: { sets: [], winner_team_id: winner, walkover, walkover_reason: opts.reason ?? null, reported_by_team_id: null, reported_at: '', confirmed_at: '', confirmed_by: 'organizer', dispute_reason: null },
  });
}

describe('niveles', () => {
  it('pádel va de 2 a 5 en pasos de 0,25 (13 niveles)', () => {
    const o = levelOptions('padel');
    expect(o.length).toBe(13);
    expect(o[0].value).toBe(2);
    expect(o[12].value).toBe(5);
    expect(o[1].value).toBe(2.25);
  });
  it('valida niveles por deporte', () => {
    expect(isValidLevel('padel', 3.75)).toBeTrue();
    expect(isValidLevel('padel', 2.1)).toBeFalse();
    expect(isValidLevel('padel', 5.25)).toBeFalse();
    expect(isValidLevel('padel', 1.75)).toBeFalse();
    expect(isValidLevel('tennis', 3)).toBeTrue();
    expect(isValidLevel('tennis', 2.5)).toBeFalse();
    expect(isValidLevel('tennis', 5)).toBeFalse();
  });
  it('margen por defecto: pádel ±0,5 y tenis exacto; configurable', () => {
    expect(defaultTolerance('padel')).toBe(0.5);
    expect(defaultTolerance('tennis')).toBe(0);
    expect(isValidTolerance('padel', 0.75)).toBeTrue();
    expect(isValidTolerance('padel', 0.3)).toBeFalse();
    expect(isValidTolerance('tennis', 1)).toBeTrue();
    expect(isValidTolerance('tennis', 0.5)).toBeFalse();
  });
  it('compara con el margen de la competición', () => {
    expect(isLevelCompatible(3, 3.5, 0.5)).toBeTrue();
    expect(isLevelCompatible(4, 3.5, 0.5)).toBeTrue();
    expect(isLevelCompatible(4.25, 3.5, 0.5)).toBeFalse();
    expect(isLevelCompatible(3.5, 3.5, 0)).toBeTrue();
    expect(isLevelCompatible(3.25, 3.5, 0)).toBeFalse();
    expect(isLevelCompatible(4.5, 3.5, 1)).toBeTrue();
  });
  it('describe el rango admitido', () => {
    expect(levelRangeText('padel', 3.5, 0.5)).toContain('3,00');
    expect(levelRangeText('padel', 3.5, 0.5)).toContain('4,00');
    expect(levelRangeText('tennis', 2, 0)).toBe('Intermedio');
  });
  it('puntos por defecto: victoria 3, empate 0, derrota 1', () => {
    expect(DEFAULT_POINTS).toEqual({ win: 3, draw: 0, loss: 1 });
  });
});

describe('disponibilidad mínima', () => {
  it('acepta la de por defecto', () => expect(validateAvailability(defaultAvailability())).toBeNull());
  it('exige al menos 3 días', () => {
    const av = defaultAvailability().map((d, i) => ({ ...d, enabled: i < 2 }));
    expect(validateAvailability(av)).toContain('3 días');
  });
  it('exige al menos 2 horas en cada día activado', () => {
    const av = cloneAvailability(defaultAvailability());
    av[1].afternoon = { start: '20:00', end: '21:00' };
    expect(validateAvailability(av)).toContain('2 horas');
    av[1].afternoon = { start: '20:00', end: '22:00' };
    expect(validateAvailability(av)).toBeNull();
  });
  it('suma mañana y tarde para llegar a 2 horas', () => {
    const av = cloneAvailability(defaultAvailability());
    av[0].morning = { start: '10:00', end: '11:00' };
    av[0].afternoon = { start: '19:00', end: '20:00' };
    expect(validateAvailability(av)).toBeNull();
  });
  it('un día activado sin franjas es un error', () => {
    const av = cloneAvailability(defaultAvailability());
    av[2].afternoon = { start: null, end: null };
    expect(validateAvailability(av)).toContain('2 horas');
  });
});

describe('fechas sin juego', () => {
  it('una semana se salta solo si todos sus días están en periodos sin juego', () => {
    expect(isWeekBlocked('2027-01-18', [range('2027-01-18', '2027-01-24')])).toBeTrue();
    expect(isWeekBlocked('2027-01-18', [range('2027-01-18', '2027-01-23')])).toBeFalse();
    expect(isWeekBlocked('2027-01-18', [range('2027-01-15', '2027-01-20'), range('2027-01-21', '2027-01-30')])).toBeTrue();
    expect(isBlackoutDay('2027-01-20', [range('2027-01-18', '2027-01-24')])).toBeTrue();
    expect(isBlackoutDay('2027-01-25', [range('2027-01-18', '2027-01-24')])).toBeFalse();
  });
  it('salta varias semanas seguidas (3 de Navidad)', () => {
    const b = [range('2027-01-18', '2027-02-07', 'Navidad')];
    expect(nextPlayableWeek('2027-01-18', b)).toBe('2027-02-08');
    expect(playableWeeks('2027-01-11', 4, b)).toEqual(['2027-01-11', '2027-02-08', '2027-02-15', '2027-02-22']);
  });
  it('la primera jornada también respeta los periodos sin juego', () => {
    expect(firstRoundWeekStart('2027-01-04')).toBe('2027-01-11');
    expect(firstRoundWeekStart('2027-01-04', [range('2027-01-11', '2027-01-24')])).toBe('2027-01-25');
  });
  it('el calendario de una liga no programa jornadas en semanas sin juego', () => {
    const g = buildLeagueGames(
      { id: 'c', start_date: '2027-01-04', double_round: false, type: 'league', blackout_ranges: [range('2027-01-18', '2027-01-24')] },
      ['a', 'b', 'c', 'd'],
      seeded(),
    );
    const weeks = [...new Set(g.map((x) => x.week_start))].sort();
    expect(weeks).toEqual(['2027-01-11', '2027-01-25', '2027-02-01']);
    expect(g.every((x) => x.original_week_start === x.week_start && x.postponements.length === 0)).toBeTrue();
  });
});

describe('torneo de eliminatorias', () => {
  for (let n = 4; n <= 16; n++) {
    it(`cuadro con ${n} equipos: todos aparecen una vez y los exentos pasan directos`, () => {
      const ids = Array.from({ length: n }, (_, i) => `t${i}`);
      const plan = planBracket(ids, seeded(n));
      const size = 2 ** Math.ceil(Math.log2(n));
      expect(plan.size).toBe(size);
      expect(plan.byes.length).toBe(size - n);
      expect(plan.round1.length).toBe(n - size / 2);
      const all = [...plan.byes.map((b) => b.team_id), ...plan.round1.flatMap((p) => [p.home, p.away])];
      expect(new Set(all).size).toBe(n);
      const slots = [...plan.byes.map((b) => b.slot), ...plan.round1.map((p) => p.slot)];
      expect(new Set(slots).size).toBe(size / 2); // cada pareja de la 1.ª ronda ocupada una sola vez
    });
  }

  it('nombres de ronda', () => {
    expect(roundName(1, 2)).toBe('Semifinales');
    expect(roundName(2, 2)).toBe('Final');
    expect(roundName(1, 3)).toBe('Cuartos de final');
    expect(roundName(1, 4)).toBe('Octavos de final');
  });

  it('avanza ronda a ronda hasta el campeón (partido único)', () => {
    const plan = planBracket(['a', 'b', 'c', 'd', 'e'], seeded(3)); // 5 equipos: 3 exentos
    const info = { size: plan.size, byes: plan.byes };
    expect(plan.totalRounds).toBe(3);
    let games = buildKnockoutGames('c', 1, '2027-01-11', plan.round1).map((g, i) => ({ ...g, id: 'g1' + i, created_at: '', updated_at: '' }));
    expect(nextRoundPairs(info, games, 1)).toBeNull(); // falta resolver el partido de 1.ª ronda

    games = games.map((g) => ({ ...g, status: 'finished', result: done(g.home_team_id, g.away_team_id, g.home_team_id).result }));
    const r2 = nextRoundPairs(info, games, 1)!;
    expect(r2.length).toBe(2); // 4 clasificados -> 2 semifinales
    const g2 = buildKnockoutGames('c', 2, '2027-01-18', r2).map((g, i) => ({ ...g, id: 'g2' + i, created_at: '', updated_at: '', status: 'finished' as const, result: done(g.home_team_id, g.away_team_id, g.away_team_id).result }));
    games = [...games, ...g2];
    const r3 = nextRoundPairs(info, games, 2)!;
    expect(r3.length).toBe(1);
    const final = buildKnockoutGames('c', 3, '2027-01-25', r3).map((g, i) => ({ ...g, id: 'g3' + i, created_at: '', updated_at: '', status: 'finished' as const, result: done(g.home_team_id, g.away_team_id, g.home_team_id).result }));
    games = [...games, ...final];
    expect(champion(info, games)).toBe(final[0].home_team_id);
    expect(buildBracket(info, games).length).toBe(3);
  });

  it('si un equipo se retira, su rival pasa de ronda (descanso con advances_team_id)', () => {
    const info = { size: 4, byes: [] };
    const g1 = game({ home_team_id: 'a', away_team_id: 'b', round: 1, slot: 0, status: 'rest', flags: { advances_team_id: 'a' } });
    const g2 = done('c', 'd', 'd', { round: 1, slot: 1 });
    const pairs = nextRoundPairs(info, [g1, g2], 1)!;
    expect(pairs[0]).toEqual({ slot: 0, home: 'a', away: 'd' });
  });
});

describe('quién reserva la pista', () => {
  const now = new Date(2027, 0, 12, 10, 0);
  const g = game({ home_team_id: 'h', away_team_id: 'a' });

  it('modo equipos: reserva el local y no el organizador', () => {
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, now)).toContain('propose_booking');
    expect(availableActions(g, { myTeamId: null, isOrganizer: true }, now)).not.toContain('organizer_book');
  });
  it('modo organizador: reserva el organizador y no el local', () => {
    const ctx = { bookingMode: 'organizer' as const };
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false, ...ctx }, now)).not.toContain('propose_booking');
    expect(availableActions(g, { myTeamId: null, isOrganizer: true, ...ctx }, now)).toContain('organizer_book');
  });
  it('en modo organizador el recordatorio de reserva va al organizador', () => {
    const early = new Date(2027, 0, 9, 9, 0);
    expect(dueReminders(g, early, 'teams')).toContain('booking_reminder');
    expect(dueReminders(g, early, 'organizer')).toContain('organizer_booking_needed');
  });
});

describe('aplazamientos', () => {
  const now = new Date(2027, 0, 11, 9, 0);
  const g = game({ home_team_id: 'h', away_team_id: 'a' });

  it('se puede aplazar a las semanas siguientes hasta 30 días después de la original', () => {
    expect(postponeOptions(g, [], now)).toEqual(['2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08']);
    expect(postponeDeadline(g).getDate()).toBe(10); // 11 ene + 30 días = 10 feb
  });
  it('no ofrece semanas sin juego', () => {
    expect(postponeOptions(g, [range('2027-01-18', '2027-01-24')], now)[0]).toBe('2027-01-25');
  });
  it('no se puede aplazar un partido ya jugado ni uno que ya no tiene semanas disponibles', () => {
    expect(availableActions(done('h', 'a', 'h'), { myTeamId: 'h', isOrganizer: false }, now)).not.toContain('postpone');
    const late = new Date(2027, 1, 9, 9, 0);
    expect(postponeOptions(g, [], late).length).toBe(1); // solo queda la semana del 8 de febrero
    expect(availableActions(g, { myTeamId: 'a', isOrganizer: false }, new Date(2027, 1, 16, 9, 0))).not.toContain('postpone');
  });
  it('cualquiera de los dos equipos y el organizador pueden aplazar', () => {
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, now)).toContain('postpone');
    expect(availableActions(g, { myTeamId: 'a', isOrganizer: false }, now)).toContain('postpone');
    expect(availableActions(g, { myTeamId: null, isOrganizer: true }, now)).toContain('postpone');
    expect(availableActions(g, { myTeamId: null, isOrganizer: false }, now)).not.toContain('postpone');
  });
  it('si pasa el plazo sin jugarse, pierde el equipo que aplazó', () => {
    const p = game({ home_team_id: 'h', away_team_id: 'a', week_start: '2027-02-08', postponed_by_team_id: 'h', postponements: [{ requested_at: '', by: 'team', team_id: 'h', reason_type: 'injury', reason: 'x', from_week: '2027-01-11', to_week: '2027-02-08' }] });
    expect(dueAutoTransitions(p, new Date(2027, 1, 10, 12, 0))).not.toContain('postponement_forfeit');
    expect(dueAutoTransitions(p, new Date(2027, 1, 11, 0, 5))).toEqual(['postponement_forfeit']);
    expect(dueAutoTransitions(game({ home_team_id: 'h', away_team_id: 'a' }), new Date(2027, 1, 20))).not.toContain('postponement_forfeit');
  });
});

describe('incomparecencias: expulsión', () => {
  it('dos seguidas expulsan', () => {
    const games = [done('x', 'y', 'y', { round: 1, reason: 'no_show' }), done('z', 'x', 'z', { round: 2, reason: 'no_show' })];
    expect(noShowStrikes(games, 'x')).toEqual({ consecutive: 2, total: 2 });
    expect(shouldExpel(noShowStrikes(games, 'x'))).toBeTrue();
  });
  it('una sola, o dos no seguidas, no expulsan', () => {
    const games = [done('x', 'y', 'y', { round: 1, reason: 'no_show' }), done('x', 'z', 'x', { round: 2 }), done('w', 'x', 'w', { round: 3, reason: 'no_show' })];
    expect(noShowStrikes(games, 'x')).toEqual({ consecutive: 1, total: 2 });
    expect(shouldExpel(noShowStrikes(games, 'x'))).toBeFalse();
  });
  it('tres en total expulsan aunque no sean seguidas', () => {
    const games = [1, 3, 5].map((r) => done('x', 'y', 'y', { round: r, reason: 'no_show' })).concat([done('x', 'z', 'x', { round: 2 }), done('x', 'w', 'x', { round: 4 })]);
    expect(noShowStrikes(games, 'x')).toEqual({ consecutive: 1, total: 3 });
    expect(shouldExpel(noShowStrikes(games, 'x'))).toBeTrue();
  });
  it('perder por aplazar no cuenta como incomparecencia', () => {
    const games = [done('x', 'y', 'y', { round: 1, reason: 'postponement' }), done('x', 'z', 'z', { round: 2, reason: 'postponement' })];
    expect(shouldExpel(noShowStrikes(games, 'x'))).toBeFalse();
  });
  it('ganar por incomparecencia del rival tampoco cuenta contra el ganador', () => {
    expect(noShowStrikes([done('x', 'y', 'x', { round: 1, reason: 'no_show' })], 'x')).toEqual({ consecutive: 0, total: 0 });
  });
});

describe('divisiones', () => {
  const comp = (id: string, upper: string | null, extra: Partial<Competition> = {}): Competition => ({ id, upper_competition_id: upper, promote_count: 1, relegate_count: 1, ...extra } as Competition);
  const A = comp('A', null);
  const B = comp('B', 'A');
  const C = comp('C', 'B');

  it('ordena la escalera de la división más alta a la más baja, partiendo de cualquiera', () => {
    expect(orderLadder([C, A, B], 'B').map((c) => c.id)).toEqual(['A', 'B', 'C']);
    expect(orderLadder([C, A, B], 'C').map((c) => c.id)).toEqual(['A', 'B', 'C']);
  });
  it('detecta ciclos', () => {
    expect(wouldCreateCycle([A, B, C], 'A', 'C')).toBeTrue();
    expect(wouldCreateCycle([A, B, C], 'C', 'A')).toBeFalse();
    expect(wouldCreateCycle([A, B, C], 'A', 'A')).toBeTrue();
  });

  const rows = (ids: string[], exits: Record<string, 'withdrawn' | 'expelled'> = {}): StandingRow[] =>
    ids.map((t, i) => ({ position: i + 1, team_id: t, team: t, image: null, played: 0, won: 0, drawn: 0, lost: 0, points: 0, sets_for: 0, sets_against: 0, games_for: 0, games_against: 0, exit: exits[t] ?? null, form: [] }));

  it('asciende los primeros de la inferior y desciende los últimos de la superior', () => {
    const plan = planSeason([
      { competition: comp('A', null), standings: rows(['u1', 'u2', 'u3', 'u4']) },
      { competition: comp('B', 'A', { promote_count: 1, relegate_count: 1 }), standings: rows(['l1', 'l2', 'l3', 'l4']) },
    ]);
    expect(plan[0].teams.map((m) => `${m.team_id}:${m.kind}`).sort()).toEqual(['l1:promoted', 'u1:stays', 'u2:stays', 'u3:stays']);
    expect(plan[1].teams.map((m) => `${m.team_id}:${m.kind}`).sort()).toEqual(['l2:stays', 'l3:stays', 'l4:stays', 'u4:relegated']);
  });
  it('permite subir y bajar más de un equipo (configurable)', () => {
    const plan = planSeason([
      { competition: comp('A', null), standings: rows(['u1', 'u2', 'u3', 'u4', 'u5']) },
      { competition: comp('B', 'A', { promote_count: 2, relegate_count: 2 }), standings: rows(['l1', 'l2', 'l3', 'l4', 'l5']) },
    ]);
    const up = plan[0].teams.map((m) => m.team_id);
    expect(up).toContain('l1');
    expect(up).toContain('l2');
    expect(up).not.toContain('u4');
    expect(up).not.toContain('u5');
    expect(plan[1].teams.filter((m) => m.kind === 'relegated').map((m) => m.team_id).sort()).toEqual(['u4', 'u5']);
  });
  it('en una escalera de 3 divisiones los equipos del medio suben y bajan a la vez', () => {
    const plan = planSeason([
      { competition: comp('A', null), standings: rows(['a1', 'a2', 'a3']) },
      { competition: comp('B', 'A'), standings: rows(['b1', 'b2', 'b3']) },
      { competition: comp('C', 'B'), standings: rows(['c1', 'c2', 'c3']) },
    ]);
    expect(plan[1].teams.map((m) => `${m.team_id}:${m.kind}`).sort()).toEqual(['a3:relegated', 'b2:stays', 'c1:promoted']);
    expect(plan[2].teams.map((m) => `${m.team_id}:${m.kind}`).sort()).toEqual(['b3:relegated', 'c2:stays', 'c3:stays']);
    expect(plan[0].teams.map((m) => `${m.team_id}:${m.kind}`).sort()).toEqual(['a1:stays', 'a2:stays', 'b1:promoted']);
  });
  it('los equipos expulsados o de baja no pasan a la temporada siguiente', () => {
    const plan = planSeason([
      { competition: comp('A', null), standings: rows(['u1', 'u2', 'u3'], { u3: 'expelled' }) },
      { competition: comp('B', 'A'), standings: rows(['l1', 'l2', 'l3']) },
    ]);
    const ids = plan.flatMap((p) => p.teams.map((m) => m.team_id));
    expect(ids).not.toContain('u3');
    expect(plan[1].teams.find((m) => m.kind === 'relegated')?.team_id).toBe('u2'); // el último activo es u2
  });
  it('numera las temporadas en el nombre', () => {
    expect(nextSeasonName('Liga Primera', 2)).toBe('Liga Primera (T2)');
    expect(nextSeasonName('Liga Primera (T2)', 3)).toBe('Liga Primera (T3)');
  });
});
