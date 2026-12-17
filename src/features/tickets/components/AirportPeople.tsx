import { Switch } from '@/shared/components/ui/switch';
import { useT } from '@/shared/hooks/useT';
import type { RoutePoint } from '../utils/passengerMode';
import { personVisits } from '../utils/passengerMode';

interface PersonAtAirport {
  id: string;
  full_name: string;
  document?: string;
  boards_at?: string;
  boards_slot?: string;
  alights_at?: string;
  alights_slot?: string;
  leg?: string;
}

/** Personas ya elegidas que suben o bajan en este aeropuerto. */
export function AirportPeople({
  pointId,
  people,
  points,
  readOnly,
  heading,
  legend,
  isChecked,
  onToggle,
}: {
  pointId: string;
  people: readonly PersonAtAirport[];
  points: RoutePoint[];
  readOnly?: boolean;
  heading?: string;
  legend?: string;
  isChecked?: (person: PersonAtAirport) => boolean;
  onToggle: (personId: string, on: boolean) => void;
}) {
  const t = useT();
  const named = people.filter((person) => person.full_name.trim());
  return (
    <div className="grid gap-1">
      {heading ? <p className="text-sm font-medium">{heading}</p> : null}
      <fieldset className="grid gap-1" disabled={readOnly}>
      <legend className="text-xs text-muted-foreground">{legend ?? t('passengers.atAirport')}</legend>
      {named.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('passengers.atAirportEmpty')}</p>
      ) : (
        named.map((person) => {
          const checked = isChecked ? isChecked(person) : personVisits(person, points, pointId);
          return (
            <label
              key={person.id}
              className="flex min-h-11 items-center justify-between gap-3 text-sm"
            >
              <span className="min-w-0 truncate">
                {person.full_name}
                {person.document ? (
                  <span className="text-muted-foreground"> · {person.document}</span>
                ) : null}
              </span>
              <Switch
                aria-label={person.full_name}
                checked={checked}
                disabled={readOnly}
                onChange={(on) => onToggle(person.id, on)}
              />
            </label>
          );
        })
      )}
      </fieldset>
    </div>
  );
}
