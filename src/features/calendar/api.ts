import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult } from '@/shared/api/types';

export interface CalendarAssignee {
  id: string;
  full_name: string;
}

export interface CalendarDuty {
  step_code: string;
  step_name: string;
  role_code: string;
  role_name: string;
  user_id?: string | null;
  full_name?: string | null;
  pending: string[];
}

export interface CalendarGap {
  role_code: string;
  role_name: string;
}

export interface CalendarPerson {
  id: string;
  full_name: string;
  role_name: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at?: string | null;
  remind_minutes?: number | null;
  notes?: string | null;
  ticket_id?: string | null;
  ticket_status_code?: string | null;
  ticket_status_name?: string | null;
  ticket_status_color?: string | null;
  aircraft_code?: string | null;
  blocks_aircraft?: boolean;
  created_by_name: string;
  reminded_at?: string | null;
  assignees?: CalendarAssignee[];
  duties?: CalendarDuty[];
  gaps?: CalendarGap[];
}

export interface CalendarEventInput {
  title: string;
  starts_at: string;
  remind_minutes: number | null;
  notes?: string | null;
  ticket_id?: string | null;
  ends_at?: string | null;
  aircraft_code?: string | null;
  blocks_aircraft?: boolean;
  assignee_ids?: string[];
}

export async function getCalendarEvents(start: string, end: string): Promise<ApiResult<CalendarEvent[]>> {
  try {
    const res = await apiAxios.get({ url: `/calendar/?${qs({ start, end })}` });
    if (isSuccessfully(res.status, res.data)) return { ok: true, data: res.data as CalendarEvent[] };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createCalendarEvent(input: CalendarEventInput): Promise<ApiResult<CalendarEvent>> {
  try {
    const res = await apiAxios.post({ url: '/calendar/', data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateCalendarEvent(
  id: string,
  input: { assignee_ids: string[] },
): Promise<ApiResult<CalendarEvent>> {
  try {
    const res = await apiAxios.patch({ url: `/calendar/${id}/`, data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getCalendarPeople(): Promise<ApiResult<CalendarPerson[]>> {
  try {
    const res = await apiAxios.get({ url: '/calendar/people/' });
    if (isSuccessfully(res.status, res.data)) return { ok: true, data: res.data as CalendarPerson[] };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function deleteCalendarEvent(id: string): Promise<ApiResult<null>> {
  try {
    const res = await apiAxios.delete({ url: `/calendar/${id}/` });
    if (isSuccessfully(res.status, res.data)) return { ok: true, data: null };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export function eventStart(date: string, time: string): string {
  const clock = time || '09:00';
  return new Date(`${date}T${clock}:00`).toISOString();
}
