import { expect, test, type Page } from '@playwright/test';
import { REAL, createWorld, login } from './support/world';

/** Navegación interna del router: recargar sin red no serviría la app. */
const goClient = (page: Page, url: string) =>
  page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, url);

test.beforeAll(async () => {
  await createWorld();
});

test.use({ viewport: { width: 360, height: 740 } });

// Solo simulador: aquí se corta la red del navegador; en real no hay API caída que simular.
test.skip(REAL, 'la caída de red se simula solo contra el simulador');

test('al volver la red la cola sincroniza y la lista se refresca sola', async ({
  page,
  context,
}) => {
  // La novedad en hangar no es del piloto: la registra quien ve ese tipo de ticket.
  await login(page, 'super@transvalor.com');
  await page.goto('/tickets?vista=work');
  const rows = page.locator('a[href^="/tickets/"]').filter({ hasText: 'Novedad en hangar' });
  await expect(rows.first()).toBeVisible();
  const before = new Set(await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))).size;

  // Sin señal: un ticket nuevo queda en la cola (navegación interna, sin recargar).
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Nuevo ticket' }).click();
  await page.getByRole('button', { name: /Novedad en hangar/ }).click();
  await page.locator('textarea[name="description"]').fill('Fuga en el hangar');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByText(/Sin señal/).first()).toBeVisible();

  // De vuelta en la lista (aún sin red) no aparece nada nuevo.
  await goClient(page, '/tickets?vista=work');
  await expect(page.locator('a[href^="/tickets/"]').filter({ hasText: 'Novedad en hangar' }).first()).toBeVisible();
  expect(new Set(await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))).size).toBe(before);

  // Vuelve la red: se sincroniza y la lista abierta se relee sin tocar nada.
  await context.setOffline(false);
  await expect(page.getByText(/sincronizado/).first()).toBeVisible();
  await expect.poll(async () => {
    const links = await page.locator('a[href^="/tickets/"]').filter({ hasText: 'Novedad en hangar' }).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
    return new Set(links).size;
  }).toBe(before + 1);
});
