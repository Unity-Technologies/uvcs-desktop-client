import { describe, expect, it } from 'vitest';
import type { PermissionName } from '@shared/domain/permissions';
import { filteredNow } from '../../testing/filteredNow';
import { permissionTexts } from './permissionCatalog';

describe('"Filter permissions"', () => {
  const permissions: PermissionName[] = ['read', 'ci', 'mklabel', 'rmlabel'];
  const found = (query: string) => filteredNow(permissions, permissionTexts, { query });

  it('finds a permission by its plain words, in any case', () => {
    expect(found('check IN')).toEqual(['ci']);
    expect(found('labels')).toEqual(['mklabel', 'rmlabel']);
  });

  it("finds a permission by its name as cm knows it", () => {
    expect(found('rmlabel')).toEqual(['rmlabel']);
  });

  it('keeps every permission while nothing is typed', () => {
    expect(found(' ')).toBe(permissions);
  });
});
