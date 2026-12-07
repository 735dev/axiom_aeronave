import { describe, expect, it } from 'vitest';
import { aircraftModelToStore } from './modelLink';

describe('aircraftModelToStore', () => {
  it('keeps a model picked from the list', () => {
    expect(aircraftModelToStore(false, null, 'king_air_300')).toBe('king_air_300');
  });

  it('stores the code of a model that was just created, not the empty form', () => {
    expect(aircraftModelToStore(true, 'king_air_350', '')).toBe('king_air_350');
  });

  it('does not store a blank link when the create did not return a code', () => {
    expect(aircraftModelToStore(true, '', '')).toBeNull();
    expect(aircraftModelToStore(true, null, 'king_air_200')).toBeNull();
  });
});
