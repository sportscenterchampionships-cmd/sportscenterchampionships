import { Competition, DayAvailability, Game, Team, CompetitionEntry } from '../../models/app.interface';
import { computeOverlap, defaultAvailability, validateAvailability } from './availability';
import { checkEligibility } from './eligibility';
import { availableActions, dueAutoTransitions, dueReminders } from './game-flow';
import { roundRobin, buildLeagueGames, firstRoundWeekStart, roundsCount } from './schedule';
import { validateSets } from './result';
import { computeStandings } from './standings';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);
const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function game(over: Partial<Game> & Pick<Game, 'home_team_id' | 'away_team_id'>): Game {
  return {
    id: 'g' + Math.random(),
    competition_id: 'c1',
    round: 1,
    slot: 0,
    leg: 1,
    week_start: '2027-01-11',
    original_week_start: '2027-01-11',
    postponements: [],
    postponed_by_team_id: null,
    status: 'scheduled',
    booking: null,
    result: null,
    no_show: null,
    flags: {},
    created_at: '',
    updated_at: '',
    ...over,
  };
}

function finished(home: string, away: string, sets: [number, number][], round = 1): Game {
  const hs = sets.filter((s) => s[0] > s[1]).length;
  const as = sets.length - hs;
  return game({
    home_team_id: home,
    away_team_id: away,
    round,
    status: 'finished',
    result: {
      sets: sets.map(([h, a]) => ({ home: h, away: a })),
      winner_team_id: hs > as ? home : away,
      walkover: false,
      walkover_reason: null,
      reported_by_team_id: home,
      reported_at: '',
      confirmed_at: '',
      confirmed_by: 'rival',
      dispute_reason: null,
    },
  });
}

describe('schedule.roundRobin', () => {
  for (const n of [2, 3, 4, 5, 6, 8]) {
    it(`todos contra todos sin repetir con ${n} equipos`, () => {
      const rounds = roundRobin(ids(n), false, seeded());
      const pairs = new Set<string>();
      for (const r of rounds) {
        const seen = new Set<string>();
        for (const p of r.pairings) {
          expect(seen.has(p.home) || seen.has(p.away)).toBeFalse(); // un equipo juega 1 vez por jornada
          seen.add(p.home);
          seen.add(p.away);
          pairs.add([p.home, p.away].sort().join('-'));
        }
      }
      expect(pairs.size).toBe((n * (n - 1)) / 2);
      expect(rounds.length).toBe(roundsCount(n, false));
    });

    it(`local/visitante equilibrado con ${n} equipos`, () => {
      const rounds = roundRobin(ids(n), false, seeded());
      const home = new Map<string, number>();
      const away = new Map<string, number>();
      for (const r of rounds)
        for (const p of r.pairings) {
          home.set(p.home, (home.get(p.home) ?? 0) + 1);
          away.set(p.away, (away.get(p.away) ?? 0) + 1);
        }
      for (const t of ids(n)) expect(Math.abs((home.get(t) ?? 0) - (away.get(t) ?? 0))).toBeLessThanOrEqual(2);
    });
  }

  it('con nº impar descansa un equipo distinto cada jornada', () => {
    const rounds = roundRobin(ids(5), false, seeded());
    expect(new Set(rounds.map((r) => r.rest)).size).toBe(5);
  });

  it('ida y vuelta duplica jornadas e invierte local y visitante', () => {
    const rounds = roundRobin(ids(4), true, seeded());
    expect(rounds.length).toBe(6);
    const first = rounds[0].pairings[0];
    const back = rounds[3].pairings.find((p) => p.home === first.away && p.away === first.home);
    expect(back).toBeDefined();
  });

  it('la primera jornada es lunes y al menos 7 días después del inicio', () => {
    expect(firstRoundWeekStart('2027-01-04')).toBe('2027-01-11'); // lunes +7 = lunes
    expect(firstRoundWeekStart('2027-01-06')).toBe('2027-01-18'); // miércoles +7 = miércoles -> lunes siguiente
  });

  it('genera partidos con jornadas semanales consecutivas', () => {
    const c = { id: 'c1', start_date: '2027-01-04', double_round: false, type: 'league' as const };
    const games = buildLeagueGames(c, ids(4), seeded());
    expect(games.length).toBe(6);
    expect(games.filter((g) => g.round === 2)[0].week_start).toBe('2027-01-18');
  });

  it('rechaza torneos (de momento)', () => {
    expect(() => buildLeagueGames({ id: 'x', start_date: '2027-01-04', double_round: false, type: 'tournament' }, ids(4))).toThrow();
  });
});

