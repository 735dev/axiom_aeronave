import { useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarEvent } from '../api';
import { dutyLine, uncovered } from '../dutyLine';
import {
  HOUR_PX,
  addDays,
  clockLabel,
  eventsOnDay,
  localDateInput,
  monthGrid,
  placeEvents,
  sameDay,
  startOfDay,
  startOfWeek,
  type CalendarView,
} from '../grid';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

interface Props {
  view: CalendarView;
  anchor: Date;
  events: CalendarEvent[];
  locale: string;
  weekStartsOn: 0 | 1;
  canCreate: boolean;
  /** Día usable para una operación nueva. El pasado no. */
  canUseDay?: (day: Date) => boolean;
  onCreate: (day: Date, time: string) => void;
  onOpen: (event: CalendarEvent) => void;
  onOpenDay: (day: Date) => void;
}

const MONTH_VISIBLE = 3;

function pad(hour: number): string {
  return String(hour).padStart(2, '0');
}



function headingDate(day: Date, locale: string): string {
  const label = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(day);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function CalendarBoard(props: Props) {
  if (props.view === 'month') return <MonthGrid {...props} />;
  if (props.view === 'agenda') return <AgendaList {...props} />;
  return <TimeGrid {...props} />;
}

function MonthGrid({ anchor, events, locale, weekStartsOn, canCreate, canUseDay, onCreate, onOpen, onOpenDay }: Props) {
  const t = useT();
  const days = monthGrid(anchor, weekStartsOn);
  const today = new Date();
  const weekdays = days.slice(0, 7).map((day) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(day).replace('.', ''),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-border" data-testid="calendar-board">
      <div className="grid grid-cols-7 border-b border-border">
        {weekdays.map((label) => (
          <div key={label} className="px-2 py-2 text-center font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {days.map((day) => {
          const items = eventsOnDay(events, day);
          const shown = items.slice(0, MONTH_VISIBLE);
          const extra = items.length - shown.length;
          const inMonth = day.getMonth() === anchor.getMonth();
          const isToday = sameDay(day, today);
          const long = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(day);
          return (
            <div
              key={localDateInput(day)}
              className={cn(
                'flex min-h-0 flex-col gap-0.5 border-b border-r border-border p-1',
                !inMonth && 'bg-foreground/[0.035]',
                canCreate && 'cursor-pointer',
              )}
              onClick={() => {
                if (canCreate && (canUseDay?.(day) ?? true)) onCreate(day, '09:00');
              }}
            >
              <button
                type="button"
                className={cn(
                  'ml-auto flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-semibold',
                  isToday ? 'bg-primary text-primary-foreground' : inMonth ? 'text-foreground' : 'text-muted-foreground',
                )}
                aria-label={items.length > 0 ? `${long}. ${t('calendar.count', { n: items.length })}` : long}
                aria-current={isToday ? 'date' : undefined}
                onClick={(click) => {
                  click.stopPropagation();
                  onOpenDay(day);
                }}
              >
                {day.getDate()}
              </button>
              {shown.map((item) => (
                <EventChip key={item.id} event={item} locale={locale} onOpen={onOpen} />
              ))}
              {extra > 0 && (
                <button
                  type="button"
                  className="truncate px-1 text-left text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  onClick={(click) => {
                    click.stopPropagation();
                    onOpenDay(day);
                  }}
                >
                  {t('calendar.more', { n: extra })}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventChip({
  event,
  locale,
  onOpen,
}: {
  event: CalendarEvent;
  locale: string;
  onOpen: (event: CalendarEvent) => void;
}) {
  const t = useT();
  const line = dutyLine(event, t('calendar.noUser'), (n) => t('calendar.pendingCount', { n }));
  const open = uncovered(event);
  return (
    <button
      type="button"
      data-event
      className={cn(
        'flex w-full flex-col gap-0.5 rounded-md border-l-2 px-1.5 py-1 text-left leading-tight',
        event.ticket_status_code === 'flight_blocked' || event.blocks_aircraft
          ? 'border-destructive bg-destructive/15 text-destructive'
          : open
          ? 'border-warning bg-warning/15 text-warning'
          : event.ticket_id
            ? 'border-info bg-info/15 text-info'
            : 'border-primary bg-primary/15 text-primary',
      )}
      title={line || event.title}
      onClick={(click) => {
        click.stopPropagation();
        onOpen(event);
      }}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span className="hidden shrink-0 font-mono text-[10px] tabular-nums sm:inline">
          {clockLabel(event.starts_at, locale)}
        </span>
        <span className="truncate text-[11px] font-semibold">{event.title}</span>
      </span>
      {event.ticket_status_code === 'flight_blocked' && <span className="text-[10px] font-semibold">{event.ticket_status_name}</span>}
      {line && <span className="truncate text-[10px] font-medium opacity-90">{line}</span>}
    </button>
  );
}

function TimeGrid({ view, anchor, events, locale, weekStartsOn, canCreate, canUseDay, onCreate, onOpen }: Props) {
  const t = useT();
  const lineOf = (event: CalendarEvent) =>
    dutyLine(event, t('calendar.noUser'), (n) => t('calendar.pendingCount', { n }));
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());
  const days = view === 'day' ? [startOfDay(anchor)] : Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(anchor, weekStartsOn), index));

  useEffect(() => {
    scroller.current?.scrollTo({ top: 7 * HOUR_PX - 8 });
  }, [view, anchor]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const columns = `4.5rem repeat(${days.length}, minmax(8rem, 1fr))`;

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto border-t border-border" data-testid="calendar-board">
      <div className={view === 'week' ? 'min-w-[760px]' : 'min-w-0'}>
        <div className="sticky top-0 z-20 grid border-b border-border bg-card" style={{ gridTemplateColumns: columns }}>
          <div />
          {days.map((day) => {
            const isToday = sameDay(day, now);
            return (
              <div key={localDateInput(day)} className="border-l border-border px-2 py-2 text-center">
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  {new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(day).replace('.', '')}
                </div>
                <div
                  className={cn(
                    'mx-auto mt-1 flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold',
                    isToday && 'bg-primary text-primary-foreground',
                  )}
                >
                  {day.getDate()}
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div>
            {Array.from({ length: 24 }, (_, hour) => (
              <div key={hour} className="relative border-b border-border/60" style={{ height: HOUR_PX }}>
                {hour > 0 && (
                  <span className="absolute -top-2 right-2 bg-background px-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                    {pad(hour)}:00
                  </span>
                )}
              </div>
            ))}
          </div>
          {days.map((day) => {
            const placed = placeEvents(events, day);
            const nowTop = sameDay(day, now) ? ((now.getHours() * 60 + now.getMinutes()) / (24 * 60)) * 24 * HOUR_PX : null;
            return (
              <div key={localDateInput(day)} className="relative border-l border-border">
                {Array.from({ length: 24 }, (_, hour) => {
                  const time = `${pad(hour)}:00`;
                  const label = new Intl.DateTimeFormat(locale, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                    hourCycle: 'h23',
                  }).format(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour));
                  if (!canCreate || (canUseDay && !canUseDay(day))) {
                    return <div key={hour} className="border-b border-border/60" style={{ height: HOUR_PX }} />;
                  }
                  return (
                    <button
                      key={hour}
                      type="button"
                      className="block w-full border-b border-border/60 hover:bg-primary/5"
                      style={{ height: HOUR_PX }}
                      aria-label={t('calendar.addAt', { when: label })}
                      onClick={() => onCreate(day, time)}
                    />
                  );
                })}
                {nowTop !== null && (
                  <div className="pointer-events-none absolute left-0 right-0 z-30" style={{ top: nowTop }}>
                    <div className="relative border-t-2 border-primary">
                      <span className="absolute -left-1 -top-1.5 h-3 w-3 rounded-full bg-primary" />
                    </div>
                  </div>
                )}
                {placed.map((item) => (
                  <button
                    key={item.event.id}
                    type="button"
                    data-event
                    className={cn(
                      'absolute z-10 overflow-hidden rounded-md border-l-2 px-1.5 py-0.5 text-left text-[11px] leading-tight',
                      item.event.ticket_status_code === 'flight_blocked' || item.event.blocks_aircraft
                        ? 'border-destructive bg-destructive/20 text-destructive'
                        : uncovered(item.event)
                        ? 'border-warning bg-warning/20 text-warning hover:bg-warning/30'
                        : item.event.ticket_id
                          ? 'border-info bg-info/20 text-info hover:bg-info/30'
                          : 'border-primary bg-primary/20 text-primary hover:bg-primary/30',
                    )}
                    style={{
                      top: item.top,
                      height: item.height,
                      left: `calc(${(item.column / item.columns) * 100}% + 2px)`,
                      width: `calc(${100 / item.columns}% - 4px)`,
                    }}
                    onClick={() => onOpen(item.event)}
                  >
                    <span className="font-mono tabular-nums">{clockLabel(item.event.starts_at, locale)}</span>{' '}
                    <span className="font-semibold">{item.event.title}</span>
                    {item.event.ticket_status_code === 'flight_blocked' && <span className="block font-semibold">{item.event.ticket_status_name}</span>}
                    {lineOf(item.event) && (
                      <span className="block truncate font-normal opacity-80">{lineOf(item.event)}</span>
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AgendaList({ events, locale, onOpen }: Props) {
  const t = useT();
  const lineOf = (event: CalendarEvent) =>
    dutyLine(event, t('calendar.noUser'), (n) => t('calendar.pendingCount', { n }));
  const groups = useMemo(() => {
    const map = new Map<string, { day: Date; events: CalendarEvent[] }>();
    for (const item of events) {
      const day = startOfDay(new Date(item.starts_at));
      if (Number.isNaN(day.getTime())) continue;
      const key = localDateInput(day);
      const group = map.get(key) ?? { day, events: [] };
      group.events.push(item);
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => a.day.getTime() - b.day.getTime());
  }, [events]);

  if (groups.length === 0) {
    return (
      <p className="border-t border-border px-4 py-8 text-sm text-muted-foreground" data-testid="calendar-board">
        {t('calendar.agendaEmpty')}
      </p>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto border-t border-border" data-testid="calendar-board">
      <ul>
        {groups.map((group) => (
          <li key={localDateInput(group.day)} className="grid gap-2 border-b border-border px-4 py-3 sm:grid-cols-[11rem_1fr]">
            <p className="text-sm font-semibold">
              {headingDate(group.day, locale)}
            </p>
            <ul className="space-y-1">
              {group.events
                .slice()
                .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
                .map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left hover:bg-secondary"
                      onClick={() => onOpen(item)}
                    >
                      <span className="w-14 shrink-0 font-mono text-sm tabular-nums text-muted-foreground">
                        {clockLabel(item.starts_at, locale)}
                      </span>
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', item.ticket_status_code === 'flight_blocked' || item.blocks_aircraft ? 'bg-destructive' : item.ticket_id ? 'bg-info' : 'bg-primary')} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{item.title}</span>
                        {item.ticket_status_code === 'flight_blocked' && <span className="block text-xs font-semibold text-destructive">{item.ticket_status_name}</span>}
                        {lineOf(item) && (
                          <span className={cn('block truncate text-xs', uncovered(item) ? 'text-warning' : 'text-muted-foreground')}>
                            {lineOf(item)}
                          </span>
                        )}
                        {item.notes && <span className="block truncate text-xs text-muted-foreground">{item.notes}</span>}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
