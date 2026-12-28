import { expect, test } from '@playwright/test';
import { Api, createWorld, login, openNewExpenseDialog, REAL } from './support/world';

test.skip(!REAL, 'Los permisos y la regla de carga los decide el servidor');

test('Administración agrega un proveedor sin salir del gasto y queda elegido', async ({ page }) => {
  const world = await createWorld();
  await login(page, 'admin@transvalor.com');
  await openNewExpenseDialog(page, world.operationId);
  const name = `Ferretería ${Date.now()}`;
  await page.getByRole('button', { name: 'Agregar proveedor' }).click();
  await page.getByLabel('Nombre del proveedor').fill(name);
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.locator('input[name="supplier"] + button')).toHaveText(name);
  await page.screenshot({ path: test.info().outputPath('proveedor.png') });
});

test('la tripulación no ve el botón de agregar proveedor', async ({ page }) => {
  const world = await createWorld();
  await login(page, 'piloto@transvalor.com');
  await openNewExpenseDialog(page, world.operationId);
  await expect(page.locator('input[name="supplier"] + button')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agregar proveedor' })).toHaveCount(0);
});

test('Mantenimiento registra una novedad en hangar', async ({ page }) => {
  await login(page, 'mantenimiento@transvalor.com');
  await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  // Con un solo tipo permitido el formulario puede abrir directo.
  const option = page.getByRole('button', { name: /^Novedad en hangar/ });
  const description = page.locator('textarea[name="description"]');
  await expect(option.or(description).first()).toBeVisible();
  if (await option.count()) await option.click();
  await description.fill('Fuga en la manguera del hangar');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page).toHaveURL(/\/tickets\/[^/]+$/);
  await expect(page.locator('textarea[name="description"]')).toHaveValue(
    'Fuga en la manguera del hangar',
  );
  await page.screenshot({ path: test.info().outputPath('novedad.png'), fullPage: true });
  await page.locator('textarea[name="description"]').fill('Fuga reparada');
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(page.locator('textarea[name="description"]')).toHaveValue('Fuga reparada');
});

test('en RAV 91 personas y carga van juntas, salvo mercancía peligrosa', async ({ page }) => {
  const api = await Api.as('gerencia@transvalor.com');
  await login(page, 'gerencia@transvalor.com');
  await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  await page.getByRole('button', { name: /^Operación aérea/ }).click();
  await page.locator('input[name="aircraft"] + button').click();
  await page.getByRole('option', { name: /YV2822/ }).click();
  const form = page.getByRole('dialog');
  const people = form.getByRole('checkbox', { name: 'Personas', exact: true });
  const cargo = form.getByRole('checkbox', { name: 'Carga', exact: true });
  await form.getByText('Personas', { exact: true }).first().click();
  await form.getByText('Carga', { exact: true }).click();
  await expect(people).toBeChecked();
  await expect(cargo).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('mixto.png') });

  await form.getByText('¿Transporta mercancías peligrosas?').click();
  await expect(cargo).toHaveCount(0);
  await expect(people).toBeChecked();
  await expect(page.getByText(/Se quitó la carga/)).toBeVisible();

  // Un ticket ya guardado con las dos las conserva al abrirlo.
  const shift = 50 + (Math.floor(Date.now() / 1000) % 200);
  const day = new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
  const created = await api.post('/tickets/', {
    type_code: 'operation',
    title: 'Mixto',
    payload: {
      aircraft: 'YV2822',
      origin: 'SVMI',
      destination: 'PZO',
      date: day,
      departure_time: '08:00',
      service_type: ['passengers', 'cargo'],
    },
    passengers: [
      {
        full_name: 'Ana Rojas',
        document: `V${String(Date.now()).slice(-8)}`,
        nationality: 'VE',
        birth_date: '1985-03-10',
      },
    ],
  });
  await page.goto(`/tickets/${created.data.parent_id ?? created.data.id}`);
  await expect(page.getByRole('checkbox', { name: 'Personas', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Carga', exact: true })).toBeChecked();
});
