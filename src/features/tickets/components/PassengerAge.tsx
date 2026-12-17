import { ageGroup, ageReference, rosterAgeCounts } from '../utils/passengerMode';
import { useT } from '@/shared/hooks/useT';

/** Total de la lista y cuántos son adultos, menores o de tercera edad. */
export function PassengerCountLine({
  births,
  day,
}: {
  births: Array<string | undefined>;
  day?: string;
}) {
  const t = useT();
  const counts = rosterAgeCounts(births, day);
  return (
    <p className="text-sm text-muted-foreground" data-testid="passenger-counts">
      {t('passengers.countTotal', { total: counts.total })}
      {' · '}
      {t('passengers.countAdults', { count: counts.adults })}
      {' · '}
      {t('passengers.countMinors', { count: counts.minors })}
      {' · '}
      {t('passengers.countSeniors', { count: counts.seniors })}
      {counts.unknown > 0 && (
        <>
          {' · '}
          {t('passengers.countUnknown', { count: counts.unknown })}
        </>
      )}
    </p>
  );
}

/** Adulto, menor o tercera edad, calculado con el día del vuelo. */
export function PassengerAge({ birth, day }: { birth?: string; day?: string }) {
  const t = useT();
  const known = Boolean(birth && /^\d{4}-\d{2}-\d{2}$/.test(birth));
  const label = known
    ? t(`passengers.group.${ageGroup(birth, ageReference(day))}`)
    : t('passengers.unclassified');
  return (
    <p className="text-xs text-muted-foreground" data-testid="passenger-age">
      {t('passengers.classified')}: {label}
    </p>
  );
}
