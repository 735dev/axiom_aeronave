import { expect, test } from '@playwright/test';
import { createWorld, login, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});

test('los tres formatos del vuelo salen en una hoja cada uno', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await page.goto(`/tickets/${w.operationId}`);
  await page.getByTestId('flight-formats').click();
  await expect(page.getByTestId('format-air')).toContainText('Número de Control');
  const aircraft = /YV\d{4}/;

  for (const [button, format] of [
    ['Operaciones aéreas', 'air'],
    ['Operaciones en tierra', 'ground'],
    ['Egresos por viaje', 'expenses'],
  ] as const) {
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByTestId(`format-${format}`)).toContainText(aircraft);
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      path: test.info().outputPath(`${format}.pdf`),
    });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  }
});
