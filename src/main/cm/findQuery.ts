import type { QueryFilter } from '@shared/domain/query';
import { type FoundObjects } from './foundObjects';
import { layoutFormat } from './formatRecords';

/**
 * The `--dateformat` of every `cm find`: ISO 8601 round-trip dates (`2026-09-25T23:16:33.1234567+02:00`), which the
 * renderer parses. Asked for, rather than left to `cm`, because without it `cm` prints dates in the format its client
 * config sets, if any.
 */
export const FIND_DATE_FORMAT = 'o';

/**
 * `--dateformat` also applies to the dates written in the query, so a `YYYY-MM-DD` day must be spelled in the
 * round-trip format: local midnight with its UTC offset.
 */
export function roundTripDate(day: string): string {
  const offsetMinutes = -new Date(`${day}T00:00:00`).getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const hours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offsetMinutes) % 60).padStart(2, '0');
  return `${day}T00:00:00.0000000${sign}${hours}:${minutes}`;
}

/**
 * `cm find <object> "<query>"`, printed through `format` (`--format=…`), its dates in `FIND_DATE_FORMAT`. With
 * `repository` (no workspace tells `cm` which: `CmPlace.repository`), the query ends with `on repository '…'`, last,
 * after `order by` and `limit`: anywhere else `cm` fails ("missing EndOfFile at 'order'").
 */
export function findCommand(object: string, query: string, format: string, repository?: string): string[] {
  return ['find', object, queryOn(query, repository), format, `--dateformat=${FIND_DATE_FORMAT}`, '--nototal'].filter(Boolean);
}

/**
 * `query` asking `repository`'s objects (`… on repository '…'`, last), or as written with none. The name is quoted as
 * it is: a repository's name can't hold a quote (`cm repository create` refuses one), so it needs no escaping.
 */
export function queryOn(query: string, repository: string | undefined): string {
  return repository ? `${query} on repository '${repository}'`.trim() : query;
}

/**
 * Builds `cm find` arguments: `<object> "<where/order/limit>"`, printing the fields `found` reads (`layoutReader`).
 * `orderBy` is null for objects `cm` cannot sort (shelves).
 */
export function findArgs(
  found: FoundObjects<unknown>,
  filter: QueryFilter,
  orderBy: string | null,
  extraConditions: string[] = [],
  repository?: string,
): string[] {
  const order = orderBy ? ` order by ${orderBy}` : '';
  const limit = filter.limit ? ` limit ${filter.limit}` : '';
  const conditions = filter.text ? [...extraConditions, textCondition(found.object, filter.text)] : extraConditions;
  return findCommand(found.object, `${whereClause(filter, conditions)}${order}${limit}`.trim(), layoutFormat(found), repository);
}

/** `cm find` arguments for the objects `found` reads that `query` keeps (`where …`), as written, on `repository` if given. */
export function findQueryArgs(found: FoundObjects<unknown>, query: string, repository?: string): string[] {
  return findCommand(found.object, query, layoutFormat(found), repository);
}

/** The field `QueryFilter.text` searches in, per object. */
const TEXT_FIELDS: Record<string, string> = { branch: 'name', label: 'name', changeset: 'comment', shelve: 'comment', review: 'title' };

function textCondition(object: string, text: string): string {
  const field = TEXT_FIELDS[object];
  if (!field) throw new Error(`Cannot search ${object} objects by text.`);
  return `${field} like '${withoutQuotes(caseTolerantPattern(text))}'`;
}

/**
 * `cm find` reads no quote inside a value (neither doubled nor between double quotes), so each one in a `like`
 * pattern matches any text instead: the pattern is loose already, and results are filtered precisely afterwards.
 */
function withoutQuotes(pattern: string): string {
  return pattern.replace(/['"]/g, '%');
}

/**
 * `like` is case-sensitive in `cm find`, and there is no `lower()`. Leaving out the first letter of each word, the one
 * that usually changes case, finds `Bamboo plugin` for "bamboo plugin" in a single scan: `%amboo%lugin%`.
 * All-caps words are still missed, and some extra objects match, so results should be filtered precisely afterwards.
 */
export function caseTolerantPattern(text: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  return `%${words.map((word) => (word.length > 1 ? word.slice(1) : word)).join('%')}%`;
}

/** Builds the `where` clause of a `cm find` query from the common list filter, its day in `FIND_DATE_FORMAT`. */
export function whereClause(filter: QueryFilter, extraConditions: string[] = []): string {
  const conditions = [...extraConditions];
  if (filter.sinceDate) conditions.push(`date >= '${roundTripDate(filter.sinceDate)}'`);
  if (filter.untilDate) conditions.push(`date < '${roundTripDate(dayAfter(filter.untilDate))}'`);
  if (filter.owners?.length) conditions.push(ownersCondition(filter.owners));
  if (filter.branch) conditions.push(equalsCondition('branch', filter.branch));
  return conditions.length > 0 ? `where ${conditions.join(' and ')}` : '';
}

/** The `YYYY-MM-DD` day after `day`: an until date's bound, so its whole day is in. */
export function dayAfter(day: string): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * Objects by any of a few users: `owner = 'ana'`, or `(owner = 'me' or owner = 'ana')`. Names, never ids, picked by
 * hand (a handful), so the query stays one bounded scan; `cm` has no `in (...)`.
 */
function ownersCondition(owners: readonly string[]): string {
  const each = owners.map((owner) => equalsCondition('owner', owner));
  return each.length === 1 ? each[0]! : `(${each.join(' or ')})`;
}

/**
 * `field` is `value`. A value holding a quote, which `cm find` can't read, is matched with a wildcard in each quote's
 * place instead (`withoutQuotes`): more objects than asked for, so a caller that needs the exact ones filters the
 * results. Branch, label, attribute and repository names can't hold a quote (`cm` refuses to create one); people's
 * names and emails can (`o'brien@corp.com`).
 */
export function equalsCondition(field: string, value: string): string {
  return /['"]/.test(value) ? `${field} like '${withoutQuotes(value)}'` : `${field} = '${value}'`;
}

/**
 * The `cm find changeset` query of a branch's first changeset, whose parent is where the branch starts: the changeset
 * it was created from, which no merge from its parent moves (`ChangesetsApi.branchStart`, `xlinkBeforePoint`). One
 * record, whatever the branch's size. `ignorehidden` brings a hidden branch's changesets in: without it `cm` leaves
 * them out, and a hidden branch would seem to have none.
 */
export function branchStartQuery(branch: string): string {
  return `where ignorehidden = 'true' and ${equalsCondition('branch', branch)} order by changesetid asc limit 1`;
}
