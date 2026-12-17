import { acttFromMinutes, FlightClocks, operatedMinutes } from '../utils/actt';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { useT } from '@/shared/hooks/useT';

/** Minutes the flight operated, and the same block as ACTT tenths of an hour. */
export function ActtSummary({ payload }: { payload: FlightClocks }) {
  const t = useT();
  const minutes = operatedMinutes(payload);
  if (minutes == null) return null;
  return (
    <Card data-testid="actt-summary">
      <CardHeader>
        <CardTitle className="label-strip">{t('tickets.actt.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">{t('tickets.actt.minutes')}: </span>
          <span className="data font-medium">{minutes}</span>
        </p>
        <p>
          <span className="text-muted-foreground">{t('tickets.actt.value')}: </span>
          <span className="data font-medium">{acttFromMinutes(minutes)}</span>
        </p>
        <p className="text-xs text-muted-foreground">{t('tickets.actt.help')}</p>
      </CardContent>
    </Card>
  );
}
