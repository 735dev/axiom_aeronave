import { Navigate, useSearchParams } from 'react-router-dom';
import { CatalogListPanel } from '@/features/catalogs/pages/CatalogsPage';
import { TicketTypesPanel } from '@/features/tickets/pages/TicketTypesPage';
import { StatusesPanel } from '@/features/tickets/pages/StatusesPage';
import { CatalogTabs } from '@/shared/components/layout/CatalogTabs';
import { useT } from '@/shared/hooks/useT';
import { useAuth } from '@/shared/hooks/useAuth';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { airportsOnlyCatalogs } from '@/features/catalogs/utils/catalogAccess';

/**
 * Una sola ruta para toda la administración de listas. El contenido cambia con
 * el parámetro `tipo` sin desmontar la pantalla: no hay recarga ni parpadeo al
 * saltar entre catálogos, tipos de ticket y estados.
 */
export function CatalogsRoute() {
  const t = useT();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { can } = useCan();
  const tipo = params.get('tipo');
  const airportsOnly = airportsOnlyCatalogs(user?.role_code, can(PERMISSIONS.catalogsManage));
  const aircraftOnly = can(PERMISSIONS.aircraftManage) && !can(PERMISSIONS.catalogsManage);
  const defaultCatalog = aircraftOnly ? 'aircrafts' : airportsOnly ? 'airports' : 'expense_concepts';
  const internalCatalog = tipo === 'ticket_types' || tipo === 'statuses';
  if (!tipo || (aircraftOnly && tipo !== 'aircrafts') || (airportsOnly && !aircraftOnly && tipo !== 'airports') ||
      (internalCatalog && !can(PERMISSIONS.ticketTypesManage)) ||
      (tipo === 'daily_rates' && !can(PERMISSIONS.catalogsManage))) {
    return <Navigate to={`/catalogos?tipo=${defaultCatalog}`} replace />;
  }

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold">{t('catalogs.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('catalogs.subtitle')}</p>
      </header>

      <CatalogTabs />

      {tipo === 'ticket_types' ? (
        <TicketTypesPanel />
      ) : tipo === 'statuses' ? (
        <StatusesPanel />
      ) : (
        <CatalogListPanel />
      )}
    </section>
  );
}
