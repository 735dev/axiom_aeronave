import { DynamicValues } from '../schemas/dynamicSchema';
import { FieldDef } from '../types/ticket.types';
import { formatStepValue } from '../utils/stepFields';
import { acttFromMinutes, operatedMinutes } from '../utils/actt';
import { DynamicForm } from './DynamicForm';
import { useT } from '@/shared/hooks/useT';

interface Props {
  fields: FieldDef[];
  payload: DynamicValues;
  /** El paso ya tiene dueño: se muestra lo escrito, sin cajas vacías. */
  readOnly: boolean;
  showPhotoHint?: boolean;
  isSubmitting?: boolean;
  serverErrors?: Record<string, string>;
  comfortable?: boolean;
  /** El permiso mayor registra este paso por su rol. */
  bypassFieldEdit?: boolean;
  /** La ruta no debe chocar con el propio vuelo. */
  excludeTicketId?: string;
  submitLabel?: string;
  /** Ida y vuelta y pernocta fijas. Solo la escala sigue editable. */
  fixedConditions?: boolean;
  /** Aeropuertos fijos; solo fechas y horas (vuelo de la tripulación). */
  lockAirports?: boolean;
  actualRoute?: boolean;
  onSubmit: (values: DynamicValues) => void;
}

export function StepFields({
  fields,
  payload,
  readOnly,
  showPhotoHint,
  isSubmitting,
  serverErrors,
  comfortable,
  bypassFieldEdit,
  excludeTicketId,
  submitLabel = 'tickets.decide',
  fixedConditions,
  lockAirports,
  actualRoute,
  onSubmit,
}: Props) {
  const t = useT();

  if (readOnly) {
    const minutes = operatedMinutes(payload);
    const rows = fields.flatMap((field) => {
      const raw = field.key === 'operated_minutes' ? minutes
        : field.key === 'actt' ? (minutes == null ? null : acttFromMinutes(minutes))
        : payload[field.key];
      const text = formatStepValue(field, raw);
      if (!text) return [];
      return [{ key: field.key, label: field.label, text: text === 'yes' ? t('common.yes') : text }];
    });
    if (rows.length === 0) return null;
    return (
      <dl className="mt-2 space-y-1.5">
        {rows.map((row) => (
          <div key={row.key}>
            <dt className="text-[11px] text-muted-foreground">{row.label}</dt>
            <dd className="whitespace-pre-wrap text-sm">{row.text}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      <p className="text-xs text-muted-foreground">
        {t(actualRoute || lockAirports ? 'tickets.route.confirmAsFlown' : 'tickets.stepHint')}
      </p>
      <DynamicForm
        fields={fields}
        defaultValues={payload}
        submitLabel={submitLabel}
        bypassFieldEdit={bypassFieldEdit}
        isSubmitting={isSubmitting}
        serverErrors={serverErrors}
        comfortable={comfortable}
        excludeTicketId={excludeTicketId}
        fixedConditions={fixedConditions}
        lockAirports={lockAirports}
        actualRoute={actualRoute}
        onSubmit={onSubmit}
      />
      {showPhotoHint && <p className="text-xs text-muted-foreground">{t('tickets.stepPhoto')}</p>}
    </div>
  );
}
