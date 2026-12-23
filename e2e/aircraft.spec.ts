import { expect, test, type Page } from '@playwright/test';
import { login, REAL } from './support/world';

test.skip(REAL, 'usa los catálogos del simulador');

async function openNewOperation(page: Page) {
  await login(page, 'gerencia@transvalor.com');
  await page.getByRole('button', { name: /Nuevo|Nueva/ }).first().click();
  await page.getByRole('button', { name: /^Operación aérea/ }).click();
}

async function pick(page: Page, field: string, label: RegExp) {
  await page.locator(`input[name="${field}"] + button`).click();
  await page.getByRole('option', { name: label }).click();
}

test('la matrícula propone el régimen de la aeronave seleccionada', async ({ page }) => {
  await openNewOperation(page);
  await pick(page, 'aircraft', /YV2323/);
  await expect(page.locator('input[name="aircraft"]')).toHaveValue('YV2323');
  await expect(page.locator('input[name="regime"]')).toHaveValue('rav_91');
  await pick(page, 'regime', /^Opcional$/);
  await pick(page, 'aircraft', /YV2528/);
  await expect(page.locator('input[name="regime"]')).toHaveValue('rav_135');
});

test('el régimen taxi aéreo solo ofrece matrículas habilitadas', async ({ page }) => {
  await openNewOperation(page);
  await pick(page, 'regime', /Taxi aéreo/);
  await page.locator('input[name="aircraft"] + button').click();
  await expect(page.getByRole('option', { name: /YV2528/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /YV2323/ })).toHaveCount(0);
});
