// BR-1: dates are calendar days (YYYY-MM-DD) in UTC, worked out on the server.
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
