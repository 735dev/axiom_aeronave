import { expect, it } from 'vitest';
import { passwordSchema } from './passwordSchema';

const input = (new_password: string, repeat_password = new_password) =>
  passwordSchema.safeParse({ current_password: 'temporal', new_password, repeat_password });

it('exige el largo mínimo del servidor y que las dos coincidan', () => {
  expect(input('x'.repeat(10)).success).toBe(true);
  expect(input('x'.repeat(9)).success).toBe(false);
  const mismatch = input('x'.repeat(10), 'y'.repeat(10));
  expect(mismatch.error?.issues[0]?.path).toEqual(['repeat_password']);
});
