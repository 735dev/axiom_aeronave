import { describe, expect, it } from 'vitest';
import {
  orderServiceRegimes,
  parseServiceRegimes,
  serializeServiceRegimes,
  serviceRegimeLabel,
} from './serviceRegimes';

describe('regímenes de un tipo de servicio', () => {
  it('lee los códigos guardados y descarta un dato que no es esa lista', () => {
    expect(parseServiceRegimes('{"regimes":["rav_91","rav_135"]}')).toEqual(['rav_91', 'rav_135']);
    expect(parseServiceRegimes('')).toEqual([]);
    expect(parseServiceRegimes('rav_91')).toEqual([]);
    expect(parseServiceRegimes('{"amount":10}')).toEqual([]);
  });

  it('ordena la marca según el catálogo antes de guardarla', () => {
    expect(orderServiceRegimes(['rav_135', 'rav_91', 'rav_135'], ['rav_91', 'rav_135'])).toEqual([
      'rav_91',
      'rav_135',
    ]);
    expect(serializeServiceRegimes(['rav_91', 'rav_135'])).toBe('{"regimes":["rav_91","rav_135"]}');
  });

  it('muestra el nombre del régimen en la lista', () => {
    const options = [
      { value: 'rav_91', label: 'Aviación privada (RAV 91)' },
      { value: 'rav_135', label: 'Taxi aéreo (RAV 135)' },
    ];
    expect(serviceRegimeLabel('{"regimes":["rav_91","rav_135"]}', options)).toBe(
      'Aviación privada (RAV 91), Taxi aéreo (RAV 135)',
    );
  });
});
