import { z } from 'zod';

/** La regla completa la aplica el servidor; aquí se avisa antes de enviar. */
export const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'errors.required'),
    new_password: z.string().min(10, 'errors.minLength|10'),
    repeat_password: z.string(),
  })
  .refine((input) => input.new_password === input.repeat_password, {
    path: ['repeat_password'],
    message: 'auth.password.mismatch',
  });

export type PasswordInput = z.infer<typeof passwordSchema>;
