// BR-1: dates are calendar days (YYYY-MM-DD) in UTC, worked out on the server.
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// "2026-02-30" has the right shape but is not a day, so the text is parsed and
// written back: only a real day survives the round trip.
export function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, days: number): string {
  const time = new Date(`${day}T00:00:00Z`).getTime() + days * MS_PER_DAY;
  return new Date(time).toISOString().slice(0, 10);
}

// Counts both ends: the 10th to the 10th is one day.
export function daysInclusive(start: string, end: string): number {
  const span = new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime();
  return Math.round(span / MS_PER_DAY) + 1;
}
