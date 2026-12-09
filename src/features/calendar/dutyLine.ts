import type { CalendarEvent } from './api';

export function dutyLine(event: CalendarEvent, noUser: string, count: (n: number) => string): string {
  const duties = event.duties ?? [];
  if (duties.length === 0) {
    return (event.assignees ?? []).map((person) => person.full_name).join(', ');
  }
  const names = [...new Set(duties.map((duty) => duty.full_name || noUser))];
  const who = names.slice(0, 2).join(', ');
  if (duties.length === 1) {
    return `${who} · ${duties[0]?.pending[0] || duties[0]?.step_name || ''}`;
  }
  return `${who} · ${count(duties.length)}`;
}

export function uncovered(event: CalendarEvent): boolean {
  return (event.duties ?? []).some((duty) => !duty.full_name);
}
