import { DayAvailability, DayKey } from '../../models/app.interface';
import { DAYS, RULES } from '../domain/constants';

export interface Interval {
  start: number; // minutos desde las 00:00
  end: number;
}

export interface Overlap {
  day: DayKey;
  label: string;
  start: string;
  end: string;
  minutes: number;
}

export function hmToMinutes(hm: string | null): number | null {
  if (!hm || !/^\d{1,2}:\d{2}$/.test(hm)) return null;
  const [h, m] = hm.split(':').map(Number);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

export function minutesToHm(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Disponibilidad por defecto: todas las tardes de 18:30 a 23:00. */
export function defaultAvailability(): DayAvailability[] {
  return DAYS.map((d) => ({
    key: d.key,
    label: d.label,
    enabled: true,
    morning: { start: null, end: null },
    afternoon: { start: '18:30', end: '23:00' },
  }));
}

export function cloneAvailability(av: DayAvailability[]): DayAvailability[] {
  return av.map((d) => ({ ...d, morning: { ...d.morning }, afternoon: { ...d.afternoon } }));
}

/** Franjas válidas (fin > inicio) de un día, ya fusionadas. */
export function toIntervals(day: DayAvailability): Interval[] {
  if (!day.enabled) return [];
  const raw: Interval[] = [];
  for (const r of [day.morning, day.afternoon]) {
    const s = hmToMinutes(r.start);
    const e = hmToMinutes(r.end);
    if (s !== null && e !== null && e > s) raw.push({ start: s, end: e });
  }
  raw.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const i of raw) {
    const last = merged[merged.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else merged.push({ ...i });
  }
  return merged;
}

/** Huecos comunes entre dos disponibilidades (por día), con un mínimo de duración. */
export function computeOverlap(
  a: DayAvailability[],
  b: DayAvailability[],
  minMinutes: number = RULES.MIN_OVERLAP_MINUTES,
): Overlap[] {
  const out: Overlap[] = [];
  for (const d of DAYS) {
    const da = a.find((x) => x.key === d.key);
    const db = b.find((x) => x.key === d.key);
    if (!da || !db) continue;
    const ia = toIntervals(da);
    const ib = toIntervals(db);
    for (const x of ia) {
      for (const y of ib) {
        const start = Math.max(x.start, y.start);
        const end = Math.min(x.end, y.end);
        if (end - start >= minMinutes) {
          out.push({ day: d.key, label: d.label, start: minutesToHm(start), end: minutesToHm(end), minutes: end - start });
        }
      }
    }
  }
  return out;
}

/** Devuelve un mensaje de error o null si la disponibilidad es válida. */
export function validateAvailability(av: DayAvailability[]): string | null {
  for (const d of av) {
    if (!d.enabled) continue;
    for (const [name, r] of [['mañana', d.morning], ['tarde', d.afternoon]] as const) {
      const s = hmToMinutes(r.start);
      const e = hmToMinutes(r.end);
      if ((r.start && s === null) || (r.end && e === null)) return `${d.label} (${name}): hora no válida.`;
      if ((s !== null) !== (e !== null)) return `${d.label} (${name}): indica hora de inicio y de fin.`;
      if (s !== null && e !== null && e <= s) return `${d.label} (${name}): la hora de fin debe ser posterior a la de inicio.`;
    }
  }
  if (!av.some((d) => toIntervals(d).length > 0)) {
    return 'Indica al menos una franja horaria disponible.';
  }
  return null;
}

export function summarizeAvailability(av: DayAvailability[]): { label: string; ranges: string }[] {
  return av
    .filter((d) => toIntervals(d).length > 0)
    .map((d) => ({
      label: d.label.slice(0, 3),
      ranges: toIntervals(d)
        .map((i) => `${minutesToHm(i.start)}–${minutesToHm(i.end)}`)
        .join(' · '),
    }));
}
