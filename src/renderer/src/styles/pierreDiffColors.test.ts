/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { themeTokens } from './contrast';

const tokens = themeTokens(readFileSync(join(__dirname, 'tokens.css'), 'utf8'));

/** A Pierre theme's colors, from the package the app runs (`pierreThemeName`). */
function pierreTheme(name: 'pierre-light' | 'pierre-dark'): Record<string, string> {
  const theme = JSON.parse(readFileSync(join(__dirname, '../../../../node_modules/@pierre/theme/themes', `${name}.json`), 'utf8')) as { colors: Record<string, string> };
  return theme.colors;
}

/**
 * What draws a diff's lines outside Pierre (Find in files' results) takes the diff's own green and red, which Pierre
 * takes from its theme's git colors (`getGitVariables`): an update of Pierre's theme that moves them fails here.
 */
describe("the diff's colors outside Pierre", () => {
  it.each([
    ['light', 'pierre-light'],
    ['dark', 'pierre-dark'],
  ] as const)('are the %s theme’s Pierre theme’s git colors', (theme, pierre) => {
    const colors = pierreTheme(pierre);
    expect(tokens[theme]!['--diff-addition']?.toLowerCase()).toBe(colors['gitDecoration.addedResourceForeground']!.toLowerCase());
    expect(tokens[theme]!['--diff-deletion']?.toLowerCase()).toBe(colors['gitDecoration.deletedResourceForeground']!.toLowerCase());
  });

  it("mix them into the code's background as Pierre mixes a line's tint: 88% light, 80% dark", () => {
    const style = readFileSync(join(__dirname, '../../../../node_modules/@pierre/diffs/dist/style.js'), 'utf8');
    expect(style).toMatch(/& \[data-line\],& \[data-no-newline\]\{--mix-light:88%;--mix-dark:80%/);
    expect(tokens.light['--diff-addition-line-bg']).toContain('88%');
    expect(tokens.dark['--diff-addition-line-bg']).toContain('80%');
  });
});
