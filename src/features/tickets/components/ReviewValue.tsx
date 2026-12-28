import type { ExtractedField, FieldDef } from '../types/ticket.types';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { Input } from '@/shared/components/ui/input';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

interface Props {
  field: ExtractedField;
  definition: FieldDef | undefined;
  value: string;
  onChange: (value: string) => void;
}

/** Un dato leído, por corregir. Lo que sale de una lista se elige por su nombre, no por su código. */
export function ReviewValue({ field, definition, value, onChange }: Props) {
  const t = useT();
  const catalog = useCatalogOptions(definition?.catalog);
  const className = cn('data', field.confidence !== 'high' && 'border-warning bg-warning/5');

  if (definition?.type === 'select') {
    const options = definition.catalog ? catalog : (definition.options ?? []);
    return (
      <Select
        className={className}
        name={`review-${field.key}`}
        aria-label={field.label}
        value={value}
        searchable={options.length > 8}
        onChange={(e) => onChange(e.target.value)}
      >
        {field.confidence === 'unlisted' && <option value="">{t('common.optional')}</option>}
        {value && !options.some((o) => o.value === value) && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <Input
      type={definition?.type === 'date' ? 'date' : 'text'}
      className={className}
      value={value}
      data-testid={`review-${field.key}`}
      aria-label={field.label}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
