import { expect, test } from '@playwright/test';
import { login, REAL } from './support/world';

test.skip(REAL, 'prueba de planificación con reloj fijo en el simulador');
test.use({ timezoneId: 'UTC' });

test('ida y vuelta permite completar la ruta y bloquea horas pasadas de Caracas', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T19:41:00Z'));
  await login(page, 'gerencia@transvalor.com');
  await page.getByRole('button', { name: 'Nuevo ticket' }).click();
  await page.getByRole('button', { name: /Operación aérea/ }).click();
  const conditionSelect = page.locator('input[name="service_condition"] + button');
  if (await conditionSelect.count()) await conditionSelect.click();
  await page.getByText('Ida y vuelta', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sale de', exact: true })).toBeVisible();
  await expect(page.getByText('El destino de la vuelta tiene que ser otro aeropuerto.')).toHaveCount(0);
  await expect(page.getByText('Selecciona el aeropuerto de llegada de la vuelta.')).toHaveCount(0);

  await page.getByRole('button', { name: 'Fecha y hora', exact: true }).first().click();
  await page.getByRole('button', { name: 'Hoy', exact: true }).click();
  const hours = page.getByRole('listbox', { name: 'Hora', exact: true });
  const minutes = page.getByRole('listbox', { name: 'Minuto', exact: true });
  await expect(hours.getByRole('option', { name: '14', exact: true })).toBeDisabled();
  await expect(hours.getByRole('option', { name: '15', exact: true })).toBeEnabled();
  await expect(minutes.getByRole('option', { name: '40', exact: true })).toBeDisabled();
  await expect(minutes.getByRole('option', { name: '41', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Listo', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '1 · Día', exact: true }).click();
  await page.locator('[data-datetime-popover]').getByRole('button', { name: '23', exact: true }).click();
  await expect(hours.getByRole('option', { name: '02', exact: true })).toBeEnabled();
});
