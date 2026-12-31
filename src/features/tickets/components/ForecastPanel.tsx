import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useT } from '@/shared/hooks/useT';
import { formatDate } from '@/shared/utils/formatters';
import { ExpenseForecast, ForecastLine } from '../types/forecast.types';

const amount = (value: number) =>
  new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    value,
  );
const count = (value: number) => new Intl.NumberFormat('es-VE').format(value);

/** Lo que administración debe tener listo antes del vuelo. Un precio que falta se dice, no se estima. */
export function ForecastPanel({ forecast }: { forecast: ExpenseForecast }) {
  const t = useT();
  if (forecast.lines.length === 0) return null;

  const detail = (line: ForecastLine) => {
    if (line.concept === 'dosa') {
      const legs = t('tickets.forecast.legs', { count: line.quantity ?? 0 });
      if (line.state !== 'missing_price' || line.registered === 0) return legs;
      const done = t('tickets.forecast.partialLegs', {
        done: line.registered,
        count: line.quantity ?? 0,
      });
      return `${legs} · ${done}`;
    }
    if (line.concept === 'fuel')
      return t('tickets.forecast.liters', { count: count(line.quantity ?? 0) });
    if (line.quantity == null) return '';
    return line.unit_price == null
      ? count(line.quantity)
      : `${count(line.quantity)} × ${amount(line.unit_price)} USD`;
  };

  return (
    <Card data-testid="expense-forecast">
      <CardHeader>
        <CardTitle className="label-strip">{t('tickets.forecast.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {forecast.lines.map((line) => (
            <li key={line.concept} className="space-y-0.5 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  {t(`tickets.forecast.concept.${line.concept}`)}
                  <span className="ml-2 text-xs text-muted-foreground">{detail(line)}</span>
                </span>
                {line.amount_base != null ? (
                  <span className="data">{amount(line.amount_base)} USD</span>
                ) : (
                  <span
                    className={
                      line.state === 'missing_price'
                        ? 'text-xs text-warning'
                        : 'text-xs text-muted-foreground'
                    }
                  >
                    {t(`tickets.forecast.state.${line.state}`)}
                  </span>
                )}
              </div>
              {line.state === 'missing_price' && line.reference && (
                <p className="text-xs text-muted-foreground">
                  {line.concept === 'towing'
                    ? // Es el precio anotado en otro vuelo, no un pago: su fecha confundiría.
                      t('tickets.forecast.lastTow', { amount: amount(line.reference.amount_base) })
                    : t('tickets.forecast.reference', {
                        amount: amount(line.reference.amount_base),
                        date: line.reference.day
                          ? formatDate(`${line.reference.day}T12:00:00`)
                          : '—',
                      })}
                </p>
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-baseline justify-between gap-2 text-sm font-medium">
          <span>
            {t(forecast.missing.length > 0 ? 'tickets.forecast.partial' : 'tickets.forecast.total')}
          </span>
          <span className="data">{amount(forecast.total_base)} USD</span>
        </div>
      </CardContent>
    </Card>
  );
}
