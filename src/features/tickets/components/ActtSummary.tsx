import { parseStops } from '../utils/operationRules';
import { acttFromMinutes, FlightClocks, operatedMinutes } from '../utils/actt';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useT } from '@/shared/hooks/useT';

/** Minutes the flight operated, and the same block as ACTT tenths of an hour. */
export function ActtSummary({ payload }: { payload: FlightClocks }) {
  const t = useT();
  const minutes = operatedMinutes(payload);
  if (minutes == null) return parseStops(payload.stops).length ? (
    <Card data-testid="actt-summary">
      <CardHeader><CardTitle className="label-strip">{t('tickets.actt.estimatedTitle')}</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">{t('tickets.actt.incompleteStops')}</p></CardContent>
    </Card>
  ) : null;
  const confirmed = typeof payload.actual_arrival === 'string' && Boolean(payload.actual_arrival.trim());
  return (
    <Card data-testid="actt-summary">
      <CardHeader>
        <CardTitle className="label-strip">{t(confirmed ? 'tickets.actt.title' : 'tickets.actt.estimatedTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">{t(confirmed ? 'tickets.actt.minutes' : 'tickets.actt.estimatedMinutes')}: </span>
          <span className="data font-medium">{minutes}</span>
        </p>
        <p>
          <span className="text-muted-foreground">{t('tickets.actt.value')}: </span>
          <span className="data font-medium">{acttFromMinutes(minutes)}</span>
        </p>
        <p className="text-xs text-muted-foreground">{t(confirmed ? 'tickets.actt.help' : 'tickets.actt.estimatedHelp')}</p>
      </CardContent>
    </Card>
  );
}
