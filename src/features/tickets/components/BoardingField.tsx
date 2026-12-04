import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import {
  airportOptionLabel,
  boardingTotal,
  formatBoarding,
  headcountTotal,
  orderAirportsByReach,
  parseBoarding,
  type BoardingRow,
} from '../utils/operationRules';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

/**
 * Where each age group boards when the operation has a stop.
 * One text line per airport: code, adults, minors, seniors.
 */
export function BoardingField({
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
  const { getValues, setValue, watch } = useFormContext();
  const airports = orderAirportsByReach(
    useCatalogOptions('airports').map((option) => ({
      ...option,
      label: airportOptionLabel(option.label, option.extra),
    })),
  );
  const [rows, setRows] = useState<BoardingRow[]>(() => parseBoarding(getValues(name)));
  const written = useRef<string | null>(null);
  const adults = watch('passengers_adults');
  const minors = watch('passengers_minors');
  const seniors = watch('passengers_seniors');
  const total = headcountTotal(adults, minors, seniors);
  const byAirport = boardingTotal(formatBoarding(rows));

  useEffect(() => {
    const external = typeof getValues(name) === 'string' ? (getValues(name) as string).trim() : '';
    if (written.current === null || external !== written.current) {
      setRows(parseBoarding(external));
      written.current = external;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  function commit(next: BoardingRow[]) {
    setRows(next);
    const text = formatBoarding(next);
    written.current = text;
    setValue(name, text, { shouldDirty: true, shouldValidate: true });
  }

  function edit(index: number, patch: Partial<BoardingRow>) {
    const next = rows.slice();
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...patch };
    commit(next);
  }

  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const columns = 'sm:grid-cols-[minmax(0,1.4fr)_5.5rem_5.5rem_6.5rem_auto]';

  return (
    <div>
      <Label className={cn('mb-1.5 block', comfortable && 'text-base')}>{label}</Label>
      <div className="grid gap-2">
        {rows.length > 0 && (
          <div className={cn('hidden gap-2 px-0.5 text-xs text-muted-foreground sm:grid', columns)}>
            <span>{t('tickets.boarding.airport')}</span>
            <span>{t('tickets.boarding.adults')}</span>
            <span>{t('tickets.boarding.minors')}</span>
            <span>{t('tickets.boarding.seniors')}</span>
          </div>
        )}
        {rows.map((row, index) => {
          const known = airports.some((option) => option.value === row.airport);
          return (
            <div key={index} className={cn('grid gap-2', columns)}>
              <Select
                aria-label={t('tickets.boarding.airport')}
                disabled={readOnly}
                className={controlClass}
                value={row.airport}
                onChange={(event) => edit(index, { airport: event.target.value })}
              >
                <option value="">{t('common.optional')}</option>
                {row.airport && !known && <option value={row.airport}>{row.airport}</option>}
                {airports.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              {(['adults', 'minors', 'seniors'] as const).map((key) => (
                <Input
                  key={key}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  aria-label={t(`tickets.boarding.${key}`)}
                  disabled={readOnly}
                  className={controlClass}
                  value={row[key]}
                  onChange={(event) => edit(index, { [key]: event.target.value })}
                />
              ))}
              {!readOnly && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t('tickets.boarding.remove')}
                  onClick={() => commit(rows.filter((_, item) => item !== index))}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              )}
            </div>
          );
        })}
        {rows.length === 0 && readOnly && (
          <p className="text-sm text-muted-foreground">{t('tickets.boarding.empty')}</p>
        )}
        {!readOnly && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn('w-fit', comfortable && 'h-11 text-base')}
            onClick={() => commit([...rows, { airport: '', adults: '', minors: '', seniors: '' }])}
          >
            <Plus className="h-4 w-4" />
            {t('tickets.boarding.add')}
          </Button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('tickets.boarding.help')}</p>
      {total !== null && byAirport !== null && total !== byAirport && (
        <p className="mt-1 text-xs text-warning">{t('tickets.boarding.mismatch', { count: byAirport, total })}</p>
      )}
    </div>
  );
}
