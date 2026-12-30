import { useEffect, useMemo, useState } from 'react';
import { useReloadOnSync } from '@/shared/offline/syncEvents';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  CalendarEvent,
  CalendarPerson,
  createCalendarEvent,
  deleteCalendarEvent,
  eventStart,
  getCalendarEvents,
  getCalendarPeople,
  updateCalendarEvent,
} from '../api';
import { CalendarBoard } from '../components/CalendarBoard';
import { PeopleField } from '../components/PeopleField';
import { addDays, addMonths, localDateInput, rangeTitle, visibleRange, type CalendarView } from '../grid';
import { caracasDayKey } from '@/features/tickets/utils/operationRules';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { useCan } from '@/shared/hooks/useCan';
import { useMobileNav } from '@/shared/hooks/useMobileNav';
import { useT } from '@/shared/hooks/useT';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useAppSelector } from '@/shared/store/hooks';
import { formatDateTime } from '@/shared/utils/formatters';
import { notify } from '@/shared/utils/notify';
import { cn } from '@/shared/utils/cn';

const VIEWS: CalendarView[] = ['day', 'week', 'month', 'agenda'];

function reminderLabel(minutes: number | null | undefined, t: (key: string) => string): string {
  if (minutes === null || minutes === undefined) return t('calendar.none');
  if (minutes === 0) return t('calendar.atStart');
  if (minutes === 60) return t('calendar.hour');
  if (minutes === 1440) return t('calendar.day');
  if (minutes === 2880) return t('calendar.twoDays');
  return `${minutes} min`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function samePeople(ids: string[], assigned: { id: string }[]): boolean {
  const current = assigned.map((person) => person.id);
  return ids.length === current.length && ids.every((id) => current.includes(id));
}

export function CalendarPage() {
  const t = useT();
  const lang = useAppSelector((state) => state.lang.current);
  const locale = lang === 'es' ? 'es-VE' : 'en-US';
  const weekStartsOn: 0 | 1 = lang === 'en' ? 0 : 1;
  const { can } = useCan();
  const manage = can(PERMISSIONS.calendarManage);
  const { showsBar } = useMobileNav();
  const [view, setView] = useState<CalendarView>('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [remind, setRemind] = useState('60');
  const [notes, setNotes] = useState('');
  const [aircraft, setAircraft] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('18:00');
  const [blocks, setBlocks] = useState(false);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const tails = useCatalogOptions(manage ? 'aircrafts' : undefined);
  const [people, setPeople] = useState<CalendarPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(false);
  const me = useAppSelector((state) => state.auth.user);

  useEffect(() => {
    const { start, end } = visibleRange(view, anchor, weekStartsOn);
    let cancelled = false;
    void getCalendarEvents(start.toISOString(), end.toISOString()).then((res) => {
      if (cancelled) return;
      if (res.ok) setEvents(res.data);
      else notify.fromApiError(res);
    });
    return () => {
      cancelled = true;
    };
  }, [view, anchor, weekStartsOn, revision]);
  useReloadOnSync(() => setRevision((n) => n + 1));

  useEffect(() => {
    if (!manage) return;
    let cancelled = false;
    void getCalendarPeople().then((res) => {
      if (!cancelled && res.ok) setPeople(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [manage]);

  const roster = useMemo(() => {
    if (!me || people.some((person) => person.id === me.id)) return people;
    return [{ id: me.id, full_name: me.full_name || me.email, role_name: me.role_name }, ...people];
  }, [people, me]);

  const todayKey = caracasDayKey(new Date());
  const shown = useMemo(() => {
    const upcoming = events.filter((event) => {
      const when = new Date(event.starts_at);
      if (Number.isNaN(when.getTime())) return false;
      return caracasDayKey(when) >= todayKey;
    });
    if (!mine || !me) return upcoming;
    return upcoming.filter((event) => (event.duties ?? []).some((duty) => duty.user_id === me.id));
  }, [events, mine, me, todayKey]);
  const canUseDay = (day: Date) => caracasDayKey(day) >= todayKey;

  const emptyAreas = useMemo(() => {
    const names = new Map<string, string>();
    for (const event of events) {
      for (const gap of event.gaps ?? []) {
        if (!names.has(gap.role_code)) names.set(gap.role_code, gap.role_name);
      }
    }
    return [...names.values()];
  }, [events]);

  function shift(direction: -1 | 1) {
    setAnchor((current) => {
      if (view === 'month' || view === 'agenda') return addMonths(current, direction);
      if (view === 'week') return addDays(current, 7 * direction);
      return addDays(current, direction);
    });
  }

  function openCreate(day: Date, clock: string) {
    if (!canUseDay(day)) {
      notify.toast.warning(t('calendar.past'));
      return;
    }
    setTitle('');
    setNotes('');
    setDate(localDateInput(day));
    setTime(clock);
    setRemind('60');
    setAircraft('');
    setEndDate('');
    setEndTime('18:00');
    setBlocks(false);
    setAssigneeIds([]);
    setCreating(true);
  }

  function openEvent(event: CalendarEvent) {
    setAssigneeIds((event.assignees ?? []).map((person) => person.id));
    setSelected(event);
  }

  async function save() {
    if (date < todayKey || (endDate !== '' && endDate < todayKey)) {
      notify.toast.warning(t('calendar.past'));
      return;
    }
    if (blocks && !aircraft.trim()) {
      notify.toast.warning(t('calendar.needTail'));
      return;
    }
    if (blocks && !endDate) {
      notify.toast.warning(t('calendar.needEnd'));
      return;
    }
    setBusy(true);
    const res = await createCalendarEvent({
      title: title.trim(),
      starts_at: eventStart(date, time),
      ends_at: endDate ? eventStart(endDate, endTime || '18:00') : null,
      remind_minutes: remind === '' ? null : Number(remind),
      notes: notes.trim() || null,
      aircraft_code: aircraft.trim() ? aircraft.trim().toUpperCase() : null,
      blocks_aircraft: blocks,
      assignee_ids: assigneeIds,
    });
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.saved'));
    setCreating(false);
    setRevision((value) => value + 1);
  }

  async function savePeople() {
    if (!selected) return;
    setBusy(true);
    const res = await updateCalendarEvent(selected.id, { assignee_ids: assigneeIds });
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.saved'));
    setSelected(res.data);
    setAssigneeIds((res.data.assignees ?? []).map((person) => person.id));
    setRevision((value) => value + 1);
  }

  async function remove(id: string) {
    const res = await deleteCalendarEvent(id);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('calendar.deleted'));
    setSelected(null);
    setRevision((value) => value + 1);
  }

  const heading = capitalize(rangeTitle(view, anchor, locale, weekStartsOn));
  const viewLabel: Record<CalendarView, string> = {
    day: t('calendar.viewDay'),
    week: t('calendar.viewWeek'),
    month: t('calendar.viewMonth'),
    agenda: t('calendar.viewAgenda'),
  };

  return (
    <section className={cn('flex flex-col', showsBar ? 'h-[calc(100dvh-9rem)]' : 'h-[calc(100dvh-4rem)]')}>
      <header className="flex flex-wrap items-center gap-2 px-3 py-3 md:px-4">
        <div className="flex items-center gap-1">
          <Button type="button" size="sm" variant="outline" onClick={() => setAnchor(new Date())}>
            {t('calendar.today')}
          </Button>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={t('calendar.prev')} onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={t('calendar.next')} onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold md:text-xl">{heading}</h1>
        <div className="inline-flex rounded-full border border-border p-0.5" role="tablist" aria-label={t('calendar.title')}>
          {VIEWS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={view === item}
              className={cn(
                'h-8 rounded-full px-3 text-[13px] font-semibold',
                view === item ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setView(item)}
            >
              {viewLabel[item]}
            </button>
          ))}
        </div>
        {me && (
          <Button
            type="button"
            size="sm"
            variant={mine ? 'default' : 'outline'}
            aria-pressed={mine}
            onClick={() => setMine((value) => !value)}
          >
            {t('calendar.mine')}
          </Button>
        )}
        {manage && (
          <Button type="button" size="sm" onClick={() => openCreate(anchor, '09:00')}>
            {t('calendar.new')}
          </Button>
        )}
      </header>

      {emptyAreas.length > 0 && (
        <p className="mx-3 mb-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning md:mx-4" role="status">
          {t('calendar.emptyAreas', { areas: emptyAreas.join(', ') })}
        </p>
      )}
      {mine && shown.length === 0 && (
        <p className="px-3 pb-2 text-sm text-muted-foreground md:px-4">{t('calendar.mineEmpty')}</p>
      )}

      <CalendarBoard
        view={view}
        anchor={anchor}
        events={shown}
        locale={locale}
        weekStartsOn={weekStartsOn}
        canCreate={manage}
        canUseDay={canUseDay}
        onCreate={openCreate}
        onOpen={openEvent}
        onOpenDay={(day) => {
          setAnchor(day);
          setView('day');
        }}
      />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle className="pr-8 text-left">{t('calendar.new')}</DialogTitle>
          <div className="mt-4 grid gap-3">
            <LabeledField label={t('calendar.eventTitle')}>
              <Input aria-label={t('calendar.eventTitle')} placeholder={t('calendar.eventTitle')} value={title} onChange={(event) => setTitle(event.target.value)} />
            </LabeledField>
            <div className="grid gap-2 sm:grid-cols-2">
              <LabeledField label={t('calendar.date')}>
                <Input aria-label={t('calendar.date')} type="date" min={todayKey} value={date} onChange={(event) => setDate(event.target.value)} />
              </LabeledField>
              <LabeledField label={t('calendar.time')}>
                <Input aria-label={t('calendar.time')} type="time" value={time} onChange={(event) => setTime(event.target.value)} />
              </LabeledField>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <LabeledField label={t('calendar.endDate')}>
                <Input aria-label={t('calendar.endDate')} type="date" min={todayKey} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
              </LabeledField>
              <LabeledField label={t('calendar.endTime')}>
                <Input aria-label={t('calendar.endTime')} type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
              </LabeledField>
            </div>
            <LabeledField label={t('calendar.aircraft')}>
              <select
                className="h-10 rounded-lg border border-input bg-secondary px-3 text-sm"
                aria-label={t('calendar.aircraft')}
                value={aircraft}
                onChange={(event) => setAircraft(event.target.value)}
              >
                <option value="">{t('calendar.none')}</option>
                {tails.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </LabeledField>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={blocks}
                aria-label={t('calendar.blocks')}
                onChange={(event) => setBlocks(event.target.checked)}
              />
              <span>
                {t('calendar.blocks')}
                <span className="mt-0.5 block text-xs text-muted-foreground">{t('calendar.blocksHint')}</span>
              </span>
            </label>
            <LabeledField label={t('calendar.reminder')}>
              <ReminderSelect value={remind} onChange={setRemind} />
            </LabeledField>
            <PeopleField people={roster} selected={assigneeIds} meId={me?.id} onChange={setAssigneeIds} />
            <LabeledField label={t('calendar.notes')}>
              <Input aria-label={t('calendar.notes')} placeholder={t('calendar.notes')} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </LabeledField>
            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setCreating(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="button" size="sm" disabled={busy || !title.trim() || !date} onClick={() => void save()}>
                {t('calendar.save')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent aria-describedby={undefined}>
          {selected && (
            <>
              <DialogTitle className="pr-8 text-left">{selected.title}</DialogTitle>
              <div className="mt-3 space-y-2 text-sm">
                {selected.ticket_status_code === 'flight_blocked' && <p className="rounded-md bg-destructive/10 p-2 font-semibold text-destructive">{selected.ticket_status_name}</p>}
                <p>{formatDateTime(selected.starts_at, lang)}</p>
                {selected.ends_at && <p>{formatDateTime(selected.ends_at, lang)}</p>}
                {selected.aircraft_code && (
                  <p>
                    {selected.aircraft_code}
                    {selected.blocks_aircraft ? ` · ${t('calendar.blocks')}` : ''}
                  </p>
                )}
                <p className="text-muted-foreground">{reminderLabel(selected.remind_minutes, t)}</p>
                {selected.notes && <p>{selected.notes}</p>}
                {(selected.duties ?? []).length > 0 && (
                  <div>
                    <p className="font-semibold">{t('calendar.pendingTitle')}</p>
                    <ul className="mt-1 space-y-1.5">
                      {(selected.duties ?? []).map((duty) => {
                        const files = duty.pending.filter((label) => label !== duty.step_name);
                        return (
                          <li key={duty.step_code}>
                            <span className="font-medium">{duty.full_name || t('calendar.noUser')}</span>
                            <span className="text-muted-foreground"> · {duty.step_name}</span>
                            {files.length > 0 && (
                              <span className="block text-muted-foreground">{files.join(' · ')}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {!manage && (selected.assignees ?? []).length > 0 && (
                  <p>{(selected.assignees ?? []).map((person) => person.full_name).join(', ')}</p>
                )}
                {manage && (
                  <PeopleField people={roster} selected={assigneeIds} meId={me?.id} onChange={setAssigneeIds} />
                )}
                <p className="text-muted-foreground">{selected.created_by_name}</p>
                {selected.ticket_id && (
                  <Link to={`/tickets/${selected.ticket_id}`} className="inline-block text-primary hover:underline">
                    {t('calendar.open')}
                  </Link>
                )}
              </div>
              {manage && (
                <div className="mt-4 flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || samePeople(assigneeIds, selected.assignees ?? [])}
                    onClick={() => void savePeople()}
                  >
                    {t('calendar.savePeople')}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void remove(selected.id)}>
                    {t('calendar.delete')}
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ReminderSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <select
      className="h-10 rounded-lg border border-input bg-secondary px-3 text-sm"
      aria-label={t('calendar.reminder')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{t('calendar.none')}</option>
      <option value="0">{t('calendar.atStart')}</option>
      <option value="60">{t('calendar.hour')}</option>
      <option value="1440">{t('calendar.day')}</option>
      <option value="2880">{t('calendar.twoDays')}</option>
    </select>
  );
}
