import { expect, test } from '@playwright/test';
import { Api, createWorld, login } from './support/world';

test('el expediente avisa si el responsable no puede verlo', async ({ page }) => {
  test.skip(process.env.E2E_REAL !== '1', 'Asignar a una persona se hace por la API real');
  const { operationId } = await createWorld();
  const su = await Api.as('super@transvalor.com');
  const users = (await su.get('/users/?limit=50')).data.data as { id: string; email: string }[];
  const avsec = users.find((user) => user.email === 'avsec@transvalor.com')!;
  const expense = await su.post('/tickets/', {
    type_code: 'expense',
    parent_id: operationId,
    assigned_user_id: avsec.id,
    payload: { concept: 'ice', amount: 5, currency: 'USD' },
  });

  await login(page, 'super@transvalor.com');
  await page.goto(`/tickets/${expense.data.id}`);
  await expect(page.getByTestId('assignee-blind')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('aviso.png') });
  await page.goto(`/tickets/${operationId}`);
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByTestId('assignee-blind')).toHaveCount(0);
});
