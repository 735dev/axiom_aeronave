import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useController, useFormContext, useWatch } from 'react-hook-form';
import { Select } from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { useAppSelector } from '@/shared/store/hooks';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';
import { FieldOption } from '../types/ticket.types';
import { jascOptions } from '../utils/reportAta';

const MANUAL = '__manual_ata__';

export function AtaCodeField({
  name,
  label,
  chapters,
  disabled,
  comfortable,
}: {
  name: string;
  label: string;
  chapters: FieldOption[];
  disabled?: boolean;
  comfortable?: boolean;
}) {
  const t = useT();
  const locale = useAppSelector((state) => state.lang.current === 'en' ? 'en' : 'es');
  const { control, getValues, setValue } = useFormContext();
  const { field, fieldState } = useController({ name, control });
  const chapter = useWatch({ name: 'ata_chapter', control });
  const value = typeof field.value === 'string' ? field.value : '';
  const [manualSelected, setManualSelected] = useState(false);
  const id = useId();
  const manualId = useId();
  const allCodes = useMemo(() => jascOptions(chapters, '', locale), [chapters, locale]);
  const available = chapter ? allCodes.filter((option) => option.value.startsWith(String(chapter))) : allCodes;
  const known = allCodes.find((option) => option.value === value);
  const noJascCodes = Boolean(chapter) && available.length === 0;
  const manual = noJascCodes || manualSelected || Boolean(value && !known);
  // Preserve a previously recorded value until the user actually changes its chapter.
  const previousChapter = useRef(chapter);
  useEffect(() => {
    if (previousChapter.current === chapter) return;
    previousChapter.current = chapter;
    const current = getValues(name);
    if (chapter && current && allCodes.some((option) => option.value === current) && !String(current).startsWith(String(chapter))) {
      setValue(name, '', { shouldDirty: true, shouldValidate: true });
    }
  }, [chapter, name, getValues, setValue, allCodes]);

  const options = known && !available.some((option) => option.value === value)
    ? [known, ...available]
    : available;
  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={noJascCodes ? manualId : id} className={cn('block', comfortable && 'text-base')}>{label}</Label>
      {!noJascCodes && <Select
        id={id}
        aria-label={label}
        className={controlClass}
        searchable
        searchPlaceholder={t('tickets.report.ataSearch')}
        searchEmpty={t('tickets.report.ataEmpty')}
        disabled={disabled}
        name={manual ? undefined : field.name}
        ref={manual ? undefined : field.ref}
        value={manual ? MANUAL : value}
        onBlur={field.onBlur}
        onChange={(event) => {
          const next = event.target.value;
          setManualSelected(next === MANUAL);
          if (next === MANUAL) {
            field.onChange('');
            return;
          }
          field.onChange(next);
          if (next && !chapter) setValue('ata_chapter', next.slice(0, 2), { shouldDirty: true, shouldValidate: true });
        }}
      >
        <option value="">{t('common.optional')}</option>
        <option value={MANUAL}>{t('tickets.report.ataManual')}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select>}
      {manual && (
        <div className="space-y-1">
          {!noJascCodes && <Label htmlFor={manualId}>{t('tickets.report.ataManualLabel')}</Label>}
          <Input
            id={manualId}
            name={field.name}
            ref={field.ref}
            value={value}
            className={controlClass}
            disabled={disabled}
            placeholder={chapter ? `${chapter}-XX-XX` : "XX-XX-XX"}
            onBlur={field.onBlur}
            onChange={(event) => field.onChange(event.target.value)}
          />
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t(noJascCodes ? 'tickets.report.ataNoJasc' : 'tickets.report.ataSource')}</p>
      {fieldState.error && <small className="block text-destructive">{t(fieldState.error.message ?? 'errors.invalid')}</small>}
    </div>
  );
}
