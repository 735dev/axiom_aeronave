import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { Api, REAL, login, receiptPng } from './support/world';

test.skip(!REAL, 'requiere el backend real');

const PDF = Buffer.from('%PDF-1.4\n% Comprobante de prueba local\n');

async function pick(page: Page, field: string, label: RegExp) {
  await page.locator(`input[name="${field}"] + button`).click();
  await page.getByRole('option', { name: label }).click();
}

test('la tripulación registra un gasto desde su ticket y Administración lo verifica y concilia', async ({ browser }) => {
  const general = await Api.as('gerencia@transvalor.com');
  const admin = await Api.as('admin@transvalor.com');
  const management = await browser.newContext();
  const opening = await management.newPage();
  await login(opening, 'gerencia@transvalor.com');
  await opening.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  await opening.getByRole('button', { name: /^Operación aérea/ }).click();
  await pick(opening, 'aircraft', /YV2323/);
  const condition = opening.locator('input[name="service_condition"] + button');
  if (await condition.count()) await condition.click();
  await opening.getByText('Solo dejar', { exact: true }).click();
  await opening.getByRole('button', { name: 'Origen', exact: true }).click();
  await opening.getByRole('option', { name: /^SVMI/ }).click();
  await opening.getByRole('button', { name: 'Destino', exact: true }).click();
  await opening.getByRole('option', { name: /^PZO/ }).click();
  await opening.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(opening).toHaveURL(/\/tickets\/[^/]+$/);
  const report = (await general.get(`/tickets/${opening.url().split('/').pop()}/`)).data;
  expect(report.type_code).toBe('technical_report');
  const flight = (await general.get(`/tickets/${report.parent_id}/`)).data;
  await management.close();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pilot = await phone.newPage();
  await login(pilot, 'piloto@transvalor.com');
  await pilot.getByText(report.code, { exact: true }).first().click();
  await expect(pilot).toHaveURL(new RegExp(`/tickets/${report.id}$`));
  await expect(pilot.getByText('Planificación', { exact: true }).first()).toBeVisible();
  await expect(pilot.getByTestId('closing-panel')).toBeHidden();
  await pilot.getByRole('button', { name: 'Registrar gasto', exact: true }).click();
  await expect(pilot.getByRole('dialog')).toBeVisible();
  await pick(pilot, 'concept', /^Combustible$/);
  await pilot.locator('input[name="amount"]').fill('125');
  await pick(pilot, 'currency', /Dólar/);
  await pilot.getByTestId('pending-file-input').setInputFiles({ name: 'factura.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(pilot.getByText('factura.pdf', { exact: true })).toBeVisible();
  await pilot.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(pilot.getByRole('dialog')).toHaveCount(0);
  const expenses = (await general.get(`/tickets/?parent_id=${flight.id}&type_code=expense`)).data.data;
  expect(expenses).toHaveLength(1);
  const expense = expenses[0];
  expect(expense.parent_id).toBe(flight.id);
  expect(expense.money.amount).toBe(125);
  await phone.close();

  const desk = await browser.newContext();
  const page = await desk.newPage();
  await login(page, 'admin@transvalor.com');
  await page.getByRole('button', { name: 'Gastos abiertos', exact: true }).click();
  await page.getByText(expense.code, { exact: true }).first().click();
  await expect(page.getByText('125,00 USD', { exact: true }).first()).toBeVisible();
  await expect(page.locator('aside').getByText('factura.pdf', { exact: true })).toBeVisible();
  await pick(page, 'payment_method', /Efectivo/);
  const verification = page.locator('li').filter({ hasText: 'Verificación' });
  await verification.getByTestId('attach-file-input').setInputFiles({ name: 'recibido.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(verification.getByText('recibido.pdf', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Verificar gasto', exact: true }).click();
  await expect.poll(async () => (await admin.get(`/tickets/${expense.id}/`)).data.status_code).toBe('verified');
  const verified = (await admin.get(`/tickets/${expense.id}/`)).data;
  expect(verified.files.map((file: { document_type: string }) => file.document_type)).toEqual(expect.arrayContaining(['comprobante', 'pago_gasto']));
  await page.getByRole('link', { name: 'Conciliación', exact: true }).click();
  await expect(page.getByText(expense.code, { exact: true }).first()).toBeVisible();
  const month = verified.accounting_date.slice(0, 7);
  const reconciliation = (await admin.get(`/reconciliation/?period=${month}`)).data;
  expect(reconciliation.rows.find((row: { ticket_id: string }) => row.ticket_id === expense.id)?.state).toBe('reconciled');

  // An image with a doubtful amount exercises the receipt-review gate too.
  const crew = await Api.as('piloto@transvalor.com');
  const scanned = (await crew.post('/tickets/', {
    type_code: 'expense', title: 'Segundo gasto MVP', parent_id: flight.id,
    payload: { concept: 'fuel', amount: 75, currency: 'USD' },
  })).data;
  const photo = Array.from({ length: 50 }, (_, index) => receiptPng(index + 1)).find((candidate) => {
    const digest = createHash('sha256').update(candidate).digest();
    return digest[0]! % 7 !== 0 && digest[7]! % 4 === 0;
  });
  if (!photo) throw new Error('No se encontró una imagen de prueba con monto dudoso');
  const uploaded = await crew.upload(scanned.id, photo, 'factura-foto.png', 'support');
  expect(uploaded.files[0].extraction.status).toBe('extracted');
  await page.goto(`/tickets/${scanned.id}`);
  await page.getByRole('link', { name: 'Validación de comprobantes', exact: true }).click();
  const approve = page.getByRole('button', { name: 'Aprobar y cargar' });
  await expect(approve).toBeDisabled();
  await page.getByTestId('review-amount').fill('75');
  await page.getByTestId('review-currency').fill('USD');
  await page.getByTestId('review-expense_date').fill(verified.accounting_date);
  const concept = page.getByTestId('review-concept');
  if (await concept.count()) await concept.fill('fuel');
  for (const checkbox of await page.locator('[data-testid^="seen-"]:not(:checked)').all()) await checkbox.check();
  await approve.click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${scanned.id}$`));
  const reviewed = (await admin.get(`/tickets/${scanned.id}/`)).data;
  expect(reviewed.files[0].extraction.status).toBe('validated');
  expect(reviewed.money.amount).toBe(75);
  await desk.close();
});
