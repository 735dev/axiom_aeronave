import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useForm } from 'react-hook-form';
import { changePassword } from '../api/authApi';
import { passwordSchema, type PasswordInput } from '../schemas/passwordSchema';
import { FormInput } from '@/shared/components/form/FormInput';
import { Button } from '@/shared/components/ui/button';
import { useAuth } from '@/shared/hooks/useAuth';
import { useT } from '@/shared/hooks/useT';
import { applyServerErrors } from '@/shared/utils/applyServerErrors';
import { notify } from '@/shared/utils/notify';

const EMPTY: PasswordInput = { current_password: '', new_password: '', repeat_password: '' };

/** Cambia la clave propia. El servidor cierra las demás sesiones y entrega una nueva a esta. */
export function PasswordForm({ onChanged }: { onChanged?: () => void }) {
  const t = useT();
  const { user, permissions, signIn } = useAuth();
  const methods = useForm<PasswordInput>({
    resolver: zodResolver(passwordSchema),
    defaultValues: EMPTY,
  });

  const onSubmit = async ({ current_password, new_password }: PasswordInput) => {
    const res = await changePassword({ current_password, new_password });
    if (!res.ok) {
      applyServerErrors(methods.setError, res);
      notify.fromApiError(res);
      return;
    }
    if (user) {
      signIn({
        token: res.data.token,
        refreshToken: res.data.refresh_token,
        user: { ...user, must_change_password: false },
        permissions,
      });
    }
    methods.reset(EMPTY);
    notify.toast.success(t('auth.password.done'));
    onChanged?.();
  };

  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onSubmit)} className="space-y-4">
        <FormInput<PasswordInput>
          name="current_password"
          type="password"
          label="auth.password.current"
          autoComplete="current-password"
        />
        <FormInput<PasswordInput>
          name="new_password"
          type="password"
          label="auth.password.new"
          autoComplete="new-password"
        />
        <FormInput<PasswordInput>
          name="repeat_password"
          type="password"
          label="auth.password.repeat"
          autoComplete="new-password"
        />
        <Button type="submit" className="w-full" disabled={methods.formState.isSubmitting}>
          {t('auth.password.submit')}
        </Button>
      </form>
    </FormProvider>
  );
}
