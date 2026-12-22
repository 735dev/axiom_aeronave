import { confirmationFromRoute } from '../utils/actt';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { airportOptionLabel, parseStops, returnArrivalAirport, stopPosition, type StopPosition } from '../utils/operationRules';
import { DynamicValues } from '../schemas/dynamicSchema';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function whenOf(...parts: string[]): string {
  return parts.filter(Boolean).join(' ');
}

type Place = { title: string; meta: string };

type Point = {
  key: string;
  role: string;
  place: Place;
  when?: string;
  note?: string;
};

/**
 * The whole route as a vertical timeline so the crew can follow the flight
 * from the first takeoff to the last landing.
 */
export function RouteSummary({ payload }: { payload: DynamicValues }) {
  const t = useT();
  const airports = useCatalogOptions('airports');
  const place = (code: string): Place => {
    if (!code) return { title: '—', meta: '' };
    const hit = airports.find((option) => option.value === code);
    if (!hit) return { title: code, meta: '' };
    const tower =
      hit.control === 'controlled'
        ? t('tickets.route.controlled')
        : '';
    const runway =
      typeof hit.runway_length_m === 'number'
        ? t('tickets.route.runway', { meters: hit.runway_length_m })
        : '';
    return {
      title: `${airportOptionLabel(hit.label, hit.extra)} (${code})`,
      meta: [tower, runway].filter(Boolean).join(' · '),
    };
  };

  const origin = textOf(payload.origin);
  const destination = textOf(payload.destination);
  const originDate = textOf(payload.date);
  const departure = textOf(payload.departure_time);
  const destinationDate = textOf(payload.destination_date);
  const destinationTime = textOf(payload.destination_time);
  const returnDate = textOf(payload.return_date);
  const returning = textOf(payload.return_time);
  const returnArrivalDate = textOf(payload.return_arrival_date);
  const returnArrivalTime = textOf(payload.return_arrival_time);
  const returnOrigin = textOf(payload.return_origin) || parseStops(payload.stops).filter((row) => stopPosition(row) === 'after_destination').at(-1)?.airport || destination;
  const returnDestination = returnArrivalAirport(payload);
  const overnightDate = textOf(payload.overnight_date);
  const overnightFrom = textOf(payload.overnight_from);
  const overnightUntil = textOf(payload.overnight_until);
  const overnightLabel = overnightFrom
    ? [
        overnightFrom,
        textOf(payload.overnight_from_time),
        overnightUntil ? `→ ${overnightUntil}` : '',
        textOf(payload.overnight_until_time),
      ]
        .filter(Boolean)
        .join(' ')
    : overnightDate;
  const stops = parseStops(payload.stops).filter((row) => row.airport);
  const alternates = parseStops(payload.leg_alternates);
  const alternateNote = (code?: string) => code ? `${t('tickets.route.alternates')}: ${place(code).title}` : undefined;

  const ticketDay = originDate;
  const points: Point[] = [];
  if (origin || originDate || departure) {
    points.push({
      key: 'origin',
      role: t('tickets.routeOrigin'),
      place: place(origin),
      when: whenOf(originDate, departure),
    });
  }
  const appendStops = (position: StopPosition, fallbackDay: string) => {
    const group = stops.filter((stop) => stopPosition(stop) === position);
    group.forEach((stop, index) => {
      if (index === 0 && (position === 'after_destination' || position === 'after_return') && (stop.startDate || stop.startTime)) {
        points.push({ key: `start-${position}`, role: t('tickets.routeDeparture'),
          place: place(position === 'after_destination' ? destination : returnDestination),
          when: whenOf(stop.startDate || fallbackDay, stop.startTime || '') });
      }
      const arrival = whenOf(stop.date || (stop.time ? fallbackDay : ''), stop.time);
      const departure = position === 'after_destination' && index === group.length - 1 && stop.airport === returnOrigin && returning
        ? whenOf(returnDate || fallbackDay, returning)
        : whenOf(stop.departureDate || (stop.departureTime ? stop.date || fallbackDay : ''), stop.departureTime || '');
      points.push({
        key: `stop-${position}-${stop.airport}-${index}`,
        role: t('tickets.routeStop'),
        place: place(stop.airport),
        note: alternateNote(stop.alternateAirport),
        when: [arrival && `${t('tickets.stops.arrival')} ${arrival}`, departure && `${t('tickets.stops.departure')} ${departure}`].filter(Boolean).join(' · '),
      });
    });
  };
  appendStops('outbound', ticketDay);
  if (destination || destinationDate || destinationTime) {
    points.push({
      key: 'destination',
      role: t('tickets.routeDestination'),
      place: place(destination),
      note: alternateNote(alternates.find((row) => row.leg === 'destination')?.airport || alternates.find((row) => !row.leg)?.airport || textOf(payload.alternate)),
      when: whenOf(destinationDate || (destinationTime ? ticketDay : ''), destinationTime),
    });
  }
  if (overnightLabel) {
    points.push({
      key: 'overnight',
      role: t('tickets.route.overnightFrom'),
      place: destination ? place(destination) : { title: overnightLabel, meta: '' },
      when: overnightFrom ? overnightLabel : overnightDate,
      note: payload.exclusive_hold === true ? t('tickets.route.exclusive') : undefined,
    });
  }
  appendStops('after_destination', destinationDate || ticketDay);
  if (returnDate || returning || returnDestination) {
    const returnDay = returnDate || (returning ? ticketDay : '');
    points.push({
      key: 'return-depart',
      role: t('tickets.route.returnOrigin'),
      place: place(returnOrigin),
      when: whenOf(returnDay, returning),
    });
    appendStops('return', returnDay || ticketDay);
    if (returnDestination) {
      points.push({
        key: 'return-arrive',
        role: t('tickets.route.returnDestination'),
        place: place(returnDestination),
        note: alternateNote(alternates.find((row) => row.leg === 'return_destination')?.airport),
        when: whenOf(
          returnArrivalDate || (returnArrivalTime ? returnDay || ticketDay : ''),
          returnArrivalTime,
        ),
      });
    }
  }

  appendStops('after_return', returnArrivalDate || returnDate || ticketDay);

  const confirmation = confirmationFromRoute(payload);
  const actualTimesInRoute = confirmation && payload.actual_departure === confirmation.actual_departure && payload.actual_arrival === confirmation.actual_arrival;

  if (points.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="label-strip">{t('tickets.routeTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-0" data-testid="route-timeline">
          {points.map((point, index) => {
            const last = index === points.length - 1;
            return (
              <li key={point.key} className="flex gap-3">
                <div className="flex w-7 shrink-0 flex-col items-center">
                  <span
                    className={cn(
                      'mt-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted font-mono text-[11px] text-muted-foreground',
                      index === 0 && 'border-primary/40 bg-primary/10 text-primary',
                      last && points.length > 1 && 'border-success/30 bg-success/10 text-success',
                    )}
                    aria-hidden
                  >
                    {index + 1}
                  </span>
                  {!last && <span className="mt-1 w-px flex-1 bg-border" aria-hidden />}
                </div>
                <div className={cn('min-w-0 flex-1', !last && 'pb-4')}>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {point.role}
                  </p>
                  <p className="text-sm font-medium text-foreground">{point.place.title}</p>
                  {point.place.meta && (
                    <p className="text-xs text-muted-foreground">{point.place.meta}</p>
                  )}
                  {point.when && (
                    <p className="data mt-0.5 text-sm text-foreground">{point.when}</p>
                  )}
                  {point.note && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{point.note}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {!actualTimesInRoute && (Boolean(payload.actual_departure) || Boolean(payload.actual_arrival)) && (
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3">
            {Boolean(payload.actual_departure) && (
              <div><dt className="text-xs text-muted-foreground">{t('tickets.route.actualDeparture')}</dt><dd className="data text-sm font-medium">{textOf(payload.actual_departure)}</dd></div>
            )}
            {Boolean(payload.actual_arrival) && (
              <div><dt className="text-xs text-muted-foreground">{t('tickets.route.actualArrival')}</dt><dd className="data text-sm font-medium">{textOf(payload.actual_arrival)}</dd></div>
            )}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
