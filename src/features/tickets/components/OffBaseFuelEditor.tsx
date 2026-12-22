import { useFormContext, useWatch } from 'react-hook-form';
import { useT } from '@/shared/hooks/useT';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { AttachmentsPanel } from './AttachmentsPanel';
import { Attachment } from '../types/ticket.types';
import { fuelReceipts, OFF_BASE_FUEL_ENTRIES, offBaseFuelEntries } from '../utils/offBaseFuel';
import { DynamicValues } from '../schemas/dynamicSchema';

interface Props {
  ticketId: string;
  files: Attachment[];
  payload: DynamicValues;
  onUploaded: () => void;
}

function FuelRecords({ ticketId, files, payload, onUploaded, readOnly, raw, onChange }: Props & {
  readOnly?: boolean;
  raw: unknown;
  onChange?: (value: string) => void;
}) {
  const t = useT();
  const receipts = fuelReceipts(files);
  const entries = offBaseFuelEntries(raw, receipts, payload.off_base_fuel_liters);
  const total = readOnly && !raw
    ? Number(payload.off_base_fuel_liters) || 0
    : entries.reduce((sum, entry) => sum + (Number(entry.liters) || 0), 0);
  return (
    <section className="space-y-3 rounded-lg border border-border p-3" data-testid="off-base-fuel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-sm">{t('tickets.offBaseFuel.title')}</p>
        <span className="text-sm font-semibold tabular-nums">{t('tickets.offBaseFuel.total', { liters: Number(total.toPrecision(14)) })}</span>
      </div>
      {!readOnly && <p className="text-xs text-muted-foreground">{t('tickets.offBaseFuel.hint')}</p>}
      <AttachmentsPanel
        ticketId={ticketId}
        files={receipts}
        totalFiles={files.length}
        fieldKey="off_base_fuel_file"
        scan
        readOnly={readOnly}
        onUploaded={onUploaded}
        renderFileExtra={(file) => {
          const entry = entries.find((item) => item.file_id === file.id);
          return readOnly ? <p className="text-sm">{entry?.liters ? `${entry.liters} L` : t('tickets.offBaseFuel.missingLiters')}</p> : (
            <div className="space-y-1">
              <Label htmlFor={`fuel-${file.id}`}>{t('tickets.offBaseFuel.liters')} *</Label>
              <Input
                id={`fuel-${file.id}`}
                type="number"
                inputMode="decimal"
                min={0}
                aria-required="true"
                step="any"
                value={entry?.liters ?? ''}
                onChange={(event) => onChange?.(JSON.stringify(entries.map((item) => item.file_id === file.id ? { ...item, liters: event.target.value } : item)))}
              />
            </div>
          );
        }}
      />
    </section>
  );
}

export function OffBaseFuelEditor(props: Props) {
  const { control, setValue } = useFormContext<DynamicValues>();
  const value = useWatch({ control, name: OFF_BASE_FUEL_ENTRIES });
  return <FuelRecords {...props} raw={value} onChange={(next) => setValue(OFF_BASE_FUEL_ENTRIES, next, { shouldDirty: true })} />;
}

export function OffBaseFuelSummary(props: Props) {
  return <FuelRecords {...props} raw={props.payload[OFF_BASE_FUEL_ENTRIES]} readOnly />;
}
