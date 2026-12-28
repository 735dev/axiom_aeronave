import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Maximize2, Minimize2, Printer } from 'lucide-react';
import { getClosingSummary } from '../api/closingApi';
import { getPassengers } from '../api/ticketsApi';
import {
  AirOperationFormat,
  GroundOperationFormat,
  TripExpensesFormat,
} from '../components/PaperFormats';
import { useTicketDetail } from '../hooks/useTickets';
import type { ClosingSummary, Passenger } from '../types/ticket.types';
import { expenseSheet, flightFormat } from '../utils/flightFormats';
import type { CatalogKey } from '@/features/catalogs/types/catalog.types';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { useTypeAccess } from '@/shared/auth/typeAccess';
import { BackLink } from '@/shared/components/navigation/BackLink';
import { Button } from '@/shared/components/ui/button';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useCan } from '@/shared/hooks/useCan';
import { useAuth } from '@/shared/hooks/useAuth';
import { useT } from '@/shared/hooks/useT';

const FORMATS = ['air', 'ground', 'expenses'] as const;
type Format = (typeof FORMATS)[number];

/** Ancho de la hoja carta en píxeles CSS. */
const SHEET_WIDTH = 816;

function useLabel(catalog: CatalogKey): (value: unknown) => string {
  const options = useCatalogOptions(catalog);
  return (value) => {
    if (typeof value !== 'string' || !value) return '';
    return options.find((option) => option.value === value)?.label ?? value;
  };
}

/** Los formatos de papel del vuelo, listos para imprimir o guardar en PDF desde el navegador. */
export function FlightFormatsPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { can } = useCan();
  const { canForType } = useTypeAccess();
  const [params, setParams] = useSearchParams();
  const { ticket, children, loadFailed } = useTicketDetail(id);
  const [summary, setSummary] = useState<ClosingSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const brand = useLabel('aircraft_brands');
  const model = useLabel('aircraft_models');
  const fbo = useLabel('fbos');
  const fuelSupplier = useLabel('fuel_suppliers');
  const fboService = useLabel('fbo_services');
  const seesPeople = can(PERMISSIONS.passengersView);
  const [people, setPeople] = useState<Passenger[] | null>(null);

  const desk = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const [enlarged, setEnlarged] = useState(false);

  // En el teléfono la hoja se reduce hasta caber entera; al imprimir conserva su tamaño.
  useEffect(() => {
    const element = desk.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setFit(Math.min(1, element.clientWidth / SHEET_WIDTH)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    setSummary(null);
    setSummaryError(null);
    setPeople(seesPeople ? null : []);
    if (id && seesPeople)
      void getPassengers(id).then((res) => {
        if (!alive) return;
        if (res.ok) setPeople(res.data);
        else setSummaryError(res.detail);
      });
    if (id)
      void getClosingSummary(id).then((res) => {
        if (!alive) return;
        if (res.ok) setSummary(res.data);
        else setSummaryError(res.detail);
      });
    return () => {
      alive = false;
    };
  }, [id, seesPeople]);

  if (ticket && ticket.id === id && ticket.type_code !== 'operation')
    return <Navigate to={`/tickets/${id}`} replace />;

  const seesExpenses = canForType('view', 'expense');
  const formats = FORMATS.filter((format) => format !== 'expenses' || seesExpenses);
  const chosen: Format = formats.find((format) => format === params.get('formato')) ?? 'air';
  const problem = loadFailed ? t('tickets.admin.loadError') : summaryError;
  const ready = ticket && ticket.id === id && summary && people && !problem;

  const paper = () => {
    if (!ready) return null;
    const { payload } = ticket;
    const signatures = summary.stamp?.signatures ?? [];
    const signed = (step: string) =>
      signatures.find((item) => item.step_code === step)?.user_name ?? '';
    const data = flightFormat(ticket, children, people);
    const names = {
      brand: brand(payload.aircraft_brand),
      model: model(payload.aircraft_model),
      fbo: fbo(payload.fbo_name) || String(payload.fbo_operator ?? ''),
      fuelSupplier: fuelSupplier(payload.fuel_supplier),
      fboService,
    };
    const captain = String(payload.captain || signed('sign_captain'));
    const copilot = String(payload.copilot ?? '');
    const shared = { ticket, data, captain, copilot };
    if (chosen === 'ground') return <GroundOperationFormat {...shared} names={names} />;
    if (chosen === 'expenses')
      return <TripExpensesFormat {...shared} sheet={expenseSheet(summary.expenses, children)} />;
    return (
      <AirOperationFormat
        ticket={ticket}
        data={data}
        names={names}
        captain={captain}
        signatures={signatures}
      />
    );
  };

  return (
    <div ref={desk} className="min-h-screen bg-muted/40 print:bg-white">
      <style>{'@page { size: letter; margin: 10mm; }'}</style>
      <div className="mx-auto flex max-w-[8.5in] flex-wrap items-center gap-2 p-4 print:hidden">
        <BackLink fallback={`/tickets/${id}`} />
        <div className="flex flex-1 flex-wrap gap-2">
          {formats.map((format) => (
            <Button
              key={format}
              size="sm"
              variant={format === chosen ? 'default' : 'outline'}
              aria-pressed={format === chosen}
              onClick={() => setParams({ formato: format }, { replace: true })}
            >
              {t(`tickets.formats.${format}`)}
            </Button>
          ))}
        </div>
        <Button size="sm" disabled={!ready} onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {t('tickets.formats.print')}
        </Button>
        {fit < 1 && (
          <Button size="sm" variant="outline" onClick={() => setEnlarged((value) => !value)}>
            {enlarged ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {t(enlarged ? 'tickets.formats.fit' : 'tickets.formats.enlarge')}
          </Button>
        )}
        {chosen === 'expenses' && user?.sees_full_ticket === false && (
          <p className="w-full text-sm text-muted-foreground">{t('tickets.formats.partial')}</p>
        )}
      </div>
      {problem ? (
        <p role="alert" className="p-6 text-center text-sm">
          {problem}
        </p>
      ) : !ready ? (
        <p className="p-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : (
        <div className="overflow-x-auto pb-6 print:overflow-visible print:p-0">
          <div
            style={{ '--sheet-zoom': enlarged ? 1 : fit } as CSSProperties}
            className="mx-auto w-[8.5in] [zoom:var(--sheet-zoom)] print:[zoom:1] bg-white p-[10mm] font-sans text-[10px] leading-snug text-black shadow print:w-full print:p-0 print:shadow-none [print-color-adjust:exact]"
          >
            {paper()}
          </div>
        </div>
      )}
    </div>
  );
}
