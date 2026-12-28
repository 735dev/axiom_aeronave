import { expect, test } from '@playwright/test';
import { Api, login } from './support/world';

test('quien entra con una clave temporal la cambia antes de ver nada', async ({ page }) => {
  test.skip(process.env.E2E_REAL !== '1', 'La clave temporal la emite el servidor');
  const su = await Api.as('super@transvalor.com');
  const roles = (await su.get('/roles/?limit=50')).data.data as { id: string; code: string }[];
  const email = `clave-${Date.now()}@transvalor.com`;
  await su.post('/users/', {
    email,
    full_name: 'Copiloto de prueba',
    role_id: roles.find((role) => role.code === 'copilot')!.id,
  });

  const enter = async (password: string) => {
    // La app puede volver a guardar la sesión justo después de borrarla: se insiste hasta salir.
    await expect(async () => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');
      await expect(page.locator('input[name="password"]')).toHaveValue('', { timeout: 1000 });
    }).toPass();
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByRole('button', { name: 'Entrar' }).click();
  };

  // El superusuario la emite desde la web.
  await login(page, 'super@transvalor.com');
  await page.goto(`/usuarios?q=${encodeURIComponent(email)}`);
  await page.getByPlaceholder('Buscar por nombre o correo').fill(email);
  const row = page.getByRole('row').filter({ hasText: email });
  await row.getByRole('button', { name: 'Clave temporal' }).click();
  await page.getByRole('button', { name: 'Emitir clave' }).click();
  const temporary = (await page.getByTestId('temporary-password').textContent())!.trim();
  await page.screenshot({ path: test.info().outputPath('emitir.png') });

  await enter(temporary);
  await page.waitForURL('**/clave');
  await page.goto('/tickets');
  await page.waitForURL('**/clave');
  await page.screenshot({ path: test.info().outputPath('clave.png') });

  const fresh = 'una-clave-nueva-2026';
  await page.locator('input[name="current_password"]').fill(temporary);
  await page.locator('input[name="new_password"]').fill(fresh);
  await page.locator('input[name="repeat_password"]').fill('otra-cosa-distinta');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByText('Las contraseñas no coinciden.')).toBeVisible();
  await page.locator('input[name="repeat_password"]').fill(fresh);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await page.waitForURL('**/tickets');
  await expect(page.getByRole('link', { name: 'Tickets' }).first()).toBeVisible();

  await enter(fresh);
  await page.waitForURL('**/tickets');
});
