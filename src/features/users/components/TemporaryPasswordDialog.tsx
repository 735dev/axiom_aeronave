import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { issueTemporaryPassword } from '../api/usersApi';
import type { AppUser } from '../types/user.types';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  user: AppUser | null;
  onClose: () => void;
}

/** Emite una clave de un solo uso. Se muestra una vez: el servidor no la guarda en claro. */
export function TemporaryPasswordDialog({ user, onClose }: Props) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setPassword(''), [user]);

  const issue = async () => {
    if (!user) return;
    setBusy(true);
    const res = await issueTemporaryPassword(user.id);
    setBusy(false);
    if (res.ok) setPassword(res.data.temporary_password);
    else notify.fromApiError(res);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      notify.toast.success(t('users.temporary.copied'));
    } catch {
      notify.toast.error(t('users.temporary.copyFailed'));
    }
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('users.temporary.title')}</DialogTitle>
          <DialogDescription>
            {user?.full_name} · {user?.email}
          </DialogDescription>
        </DialogHeader>
        {password ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted p-3">
              <code data-testid="temporary-password" className="flex-1 select-all break-all">
                {password}
              </code>
              <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
                <Copy className="h-4 w-4" />
                {t('users.temporary.copy')}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{t('users.temporary.once')}</p>
            <Button type="button" className="w-full" onClick={onClose}>
              {t('users.temporary.close')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">{t('users.temporary.warning')}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button type="button" disabled={busy} onClick={() => void issue()}>
                {t('users.temporary.issue')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
