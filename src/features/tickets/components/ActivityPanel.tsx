import { TicketActivity, ActivityBucket } from '../types/ticket.types';
import { useT } from '@/shared/hooks/useT';

interface Props {
  activity: TicketActivity;
  /** En trabajo el desglose útil es el tipo; en operaciones, la aeronave. */
  showAircraft: boolean;
}

function Bars({ title, rows }: { title: string; rows: ActivityBucket[] }) {
  const t = useT();
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((row) => row.count), 1);
  return (
    <div>
      <p className="label-strip mb-1.5">{title}</p>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <li key={row.key} className="px-3 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span>{row.label}</span>
              <span className="text-muted-foreground">
                <span className="data">{row.count}</span> {t('totals.records')}
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, (row.count / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Abiertas y cerradas se muestran aparte: un solo número mezclaría un vuelo anulado con uno hecho. */
export function ActivityPanel({ activity, showAircraft }: Props) {
  const t = useT();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-muted/60 p-3">
          <p className="label-strip">{t('analytics.inPeriod')}</p>
          <p className="data mt-1 text-lg font-semibold">{activity.total}</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/60 p-3">
          <p className="label-strip">{t('analytics.openCount')}</p>
          <p className="data mt-1 text-lg font-semibold text-warning">{activity.open_count}</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/60 p-3">
          <p className="label-strip">{t('analytics.closedCount')}</p>
          <p className="data mt-1 text-lg font-semibold">{activity.closed_count}</p>
        </div>
      </div>
      {showAircraft ? (
        <Bars title={t('analytics.byAircraft')} rows={activity.by_aircraft} />
      ) : (
        <Bars title={t('analytics.byType')} rows={activity.by_type} />
      )}
      <Bars title={t('analytics.byStatus')} rows={activity.by_status} />
    </div>
  );
}
