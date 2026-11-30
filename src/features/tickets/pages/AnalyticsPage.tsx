import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTicketActivity, useTicketTotals, useTicketTypes } from '../hooks/useTickets';
import { TotalsPanel } from '../components/TotalsPanel';
import { ActivityPanel } from '../components/ActivityPanel';
import { ActivityScope, TotalsQuery } from '../api/ticketsApi';
import { Card } from '@/shared/components/ui/card';
import { Select } from '@/shared/components/ui/select';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { Label } from '@/shared/components/ui/label';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';

/** Primer y último día del mes en curso, en formato `YYYY-MM-DD`. */
function currentMonth(): { from: string; to: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const last = new Date(year, now.getMonth() + 1, 0).getDate();
  return { from: `${year}-${month}-01`, to: `${year}-${month}-${pad(last)}` };
}

type Report = 'expenses' | ActivityScope;

const REPORTS: Report[] = ['expenses', 'operations', 'work'];

export function AnalyticsPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const { types } = useTicketTypes();
  const month = useMemo(currentMonth, []);
  const [draft, setDraft] = useState<TotalsQuery>({ ...month });
  const [applied, setApplied] = useState<TotalsQuery>({ ...month });
  const fromUrl = params.get('informe') as Report | null;
  const report: Report = fromUrl && REPORTS.includes(fromUrl) ? fromUrl : 'expenses';
  const setReport = (next: Report) => {
    setParams(
      (prev) => {
        const draftParams = new URLSearchParams(prev);
        draftParams.set('informe', next);
        return draftParams;
      },
      { replace: true },
    );
  };
  const counting = report !== 'expenses';
  const { totals, isLoading: totalsLoading } = useTicketTotals(
    { from: applied.from, to: applied.to, type_code: applied.type_code },
    !counting,
  );
  const { activity, isLoading: activityLoading } = useTicketActivity(
    { scope: report === 'work' ? 'work' : 'operations', from: applied.from, to: applied.to },
    counting,
  );
  const isLoading = counting ? activityLoading : totalsLoading;

  // Solo los tipos que tienen un campo de importe pueden totalizarse.
  const valuedTypes = types.filter((type) => type.fields.some((f) => f.role === 'amount'));

  const set = (patch: Partial<TotalsQuery>) => setDraft((prev) => ({ ...prev, ...patch }));

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-extrabold">{t('analytics.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {t(
            report === 'operations'
              ? 'analytics.subtitleOperations'
              : report === 'work'
                ? 'analytics.subtitleWork'
                : 'analytics.subtitle',
          )}
        </p>
      </header>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-40 flex-1">
            <Label className="mb-1.5">{t('analytics.report')}</Label>
            <Select
              aria-label={t('analytics.report')}
              value={report}
              onChange={(e) => setReport(e.target.value as Report)}
            >
              <option value="expenses">{t('analytics.reportExpenses')}</option>
              <option value="operations">{t('analytics.reportOperations')}</option>
              <option value="work">{t('analytics.reportWork')}</option>
            </Select>
          </div>
          <div className="min-w-40 flex-1">
            <Label className="mb-1.5">{t('analytics.from')}</Label>
            <DateTimeField
              kind="date"
              value={draft.from ?? ''}
              onChange={(from) => set({ from: from || undefined })}
            />
          </div>
          <div className="min-w-40 flex-1">
            <Label className="mb-1.5">{t('analytics.to')}</Label>
            <DateTimeField
              kind="date"
              value={draft.to ?? ''}
              onChange={(to) => set({ to: to || undefined })}
            />
          </div>
          {!counting && (
            <div className="min-w-40 flex-1">
              <Label className="mb-1.5">{t('analytics.type')}</Label>
              <Select
                value={draft.type_code ?? ''}
                onChange={(e) => set({ type_code: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {valuedTypes.map((type) => (
                  <option key={type.id} value={type.code}>
                    {type.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex items-end gap-2">
            <Button size="sm" onClick={() => setApplied(draft)}>
              {t('analytics.apply')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft({ ...month });
                setApplied({ ...month });
              }}
            >
              {t('analytics.thisMonth')}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(report === 'operations' ? 'analytics.dateHintOperations' : 'analytics.dateHint')}
        </p>
      </Card>

      <Card className="p-4">
        {isLoading && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}
        {!isLoading && !counting && totals && <TotalsPanel totals={totals} />}
        {!isLoading && !counting && !totals && (
          <p className="text-sm text-muted-foreground">{t('analytics.empty')}</p>
        )}
        {!isLoading && counting && activity && (
          <ActivityPanel activity={activity} showAircraft={report === 'operations'} />
        )}
        {!isLoading && counting && !activity && (
          <p className="text-sm text-muted-foreground">
            {t(report === 'operations' ? 'analytics.emptyOperations' : 'analytics.emptyWork')}
          </p>
        )}
      </Card>
    </section>
  );
}
