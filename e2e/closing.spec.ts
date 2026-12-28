import { expect, test } from '@playwright/test';
import path from 'path';
import { Api, createWorld, login, REAL, type World } from './support/world';

const FIRMA = path.join(process.cwd(), 'e2e', 'firma.png');

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});

// En real la firma del perfil persiste entre pruebas y corridas: cada una parte sin ella.
test.beforeEach(async () => {
  if (!REAL) return;
  for (const email of ['admin@transvalor.com', 'piloto@transvalor.com']) {
    await (await Api.as(email)).patch('/auth/me/signature/', { signature_url: '' });
  }
});

test('el listado muestra tickets de trabajo y permite consultar el vuelo asociado', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  const table = page.getByRole('table');
  await expect(table).toBeVisible();
  const codes = await table.locator('tbody tr td:first-child').allTextContents();
  expect(codes.length).toBeGreaterThan(0);
  expect(codes.every((code) => code.trim().startsWith('TK-'))).toBe(true);
  await expect(page.getByRole('button', { name: 'Operación aérea', exact: true })).toHaveCount(0);

  await page.goto('/tickets?tipo=operation');
  await expect(page).toHaveURL(/\/tickets$/);
  await page.getByRole('searchbox').fill(w.openExpenseCode);
  await table.getByText(w.openExpenseCode, { exact: true }).click();
  const flight = page.locator(`main a[href="/tickets/${w.operationId}"]`).filter({ visible: true }).first();
  await expect(flight).toBeVisible();
  await flight.click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${w.operationId}$`));
});

test('Administración carga su firma y ve por qué la operación abierta no se puede cerrar', async ({
  page,
}) => {
  await login(page, 'admin@transvalor.com');

  await page.goto('/perfil');
  await expect(page.getByTestId('signature-empty')).toBeVisible();
  await page.getByTestId('signature-input').setInputFiles(FIRMA);
  await expect(page.getByTestId('signature-preview')).toBeVisible();
  await expect(page.getByTestId('signature-preview')).toHaveAttribute('src', /^data:image\/png/);

  // La operación abierta de los datos de ejemplo tiene hijos sin resolver.
  await page.goto(`/tickets/${w.operationId}`);
  const panel = page.getByTestId('closing-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('closing-progress-row').first()).toBeHidden();
  await panel.getByRole('button', { name: /Avance y cierre/ }).click();
  await expect(panel.getByTestId('closing-progress-row').first()).toBeVisible();

  const blockers = page.getByTestId('closing-blockers');
  await expect(blockers.getByRole('link', { name: w.blockerCode })).toBeVisible();

  await expect(page.getByTestId('close-operation')).toHaveCount(0);
  // Sigue abierta: no hay sello.
  await expect(page.getByTestId('closing-stamp')).toHaveCount(0);

  // El cierre pide cuatro firmas: capitán, mantenimiento, AVSEC y gerencia general.
  const signers = page.getByTestId('closing-signers');
  await expect(signers).toBeVisible();
  for (const step of ['sign_captain', 'sign_maintenance', 'sign_avsec', 'sign_general']) {
    await expect(page.getByTestId(`signer-${step}`)).toHaveAttribute('data-state', /mine|pending/);
  }
});

test('el piloto firma su paso del cierre y queda registrado, sin poder firmar el de otro', async ({
  page,
}) => {
  await login(page, 'piloto@transvalor.com');
  await page.goto('/perfil');
  await page.getByTestId('signature-input').setInputFiles(FIRMA);
  await expect(page.getByTestId('signature-preview')).toBeVisible();

  // Navegación interna (sin recargar): el simulador guarda su estado en memoria y la firma recién cargada se perdería.
  await page.evaluate((id) => {
    window.history.pushState({}, '', `/tickets/${id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, w.operationId);
  await expect(page.getByTestId('closing-signers')).toBeVisible();
  // Solo el paso de su rol ofrece "Firmar".
  await expect(page.getByTestId('sign-sign_captain')).toBeEnabled();
  await expect(page.getByTestId('sign-sign_maintenance')).toHaveCount(0);
  await expect(page.getByTestId('sign-sign_avsec')).toHaveCount(0);
  await expect(page.getByTestId('sign-sign_general')).toHaveCount(0);

  await page.getByTestId('sign-sign_captain').click();
  await expect(page.getByTestId('signer-sign_captain')).toHaveAttribute('data-state', 'signed');
  await expect(page.getByTestId('sign-sign_captain')).toHaveCount(0);
});

test('un archivo que no es PNG ni JPEG se rechaza en el perfil', async ({ page }) => {
  await login(page, 'piloto@transvalor.com');
  await page.goto('/perfil');
  await page.getByTestId('signature-input').setInputFiles({
    name: 'firma.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a'),
  });
  await expect(page.getByText('La firma debe ser una imagen PNG o JPEG.')).toBeVisible();
  await expect(page.getByTestId('signature-preview')).toHaveCount(0);
});
