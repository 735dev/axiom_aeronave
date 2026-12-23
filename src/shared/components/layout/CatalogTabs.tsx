import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiAxios } from '@/shared/api/api';
import { isSuccessfully } from '@/shared/api/handlers';
import { useT } from '@/shared/hooks/useT';
import { useCan } from '@/shared/hooks/useCan';
import { useAuth } from '@/shared/hooks/useAuth';
import { airportsOnlyCatalogs } from '@/features/catalogs/utils/catalogAccess';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { cn } from '@/shared/utils/cn';

interface CatalogChip {
  key: string;
  name: string;
  count?: number;
}

/**
 * Barra única de catálogos. Las listas simples viven en /catalogos con el
 * parámetro `tipo`; tipos de ticket y estados tienen pantalla propia porque
 * su edición es distinta, pero se navegan desde el mismo lugar.
 */
export function CatalogTabs() {
  const t = useT();
  const { can } = useCan();
  const { user } = useAuth();
  const airportsOnly = airportsOnlyCatalogs(user?.role_code, can(PERMISSIONS.catalogsManage));
  const aircraftOnly = can(PERMISSIONS.aircraftManage) && !can(PERMISSIONS.catalogsManage);
  const [params] = useSearchParams();
  const [chips, setChips] = useState<CatalogChip[]>([]);
  const active = params.get('tipo');

  useEffect(() => {
    void apiAxios
      .get({ url: '/catalogs/' })
      .then((res) => {
        if (!isSuccessfully(res.status)) return;
        setChips(
          (res.data as Array<{ key: string; name: string; items_count: number }>).map((c) => ({
            key: c.key,
            name: c.name,
            count: c.items_count,
          })),
        );
      })
      .catch(() => undefined);
  }, []);

  const chipClass = (isActive: boolean) =>
    cn(
      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors duration-200 ease-apple',
      isActive
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground',
    );

  const countClass = (isActive: boolean) =>
    cn(
      'min-w-5 rounded-full px-1.5 text-center text-[11px] tabular-nums leading-4',
      isActive ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground',
    );

  const FOLDED = new Set(['aircraft_sheets', 'fbo_services']);

  const chip = (key: string, name: string, count?: number) => {
    const isActive = active === key;
    return (
      <Link key={key} to={`/catalogos?tipo=${key}`} className={chipClass(isActive)} aria-current={isActive ? 'page' : undefined}>
        {name}
        {count !== undefined && <span className={countClass(isActive)}>{count}</span>}
      </Link>
    );
  };

  return (
    <nav aria-label={t('catalogs.title')} className="flex flex-wrap gap-2">
      {chips
        .filter((item) => !FOLDED.has(item.key) && (aircraftOnly ? item.key === 'aircrafts' : !airportsOnly || item.key === 'airports'))
        .filter((item) => item.key !== 'daily_rates' || can(PERMISSIONS.catalogsManage))
        .map((item) => chip(item.key, item.name, item.count))}
      {!airportsOnly && !aircraftOnly && can(PERMISSIONS.ticketTypesManage) && (
        <>
          {chip('ticket_types', t('nav.ticketTypes'))}
          {chip('statuses', t('nav.statuses'))}
        </>
      )}
    </nav>
  );
}
