/**
 * The groups a column's filter offers in place of values too many to pick from one by one (`ColumnFilter`): names by
 * their first letter, sizes and dates by how big or how long ago, as a file manager groups them.
 */

export const NAME_BUCKETS = ['0–9', 'A–H', 'I–P', 'Q–Z', 'Other'] as const;

/** The group of a name's first letter, accents set aside (É is in A–H). */
export function nameBucket(name: string): string {
  const first = name.normalize('NFD').charAt(0).toUpperCase();
  if (first >= '0' && first <= '9') return '0–9';
  if (first >= 'A' && first <= 'H') return 'A–H';
  if (first >= 'I' && first <= 'P') return 'I–P';
  if (first >= 'Q' && first <= 'Z') return 'Q–Z';
  return 'Other';
}

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

const SIZES: readonly { label: string; below: number }[] = [
  { label: 'Empty (0 KB)', below: 1 },
  { label: 'Tiny (0–16 KB)', below: 16 * KB },
  { label: 'Small (16 KB–1 MB)', below: MB },
  { label: 'Medium (1–128 MB)', below: 128 * MB },
  { label: 'Large (128 MB–1 GB)', below: GB },
  { label: 'Huge (1–4 GB)', below: 4 * GB },
  { label: 'Gigantic (over 4 GB)', below: Number.POSITIVE_INFINITY },
];

export const SIZE_BUCKETS: readonly string[] = SIZES.map((size) => size.label);

export function sizeBucket(bytes: number): string {
  return SIZES.find((size) => bytes < size.below)!.label;
}

export const DATE_BUCKETS = [
  'Today',
  'Yesterday',
  'Earlier this week',
  'Last week',
  'Earlier this month',
  'Last month',
  'Earlier this year',
  'A long time ago',
] as const;

/**
 * How long ago a date was, in the calendar of the computer's time zone: weeks start on Monday. A date after `now` (a
 * clock ahead of this one) is Today. Null for a date that can't be read.
 */
export function dateBucket(date: string, now: Date): string | null {
  const time = new Date(date);
  if (Number.isNaN(time.getTime())) return null;
  const today = startOfDay(now);
  const day = (offset: number): Date => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const weekStart = day(-((today.getDay() + 6) % 7));
  const lastWeekStart = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const yearStart = new Date(today.getFullYear(), 0, 1);

  if (time >= today) return 'Today';
  if (time >= day(-1)) return 'Yesterday';
  if (time >= weekStart) return 'Earlier this week';
  if (time >= lastWeekStart) return 'Last week';
  if (time >= monthStart) return 'Earlier this month';
  if (time >= lastMonthStart) return 'Last month';
  if (time >= yearStart) return 'Earlier this year';
  return 'A long time ago';
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
