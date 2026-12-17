import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { airportOptionLabel, parseStops } from '../utils/operationRules';
import { DynamicValues } from '../schemas/dynamicSchema';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useT } from '@/shared/hooks/useT';

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * The whole route, next to the step the role is working. Ground needs it to
 * line up the tows; the crew needs the same picture of the flight.
 */
export function RouteSummary({ payload }: { payload: DynamicValues }) {
  const t = useT();
  const airports = useCatalogOptions('airports');
  const place = (code: string) => {
    if (!code) return '—';
    const hit = airports.find((option) => option.value === code);
    if (!hit) return code;
    return `${airportOptionLabel(hit.label, hit.extra)} (${code})`;
  };

  const origin = textOf(payload.origin);
  const destination = textOf(payload.destination);
  const originDate = textOf(payload.date);
  const departure = textOf(payload.departure_time);
  const destinationDate = textOf(payload.destination_date);
  const destinationTime = textOf(payload.destination_time);
  const returnDate = textOf(payload.return_date);
  const returning = textOf(payload.return_time);
  const returnOrigin = textOf(payload.return_origin) || destination;
  const returnDestination = textOf(payload.return_destination);
  const overnightDate = textOf(payload.overnight_date);
  const overnightFrom = textOf(payload.overnight_from);
  const overnightUntil = textOf(payload.overnight_until);
  const overnightLabel = overnightFrom
    ? [overnightFrom, textOf(payload.overnight_from_time), overnightUntil ? `→ ${overnightUntil}` : '', textOf(payload.overnight_until_time)]
        .filter(Boolean)
        .join(' ')
    : overnightDate;
  const stops = parseStops(payload.stops).filter((row) => row.airport);
  if (
    !origin &&
    !destination &&
    stops.length === 0 &&
    !originDate &&
    !departure &&
    !destinationDate &&
    !destinationTime &&
    !returning &&
    !returnDate &&
    !returnDestination &&
    !overnightLabel
  ) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="label-strip">{t('tickets.routeTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <ol className="space-y-1.5">
          <li>
            <span className="text-muted-foreground">{t('tickets.routeOrigin')}: </span>
            <span className="font-medium">{place(origin)}</span>
            {(originDate || departure) && (
              <span className="text-muted-foreground"> · {[originDate, departure].filter(Boolean).join(' ')}</span>
            )}
          </li>
          {stops.map((stop, index) => (
            <li key={`${stop.airport}-${index}`}>
              <span className="text-muted-foreground">{t('tickets.routeStop')}: </span>
              <span className="font-medium">{place(stop.airport)}</span>
              {(stop.date || stop.time) && (
                <span className="text-muted-foreground">
                  {' '}
                  · {[stop.date, stop.time].filter(Boolean).join(' ')}
                </span>
              )}
            </li>
          ))}
          <li>
            <span className="text-muted-foreground">{t('tickets.routeDestination')}: </span>
            <span className="font-medium">{place(destination)}</span>
            {(destinationDate || destinationTime) && (
              <span className="text-muted-foreground">
                {' '}
                · {[destinationDate, destinationTime].filter(Boolean).join(' ')}
              </span>
            )}
          </li>
          {overnightLabel && (
            <li>
              <span className="text-muted-foreground">{t('tickets.route.overnightFrom')}: </span>
              <span className="font-medium">{overnightLabel}</span>
              {payload.exclusive_hold === true && (
                <span className="text-muted-foreground"> · {t('tickets.route.exclusive')}</span>
              )}
              {destination && (
                <span className="text-muted-foreground"> · {place(destination)}</span>
              )}
            </li>
          )}
          {(returnDate || returning || returnDestination) && (
            <li>
              <span className="text-muted-foreground">{t('tickets.route.returnLeg')}: </span>
              <span className="font-medium">{place(returnOrigin)}</span>
              {(returnDate || returning) && (
                <span className="text-muted-foreground">
                  {' '}
                  · {[returnDate, returning].filter(Boolean).join(' ')}
                </span>
              )}
              {returnDestination && (
                <span>
                  {' → '}
                  <span className="font-medium">{place(returnDestination)}</span>
                </span>
              )}
            </li>
          )}
        </ol>
        {(departure || returning || returnDate) && (
          <p className="text-muted-foreground">
            {departure && (
              <span>
                {t('tickets.routeDeparture')}: <span className="font-medium text-foreground">{departure}</span>
              </span>
            )}
            {departure && (returning || returnDate) && <span> · </span>}
            {(returning || returnDate) && (
              <span>
                {t('tickets.routeReturn')}:{' '}
                <span className="font-medium text-foreground">
                  {[returnDate, returning].filter(Boolean).join(' ')}
                </span>
              </span>
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