describe('result.validateSets', () => {
  it('acepta 6-4 6-3', () => expect(validateSets([{ home: 6, away: 4 }, { home: 6, away: 3 }]).winner).toBe('home'));
  it('acepta 6-4 3-6 y súper tie-break 10-8', () =>
    expect(validateSets([{ home: 6, away: 4 }, { home: 3, away: 6 }, { home: 8, away: 10 }]).winner).toBe('away'));
  it('acepta 7-6 y 7-5', () => expect(validateSets([{ home: 7, away: 6 }, { home: 5, away: 7 }, { home: 7, away: 5 }]).ok).toBeTrue());
  it('rechaza marcadores imposibles', () => expect(validateSets([{ home: 6, away: 5 }, { home: 6, away: 0 }]).ok).toBeFalse());
  it('rechaza partido sin terminar', () => expect(validateSets([{ home: 6, away: 4 }]).ok).toBeFalse());
  it('rechaza sets de más', () =>
    expect(validateSets([{ home: 6, away: 0 }, { home: 6, away: 0 }, { home: 6, away: 0 }]).ok).toBeFalse());
  it('rechaza súper tie-break en un set intermedio', () =>
    expect(validateSets([{ home: 10, away: 8 }, { home: 6, away: 0 }]).ok).toBeFalse());
});

describe('standings.computeStandings', () => {
  const teams = ids(3).map((id) => ({ id, name: id.toUpperCase(), image: null }));
  const scoring = { points_win: 3, points_draw: 1, points_loss: 0 };

  it('suma puntos y ordena', () => {
    const rows = computeStandings(
      teams,
      [finished('t1', 't2', [[6, 0], [6, 0]]), finished('t2', 't3', [[6, 4], [6, 4]], 2)],
      scoring,
    );
    expect(rows.map((r) => r.team_id)).toEqual(['t1', 't2', 't3']);
    expect(rows[0].points).toBe(3);
    expect(rows[1].points).toBe(3);
    expect(rows[0].played).toBe(1);
  });

  it('desempata por enfrentamiento directo', () => {
    // t1 gana a t2; t2 gana a t3; t3 gana a t1 -> todos 3 pts -> desempate por sets/juegos
    const rows = computeStandings(
      teams,
      [
        finished('t1', 't2', [[6, 0], [6, 0]]),
        finished('t2', 't3', [[6, 4], [6, 4]], 2),
        finished('t3', 't1', [[6, 4], [6, 4]], 3),
      ],
      scoring,
    );
    expect(rows[0].team_id).toBe('t1'); // mejor diferencia de juegos
  });

  it('no cuenta partidos sin cerrar ni descansos', () => {
    const rows = computeStandings(
      teams,
      [game({ home_team_id: 't1', away_team_id: 't2', status: 'booked' }), game({ home_team_id: 't1', away_team_id: 't3', status: 'rest' })],
      scoring,
    );
    expect(rows.every((r) => r.played === 0)).toBeTrue();
  });

  it('marca equipos dados de baja', () => {
    const rows = computeStandings(teams, [], scoring, new Map([['t2', 'withdrawn' as const]]));
    expect(rows.find((r) => r.team_id === 't2')!.exit).toBe('withdrawn');
  });
});

describe('availability', () => {
  const a = defaultAvailability(); // tardes 18:30-23:00
  const b: DayAvailability[] = defaultAvailability().map((d) => ({
    ...d,
    afternoon: { start: '20:00', end: '22:00' },
    enabled: d.key !== 'sun',
  }));

  it('calcula huecos comunes y excluye días desactivados', () => {
    const o = computeOverlap(a, b);
    expect(o.length).toBe(6);
    expect(o[0].start).toBe('20:00');
    expect(o[0].end).toBe('22:00');
  });

  it('exige un mínimo de duración', () => {
    const c = defaultAvailability().map((d) => ({ ...d, afternoon: { start: '22:00', end: '23:30' } }));
    expect(computeOverlap(a, c).length).toBe(0); // solo 60 min en común
  });

  it('valida franjas', () => {
    expect(validateAvailability(a)).toBeNull();
    const bad = defaultAvailability();
    bad[0].afternoon = { start: '22:00', end: '20:00' };
    expect(validateAvailability(bad)).toContain('fin');
    expect(validateAvailability(defaultAvailability().map((d) => ({ ...d, enabled: false })))).toContain('al menos 3 días');
  });
});

describe('eligibility', () => {
  const comp = {
    id: 'c1', sport: 'padel', gender: 'mixed', level: 3.5, level_tolerance: 0.5, zone: 'valencia', status: 'enrolling', max_teams: 2,
  } as unknown as Competition;
  const team = { id: 't1', sport: 'padel', gender: 'mixed', level: 3.5, zone: 'valencia', active: true } as unknown as Team;
  const entry = (team_id: string, status: CompetitionEntry['status'] = 'accepted') =>
    ({ id: team_id, competition_id: 'c1', team_id, status } as CompetitionEntry);

  const base = { team, activeMemberIds: ['p1', 'p2'], competition: comp, entries: [] as CompetitionEntry[], membersByTeam: new Map<string, string[]>() };

  it('permite un equipo válido', () => expect(checkEligibility(base).ok).toBeTrue());

  it('detecta nivel, género, zona y deporte incorrectos a la vez', () => {
    const r = checkEligibility({ ...base, team: { ...team, level: 2, gender: 'male', zone: 'paterna', sport: 'tennis' } as Team });
    expect(r.reasons.length).toBeGreaterThanOrEqual(3); // deporte, categoría y zona
  });

  it('exige jugadores mínimos (pádel 2, tenis 1)', () => {
    expect(checkEligibility({ ...base, activeMemberIds: ['p1'] }).ok).toBeFalse();
    const tennis = { ...comp, sport: 'tennis', level: 2, level_tolerance: 0 } as Competition;
    expect(checkEligibility({ ...base, competition: tennis, team: { ...team, sport: 'tennis', level: 2 } as Team, activeMemberIds: ['p1'] }).ok).toBeTrue();
  });

  it('respeta el máximo de equipos', () => {
    expect(checkEligibility({ ...base, entries: [entry('a'), entry('b')] }).reasons.join()).toContain('plazas');
  });

  it('impide jugadores en dos equipos de la misma competición', () => {
    const r = checkEligibility({ ...base, entries: [entry('t9')], membersByTeam: new Map([['t9', ['p2', 'p7']]]) });
    expect(r.ok).toBeFalse();
  });

  it('no admite inscripciones si ya empezó', () =>
    expect(checkEligibility({ ...base, competition: { ...comp, status: 'running' } as Competition }).ok).toBeFalse());
});

