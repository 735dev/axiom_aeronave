import { describe, expect, it } from 'vitest';
import { FieldDef } from '../types/ticket.types';
import { withoutPersonNotices } from './personNotices';

const flags: FieldDef = {
  id: 'flags',
  key: 'person_flags',
  label: 'Avisos de las personas',
  type: 'checkbox_group',
  required: false,
  width: 'full',
  sort_order: 13,
  options: [
    { value: 'disability', label: 'Discapacidad' },
    { value: 'wheelchair', label: 'Silla de ruedas' },
    { value: 'minor_permit', label: 'Permiso de menor' },
  ],
};

const counts: FieldDef[] = [
  {
    id: 'disability',
    key: 'passengers_disability',
    label: 'Con discapacidad',
    type: 'integer',
    required: false,
    width: 'half',
    sort_order: 13,
  },
  {
    id: 'wheelchair',
    key: 'passengers_wheelchair',
    label: 'En silla de ruedas',
    type: 'integer',
    required: false,
    width: 'half',
    sort_order: 13,
  },
];

const adults: FieldDef = {
  id: 'adults',
  key: 'passengers_adults',
  label: 'Adultos',
  type: 'integer',
  required: false,
  width: 'half',
  sort_order: 10,
};

describe('avisos de las personas', () => {
  it('los quita porque cada persona ya trae discapacidad y menor', () => {
    const fields = withoutPersonNotices([adults, flags, ...counts]);
    expect(fields.map((field) => field.key)).toEqual(['passengers_adults']);
  });
});
