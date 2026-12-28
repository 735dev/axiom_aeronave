import { Navigate, useNavigate } from 'react-router-dom';
import { PasswordForm } from '../components/PasswordForm';
import { Logo } from '@/shared/components/brand/Logo';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useAuth } from '@/shared/hooks/useAuth';
import { useT } from '@/shared/hooks/useT';

/** Primer ingreso con una clave temporal: el servidor no abre nada más hasta cambiarla. */
export function NewPasswordPage() {
  const t = useT();
  const navigate = useNavigate();
  const { isAuthenticated, user, signOut } = useAuth();

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!user?.must_change_password) return <Navigate to="/tickets" replace />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <Card className="w-full max-w-sm shadow-soft">
        <CardHeader className="items-center gap-1 border-b border-border p-6 text-center">
          <Logo className="mx-auto mb-3" />
          <CardTitle className="text-balance text-lg font-extrabold">
            {t('auth.password.pendingTitle')}
          </CardTitle>
          <p className="text-sm text-muted-foreground">{t('auth.password.pendingHint')}</p>
        </CardHeader>
        <CardContent className="space-y-2 p-6">
          <PasswordForm onChanged={() => navigate('/tickets', { replace: true })} />
          <Button type="button" variant="ghost" className="w-full" onClick={() => void signOut()}>
            {t('auth.password.leave')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
