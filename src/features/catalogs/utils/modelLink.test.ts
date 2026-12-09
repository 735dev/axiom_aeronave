import { describe, expect, it } from 'vitest';
import { aircraftModelToStore, renamedCatalogName } from './modelLink';

describe('aircraftModelToStore', () => {
  it('keeps a model picked from the list', () => {
    expect(aircraftModelToStore(false, null, 'king_air_300')).toBe('king_air_300');
  });

  it('stores the code of a model that was just created, not the empty form', () => {
    expect(aircraftModelToStore(true, 'king_air_350', '')).toBe('king_air_350');
  });

  it('renames a catalog label only when the typed name differs', () => {
    expect(renamedCatalogName('Beechcraft', 'Beechcraft')).toBeNull();
    expect(renamedCatalogName('Beechcraft', '  ')).toBeNull();
    expect(renamedCatalogName(undefined, 'Piper')).toBeNull();
    expect(renamedCatalogName('King Air 200', 'King Air 250')).toBe('King Air 250');
  });

  it('does not store a blank link when the create did not return a code', () => {
    expect(aircraftModelToStore(true, '', '')).toBeNull();
    expect(aircraftModelToStore(true, null, 'king_air_200')).toBeNull();
  });
});
