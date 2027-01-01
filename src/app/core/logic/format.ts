import { parseLocal } from './dates';

const dt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const d = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

/** 'mié, 14 ene, 20:30' a partir de 'YYYY-MM-DDTHH:mm'. */
export function fmtDateTime(local: string): string {
  return dt.format(parseLocal(local));
}

/** '11 ene' a partir de 'YYYY-MM-DD'. */
export function fmtDate(date: string): string {
  return d.format(parseLocal(date));
}

/** Instante UTC (ISO) en hora local: 'mié, 14 ene, 20:30'. */
export function fmtInstant(iso: string): string {
  return dt.format(new Date(iso));
}
