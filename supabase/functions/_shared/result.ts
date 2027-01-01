import type { GameResult, SetScore } from '../../../src/app/models/app.interface.ts';
import { RULES } from './rules.ts';

export interface SetsValidation {
  ok: boolean;
  error?: string;
  setsHome: number;
  setsAway: number;
  winner: 'home' | 'away' | null;
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && Number.isInteger(n);

/** Set normal: 6-0..6-4, 7-5 o 7-6. */
function isValidNormalSet(a: number, b: number): boolean {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (hi === 6) return lo <= 4;
  if (hi === 7) return lo === 5 || lo === 6;
  return false;
}

/** Súper tie-break (solo como último set): a 10 con 2 de diferencia mínima (10-8, 11-9, 12-10...). */
function isValidSuperTieBreak(a: number, b: number): boolean {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (hi < 10 || hi - lo < 2) return false;
  return hi === 10 || hi - lo === 2;
}

export function setWinner(s: SetScore): 'home' | 'away' | null {
  if (s.home === s.away) return null;
  return s.home > s.away ? 'home' : 'away';
}

/** Valida un resultado "al mejor de N sets" (N = 3 por defecto). */
export function validateSets(sets: SetScore[], bestOf: number = RULES.BEST_OF): SetsValidation {
  const need = Math.ceil(bestOf / 2);
  let h = 0;
  let a = 0;
  const fail = (error: string): SetsValidation => ({ ok: false, error, setsHome: h, setsAway: a, winner: null });

  if (!sets.length) return fail('Introduce al menos un set.');

  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    if (!isNum(s.home) || !isNum(s.away)) return fail(`Set ${i + 1}: introduce los dos marcadores.`);
    if (h === need || a === need) return fail('El partido ya había terminado: sobra algún set.');

    const decisive = i === bestOf - 1; // último set posible
    const valid = isValidNormalSet(s.home, s.away) || (decisive && isValidSuperTieBreak(s.home, s.away));
    if (!valid) {
      return fail(
        decisive
          ? `Set ${i + 1}: marcador no válido (6-x, 7-5, 7-6 o súper tie-break a 10).`
          : `Set ${i + 1}: marcador no válido (6-0 a 6-4, 7-5 o 7-6).`,
      );
    }
    if (s.home > s.away) h++;
    else a++;
  }

  if (h < need && a < need) return fail(`El partido debe terminar al mejor de ${bestOf} sets.`);
  return { ok: true, setsHome: h, setsAway: a, winner: h > a ? 'home' : 'away' };
}

/** Juegos de un set; el súper tie-break cuenta como un único juego (1-0). */
export function gamesInSet(s: SetScore): { home: number; away: number } {
  if (Math.max(s.home, s.away) >= 10) {
    return s.home > s.away ? { home: 1, away: 0 } : { home: 0, away: 1 };
  }
  return { home: s.home, away: s.away };
}

export function formatSets(sets: SetScore[]): string {
  return sets.map((s) => `${s.home}-${s.away}`).join(' · ');
}

export function formatResult(r: GameResult | null): string {
  if (!r) return '';
  return r.walkover ? `${formatSets(r.sets)} (no presentado)` : formatSets(r.sets);
}

/** Resultado automático por incomparecencia del equipo `absent`. */
export function walkoverSets(absent: 'home' | 'away'): SetScore[] {
  return Array.from({ length: RULES.WALKOVER_SETS }, () => (absent === 'home' ? { home: 0, away: 6 } : { home: 6, away: 0 }));
}
