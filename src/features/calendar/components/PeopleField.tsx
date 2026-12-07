import { useMemo, useState } from 'react';
import type { CalendarPerson } from '../api';
import { Input } from '@/shared/components/ui/input';
import { useT } from '@/shared/hooks/useT';

interface Props {
  people: CalendarPerson[];
  selected: string[];
  meId?: string;
  onChange: (ids: string[]) => void;
}

export function PeopleField({ people, selected, meId, onChange }: Props) {
  const t = useT();
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const chosen = selected.map((id) => byId.get(id)).filter((person): person is CalendarPerson => person !== undefined);
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? people
        .filter((person) => !selected.includes(person.id))
        .filter((person) => `${person.full_name} ${person.role_name}`.toLowerCase().includes(needle))
        .slice(0, 8)
    : [];

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{t('calendar.people')}</span>
        {meId && (
          <button type="button" className="text-xs font-semibold text-primary" onClick={() => toggle(meId)}>
            {selected.includes(meId) ? t('calendar.meOff') : t('calendar.me')}
          </button>
        )}
      </div>
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {chosen.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary"
                onClick={() => toggle(person.id)}
              >
                {person.full_name} ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        aria-label={t('calendar.searchPeople')}
        placeholder={t('calendar.searchPeople')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {needle && (
        <ul className="max-h-40 overflow-auto rounded-md border border-border">
          {matches.length === 0 ? (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">{t('calendar.peopleEmpty')}</li>
          ) : (
            matches.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  className="flex w-full items-baseline justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-secondary"
                  onClick={() => {
                    toggle(person.id);
                    setQuery('');
                  }}
                >
                  <span className="truncate">{person.full_name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{person.role_name}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
