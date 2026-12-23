import { useState } from 'react';
import { CatalogItem } from '../types/catalog.types';
import { parseAircraftSheet } from '../utils/aircraftSheet';
import { updateCatalogItem } from '../api/catalogsApi';
import { Button } from '@/shared/components/ui/button';
import { Select } from '@/shared/components/ui/select';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  sheet?: CatalogItem;
  statuses: CatalogItem[];
  onSuccess: () => void;
  onClose: () => void;
}

export function AircraftConditionForm({ sheet, statuses, onSuccess, onClose }: Props) {
  const t = useT();
  const initial = parseAircraftSheet(sheet?.extra);
  const [condition, setCondition] = useState(initial.status);
  const [expectedReturn, setExpectedReturn] = useState(initial.expected_return);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!sheet || !condition) return;
    setSaving(true);
    let data: Record<string, unknown> = {};
    try {
      const existing = JSON.parse(sheet.extra || '{}');
      if (existing && typeof existing === 'object' && !Array.isArray(existing)) data = existing;
    } catch { /* The condition can be recorded on an empty legacy sheet. */ }
    const res = await updateCatalogItem(sheet.id, {
      extra: JSON.stringify({ ...data, status: condition, expected_return: condition === 'maintenance' ? expectedReturn : '' }),
    });
    setSaving(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.toast.success(t('catalogs.updatedOk'));
    onSuccess();
  };

  return (
    <div className="space-y-4">
      {!sheet ? <p className="text-sm text-destructive">{t('catalogs.sheetLoadError')}</p> : (
        <>
          <Select aria-label={t('catalogs.fields.aircraftStatus')} value={condition} onChange={(event) => setCondition(event.target.value)}>
            <option value="">{t('common.select')}</option>
            {statuses.filter((row) => row.is_active).map((row) => <option key={row.code} value={row.code}>{row.name}</option>)}
          </Select>
          {condition === 'maintenance' && <DateTimeField kind="date" label={t('catalogs.fields.expectedReturn')} value={expectedReturn} onChange={setExpectedReturn} />}
          {['grounded', 'maintenance'].includes(condition) && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{t('catalogs.aircraftBlockHint')}</p>}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="button" disabled={saving || !sheet || !condition} onClick={() => void save()}>{t('common.save')}</Button>
      </div>
    </div>
  );
}
