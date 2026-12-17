import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import {
  airportOptionLabel,
  caracasDayKey,
  formatStops,
  orderAirportsByReach,
  parseStops,
  type StopRow,
} from '../utils/operationRules';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

/**
 * Paradas de la operación: aeropuerto, y si hace falta la fecha y la hora.
 * El valor guardado sigue siendo texto, una parada por línea.
 */
export function StopsField({
  name,
  label,
  readOnly,
  comfortable,
}: {
  name: string;
  label: string;
  readOnly?: boolean;
  comfortable?: boolean;
}) {
  const t = useT();
  const { getValues, setValue } = useFormContext();
  const airports = orderAirportsByReach(
    useCatalogOptions('airports').map((option) => ({
      ...option,
      label: airportOptionLabel(option.label, option.extra),
    })),
  );
  const [rows, setRows] = useState<StopRow[]>(() => parseStops(getValues(name)));
  const written = useRef<string | null>(null);

  useEffect(() => {
    const external = typeof getValues(name) === 'string' ? (getValues(name) as string).trim() : '';
    if (written.current === null || external !== written.current) {
      setRows(parseStops(external));
      written.current = external;
    }
    // Solo al montar: después la lista la mueve el botón, no el texto guardado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  function commit(next: StopRow[]) {
    setRows(next);
    const text = formatStops(next);
    written.current = text;
    setValue(name, text, { shouldDirty: true, shouldValidate: true });
  }

  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;

  return (
    <div>
      <Label className={cn('mb-1.5 block', comfortable && 'text-base')}>{label}</Label>
      <div className="grid gap-2">
        {rows.map((row, index) => {
          const known = airports.some((option) => option.value === row.airport);
          return (
            <div key={index} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_10.5rem_9.5rem_auto]">
              <LabeledField label={t('tickets.stops.airport')}>
                <Select
                  aria-label={t('tickets.stops.airport')}
                  disabled={readOnly}
                  className={controlClass}
                  value={row.airport}
                  onChange={(event) => {
                    const next = rows.slice();
                    next[index] = { ...row, airport: event.target.value };
                    commit(next);
                  }}
                >
                  <option value="">{t('common.selectRequired')}</option>
                  {row.airport && !known && <option value={row.airport}>{row.airport}</option>}
                  {airports.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </LabeledField>
              <LabeledField label={t('tickets.route.stopDate')}>
                <DateTimeField
                  kind="date"
                  earliest={caracasDayKey(new Date())}
                  ariaLabel={t('tickets.route.stopDate')}
                  value={row.date}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={(date) => {
                    const next = rows.slice();
                    next[index] = { ...row, date };
                    commit(next);
                  }}
                />
              </LabeledField>
              <LabeledField label={t('tickets.route.stopTime')}>
                <DateTimeField
                  kind="time"
                  ariaLabel={t('tickets.route.stopTime')}
                  value={row.time}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={(time) => {
                    const next = rows.slice();
                    next[index] = { ...row, time };
                    commit(next);
                  }}
                />
              </LabeledField>
              {!readOnly && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t('tickets.stops.remove')}
                  onClick={() => commit(rows.filter((_, item) => item !== index))}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              )}
            </div>
          );
        })}
        {rows.length === 0 && readOnly && (
          <p className="text-sm text-muted-foreground">{t('tickets.stops.empty')}</p>
        )}
        {!readOnly && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn('w-fit', comfortable && 'h-11 text-base')}
            onClick={() => commit([...rows, { airport: '', date: '', time: '' }])}
          >
            <Plus className="h-4 w-4" />
            {t('tickets.stops.add')}
          </Button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('tickets.stops.help')}</p>
    </div>
  );
}
