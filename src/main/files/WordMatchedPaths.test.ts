import { describe, expect, it } from 'vitest';
import { WordMatchedPaths } from './WordMatchedPaths';

const file = (path: string) => ({ path, isDirectory: false });

describe('WordMatchedPaths', () => {
  it('keeps the paths whose names and folders hold every word, in the order offered, never scattered letters', () => {
    const matched = new WordMatchedPaths('network unix', 10);
    for (const path of ['network/UNIX tools.pdf', 'UNIX.Network.Programming.pdf', 'network', 'books/unx.network.pdf', 'Nuths/readme.md']) matched.offer(file(path));

    expect(matched.take().map((item) => item.path)).toEqual(['network/UNIX tools.pdf', 'UNIX.Network.Programming.pdf']);
  });

  it('keeps only the first `limit` however many match', () => {
    const matched = new WordMatchedPaths('a', 3);
    for (let index = 0; index < 1000; index++) matched.offer(file(`folder${index}/a${index}.txt`));

    expect(matched.take().map((item) => item.path)).toEqual(['folder0/a0.txt', 'folder1/a1.txt', 'folder2/a2.txt']);
    expect(matched.done).toBe(true);
  });

  it('says whether an offer since the last take added a match', () => {
    const matched = new WordMatchedPaths('readme', 2);
    expect(matched.offer(file('README.md'))).toBe(true);
    expect(matched.changed).toBe(true);
    matched.take();
    expect(matched.offer(file('src/main.ts'))).toBe(false);
    expect(matched.changed).toBe(false);
  });

  it('keeps what it finds below an xlink, naming the xlinks above it, outermost first', () => {
    const matched = new WordMatchedPaths('shader', 10);
    for (const item of [
      { path: 'Packages/Engine', isDirectory: true, xlink: true as const },
      { path: 'Packages/Engine/Shaders', isDirectory: true, xlink: true as const },
      file('Packages/Engine/Shaders/Water.shader'),
      file('Packages/Engineering.shader'),
      file('Assets/Sky.shader'),
    ]) matched.offer(item);

    expect(matched.take()).toEqual([
      { path: 'Packages/Engine/Shaders', isDirectory: true, xlink: true, xlinksAbove: ['Packages/Engine'] },
      { ...file('Packages/Engine/Shaders/Water.shader'), xlinksAbove: ['Packages/Engine', 'Packages/Engine/Shaders'] },
      file('Packages/Engineering.shader'),
      file('Assets/Sky.shader'),
    ]);
  });

  it('names an xlink above a match though its own name holds no word, and once full still knows the xlinks', () => {
    const matched = new WordMatchedPaths('water', 1);
    for (const item of [
      { path: 'Lib', isDirectory: true, xlink: true as const },
      file('Lib/water.png'),
      { path: 'Engine', isDirectory: true, xlink: true as const },
      file('Engine/water.shader'),
    ]) matched.offer(item);

    expect(matched.take()).toEqual([{ ...file('Lib/water.png'), xlinksAbove: ['Lib'] }]);
    expect(matched.done).toBe(true);
  });

  it('matches nothing for a blank query', () => {
    const matched = new WordMatchedPaths('  ', 5);
    expect(matched.offer(file('README.md'))).toBe(false);
  });
});
