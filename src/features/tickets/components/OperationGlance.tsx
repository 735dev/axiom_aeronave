import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { CatalogKey } from '@/features/catalogs/types/catalog.types';
import { parseStops, stopPosition } from '../utils/operationRules';
import { reportAtaDisplayValue, reportAtaFields } from '../utils/reportAta';
import { acttFromMinutes, operatedMinutes } from '../utils/actt';
import { getPassengers } from '../api/ticketsApi';
import { DynamicValues } from '../schemas/dynamicSchema';
import { FieldDef, Passenger, StepDef } from '../types/ticket.types';
import { Card, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { nationalityLabel } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';

const CATALOGS: CatalogKey[] = [
  'airports',
  'aircrafts',
  'aircraft_brands',
  'aircraft_models',
  'flight_regimes',
  'operation_kinds',
  'operation_scopes',
  'service_types',
  'fbos',
  'fuel_suppliers',
  'users:pilot',
  'users:copilot',
];

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * One line of the route on the ticket. The whole operation opens in a modal,
 * so the step each role fills stays on the page.
 */
export function OperationGlance({
  code,
  href,
  payload,
  fields,
  steps = [],
  ticketId,
  showPeople,
  open,
  onOpenChange,
  title,
}: {
  code: string;
  href?: string;
  payload: DynamicValues;
  fields: FieldDef[];
  steps?: StepDef[];
  ticketId: string;
  showPeople: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  typeCode?: string | null;
  title?: string;
}) {
  const t = useT();
  const catalogs = {
    airports: useCatalogOptions('airports'),
    aircrafts: useCatalogOptions('aircrafts'),
    aircraft_brands: useCatalogOptions('aircraft_brands'),
    aircraft_models: useCatalogOptions('aircraft_models'),
    flight_regimes: useCatalogOptions('flight_regimes'),
    operation_kinds: useCatalogOptions('operation_kinds'),
    operation_scopes: useCatalogOptions('operation_scopes'),
    service_types: useCatalogOptions('service_types'),
    fbos: useCatalogOptions('fbos'),
    fuel_suppliers: useCatalogOptions('fuel_suppliers'),
    'users:pilot': useCatalogOptions('users:pilot'),
    'users:copilot': useCatalogOptions('users:copilot'),
  };
  const [people, setPeople] = useState<Passenger[] | null>(null);

  useEffect(() => {
    if (!open || !showPeople) return;
    let alive = true;
    void getPassengers(ticketId).then((res) => {
      if (alive && res.ok) setPeople(res.data);
    });
    return () => {
      alive = false;
    };
  }, [open, showPeople, ticketId]);

  const place = (codeValue: string) => {
    if (!codeValue) return '';
    const hit = catalogs.airports.find((option) => option.value === codeValue);
    return hit?.label || codeValue;
  };

  const labelOf = (field: FieldDef, raw: unknown): string => {
    if (field.type === 'file' || field.key === 'off_base_fuel_entries') return '';
    if (raw == null || raw === '') return '';
    if (field.key === 'stops' || field.key === 'leg_alternates') {
      return parseStops(raw)
        .filter((row) => row.airport)
        .map((row) => [field.key === 'stops' ? t(`tickets.route.stopPositions.${stopPosition(row)}`) : '', place(row.airport), row.date, row.time, row.departureTime ? `${t('tickets.stops.departure')} ${row.departureDate || row.date} ${row.departureTime}` : ''].filter(Boolean).join(' '))
        .join(' · ');
    }
    if (field.type === 'checkbox') return raw ? t('common.yes') : t('common.no');
    if (Array.isArray(raw)) {
      return raw
        .map((item) => field.options?.find((option) => option.value === String(item))?.label ?? String(item))
        .filter(Boolean)
        .join(', ');
    }
    if (typeof raw === 'object') return '';
    const value = String(raw);
    const option = field.options?.find((item) => item.value === value);
    if (option) return option.label;
    if (field.catalog && (CATALOGS as string[]).includes(field.catalog)) {
      const hit = catalogs[field.catalog as keyof typeof catalogs]?.find((item) => item.value === value);
      if (hit) return hit.label;
    }
    if (
      field.key === 'origin' ||
      field.key === 'destination' ||
      field.key === 'alternate' ||
      field.key === 'return_airport' ||
      field.key === 'return_origin' ||
      field.key === 'return_destination'
    ) {
      return place(value);
    }
    return value;
  };

  const origin = place(textOf(payload.origin));
  const destination = place(textOf(payload.destination));
  const departure = textOf(payload.departure_time);
  const headline = [[origin, destination].filter(Boolean).join(' → '), departure].filter(Boolean).join(' · ');

  const arrivalConfirmed = Boolean(textOf(payload.actual_arrival));
  const nameOf = (field: FieldDef): string => {
    if (arrivalConfirmed) return field.label;
    if (field.key === 'operated_minutes') return t('tickets.actt.estimatedMinutes');
    if (field.key === 'actt') return t('tickets.actt.estimatedValue');
    return field.label;
  };

  const minutes = operatedMinutes(payload);
  const filled = reportAtaFields(fields, payload).slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((field) => {
      const raw = field.key === 'operated_minutes' ? minutes
        : field.key === 'actt' ? (minutes == null ? null : acttFromMinutes(minutes))
        : reportAtaDisplayValue(field, fields, payload);
      const label = labelOf(field, raw);
      if (!label) return [];
      return [{ key: field.key, step: (field.step_code || '').trim(), name: nameOf(field), label }];
    });
  const loose = filled.filter((fact) => !steps.some((step) => step.code === fact.step));
  const orderedSteps = [...steps].sort((a, b) => a.sort_order - b.sort_order);
  const sections = [
    loose.length > 0 ? { id: 'data', title: t('tickets.data'), facts: loose } : null,
    ...orderedSteps.map((step) => {
      const facts = filled.filter((fact) => fact.step === step.code);
      return facts.length > 0 ? { id: step.code, title: step.name, facts } : null;
    }),
  ].filter((section) => section != null);

  const flag = (on: boolean | undefined, key: string) => (on ? t(key) : '');

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <div className="min-w-0">
            <CardTitle className="label-strip">
              {title ?? t('tickets.operationInfo')}{' '}
              {href ? (
                <Link to={href} className="text-primary hover:underline">
                  {code}
                </Link>
              ) : (
                <span className="text-primary">{code}</span>
              )}
            </CardTitle>
            {headline && <p className="mt-1 truncate text-sm font-medium">{headline}</p>}
          </div>
          <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => onOpenChange(true)}>
            {t('tickets.seeMore')}
          </Button>
        </CardHeader>
      </Card>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>
              {title ?? t('tickets.operationInfo')} {code}
            </DialogTitle>
            {headline && <p className="text-sm text-muted-foreground">{headline}</p>}
          </DialogHeader>
          <div className="mt-4 space-y-5">
            {sections.map((section) => (
              <section key={section.id}>
                <h3 className="label-strip mb-2 text-muted-foreground">{section.title}</h3>
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {section.facts.map((fact) => (
                    <div key={fact.key} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{fact.name}</dt>
                      <dd className="whitespace-pre-wrap text-sm font-medium">{fact.label}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
            {showPeople && (
              <section className="border-t border-border pt-4">
                <h3 className="label-strip mb-2 text-muted-foreground">{t('tickets.people')}</h3>
                {people == null && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}
                {people?.length === 0 && <p className="text-sm">{t('passengers.empty')}</p>}
                {people && people.length > 0 && (
                  <ul className="space-y-2">
                    {people.map((person) => {
                      const marks = [
                        person.nationality ? nationalityLabel(person.nationality) : '',
                        person.birth_date ?? '',
                        person.document,
                        person.passport_number ?? '',
                        person.passport_expires_on ?? '',
                        person.is_foreign ? t('passengers.foreign') : '',
                        flag(person.is_minor, 'passengers.minor'),
                        flag(person.has_disability, 'passengers.disability'),
                        flag(person.needs_wheelchair, 'passengers.wheelchair'),
                        flag(person.has_minor_permit, 'passengers.minorPermit'),
                      ].filter(Boolean);
                      return (
                        <li key={person.id} className="text-sm">
                          <span className="font-medium">{person.full_name}</span>
                          {marks.length > 0 && (
                            <span className="mt-0.5 block text-xs text-muted-foreground">{marks.join(' · ')}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
