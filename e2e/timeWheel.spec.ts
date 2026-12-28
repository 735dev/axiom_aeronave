import { expect, test } from '@playwright/test';
import { login, pickOnWheel, REAL } from './support/world';

test.skip(!REAL, 'El simulador no trae el editor de ruta');

/** La hora que se toca es la que queda cuando la rueda termina de asentarse. */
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
  for (const [hour, minute] of [
    ['07', '00'],
    ['21', '45'],
    ['03', '10'],
    ['16', '30'],
    ['00', '05'],
  ] as const) {
    await pickOnWheel(wheel, 'Hora', hour);
    await pickOnWheel(wheel, 'Minuto', minute);
    await expect(wheel.locator('p').first()).toHaveText(`${hour}:${minute}`);
    // Y sigue ahí cuando la rueda termina de asentarse.
    await page.waitForTimeout(500);
    await expect(wheel.locator('p').first()).toHaveText(`${hour}:${minute}`);
  }
});

/** En un teléfono lento la lista se redibuja y se mueve mientras el dedo ya está tocando. */
test('la rueda respeta el toque en un equipo lento', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, 'gerencia@transvalor.com');
  await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  await page.getByRole('button', { name: /^Operación aérea/ }).click();
  await page.locator('input[name="aircraft"] + button').click();
  await page.getByRole('option', { name: /YV2822/ }).click();
  await page.getByText('Solo dejar', { exact: true }).click();
  page.setDefaultTimeout(8_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const panel = page.locator('[data-datetime-popover]');
  const wrong: string[] = [];
  // Salida y llegada, dos veces cada una: la llegada parte de la hora recién puesta en la salida.
  for (const [index, day, hour, minute] of [
    [0, '20', '08', '00'],
    [1, '20', '09', '30'],
    [0, '22', '02', '45'],
    [1, '22', '18', '10'],
    [0, '24', '21', '55'],
    [1, '24', '23', '20'],
  ] as const) {
    const field = page.getByRole('button', { name: 'Fecha y hora', exact: true }).nth(index);
    await field.click();
    await panel.getByRole('button', { name: '1 · Día' }).click();
    const title = panel.getByRole('button', { name: / de \d{4}$/ });
    if (day === '20' && index === 0) {
      const before = await title.innerText();
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(title).not.toHaveText(before);
    }
    await panel.getByRole('button', { name: day, exact: true }).first().click();
    await pickOnWheel(panel, 'Hora', hour);
    await pickOnWheel(panel, 'Minuto', minute);
    await panel.getByRole('button', { name: 'Listo', exact: true }).click();
    await expect(panel).toHaveCount(0);
    const shown = (await field.innerText()).trim();
    if (!shown.includes(`${hour}:${minute}`)) wrong.push(`${hour}:${minute} -> ${shown}`);
  }
  expect(wrong).toEqual([]);
});

test('si la rueda se corre entre apretar y soltar, vale la hora que se apretó', async ({ page }) => {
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
  const hours = page.getByTestId('time-wheel').getByRole('listbox', { name: 'Hora' });
  for (const value of ['09', '17', '04']) {
    const row = hours.getByRole('option', { name: value, exact: true });
    await row.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = (await row.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await hours.evaluate((el) => {
      el.scrollTop += 132;
    });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('time-wheel').locator('p').first()).toHaveText(
      new RegExp(`^${value}:`),
    );
  }
});
