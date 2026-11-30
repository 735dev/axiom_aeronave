import { useState, type FormEvent } from 'react';
import { createCatalogItem, updateCatalogItem } from '../api/catalogsApi';
import { CatalogItem } from '../types/catalog.types';
import { dateLabel, parseDailyRate, readQuote } from '../utils/dailyRate';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { notify } from '@/shared/utils/notify';
import { useT } from '@/shared/hooks/useT';

interface Props {
  item?: CatalogItem | null;
  onSuccess: () => void;
  onClose: () => void;
}

export function DailyRateForm({ item, onSuccess, onClose }: Props) {
  const t = useT();
  const current = item ? parseDailyRate(item.extra) : null;
  const [day, setDay] = useState(item?.code ?? '');
  const [usd, setUsd] = useState(current ? String(current.usd) : '');
  const [eur, setEur] = useState(current ? String(current.eur) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const date = day.trim();
    const bolivarPerDollar = readQuote(usd);
    const bolivarPerEuro = readQuote(eur);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || bolivarPerDollar === null || bolivarPerEuro === null) {
      setError(t('catalogs.rateInvalid'));
      return;
    }
    setError('');
    setBusy(true);
    const extra = JSON.stringify({ usd: bolivarPerDollar, eur: bolivarPerEuro });
    const name = dateLabel(date);
    const res = item
      ? await updateCatalogItem(item.id, { name, extra })
      : await createCatalogItem({ catalog: 'daily_rates', name, code: date, extra });
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.toast.success(t(item ? 'catalogs.updatedOk' : 'catalogs.createdOk'));
    onSuccess();
    onClose();
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
      <DateTimeField kind="date" value={day} onChange={setDay} label={t('catalogs.rateDate')} disabled={Boolean(item)} />
      <div className="space-y-1.5">
        <Label htmlFor="rate-usd">{t('catalogs.rateUsd')}</Label>
        <Input id="rate-usd" inputMode="decimal" value={usd} onChange={(event) => setUsd(event.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rate-eur">{t('catalogs.rateEur')}</Label>
        <Input id="rate-eur" inputMode="decimal" value={eur} onChange={(event) => setEur(event.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">{t('catalogs.rateHint')}</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3 pt-1">
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" className="flex-1" disabled={busy}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}
