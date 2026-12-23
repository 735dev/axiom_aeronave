import { expect, test } from '@playwright/test';
import { createWorld, login } from './support/world';

test('el constructor deja marcar qué campo es el monto y un rol no se repite', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await page.getByRole('link', { name: 'Catálogos' }).click();
  await page.getByText('Tipos de ticket').first().click();
  await page
    .getByRole('button', { name: /Editar formulario/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^Campos/ }).click();
  // Cada selector de rol está en un bloque con ese rótulo.
  const roles = page.locator('div:has(> label:text-is("Qué representa para el sistema")) button[aria-haspopup="listbox"]');
  await expect(roles.first()).toBeVisible();
  const count = await roles.count();
  expect(count).toBeGreaterThan(2);
  // Asignar 'Monto' a otro campo se lo quita al que lo tenía.
  const withAmount = async () => {
    let n = 0;
    for (let i = 0; i < count; i += 1) if ((await roles.nth(i).innerText()) === 'Monto') n += 1;
    return n;
  };
  await roles.nth(0).click();
  await page.getByRole('option', { name: 'Monto', exact: true }).click();
  await roles.nth(1).click();
  await page.getByRole('option', { name: 'Monto', exact: true }).click();
  expect(await withAmount()).toBe(1);
  await expect(roles.nth(1)).toHaveText('Monto');
  await expect(roles.nth(0)).not.toHaveText('Monto');
});

test('el constructor deja marcar qué pasos exigen firma en el cierre', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await page.getByRole('link', { name: 'Catálogos' }).click();
  await page.getByText('Tipos de ticket').first().click();
  await page
    .getByRole('button', { name: /Editar formulario/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^Pasos/ }).click();
  const toggles = page.getByTestId('step-requires-signature');
  await expect(toggles.first()).toBeVisible();
  const before = await toggles.first().isChecked();
  await toggles.first().click();
  expect(await toggles.first().isChecked()).toBe(!before);
});
