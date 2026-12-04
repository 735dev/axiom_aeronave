import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarEvent, createCalendarEvent, deleteCalendarEvent, eventStart, getCalendarEvents } from '../api';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { formatDateTime } from '@/shared/utils/formatters';
import { notify } from '@/shared/utils/notify';

function dayShift(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return day.toISOString();
}

function reminderLabel(minutes: number | null | undefined, t: (key: string) => string): string {
  if (minutes === null || minutes === undefined) return t('calendar.none');
  if (minutes === 0) return t('calendar.atStart');
  if (minutes === 60) return t('calendar.hour');
  if (minutes === 1440) return t('calendar.day');
  if (minutes === 2880) return t('calendar.twoDays');
  return `${minutes} min`;
}

export function CalendarPage() {
  const t = useT();
  const { can } = useCan();
  const manage = can(PERMISSIONS.calendarManage);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [remind, setRemind] = useState('1440');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await getCalendarEvents(dayShift(-7), dayShift(60));
    if (res.ok) setEvents(res.data);
    else notify.fromApiError(res);
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    setBusy(true);
    const res = await createCalendarEvent({
      title: title.trim(),
      starts_at: eventStart(date, time),
      remind_minutes: remind === '' ? null : Number(remind),
      notes: notes.trim() || null,
    });
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.saved'));
    setOpen(false);
    setTitle('');
    setNotes('');
    await load();
  }

  async function remove(id: string) {
    const res = await deleteCalendarEvent(id);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.deleted'));
    await load();
  }

  return (
    <section className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-medium">{t('calendar.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('calendar.subtitle')}</p>
        </div>
        {manage && (
          <Button type="button" size="sm" onClick={() => setOpen((value) => !value)}>
            {t('calendar.new')}
          </Button>
        )}
      </div>

      {open && manage && (
        <div className="grid gap-2 rounded-md border border-border p-3">
          <Input aria-label={t('calendar.eventTitle')} value={title} onChange={(event) => setTitle(event.target.value)} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input aria-label={t('calendar.date')} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            <Input aria-label={t('calendar.time')} type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </div>
          <select
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            aria-label={t('calendar.reminder')}
            value={remind}
            onChange={(event) => setRemind(event.target.value)}
          >
            <option value="">{t('calendar.none')}</option>
            <option value="0">{t('calendar.atStart')}</option>
            <option value="60">{t('calendar.hour')}</option>
            <option value="1440">{t('calendar.day')}</option>
            <option value="2880">{t('calendar.twoDays')}</option>
          </select>
          <Input aria-label={t('calendar.notes')} value={notes} onChange={(event) => setNotes(event.target.value)} />
          <Button type="button" size="sm" disabled={busy || !title.trim() || !date} onClick={() => void save()}>
            {t('calendar.save')}
          </Button>
        </div>
      )}

      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('calendar.empty')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
              <div>
                <p className="font-medium">{event.title}</p>
                <p className="text-sm text-muted-foreground">
                  {formatDateTime(event.starts_at)} · {reminderLabel(event.remind_minutes, t)}
                </p>
                {event.notes && <p className="text-sm">{event.notes}</p>}
                {event.ticket_id && (
                  <Link to={`/tickets/${event.ticket_id}`} className="text-sm text-primary hover:underline">
                    {t('calendar.open')}
                  </Link>
                )}
              </div>
              {manage && (
                <Button type="button" size="sm" variant="outline" onClick={() => void remove(event.id)}>
                  {t('calendar.delete')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
