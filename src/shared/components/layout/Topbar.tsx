import { SyncStatus } from '@/features/offline/components/SyncStatus';
import { NotificationsBell } from './NotificationsBell';
import { UserMenu } from './UserMenu';
import { Logo } from '@/shared/components/brand/Logo';

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-4">
      {/* En móvil no hay barra lateral: la marca vive aquí y no puede empujar el resto fuera. */}
      <Logo className="min-w-0 md:hidden" />
      <div className="ml-auto flex items-center gap-1">
        <SyncStatus />
        <NotificationsBell />
        <UserMenu />
      </div>
    </header>
  );
}
