import { expect, test } from '@playwright/test';
import { login, REAL } from './support/world';

test.skip(!REAL, 'El simulador no trae el editor de ruta');

/** La hora que se toca es la que queda, aunque la rueda todavía se esté moviendo. */
test('la rueda de hora respeta cada toque', async ({ page }) => {
  await login(page, 'gerencia@transvalor.com');
  await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  await page.getByRole('button', { name: /^Operación aérea/ }).click();
  await page.locator('input[name="aircraft"] + button').click();
  await page.getByRole('option', { name: /YV2822/ }).click();
  await page.getByText('Solo dejar', { exact: true }).click();
  await page.getByRole('button', { name: 'Fecha y hora', exact: true }).first().click();
  const panel = page.locator('[data-datetime-popover]');
  await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await panel.getByRole('button', { name: '20', exact: true }).first().click();
  const wheel = page.getByTestId('time-wheel');
  const tap = (list: string, value: string) =>
    wheel.getByRole('listbox', { name: list }).getByRole('option', { name: value, exact: true }).click();
  for (const [hour, minute] of [
    ['07', '00'],
    ['21', '45'],
    ['03', '10'],
    ['16', '30'],
    ['00', '05'],
  ] as const) {
    await tap('Hora', hour);
    await tap('Minuto', minute);
    await expect(wheel.locator('p').first()).toHaveText(`${hour}:${minute}`);
    // Y sigue ahí cuando la rueda termina de asentarse.
    await page.waitForTimeout(500);
    await expect(wheel.locator('p').first()).toHaveText(`${hour}:${minute}`);
  }
});
