import { useState } from 'react';
import { createCalendarEvent, eventStart } from '../api';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  ticketId: string;
  code: string;
  title: string;
  date?: string;
  time?: string;
  inac: boolean;
}

function tomorrow(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

export function ReminderButton({ ticketId, code, title, date, time, inac }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState(inac ? `Permiso INAC · ${code}` : `${code} · ${title}`);
  const [eventDate, setEventDate] = useState(date || tomorrow());
  const [eventTime, setEventTime] = useState(time || '09:00');
  const [remind, setRemind] = useState(inac ? '1440' : '60');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const res = await createCalendarEvent({
      title: eventTitle.trim(),
      starts_at: eventStart(eventDate, eventTime),
      remind_minutes: remind === '' ? null : Number(remind),
      notes: notes.trim() || null,
      ticket_id: ticketId,
    });
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.saved'));
    setOpen(false);
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t('calendar.ticketHint')}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          {t('calendar.fromTicket')}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <LabeledField label={t('calendar.eventTitle')}>
        <Input aria-label={t('calendar.eventTitle')} value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} />
      </LabeledField>
      <div className="grid gap-2 sm:grid-cols-2">
        <LabeledField label={t('calendar.date')}>
          <Input aria-label={t('calendar.date')} type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
        </LabeledField>
        <LabeledField label={t('calendar.time')}>
          <Input aria-label={t('calendar.time')} type="time" value={eventTime} onChange={(event) => setEventTime(event.target.value)} />
        </LabeledField>
      </div>
      <LabeledField label={t('calendar.reminder')}>
      <select
        className="h-10 w-full rounded-lg border border-input bg-secondary px-3 text-sm"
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
      </LabeledField>
      <LabeledField label={t('calendar.notes')}>
        <Input aria-label={t('calendar.notes')} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </LabeledField>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy || !eventTitle.trim() || !eventDate} onClick={() => void save()}>
          {t('calendar.save')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}
