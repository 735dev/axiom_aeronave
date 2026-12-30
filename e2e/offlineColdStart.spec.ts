import { expect, test, type Page } from '@playwright/test';
import { createWorld, login } from './support/world';

test.use({ viewport: { width: 360, height: 740 }, actionTimeout: 8000 });

const NOTICE = /Lo que ves se guardó en este teléfono/;
const rows = (page: Page) => page.locator('a[href^="/tickets/"]');

test.beforeAll(async () => {
  await createWorld();
});

/** El teléfono queda listo cuando ya guardó las pantallas, la lista y las opciones del gasto. */
async function readyForOffline(page: Page) {
  await expect(rows(page).first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          ['currencies', 'expense_concepts'].every((c) => localStorage.getItem(`catalog-options:${c}`)),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
}

const savedReads = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('aeronaves-lecturas');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('responses').objectStore('responses').count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

test('arranca sin señal, abre lo no visitado y registra un gasto que se envía al volver', async ({
  page,
  context,
}) => {
  await login(page, 'super@transvalor.com');
  await readyForOffline(page);
  await context.setOffline(true);

  // Pantalla que nunca se abrió, con la aplicación recargada desde cero.
  await page.goto('/calendario');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  // La última lista, con la fecha de cuándo se guardó.
  await page.goto('/tickets');
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByText(NOTICE)).toBeVisible();

  // Un ticket que nunca se abrió.
  const href = await rows(page).first().getAttribute('href');
  await page.goto(href!);
  await expect(page.getByRole('heading', { name: 'Pasos y decisiones' })).toBeVisible();
  await expect(page.getByText(NOTICE)).toBeVisible();

  // El gasto completo: concepto y moneda salen de lo guardado.
  await page.goto('/tickets');
  await page.getByRole('button', { name: 'Nuevo ticket' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^Gasto/ }).click();
  const pick = async (name: string, option: RegExp) => {
    await dialog.locator(`input[name="${name}"] + button`).click();
    await page.getByRole('option', { name: option }).first().click();
  };
  await dialog.locator('input[name="amount"]').fill('45');
  await pick('concept', /^Combustible$/);
  await pick('currency', /USD|Dólar/);
  await dialog.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page.getByText(/Sin señal/).first()).toBeVisible();

  // Sigue en el teléfono después de cerrar y volver a abrir.
  await page.goto('/tickets');
  await expect(page.getByRole('button', { name: 'Pendientes de envío' })).toHaveText('1');

  await context.setOffline(false);
  await expect(page.getByText(/sincronizado/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pendientes de envío' })).toBeHidden();
  await expect(page.getByText(NOTICE)).toBeHidden();
});

test('al cerrar la sesión no quedan tickets guardados en el teléfono', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await readyForOffline(page);
  await expect.poll(() => savedReads(page)).toBeGreaterThan(0);
  await page.getByRole('banner').getByRole('button').last().click();
  await page.getByText('Cerrar sesión').click();
  await page.waitForURL('**/login');
  expect(await savedReads(page)).toBe(0);
});
