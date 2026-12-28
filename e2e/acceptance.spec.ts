import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { Api, REAL, attachReceiptWith, receiptPng, signaturePng } from './support/world';

/**
 * Criterio de aceptación de la Fase 1 (Alcance §12): una operación recorre el ciclo completo
 * contra el backend REAL, con cada rol en su propia sesión. Solo corre en modo real: el simulador
 * no tiene servidor que pueda probar firma, candados de período ni bitácora inmutable.
 *
 * Lo que la interfaz hace se hace por la interfaz. Los trámites repetitivos que no son el objeto
 * de la prueba (decidir los pasos que faltan) van por HTTP con el usuario del rol que corresponde.
 */
test.skip(!REAL, 'requiere el backend real (npm run test:e2e:real)');
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const RECIBO = fs.readFileSync(path.join(process.cwd(), 'e2e', 'recibo.png'));
const PDF = Buffer.from('%PDF-1.4\n% Soporte de prueba\n');
const PDF_PAID = Buffer.from('%PDF-1.4\n% Recibido de prueba\n');
const PHONE = { width: 390, height: 844 };

async function sessionAs(
  browser: Browser,
  email: string,
  viewport?: { width: number; height: number },
) {
  const context = await browser.newContext({
    baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? 4174}`,
    ...(viewport ? { viewport } : {}),
  });
  const page = await context.newPage();
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill('demo1234');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/tickets');
  return page;
}

/** Último mes ya terminado sin cierre ni movimientos: cada corrida concilia el suyo. */
async function freeMonth(api: Api): Promise<string> {
  const now = new Date();
  for (let i = 1; i < 60; i += 1) {
    const month = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const period = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    const report = (await api.get(`/reconciliation/?period=${period}`)).data;
    if (!report.close && report.rows.length === 0) return period;
  }
  throw new Error('no queda un mes libre para conciliar');
}

/** Elige una opción de los selectores propios (el valor viaja en un input oculto). */
async function pick(scope: Page | Locator, page: Page, field: string, label: RegExp) {
  await scope.locator(`input[name="${field}"] + button`).click();
  await page.getByRole('option', { name: label }).click();
}

/** Elige `period` (AAAA-MM) en el selector de mes de Conciliación y lo consulta. */
async function openPeriod(page: Page, period: string) {
  const [year, month] = period.split('-').map(Number) as [number, number];
  await page.goto('/conciliacion');
  await page.getByRole('main').locator('button[aria-haspopup="dialog"]').first().click();
  const panel = page.getByRole('dialog');
  for (
    let i = 0;
    i < 10 && (await panel.getByText(String(year), { exact: true }).count()) === 0;
    i += 1
  ) {
    await panel.getByRole('button', { name: 'Anterior' }).click();
  }
  await panel
    .locator('.grid button')
    .nth(month - 1)
    .click();
  await page.getByRole('button', { name: 'Consultar' }).click();
}

/** La cola de validación es global: se vacía lo ajeno (corridas previas) para dejar solo lo propio. */
async function drainOthers(api: Api, keep: string) {
  type Item = {
    ticket_id: string;
    file: { id: string; extraction: { fields: { key: string; value: unknown }[] } };
  };
  const queue = (await api.get('/attachments/pending/?limit=50')).data.data as Item[];
  for (const item of queue) {
    if (item.ticket_id === keep) continue;
    const fields = item.file.extraction.fields.map((f) => ({ key: f.key, value: f.value }));
    await api.post(`/tickets/${item.ticket_id}/attachments/${item.file.id}/validate/`, {
      fields,
      confirmed: fields.map((f) => f.key),
    });
  }
}

async function decideAll(api: Api, ticketId: string, steps: string[], decision = 'done') {
  for (const step of steps) {
    await api.post(`/tickets/${ticketId}/decisions/`, { step_code: step, decision });
  }
}

const s = {
  pilot: 'piloto@transvalor.com',
  maint: 'mantenimiento@transvalor.com',
  ground: 'tierra@transvalor.com',
  admin: 'admin@transvalor.com',
  super: 'super@transvalor.com',
  avsec: 'avsec@transvalor.com',
  general: 'gerencia@transvalor.com',
};

/** Las cuatro firmas del cierre, como en el formato TVOA: capitán, mantenimiento, AVSEC y gerencia. */
const SIGNING = [
  { step: 'sign_captain', email: s.pilot },
  { step: 'sign_maintenance', email: s.maint },
  { step: 'sign_avsec', email: s.avsec },
  { step: 'sign_general', email: s.general },
] as const;

test('una operación real recorre el ciclo completo (Alcance §12)', async ({ browser }) => {
  const su = await Api.as(s.super);
  const general = await Api.as(s.general);
  const pilot = await Api.as(s.pilot);
  const maint = await Api.as(s.maint);
  const ground = await Api.as(s.ground);
  const avsec = await Api.as(s.avsec);
  const admin = await Api.as(s.admin);

  const period = await freeMonth(su);
  const day = `${period}-10`;
  let opId = '';
  let opCode = '';
  let expenseId = '';
  let expenseCode = '';
  let reportId = '';
  let inacId = '';

  await test.step('1. Gerencia abre el vuelo y el piloto ve su ticket en el teléfono', async () => {
    const page = await sessionAs(browser, s.general);
    await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
    await page.getByRole('button', { name: /^Operación aérea/ }).click();
    await pick(page, page, 'aircraft', /YV2323/);
    const condition = page.locator('input[name="service_condition"] + button');
    if (await condition.count()) await condition.click();
    await page.getByText('Solo dejar', { exact: true }).click();
    await page.getByRole('button', { name: 'Origen', exact: true }).click();
    await page.getByRole('option', { name: /^SVMI/ }).click();
    await page.getByRole('button', { name: 'Destino', exact: true }).click();
    await page.getByRole('option', { name: /^PZO/ }).click();
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    // Al crear se llega al ticket de trabajo de la tripulación, hijo del vuelo.
    await expect(page).toHaveURL(/\/tickets\/[^/]+$/);
    reportId = page.url().split('/').pop()!;
    await page.context().close();

    const report = (await su.get(`/tickets/${reportId}/`)).data;
    expect(report.type_code).toBe('technical_report');
    opId = report.parent_id;
    const op = (await su.get(`/tickets/${opId}/`)).data;
    opCode = op.code;
    expect(op.type_code).toBe('operation');

    const phone = await sessionAs(browser, s.pilot, PHONE);
    await phone.getByText(report.code, { exact: true }).first().click();
    await expect(phone).toHaveURL(new RegExp(`/tickets/${reportId}$`));
    await phone.context().close();
  });

  await test.step('2. el manifiesto de pasajeros queda ligado al vuelo', async () => {
    const passenger = {
      full_name: 'María José Pérez',
      document: 'V-12345678',
      document_type: 'cedula',
      nationality: 'VE',
      birth_date: '1990-03-14',
    };
    await general.put(`/tickets/${opId}/passengers/`, { passengers: [passenger] });
    const doc = await general.upload(opId, receiptPng(31), 'cedula.png', 'passenger_document');
    await general.put(`/tickets/${opId}/passengers/`, {
      passengers: [
        {
          ...passenger,
          documents: [
            { kind: 'cedula', number: passenger.document, attachment_id: doc.files.at(-1).id },
          ],
        },
      ],
    });
    expect((await su.get(`/tickets/${opId}/passengers/`)).data).toHaveLength(1);

    const lookup = await sessionAs(browser, s.super);
    await lookup.goto('/pasajeros');
    await lookup.getByTestId('passenger-search-input').fill('maria jose');
    await lookup.getByRole('button', { name: 'Detalle', exact: true }).first().click();
    await expect(lookup.getByText(opCode).first()).toBeVisible();
    await lookup.context().close();

    // Mantenimiento no llega a los datos de las personas, ni por la pantalla ni por la API.
    const hidden = await sessionAs(browser, s.maint);
    await hidden.goto('/pasajeros');
    await expect(hidden).toHaveURL(/\/tickets/);
    await hidden.context().close();
    expect((await maint.call('GET', `/tickets/${opId}/passengers/`, undefined, false)).status).toBe(
      403,
    );
  });

  await test.step('3. planificación, combustible en tierra y prevuelo, cada quien lo suyo', async () => {
    await general.patch(`/tickets/${opId}/`, {
      payload: { fbo_processed: true, fbo_name: 'caracas_flight_service' },
    });
    await pilot.patch(`/tickets/${opId}/`, {
      payload: { planned_fuel: 450, crew_inspection: true, dosa_noted: true },
    });
    await decideAll(pilot, opId, ['planning']);
    await ground.patch(`/tickets/${opId}/`, {
      payload: { fuel_requested: true, fuel_quantity: 450 },
    });
    // Un rol no decide el paso de otro.
    const foreign = await ground.call(
      'POST',
      `/tickets/${opId}/decisions/`,
      { step_code: 'preflight', decision: 'done' },
      false,
    );
    expect(foreign.status).toBe(403);
    await ground.upload(opId, receiptPng(41), 'combustible.png', 'fuel_slip_file');
    await decideAll(ground, opId, ['ground']);
    await decideAll(pilot, opId, ['preflight']);
    await decideAll(avsec, opId, ['avsec']);
  });

  await test.step('4. el piloto fotografía un comprobante y el sistema propone el gasto', async () => {
    const page = await sessionAs(browser, s.pilot, PHONE);
    await attachReceiptWith(page, reportId, 'legible', RECIBO, { as: page });
    await expect(page.getByTestId('read-amount')).toBeVisible();
    await expect(page.locator('input[name="amount"]')).not.toHaveValue('');
    const confirm = page.getByRole('button', { name: 'Está bien' });
    while ((await confirm.count()) > 0) await confirm.first().click();
    await pick(page.getByRole('dialog'), page, 'concept', /^Combustible$/);
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.context().close();

    const kids = (await su.get(`/tickets/?parent_id=${opId}&type_code=expense`)).data.data;
    expect(kids).toHaveLength(1);
    expenseId = kids[0].id;
    expenseCode = kids[0].code;
    const full = (await su.get(`/tickets/${expenseId}/`)).data;
    expect(full.files).toHaveLength(1);
    expect(full.files[0].extraction.status).toBe('extracted');
  });

  await test.step('5. Administración corrige la lectura y aprueba el comprobante', async () => {
    await drainOthers(admin, expenseId);
    const page = await sessionAs(browser, s.admin);
    await page.getByRole('link', { name: 'Validación', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Validación de comprobantes' })).toBeVisible();
    // Queda por encima de lo autorizado (500 USD) y dentro del mes que se va a conciliar.
    await page.getByTestId('review-amount').fill('800');
    await page.getByTestId('review-currency').fill('USD');
    await page.getByTestId('review-expense_date').fill(day);
    const concept = page.getByTestId('review-concept');
    if (await concept.count()) await concept.fill('fuel');
    for (const seen of await page.locator('[data-testid^="seen-"]:not(:checked)').all()) {
      await seen.check();
    }
    await page.getByRole('button', { name: 'Aprobar y cargar' }).click();
    await expect(page.getByText('Comprobante validado').first()).toBeVisible();
    await page.context().close();

    const after = (await su.get(`/tickets/${expenseId}/`)).data;
    expect(after.files[0].extraction.status).toBe('validated');
    expect(after.files[0].extraction.validated_by).toBeTruthy();
    expect(after.files[0].extraction.corrections.map((c: { key: string }) => c.key)).toContain(
      'amount',
    );
    expect(after.money).toMatchObject({ amount: 800, currency: 'USD' });
    expect(after.accounting_date).toBe(day);
  });

  await test.step('6. la regla marca el gasto, la dirección lo autoriza y se verifica', async () => {
    await admin.patch(`/tickets/${expenseId}/`, { payload: { payment_method: 'cash' } });
    await admin.upload(expenseId, receiptPng(51), 'recibido.png', 'payment_proof');
    const verify = () =>
      admin.call(
        'POST',
        `/tickets/${expenseId}/decisions/`,
        { step_code: 'verify', decision: 'done' },
        false,
      );
    expect((await verify()).status).toBe(422);

    const page = await sessionAs(browser, s.general);
    await page.goto(`/tickets/${expenseId}`);
    await expect(page.getByText('Gasto mayor a 500 USD requiere autorización')).toBeVisible();
    await expect(page.getByTestId('authorization-stamp')).toHaveCount(0);
    await page.getByTestId('authorize-button').click();
    await expect(page.getByTestId('authorization-stamp')).toBeVisible();
    await page.context().close();

    const verified = await verify();
    expect(verified.status, JSON.stringify(verified.data)).toBe(201);
    expect(verified.data.status_code).toBe('verified');
  });

  await test.step('7. el permiso INAC pendiente avisa y bloquea el cierre', async () => {
    inacId = (
      await pilot.post('/tickets/', {
        type_code: 'inac_permit',
        parent_id: opId,
        payload: { scope: 'domestic' },
      })
    ).data.id;
    const page = await sessionAs(browser, s.pilot);
    await page.goto('/avisos');
    await expect(page.getByText('Permiso INAC pendiente').first()).toBeVisible();
    await page.context().close();

    const desk = await sessionAs(browser, s.general);
    await desk.goto(`/tickets/${opId}`);
    await expect(desk.getByTestId('closing-blockers')).toBeVisible();
    await expect(desk.getByTestId('close-operation')).toBeDisabled();
    await desk.context().close();

    // El servidor no tiene otra puerta: el cambio de estado también se rechaza.
    const refused = await general.call(
      'PATCH',
      `/tickets/${opId}/`,
      { status_code: 'closed' },
      false,
    );
    expect(refused.status).toBe(422);

    // Se tramita: solicitud del piloto, pago de Administración y aprobación cargada al vuelo.
    await general.upload(opId, receiptPng(61), 'permiso-inac.png', 'inac_permit_file');
    await decideAll(pilot, inacId, ['request']);
    await decideAll(admin, inacId, ['payment']);
    await decideAll(pilot, inacId, ['approval']);
    await general.patch(`/tickets/${inacId}/`, { status_code: 'approved' });
  });

  await test.step('8. la tripulación reporta una novedad y Mantenimiento la resuelve', async () => {
    await pilot.patch(`/tickets/${opId}/`, {
      payload: { actual_departure: '08:00', actual_arrival: '09:30' },
    });
    const people = (await pilot.get(`/tickets/${opId}/passengers/`)).data as object[];
    await pilot.put(`/tickets/${opId}/passengers/`, {
      passengers: people.map((person) => ({ ...person, traveled: true })),
    });
    await decideAll(pilot, opId, ['requirements']);
    await pilot.patch(`/tickets/${reportId}/`, {
      payload: { has_finding: true, description: 'Vibración en el motor derecho' },
    });
    await pilot.upload(reportId, receiptPng(77), 'evidencia.png', 'photo');
    await decideAll(pilot, reportId, ['report']);

    const page = await sessionAs(browser, s.maint);
    await page.goto(`/tickets/${reportId}`);
    await expect(page.getByText('Vibración en el motor derecho').first()).toBeVisible();
    await page.context().close();

    await maint.patch(`/tickets/${reportId}/`, {
      payload: { corrective_action: 'Se reemplazó el filtro de combustible' },
    });
    await decideAll(maint, reportId, ['diagnosis']);
    await decideAll(avsec, reportId, ['movement']);
    await decideAll(general, reportId, ['commercial']);
    await decideAll(avsec, reportId, ['return']);
    await decideAll(maint, reportId, ['verification']);
    await maint.patch(`/tickets/${reportId}/`, {
      payload: { airworthiness_condition: 'airworthy' },
    });
    await decideAll(maint, reportId, ['airworthiness']);
    const solved = (await su.get(`/tickets/${reportId}/`)).data;
    expect(solved.status_code).toBe('solved');
    expect(solved.payload.corrective_action).toContain('filtro');
    await maint.patch(`/tickets/${opId}/`, { payload: { aircraft_availability: 'available' } });
    await decideAll(maint, opId, ['technical']);
  });

  await test.step('9. totales en ambas monedas, cuatro firmas y cierre de Gerencia', async () => {
    // Un segundo gasto en bolívares, con soporte en PDF.
    const ves = (
      await admin.post('/tickets/', {
        type_code: 'expense',
        title: 'DOSA en bolívares',
        parent_id: opId,
        payload: {
          concept: 'dosa',
          amount: 4000,
          currency: 'VES',
          expense_date: day,
          payment_method: 'cash',
        },
      })
    ).data;
    await admin.upload(ves.id, PDF, 'dosa.pdf', 'support', undefined, 'application/pdf');
    await admin.upload(
      ves.id,
      PDF_PAID,
      'recibido.pdf',
      'payment_proof',
      undefined,
      'application/pdf',
    );
    await decideAll(admin, ves.id, ['verify']);

    // El comprobante de combustible del vuelo respalda su propio gasto.
    const slip = (
      (await admin.get(`/tickets/${opId}/`)).data.files as {
        id: string;
        name: string;
      }[]
    ).find((file) => file.name.startsWith('combustible'))!;
    const fuel = (
      await admin.post('/tickets/', {
        type_code: 'expense',
        title: 'Combustible en base',
        parent_id: opId,
        payload: {
          concept: 'fuel',
          amount: 450,
          currency: 'USD',
          expense_date: day,
          payment_method: 'card',
        },
      })
    ).data;
    await admin.post(`/tickets/${fuel.id}/attachments/from-operation/`, { file_id: slip.id });
    await admin.upload(
      fuel.id,
      PDF_PAID,
      'pago.pdf',
      'payment_proof',
      undefined,
      'application/pdf',
    );
    await decideAll(admin, fuel.id, ['verify']);
    await admin.patch(`/tickets/${opId}/`, { payload: { expenses_rendered: true } });
    await decideAll(admin, opId, ['administration']);

    const signature = `data:image/png;base64,${signaturePng().toString('base64')}`;
    const signers = new Map<string, Api>();
    for (const { step, email } of SIGNING) {
      const api = await Api.as(email);
      await api.patch('/auth/me/signature/', { signature_url: signature });
      signers.set(step, api);
    }

    const desk = await sessionAs(browser, s.admin);
    await desk.goto(`/tickets/${opId}`);
    const totals = desk.getByTestId('closing-totals');
    await totals.getByRole('button', { name: 'Desglose por moneda y concepto' }).click();
    await expect(totals).toContainText('USD');
    await expect(totals).toContainText('VES');
    // Administración rinde los gastos, pero no cierra el vuelo.
    await expect(desk.getByTestId('close-operation')).toHaveCount(0);
    await desk.context().close();
    const notHers = await admin.call(
      'PATCH',
      `/tickets/${opId}/`,
      { status_code: 'closed' },
      false,
    );
    expect(notHers.status).toBe(403);

    // Faltan las firmas: no se puede cerrar y el motivo las cuenta.
    const page = await sessionAs(browser, s.general);
    await page.goto(`/tickets/${opId}`);
    await expect(page.getByTestId('close-operation')).toBeDisabled();
    await expect(page.getByTestId('closing-reason')).toContainText('4 firma');
    for (const { step } of SIGNING.slice(0, 3)) await decideAll(signers.get(step)!, opId, [step]);
    await page.reload();
    await expect(page.getByTestId('close-operation')).toBeDisabled();
    await expect(page.getByTestId('closing-reason')).toContainText('1 firma');

    // La última firma y el cierre, por la interfaz.
    await page.getByTestId('sign-sign_general').click();
    await expect(page.getByTestId('signer-sign_general')).toHaveAttribute('data-state', 'signed');
    await expect(page.getByTestId('close-operation')).toBeEnabled();
    await page.getByTestId('close-operation').click();
    await expect(page.getByTestId('closing-stamp')).toBeVisible();
    await expect(page.getByTestId('closing-signature')).toHaveCount(4);
    await expect(page.getByTestId('closing-signature').first().locator('img')).toHaveAttribute(
      'src',
      /^data:image\/png/,
    );
    await page.context().close();

    const closed = (await su.get(`/tickets/${opId}/`)).data;
    expect(closed.status_code).toBe('closed');
    expect(closed.closing.signed_by).toBeTruthy();
    expect(
      closed.closing.totals.by_currency.map((c: { currency: string }) => c.currency).sort(),
    ).toEqual(['USD', 'VES']);
    // Cerrado es inmutable, sin excepción de rol.
    const edit = await su.call(
      'PATCH',
      `/tickets/${opId}/`,
      { payload: { observations: 'x' } },
      false,
    );
    expect(edit.status).toBe(409);
  });

  await test.step('los formatos de papel salen con los datos del vuelo cerrado', async () => {
    const page = await sessionAs(browser, s.general);
    await page.goto(`/tickets/${opId}/formatos`);
    const air = page.getByTestId('format-air');
    await expect(air).toContainText(/TVOA N°\d{4}-\d{2}/);
    await expect(air.locator('img[src^="data:image"]')).toHaveCount(4);
    await page.pdf({
      path: test.info().outputPath('air.pdf'),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.getByRole('button', { name: 'Operaciones en tierra' }).click();
    await expect(page.getByTestId('format-ground')).toBeVisible();
    await page.pdf({
      path: test.info().outputPath('ground.pdf'),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.getByRole('button', { name: 'Egresos por viaje' }).click();
    const trip = page.getByTestId('format-expenses');
    await expect(trip).toContainText('PAX: María José Pérez');
    // Bolívares y dólares van en totales separados.
    await expect(trip).toContainText('4.000,00');
    await expect(trip).toContainText('Total en USD:');
    // Lo pagado con tarjeta va en su columna y no se mezcla con los otros dólares.
    await expect(trip.getByRole('row', { name: /^Combustible 450,00$/ })).toHaveCount(1);
    await expect(trip).toContainText('USD 800,00');
    await page.pdf({
      path: test.info().outputPath('expenses.pdf'),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.context().close();
  });

  await test.step('10. Administración concilia y cierra el período', async () => {
    // Otro vuelo con un gasto sin comprobante en el mismo mes: la diferencia que hay que señalar.
    // El día varía para no chocar con la reserva que dejó una corrida anterior.
    const later = new Date(Date.now() + (40 + (Date.now() % 300)) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const other = (
      await general.post('/tickets/', {
        type_code: 'operation',
        title: 'Vuelo con gasto sin soporte',
        payload: {
          date: later,
          departure_time: '08:00',
          aircraft: 'YV2528',
          origin: 'SVMI',
          destination: 'PZO',
        },
      })
    ).data;
    const loose = (
      await pilot.post('/tickets/', {
        type_code: 'expense',
        title: 'Gasto sin comprobante',
        parent_id: other.id,
        payload: { concept: 'ice', amount: 30, currency: 'USD', expense_date: day },
      })
    ).data;

    const denied = await pilot.call('POST', '/reconciliation/close/', { period }, false);
    expect(denied.status).toBe(403);
    const unjustified = await admin.call('POST', '/reconciliation/close/', { period }, false);
    expect([409, 422]).toContain(unjustified.status);

    const page = await sessionAs(browser, s.admin);
    await openPeriod(page, period);
    await expect(page.getByText(expenseCode, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(loose.code, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar período' })).toBeDisabled();
    const notes = page.getByPlaceholder('Por qué se acepta esta diferencia');
    await expect(notes.first()).toBeVisible();
    for (let left = await notes.count(); left > 0; left -= 1) {
      await notes.first().fill('Caja chica, comprobante en trámite');
      await page.getByRole('button', { name: 'Justificar' }).first().click();
      await expect(notes).toHaveCount(left - 1);
    }
    await page.getByRole('button', { name: 'Cerrar período' }).click();
    await page.getByRole('button', { name: /Confirmar|Aceptar|Sí/ }).click();
    await expect(page.getByTestId('closed-periods')).toContainText(period);
    await page.context().close();

    // Un período cerrado no admite gastos nuevos con fecha en él.
    const late = await pilot.call(
      'POST',
      '/tickets/',
      {
        type_code: 'expense',
        title: 'Gasto tardío',
        parent_id: other.id,
        payload: { concept: 'ice', amount: 10, currency: 'USD', expense_date: day },
      },
      false,
    );
    expect(late.status).toBe(409);
    expect(late.data.codigo).toBe('periodo_cerrado');
  });

  await test.step('11. el auditor reconstruye quién hizo qué y cuándo', async () => {
    type Event = {
      action: string;
      actor_name: string;
      actor_role: string;
      at: string;
      summary: string;
    };
    const trailOf = async (id: string) =>
      (await su.get(`/audit/?entity=ticket&entity_id=${id}&limit=100`)).data.data as Event[];
    const op = await trailOf(opId);
    expect(op.find((e) => e.action === 'create')!.actor_role).toBe('Gerencia General');
    const closing = op.find((e) => e.action === 'status_change' && /→ Cerrada/.test(e.summary));
    expect(closing?.actor_role).toBe('Gerencia General');
    // El intento de editar el vuelo ya cerrado también quedó registrado.
    expect(op.some((e) => e.action === 'denied' && /cerrado/.test(e.summary))).toBe(true);
    const report = await trailOf(reportId);
    expect(report.some((e) => e.actor_role === 'Piloto')).toBe(true);
    expect(report.some((e) => e.actor_role === 'Mantenimiento')).toBe(true);
    const expense = await trailOf(expenseId);
    expect(expense.some((e) => e.actor_role === 'Administración')).toBe(true);
    expect([...op, ...report, ...expense].every((e) => e.at && e.actor_name)).toBe(true);
    const reconciliation = (await su.get('/audit/?entity=reconciliation&limit=50')).data.data as {
      entity_id: string;
      summary: string;
    }[];
    expect(reconciliation.some((e) => e.entity_id === period && /Cerró/.test(e.summary))).toBe(
      true,
    );

    const page = await sessionAs(browser, s.super);
    await page.goto('/auditoria');
    await expect(page.locator('main').first()).toContainText(opCode);
    await page.context().close();
  });
});
