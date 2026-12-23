import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Database, Lock, Plus, RefreshCw } from 'lucide-react';
import { useCatalogDefinitions, useCatalogItems } from '../hooks/useCatalog';
import { CatalogItemForm } from '../components/CatalogItemForm';
import { AircraftConditionForm } from '../components/AircraftConditionForm';
import { sheetStatus } from '../utils/aircraftSheet';
import { DailyRateForm } from '../components/DailyRateForm';
import { formatQuote, parseDailyRate } from '../utils/dailyRate';
import { serviceRegimeLabel } from '../utils/serviceRegimes';
import { deleteCatalogItem, getCatalogItems, importCatalogItems, syncDailyRate, updateCatalogItem } from '../api/catalogsApi';
import { deleteServicesOfFbo } from '../utils/fboServices';
import { CatalogItem, CatalogKey } from '../types/catalog.types';
import { Badge } from '@/shared/components/ui/badge';
import { Card } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { PaginatedComplete } from '@/shared/components/pagination/PaginatedComplete';
import { ListToolbar, FilterDef } from '@/shared/components/list/ListToolbar';
import { ExportButton } from '@/shared/components/list/ExportButton';
import { ImportDialog } from '@/shared/components/list/ImportDialog';
import { CsvColumn } from '@/shared/utils/csv';
import { fetchAllPages } from '@/shared/utils/fetchAllPages';
import { Can } from '@/shared/components/auth/Can';
import { useCan } from '@/shared/hooks/useCan';
import { Column, DataTable } from '@/shared/components/list/DataTable';
import { TableActions } from '@/shared/components/list/TableActions';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { cn } from '@/shared/utils/cn';

