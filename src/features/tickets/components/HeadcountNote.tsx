import { useWatch } from 'react-hook-form';
import { headcountTotal } from '../utils/operationRules';
import { useT } from '@/shared/hooks/useT';

/** Live sum of the three age groups. The stored total is `passengers`. */
export function HeadcountNote() {
  const t = useT();
  const adults = useWatch({ name: 'passengers_adults' });
  const minors = useWatch({ name: 'passengers_minors' });
  const seniors = useWatch({ name: 'passengers_seniors' });
  const total = headcountTotal(adults, minors, seniors);
  if (total === null) return null;
  return <p className="mt-1 text-xs text-muted-foreground">{t('tickets.boarding.total', { count: total })}</p>;
}
