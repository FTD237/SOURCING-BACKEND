/**
 * Utilitaires de date pour les rendez-vous.
 *
 * Les dates sont stockées en UTC (timestamptz), mais les disponibilités des
 * entreprises sont exprimées en heure locale (« lundi 08:00–12:00 »). Toute
 * vérification de jour/heure passe donc par la conversion dans le fuseau
 * `RDV_TIMEZONE` (par défaut Africa/Douala).
 */

export const DEFAULT_RDV_TIMEZONE = 'Africa/Douala';

export function getRdvTimezone(): string {
  return process.env.RDV_TIMEZONE || DEFAULT_RDV_TIMEZONE;
}

export interface LocalParts {
  /** Date locale au format YYYY-MM-DD */
  date: string;
  /** Jour ISO : 1 = lundi … 7 = dimanche */
  jour: number;
  /** Minutes écoulées depuis minuit (heure locale) */
  minutes: number;
}

const WEEKDAYS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

function rawParts(date: Date, timeZone: string) {
  const parts: Record<string, string> = {};
  for (const p of formatterFor(timeZone).formatToParts(date)) {
    parts[p.type] = p.value;
  }
  return parts;
}

export function toLocalParts(
  date: Date,
  timeZone = getRdvTimezone(),
): LocalParts {
  const p = rawParts(date, timeZone);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    jour: WEEKDAYS[p.weekday],
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** Décalage (ms) du fuseau par rapport à UTC à l'instant donné. */
function offsetMs(date: Date, timeZone: string): number {
  const p = rawParts(date, timeZone);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convertit une date locale (YYYY-MM-DD) + minutes depuis minuit en instant UTC. */
export function localToUtc(
  date: string,
  minutes: number,
  timeZone = getRdvTimezone(),
): Date {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let result = guess - offsetMs(new Date(guess), timeZone);
  // Second passage pour gérer un éventuel changement d'heure (DST).
  result = guess - offsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** "08:30" → 510 */
export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/** 510 → "08:30" */
export function minutesToHhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Deux intervalles semi-ouverts [aDebut, aFin) et [bDebut, bFin) se chevauchent-ils ? */
export function overlaps(
  aDebut: number,
  aFin: number,
  bDebut: number,
  bFin: number,
): boolean {
  return aDebut < bFin && bDebut < aFin;
}