describe('game-flow', () => {
  const now = new Date(2027, 0, 13, 12, 0); // miércoles de la semana del 11
  const booked = (starts: string) =>
    game({
      home_team_id: 'h', away_team_id: 'a', status: 'booked',
      booking: { center_id: null, center_name: 'C', court: null, starts_at: starts, proposed_by_team_id: 'h', proposed_at: '2027-01-01T10:00:00Z', accepted_at: '2027-01-02T10:00:00Z', accepted_by: 'rival' },
    });

  it('el local propone la reserva y el visitante no', () => {
    const g = game({ home_team_id: 'h', away_team_id: 'a' });
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, now)).toContain('propose_booking');
    expect(availableActions(g, { myTeamId: 'a', isOrganizer: false }, now)).not.toContain('propose_booking');
  });

  it('el visitante acepta o rechaza una reserva propuesta', () => {
    const g = { ...booked('2027-01-14T20:00'), status: 'booking_proposed' as const };
    const acts = availableActions(g, { myTeamId: 'a', isOrganizer: false }, now);
    expect(acts).toContain('accept_booking');
    expect(acts).toContain('reject_booking');
  });

  it('no se puede informar el resultado antes de jugar', () => {
    const g = booked('2027-01-14T20:00');
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, now)).not.toContain('report_result');
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, new Date(2027, 0, 14, 22, 0))).toContain('report_result');
  });

  it('solo el rival de quien informó puede confirmar o discutir', () => {
    const g = {
      ...booked('2027-01-12T20:00'),
      status: 'result_reported' as const,
      result: { sets: [], winner_team_id: 'h', walkover: false, walkover_reason: null, reported_by_team_id: 'h', reported_at: '2027-01-13T00:00:00Z', confirmed_at: null, confirmed_by: null, dispute_reason: null },
    };
    expect(availableActions(g, { myTeamId: 'a', isOrganizer: false }, now)).toContain('confirm_result');
    expect(availableActions(g, { myTeamId: 'h', isOrganizer: false }, now)).not.toContain('confirm_result');
  });

  it('solo el organizador fija resultados y resuelve incomparecencias', () => {
    const g = { ...game({ home_team_id: 'h', away_team_id: 'a' }), status: 'no_show_reported' as const };
    const acts = availableActions(g, { myTeamId: null, isOrganizer: true }, now);
    expect(acts).toEqual(['organizer_set_result', 'confirm_no_show', 'reject_no_show']);
  });

  it('no hay acciones en un descanso', () =>
    expect(availableActions(game({ home_team_id: 'h', away_team_id: 'a', status: 'rest' }), { myTeamId: 'h', isOrganizer: true }, now)).toEqual([]));

  it('auto-acepta reserva y resultado pasadas 48 h', () => {
    const b = { ...booked('2027-01-20T20:00'), status: 'booking_proposed' as const };
    b.booking!.proposed_at = new Date(2027, 0, 10, 12, 0).toISOString();
    expect(dueAutoTransitions(b, now)).toEqual(['auto_accept_booking']);
  });

  it('programa avisos: anuncio a 7 días y recordatorio de reserva a 3', () => {
    const g = game({ home_team_id: 'h', away_team_id: 'a', week_start: '2027-01-18' });
    expect(dueReminders(g, new Date(2027, 0, 10, 9, 0))).toEqual([]);
    expect(dueReminders(g, new Date(2027, 0, 11, 9, 0))).toEqual(['announce']);
    expect(dueReminders(g, new Date(2027, 0, 15, 9, 0))).toEqual(['announce', 'booking_reminder']);
    expect(dueReminders({ ...g, flags: { announced_at: 'x', booking_reminder_at: 'x' } }, new Date(2027, 0, 15, 9, 0))).toEqual([]);
  });

  it('avisa al organizador de un partido fuera de plazo', () => {
    const g = game({ home_team_id: 'h', away_team_id: 'a', week_start: '2027-01-04', flags: { announced_at: 'x', booking_reminder_at: 'x' } });
    expect(dueReminders(g, new Date(2027, 0, 20, 9, 0))).toContain('overdue');
  });
});
