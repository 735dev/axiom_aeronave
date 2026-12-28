import { expect, test, type Page } from '@playwright/test';
import { Api, login, REAL } from './support/world';

test.skip(!REAL, 'La disponibilidad del avión la decide el servidor');

/** Un mes completo por delante: ninguna hora queda en el pasado y no choca con otras pruebas. */
const MONTH = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);
const iso = (day: number) =>
  `${MONTH.getFullYear()}-${String(MONTH.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

async function choose(page: Page, button: string, option: RegExp) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await page.getByRole('option', { name: option }).first().click();
}

/** Llena el n-ésimo «Fecha y hora» del formulario. */
async function moment(page: Page, index: number, day: number, hour: string) {
  await page.getByRole('button', { name: 'Fecha y hora', exact: true }).nth(index).click();
  const panel = page.locator('[data-datetime-popover]');
  const title = panel.getByRole('button', { name: / de \d{4}$/ });
  const wanted = `${MONTH.toLocaleDateString('es', { month: 'long' })} de ${MONTH.getFullYear()}`;
  // Abre en hoy o en el mes de la hora anterior: nunca a más de un mes de distancia.
  await expect(title).toBeVisible();
  if ((await title.innerText()).toLowerCase() !== wanted) {
    await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
  }
  await expect(title).toHaveText(new RegExp(wanted, 'i'));
  // Un día con otro vuelo se anuncia «12, ocupado», pero sigue abierto para las horas libres.
  await panel
    .getByRole('button', { name: new RegExp(`^${day}(,|$)`) })
    .first()
    .click();
  const [h, m] = hour.split(':') as [string, string];
  await panel.getByRole('listbox', { name: 'Hora' }).getByRole('option', { name: h, exact: true }).click();
  await panel.getByRole('listbox', { name: 'Minuto' }).getByRole('option', { name: m, exact: true }).click();
  await panel.getByRole('button', { name: 'Listo', exact: true }).click();
}

async function newFlight(page: Page, client: string, conditions: string[]) {
  await page.goto('/tickets');
  await page.getByRole('button', { name: 'Nuevo ticket', exact: true }).click();
  await page.getByRole('button', { name: /^Operación aérea/ }).click();
  await page.locator('input[name="aircraft"] + button').click();
  await page.getByRole('option', { name: /YV2822/ }).click();
  const form = page.getByRole('dialog');
  for (const condition of conditions) {
    await form.getByText(condition, { exact: true }).first().click();
  }
  await choose(page, 'Cliente', new RegExp(client));
}

async function created(page: Page, api: Api) {
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page).toHaveURL(/\/tickets\/[^/]+$/);
  const report = (await api.get(`/tickets/${page.url().split('/').pop()}/`)).data;
  return (await api.get(`/tickets/${report.parent_id}/`)).data;
}

test('ida y vuelta con pernocta, y otro cliente el mismo día en el mismo avión', async ({ page }) => {
  const api = await Api.as('gerencia@transvalor.com');
  const stamp = String(Date.now()).slice(-7);
  const names = [`Minera Caroní ${stamp}`, `Clínica Ávila ${stamp}`] as const;
  const clients: string[] = [];
  for (const [i, name] of names.entries()) {
    const client = await api.post('/clients/', {
      kind: 'legal',
      full_name: name,
      document_type: 'rif',
      document_number: `J-3${stamp}-${i}`,
    });
    clients.push(client.data.id);
  }
  const people = [`Ana Rojas ${stamp}`, `Luis Pérez ${stamp}`];
  for (const [i, person] of people.entries()) {
    await api.post('/persons/', {
      client_id: clients[0],
      full_name: person,
      document: `V-${Number(stamp) + 10_000_000 + i}`,
      nationality: 'VE',
      birth_date: '1985-03-10',
    });
  }
  await login(page, 'gerencia@transvalor.com');

  await newFlight(page, names[0], ['Ida y vuelta', 'Pernocta', 'Personas']);
  for (const person of people) {
    await choose(page, 'Agregar una persona que ya existe', new RegExp(person));
  }
  await choose(page, 'Origen', /^SVMI/);
  await choose(page, 'Destino', /^PZO|^SVPR/);
  await moment(page, 0, 12, '08:00');
  await moment(page, 1, 12, '09:30');
  await moment(page, 2, 12, '20:00');
  await moment(page, 3, 13, '07:00');
  await choose(page, 'Sale de', /^PZO|^SVPR/);
  await moment(page, 4, 13, '08:00');
  await choose(page, 'Aeropuerto de retorno', /^SVMI/);
  await moment(page, 5, 13, '09:30');
  await page.screenshot({ path: test.info().outputPath('ida.png'), fullPage: true });
  const stay = await created(page, api);
  expect(stay.payload).toMatchObject({
    date: iso(12),
    departure_time: '08:00',
    overnight_from: iso(12),
    overnight_until: iso(13),
    return_date: iso(13),
    return_time: '08:00',
  });

  const manifest = (await api.get(`/tickets/${stay.id}/passengers/`)).data;
  expect(JSON.stringify(manifest)).toContain(people[0]);
  expect(JSON.stringify(manifest)).toContain(people[1]);

  // Entre la llegada y la pernocta el avión está libre: otro cliente puede volar esa tarde.
  await newFlight(page, names[1], ['Solo dejar']);
  await choose(page, 'Origen', /^PZO|^SVPR/);
  await choose(page, 'Destino', /^SVMI/);
  await moment(page, 0, 12, '14:00');
  await moment(page, 1, 12, '15:30');
  const afternoon = await created(page, api);
  expect(afternoon.payload.date).toBe(iso(12));
  expect(afternoon.client_id).not.toBe(stay.client_id);

  // Durante la pernocta no: el servidor lo rechaza y dice con qué vuelo choca.
  const clash = await api.call<{ detail: string }>(
    'POST',
    '/tickets/',
    {
      type_code: 'operation',
      title: 'Choque',
      payload: {
        aircraft: 'YV2822',
        origin: afternoon.payload.origin,
        destination: afternoon.payload.destination,
        date: iso(12),
        departure_time: '21:00',
        destination_date: iso(12),
        destination_time: '22:00',
      },
    },
    false,
  );
  expect(clash.status).toBe(422);
  expect(JSON.stringify(clash.data)).toContain(stay.code);

  for (const flight of [stay, afternoon]) {
    await page.goto(`/tickets/${flight.id}`);
    await expect(page.getByText(flight.code).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: test.info().outputPath(`${flight.code}.png`), fullPage: true });
  }

  // En el teléfono nada se sale del ancho de la pantalla.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/tickets/${stay.id}`);
  await expect(page.getByText(people[0]!).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('telefono.png'), fullPage: true });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
