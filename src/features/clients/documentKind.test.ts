import { describe, expect, it } from 'vitest';
import { cedulaShapeIssue, passportShapeIssue, readDocument, writeDocument } from './documentKind';

describe('document kind', () => {
  it('keeps extranjero con cédula selected before the number is typed', () => {
    const stored = writeDocument('E', '');
    expect(readDocument(stored, true)).toEqual({ kind: 'E', number: '' });
  });

  it('keeps a venezuelan cédula selected before the number is typed', () => {
    const stored = writeDocument('V', '');
    expect(readDocument(stored, false)).toEqual({ kind: 'V', number: '' });
  });

  it('stores the digits with the chosen letter', () => {
    expect(writeDocument('E', '24.3')).toBe('E243');
    expect(readDocument('E243', true)).toEqual({ kind: 'E', number: '243' });
  });

  it('accepts a venezuelan cédula of 6 to 9 digits and a passport from any country', () => {
    expect(cedulaShapeIssue('')).toBe(false);
    expect(cedulaShapeIssue('243')).toBe(true);
    expect(cedulaShapeIssue('998877')).toBe(false);
    expect(cedulaShapeIssue('V-12.345.678')).toBe(false);
    expect(passportShapeIssue('')).toBe(false);
    expect(passportShapeIssue('243')).toBe(true);
    expect(passportShapeIssue('col 445566')).toBe(false);
    expect(passportShapeIssue('AB12')).toBe(true);
  });

  it('reads an empty foreign document as passport only', () => {
    expect(readDocument('', true)).toEqual({ kind: 'P', number: '' });
    expect(writeDocument('P', '243')).toBe('');
  });
});
