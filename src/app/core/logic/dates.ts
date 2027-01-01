export const pad = (n: number): string => String(n).padStart(2, '0');

/** Fecha 'YYYY-MM-DD' a partir de un Date en hora local. */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DDTHH:mm' en hora local. */
export function toLocalIso(d: Date): string {
  return `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Interpreta 'YYYY-MM-DD' (o con hora) siempre en hora local, sin desfases de zona. */
export function parseLocal(s: string): Date {
  const [datePart, timePart] = s.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = (timePart ?? '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
  r.setDate(r.getDate() + n);
  return r;
}

export function addHours(d: Date, h: number): Date {
  return new Date(d.getTime() + h * 3_600_000);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Lunes igual o posterior a la fecha dada. */
export function mondayOnOrAfter(d: Date): Date {
  const dow = (d.getDay() + 6) % 7; // 0 = lunes
  const base = startOfDay(d);
  return dow === 0 ? base : addDays(base, 7 - dow);
}

/** Domingo (fin) de la semana que empieza en weekStart. */
export function weekEnd(weekStart: string): Date {
  const end = addDays(parseLocal(weekStart), 6);
  return new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59);
}

export function isoNow(d: Date): string {
  return d.toISOString();
}

export function hoursBetween(from: string, to: Date): number {
  return (to.getTime() - new Date(from).getTime()) / 3_600_000;
}

/** Id único (UUID cuando está disponible). */
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Código numérico de 6 cifras. */
export function newCode(rng: () => number = Math.random): string {
  return String(Math.floor(rng() * 900000) + 100000);
}
