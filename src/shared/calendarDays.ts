/** The `YYYY-MM-DD` day `count` days after `day` (before it when negative), counted on the calendar, whatever the time zone. */
export function addDays(day: string, count: number): string {
  const moved = new Date(`${day}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + count);
  return moved.toISOString().slice(0, 10);
}
