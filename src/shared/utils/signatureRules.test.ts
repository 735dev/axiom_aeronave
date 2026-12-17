import { describe, expect, it } from 'vitest';
import { drawnSignatureProblem, hasInk } from './signatureRules';

function paper(pixels: number): Uint8ClampedArray {
  return new Uint8ClampedArray(pixels * 4).fill(255);
}

describe('drawn signature', () => {
  it('treats a white pad as blank', () => {
    expect(hasInk(paper(40))).toBe(false);
  });

  it('sees one dark pixel as ink', () => {
    const pixels = paper(40);
    pixels[8] = 20;
    pixels[9] = 20;
    pixels[10] = 20;
    expect(hasInk(pixels)).toBe(true);
  });

  it('ignores a near-white guide', () => {
    const pixels = paper(8);
    pixels[0] = 250;
    pixels[1] = 250;
    pixels[2] = 250;
    expect(hasInk(pixels)).toBe(false);
  });

  it('rejects a drawing that is not a png data url', () => {
    expect(drawnSignatureProblem('not-an-image')).toBe('type');
  });

  it('accepts a tiny png data url', () => {
    expect(drawnSignatureProblem('data:image/png;base64,iVBORw0KGgo=')).toBeNull();
  });
});
