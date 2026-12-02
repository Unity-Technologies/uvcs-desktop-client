import { join } from 'node:path';
import type { IgnoreRules } from '../ignoreRules';
import type { NativeIgnore } from './NativeWatcher';

/**
 * What the native watch leaves out for `ignore.conf`'s rules (`IgnoreRules`), under `root` (absolute): a rooted path
 * is a folder, a name an expression matching an item of that name anywhere, and everything under it. Matches exactly
 * as `isIgnored` does, letter case included, so leaving an item out natively never hides what `classifyChange` would
 * report.
 */
export function nativeIgnoreOf(rules: IgnoreRules, root: string): NativeIgnore {
  return {
    paths: rules.rootedPaths.map((rooted) => join(root, ...rooted.split('/'))),
    globs: [...rules.names].map(anywhereNamed),
  };
}

/** An item named `name` at any depth, or anything inside it; either separator, as Windows reports `\` and macOS `/`. */
function anywhereNamed(name: string): string {
  return `^(?:.*[\\\\/])?${escapeRegExp(name)}(?:[\\\\/].*)?$`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