function todayCode(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const IMPORT_COLUMNS = ['code', 'name', 'extra'];
const IMPORT_REQUIRED = ['code', 'name'];
const FOLDED_INTO: Partial<Record<CatalogKey, CatalogKey>> = {
  aircraft_sheets: 'aircrafts',
  fbo_services: 'fbos',
};

function fixedPriceLabel(extra: string | undefined): string {
  if (!extra?.trim().startsWith('{')) return '';
  try {
    const data = JSON.parse(extra) as { amount?: number; currency?: string };
    if (!data.amount || !data.currency) return '';
    return `${data.amount} ${data.currency}`;
  } catch {
    return '';
  }
}

function reachLabel(extra: string | undefined, t: (key: string) => string) {
  if (extra === 'domestic') return t('catalogs.domestic');
  if (extra === 'international') return t('catalogs.international');
  return extra || '—';
}

export function CatalogListPanel() {
  const t = useT();
  const { definitions, reload: reloadDefinitions } = useCatalogDefinitions();
  const [params, setParams] = useSearchParams();
  const requested = (params.get('tipo') as CatalogKey) ?? 'expense_concepts';
  const active = (FOLDED_INTO[requested] ?? requested) as CatalogKey;
  const [links, setLinks] = useState<{ models: CatalogItem[]; brands: CatalogItem[]; sheets: CatalogItem[]; statuses: CatalogItem[] }>({
    models: [],
    brands: [],
    sheets: [],
    statuses: [],
  });
  const [fleetRevision, setFleetRevision] = useState(0);
  const [regimes, setRegimes] = useState<CatalogItem[]>([]);
  useEffect(() => {
    if (active !== 'service_types') return;
    let alive = true;
    void getCatalogItems({ catalog: 'flight_regimes', limit: 100 }).then((res) => {
      if (!alive) return;
      setRegimes(res.ok ? res.data.data : []);
    });
    return () => {
      alive = false;
    };
  }, [active]);
  useEffect(() => {
    if (active !== 'aircrafts' && active !== 'aircraft_models') return;
    let alive = true;
    void Promise.all([
      getCatalogItems({ catalog: 'aircraft_models', limit: 100 }),
      getCatalogItems({ catalog: 'aircraft_brands', limit: 100 }),
      getCatalogItems({ catalog: 'aircraft_sheets', limit: 100 }),
      getCatalogItems({ catalog: 'aircraft_statuses', limit: 100 }),
    ]).then(([modelsRes, brandsRes, sheetsRes, statusesRes]) => {
      if (!alive) return;
      setLinks({
        models: modelsRes.ok ? modelsRes.data.data : [],
        brands: brandsRes.ok ? brandsRes.data.data : [],
        sheets: sheetsRes.ok ? sheetsRes.data.data : [],
        statuses: statusesRes.ok ? statusesRes.data.data : [],
      });
    });
    return () => {
      alive = false;
    };
  }, [active, fleetRevision]);
  useEffect(() => {
    const folded = FOLDED_INTO[requested];
    if (folded) setParams({ tipo: folded }, { replace: true });
  }, [requested, setParams]);
  const items = useCatalogItems(active);
  const { can } = useCan();
  const canManageCatalog = can(PERMISSIONS.catalogsManage) || (active === 'airports' && can(PERMISSIONS.airportsManage));
  const canManageAvailability = active === 'aircrafts' && can(PERMISSIONS.aircraftManage);
  const availabilityOnly = canManageAvailability && !can(PERMISSIONS.catalogsManage);
  const [conditionItem, setConditionItem] = useState<CatalogItem | null>(null);
  const [form, setForm] = useState<{ item: CatalogItem | null } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const isDailyRate = active === 'daily_rates';
  useEffect(() => {
    if (isDailyRate && !can(PERMISSIONS.catalogsManage)) {
      setParams({ tipo: 'expense_concepts' }, { replace: true });
    }
  }, [isDailyRate, can, setParams]);

  const refresh = () => {
    void items.reload();
    void reloadDefinitions();
    setFleetRevision((value) => value + 1);
  };

  const onSyncRates = async () => {
    setSyncing(true);
    const res = await syncDailyRate();
    setSyncing(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.toast.success(t(res.data.created ? 'catalogs.rateFetched' : 'catalogs.rateUpdated'));
    refresh();
  };

  const onToggle = async (item: CatalogItem) => {
    const res = await updateCatalogItem(item.id, { is_active: !item.is_active });
    if (res.ok) {
      refresh();
      return;
    }
    notify.fromApiError(res);
  };

  const onDelete = (item: CatalogItem) => {
    notify.confirm('catalogs.confirmDelete', async () => {
      const res = await deleteCatalogItem(item.id);
      if (res.ok) {
        if (active === 'fbos' && !(await deleteServicesOfFbo(item.code))) {
          notify.toast.error(t('catalogs.servicesLoadError'));
        }
        notify.toast.success(t('catalogs.deletedOk'));
        refresh();
        return;
      }
      notify.fromApiError(res);
    });
  };

  const current = definitions.find((d) => d.key === active);
  const heading =
    active === 'aircraft_statuses' && current?.name
      ? current.name.replace(/\bEstados\b/g, 'Condición').replace(/\bEstado\b/g, 'Condición')
      : current?.name;
  const statusHeader = active === 'aircrafts' ? 'catalogs.registrationStatus' : active === 'aircraft_statuses' ? 'catalogs.condition' : 'list.col.status';
  const extraHeader =
    active === 'airports'
      ? 'catalogs.reach'
      : active === 'service_types'
        ? 'catalogs.fields.regime'
      : active === 'aircrafts' || active === 'aircraft_models'
        ? 'catalogs.fields.brand'
        : 'list.col.extra';
  const regimeOptions = regimes.map((row) => ({ value: row.code, label: row.name }));
  const regimeText = (extra: string | undefined) => serviceRegimeLabel(extra, regimeOptions);
  const codeHeader = active === 'aircrafts' ? 'catalogs.fields.tail' : active === 'airports' ? 'catalogs.fields.icao' : 'list.col.code';
  const nameHeader = isDailyRate
    ? 'catalogs.rateDate'
    : active === 'aircrafts' || active === 'aircraft_models'
      ? 'catalogs.fields.model'
      : active === 'aircraft_brands'
        ? 'catalogs.fields.brand'
        : 'list.col.name';
  const brandOf = (code: string | undefined) =>
    links.brands.find((row) => row.code === code)?.name || code || '—';
  const quoteText = (item: CatalogItem, side: 'usd' | 'eur') => {
    const quotes = parseDailyRate(item.extra);
    return quotes ? formatQuote(quotes[side]) : '—';
  };
  const brandName = (item: CatalogItem) => {
    const model = links.models.find((row) => row.code === item.extra);
    return links.brands.find((row) => row.code === model?.extra)?.name || '—';
  };
  const modelName = (item: CatalogItem) =>
    links.models.find((row) => row.code === item.extra)?.name || item.name;

  const filterDefs: FilterDef[] = [
    {
      key: 'is_active',
      label: t(statusHeader),
      type: 'select',
      options: [
        { value: 'true', label: t('list.filter.active') },
        { value: 'false', label: t('list.filter.inactive') },
      ],
    },
  ];

  const exportColumns: CsvColumn<CatalogItem>[] = isDailyRate
    ? [
        { header: t('catalogs.rateDate'), value: (i) => i.name },
        { header: t('catalogs.rateUsd'), value: (i) => quoteText(i, 'usd') },
        { header: t('catalogs.rateEur'), value: (i) => quoteText(i, 'eur') },
        {
          header: t(statusHeader),
          value: (i) => (i.is_active ? t('list.filter.active') : t('list.filter.inactive')),
        },
      ]
    : [
    { header: t(nameHeader), value: (i) => (active === 'aircrafts' ? modelName(i) : i.name) },
    { header: t(codeHeader), value: (i) => i.code },
    ...(active === 'aircraft_brands'
      ? []
      : [
          {
            header: t(extraHeader),
            value: (i: CatalogItem) =>
              active === 'aircrafts'
                ? brandName(i)
                : active === 'aircraft_models'
                  ? brandOf(i.extra)
                  : active === 'airports'
                    ? reachLabel(i.extra, t)
                    : active === 'service_types'
                      ? regimeText(i.extra)
                    : active === 'expense_concepts'
                      ? fixedPriceLabel(i.extra) || i.extra
                      : i.extra,
          },
        ]),
    ...(active === 'airports' ? [{ header: t('catalogs.runwayLength'), value: (i: CatalogItem) => i.runway_length_m ?? '' }] : []),
    {
      header: t(statusHeader),
      value: (i) => (i.is_active ? t('list.filter.active') : t('list.filter.inactive')),
    },
    { header: t('list.col.system'), value: (i) => (i.is_system ? t('common.yes') : t('common.no')) },
    ];

  const columns: Column<CatalogItem>[] = [
    {
      key: 'name',
      header: nameHeader,
      primary: true,
      cell: (item) => (
        <span className={cn(!item.is_active && 'text-muted-foreground line-through')}>
          {active === 'aircrafts' ? modelName(item) : item.name}
        </span>
      ),
    },
    ...(isDailyRate
      ? ([
          { key: 'usd', header: 'catalogs.rateUsd', cell: (item: CatalogItem) => quoteText(item, 'usd') },
          { key: 'eur', header: 'catalogs.rateEur', cell: (item: CatalogItem) => quoteText(item, 'eur') },
        ] satisfies Column<CatalogItem>[])
      : [
          { key: 'code', header: codeHeader, cell: (item: CatalogItem) => <code className="text-xs">{item.code}</code> },
          ...(active === 'aircraft_brands'
            ? []
            : [
                {
                  key: 'extra',
                  header: extraHeader,
                  cell: (item: CatalogItem) => (
                    <span className="text-muted-foreground">
                      {active === 'aircrafts'
                        ? brandName(item)
                        : active === 'aircraft_models'
                          ? brandOf(item.extra)
                          : active === 'airports'
                            ? reachLabel(item.extra, t)
                            : active === 'service_types'
                              ? regimeText(item.extra)
                            : active === 'expense_concepts'
                              ? fixedPriceLabel(item.extra) || item.extra || '—'
                              : item.extra || '—'}
                    </span>
                  ),
                },
              ]),
        ]),
    ...(active === 'airports' ? [{
      key: 'runway_length_m',
      header: 'catalogs.runwayLength',
      cell: (item: CatalogItem) => item.runway_length_m == null ? '—' : `${item.runway_length_m} m`,
    }] : []),
    ...(active === 'aircrafts' ? [{
      key: 'airworthiness',
      header: 'catalogs.fields.aircraftStatus',
      cell: (item: CatalogItem) => {
        const condition = sheetStatus(links.sheets.find((row) => row.code === item.code)?.extra);
        const label = links.statuses.find((row) => row.code === condition)?.name || condition;
        if (!label) return <span className="text-muted-foreground">—</span>;
        return <Badge variant={['grounded', 'maintenance'].includes(condition) ? 'danger' : condition === 'operational' ? 'success' : 'default'}>{label}</Badge>;
      },
    }] : []),
    {
      key: 'status',
      header: statusHeader,
      cell: (item) => (
        <span className="flex flex-wrap items-center gap-2 md:justify-start">
          <Badge variant={active === 'aircrafts' ? (item.is_active ? 'default' : 'danger') : (item.is_active ? 'success' : 'default')}>
            {active === 'aircrafts'
              ? t(item.is_active ? 'catalogs.registrationActive' : 'catalogs.registrationInactive')
              : t(item.is_active ? 'list.filter.active' : 'list.filter.inactive')}
          </Badge>
          {item.is_system && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="h-3 w-3" />
              {t('catalogs.system')}
            </span>
          )}
        </span>
      ),
    },
  ];

  const renderActions = (item: CatalogItem) => (
    <TableActions
      onEdit={availabilityOnly ? undefined : () => setForm({ item })}
      onDelete={item.is_system || !can(PERMISSIONS.catalogsManage) ? undefined : () => onDelete(item)}
    >
      {availabilityOnly && <Button size="sm" variant="outline" type="button" onClick={() => setConditionItem(item)}>{t('catalogs.condition')}</Button>}
      {(can(PERMISSIONS.catalogsManage) || canManageAvailability) && !item.is_system && <Button size="sm" variant="ghost" type="button" onClick={() => void onToggle(item)}>
        {item.is_active ? t('catalogs.disable') : t('catalogs.enable')}
      </Button>}
    </TableActions>
  );

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            <Database className="h-4 w-4 text-muted-foreground" />
            {heading}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">{current?.description}</p>
        </div>
        {canManageCatalog && (
          <div className="flex flex-wrap gap-2">
            {isDailyRate && (
              <Button size="sm" variant="outline" onClick={() => void onSyncRates()} disabled={syncing}>
                <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />
                {t(
                  syncing
                    ? 'catalogs.rateFetching'
                    : items.items.some((row) => row.code === todayCode())
                      ? 'catalogs.updateRates'
                      : 'catalogs.fetchRates',
                )}
              </Button>
            )}
            <Button size="sm" onClick={() => setForm({ item: null })}>
              <Plus className="h-4 w-4" />
              {t(isDailyRate ? 'catalogs.newRate' : 'catalogs.new')}
            </Button>
          </div>
        )}
      </div>

      <div className="border-b border-border p-4">
        <ListToolbar
          search={items.search}
          onSearch={items.setSearch}
          filters={filterDefs}
          values={items.filters}
          onFilter={items.setFilter}
          onClear={items.clear}
          actions={
            <>
              <ExportButton
                filename={`catalogo-${active}`}
                title={current?.name ?? t('nav.catalogs')}
                columns={exportColumns}
                figures={[
                  { label: t('list.exportPick.records'), value: items.total },
                ]}
                disabled={items.total === 0}
                load={() => fetchAllPages(getCatalogItems, items.query)}
              />
              <Can permission={PERMISSIONS.catalogsManage}>
                {!isDailyRate && <ImportDialog
                  title={`${t('catalogs.import')}: ${current?.name ?? active}`}
                  columns={IMPORT_COLUMNS}
                  required={IMPORT_REQUIRED}
                  templateName={`plantilla-${active}`}
                  run={(rows, dryRun) => importCatalogItems(active, rows, dryRun)}
                  onDone={refresh}
                />}
              </Can>
            </>
          }
        />
      </div>

      <div className="p-4">
        <DataTable
          columns={columns}
          rows={items.items}
          rowKey={(item) => item.id}
          isLoading={items.isLoading}
          emptyMessage={
            items.search || Object.values(items.filters).some(Boolean) ? 'list.noResults' : 'common.empty'
          }
          actions={canManageCatalog || canManageAvailability ? renderActions : undefined}
        />
      </div>

      <div className="border-t border-border p-4">
        <PaginatedComplete
          page={items.page}
          limit={items.limit}
          total={items.total}
          links={items.links}
          onPageChange={items.setPage}
          onLimitChange={items.setLimit}
        />
      </div>

      <p className="border-t border-border p-4 text-xs text-muted-foreground">
        <Badge variant="info">{t('catalogs.system')}</Badge> {t('catalogs.systemHint')}
      </p>

      <Dialog open={conditionItem !== null} onOpenChange={(open) => !open && setConditionItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('catalogs.condition')} · {conditionItem?.code}</DialogTitle></DialogHeader>
          {conditionItem && <AircraftConditionForm
            sheet={links.sheets.find((row) => row.code === conditionItem.code)}
            statuses={links.statuses}
            onSuccess={() => { refresh(); setConditionItem(null); }}
            onClose={() => setConditionItem(null)}
          />}
        </DialogContent>
      </Dialog>
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.item ? t('common.edit') : heading}</DialogTitle>
          </DialogHeader>
          <div className="pt-4">
            {form &&
              (isDailyRate ? (
                <DailyRateForm
                  key={form.item?.id ?? 'new'}
                  item={form.item}
                  onSuccess={refresh}
                  onClose={() => setForm(null)}
                />
              ) : (
                <CatalogItemForm
                  key={form.item?.id ?? 'new'}
                  catalog={active}
                  item={form.item}
                  onSuccess={refresh}
                  onClose={() => setForm(null)}
                />
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
