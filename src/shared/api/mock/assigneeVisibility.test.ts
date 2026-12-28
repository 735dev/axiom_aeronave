import { expect, it } from 'vitest';
import { loginAs } from '@/test/mockApi';

it('avisa cuando el responsable no puede ver el ticket, solo a quien ve el expediente completo', () => {
  const su = loginAs('super@transvalor.com');
  const users = su.get('/users/', { limit: '50' }).data.data as { id: string; email: string }[];
  const idOf = (email: string) => users.find((user) => user.email === email)!.id;
  const expense = (assignee: string) =>
    su.post('/tickets/', {
      type_code: 'expense',
      parent_id: 'op-4',
      assigned_user_id: idOf(assignee),
      payload: { concept: 'fuel', amount: 10, currency: 'USD' },
    }).data.id as string;
  const seen = (id: string) => su.get(`/tickets/${id}/`).data.assignee_can_view;

  expect(seen(expense('avsec@transvalor.com'))).toBe(false);
  expect(seen(expense('admin@transvalor.com'))).toBe(true);
});
