import type { ReactNode } from 'react';
import type { ClosingSignature, Ticket } from '../types/ticket.types';
import {
  paperDate,
  paperHours,
  type ExpenseLine,
  type ExpenseSheet,
  type FlightFormat,
} from '../utils/flightFormats';
import { cn } from '@/shared/utils/cn';

/**
 * Los formatos de papel de Transvalor. Son documentos del cliente: sus rótulos van en
 * español y en su orden, sin traducción. Lo que el sistema no registra queda en blanco.
 */

export interface PaperNames {
  brand: string;
  model: string;
  fbo: string;
  fuelSupplier: string;
  /** Nombre de un servicio que el FBO agregó y el papel no trae. */
  fboService: (code: string) => string;
}

interface FlightProps {
  ticket: Ticket;
  data: FlightFormat;
  names: PaperNames;
}

const RIF = 'J-30392774-2';

const EMPTY_TOW_ROWS = 6;
const LEG_ROWS = 10;
const EXPENSE_ROWS = 10;

const CONDITIONS = [
  ['round_trip', 'IDA Y VUELTA'],
  ['drop_off', 'SOLO DEJAR'],
  ['pick_up', 'SOLO BUSCAR'],
] as const;
const EXTRAS = [
  ['overnight', 'PERNOCTA'],
  ['stopover', 'ESCALA'],
] as const;
const FBO_SERVICES = [
  ['flight_plan', 'PLAN DE VUELO'],
  ['reception', 'RECEPCIÓN DE PERSONAS Y COSAS'],
  ['supplies', 'SUMINISTROS'],
  ['ground_support', 'APOYO EN TIERRA'],
] as const;
const FOREIGN_SERVICES = [
  ['fuel', 'COMBUSTIBLE'],
  ['towing', 'REMOLQUES'],
  ['transfers', 'TRASLADOS'],
  ['lodging', 'HOSPEDAJE'],
  ['supplies', 'SUMINISTROS'],
  ['vip', 'SALÓN VIP'],
  ['ground_support', 'APOYO EN TIERRA'],
] as const;
const SIGNATURES = [
  ['sign_captain', 'CAPITÁN DE NAVE'],
  ['sign_maintenance', 'COORD. MANTTO.'],
  ['sign_avsec', 'COORD. AVSEC'],
  ['sign_general', 'GERENTE GENERAL'],
] as const;

function money(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function listOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function Check({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="mr-3 inline-block whitespace-nowrap">
      {on ? '☒' : '☐'} {children}
    </span>
  );
}

function Checks({
  options,
  chosen,
}: {
  options: readonly (readonly [string, string])[];
  chosen: string[];
}) {
  return options.map(([value, label]) => (
    <Check key={value} on={chosen.includes(value)}>
      {label}
    </Check>
  ));
}

function Cell({
  span = 1,
  head = false,
  className,
  children,
}: {
  span?: number;
  head?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <td
      colSpan={span}
      className={cn(
        'border border-black px-1.5 py-1 align-middle',
        head && 'bg-neutral-200 text-center font-bold',
        className,
      )}
    >
      {children}
    </td>
  );
}

function Band({ children }: { children: ReactNode }) {
  return (
    <tr>
      <Cell span={12} head>
        {children}
      </Cell>
    </tr>
  );
}

function Letterhead({ title }: { title: string }) {
  return (
    <header className="mb-3 flex items-center gap-6">
      <div className="w-32 text-center text-[9px]">
        <img src="/formats/transvalor.png" alt="Transvalor" className="mx-auto h-14" />
        {RIF}
      </div>
      <h1 className="flex-1 whitespace-pre-line pr-32 text-center text-lg font-bold leading-tight">
        {title}
      </h1>
    </header>
  );
}

function Letterfoot() {
  return (
    <footer className="mt-4 flex justify-between gap-6 border-t-4 border-[#a83232] pt-2 text-[9px]">
      <p>
        0212 273 8332
        <br />
        atc@transvalororinoco.com
        <br />
        transvalor
      </p>
      <p className="max-w-[60%] text-right">
        CALLE 4TA TRANSVERSAL DE LA URBANIZACIÓN MONTE CRISTO. EDIF TORRE BNC. PISO SEMISÓTANO. OF
        SS-02 SECTOR BOLEÍTA NORTE. CARACAS, EDO MIRANDA. ZONA POSTAL 1071.
      </p>
    </footer>
  );
}

function AircraftAndPurpose({ ticket, data, names }: FlightProps) {
  return (
    <>
      <Band>DATOS DE LA AERONAVE</Band>
      <tr>
        <Cell span={4}>
          <b>Marca:</b> {names.brand}
        </Cell>
        <Cell span={4}>
          <b>Modelo:</b> {names.model}
        </Cell>
        <Cell span={4}>
          <b>Matrícula:</b> {text(ticket.payload.aircraft)}
        </Cell>
      </tr>
      <Band>TIPO DE OPERACIÓN</Band>
      <tr>
        <Cell span={12} className="text-center">
          <Check on={data.carriesPeople}>TRASLADO DE PERSONAS</Check>
          <Check on={false}>VUELO DE COMPROBACIÓN</Check>
          <Check on={false}>TRASLADO A OMAC</Check>
          <Check on={false}>SOLO COMBUSTIBLE</Check>
        </Cell>
      </tr>
    </>
  );
}

function ServiceAndFbo({ ticket, data, names }: FlightProps) {
  const services = listOf(ticket.payload.fbo_services);
  return (
    <>
      <tr>
        <Cell span={3} head>
          CANTIDAD DE PERSONAS
        </Cell>
        <Cell span={5} head>
          TIPO DE SERVICIO
        </Cell>
        <Cell span={4} head>
          CONDICIÓN
        </Cell>
      </tr>
      <tr>
        <Cell span={3} className="text-center">
          {data.people ?? ''}
        </Cell>
        <Cell span={5}>
          <Checks options={CONDITIONS} chosen={data.conditions} />
        </Cell>
        <Cell span={4}>
          <Checks options={EXTRAS} chosen={data.conditions} />
        </Cell>
      </tr>
      <tr>
        <Cell span={3} head>
          TRAMITADO POR FBO
        </Cell>
        <Cell span={5} head>
          NOMBRE DEL OPERADOR DE BASE FIJA (FBO)
        </Cell>
        <Cell span={4} head>
          NOMBRE DEL DESPACHADOR
        </Cell>
      </tr>
      <tr>
        <Cell span={3} className="text-center">
          <Check on={data.fbo === true}>SÍ</Check>
          <Check on={data.fbo === false}>NO</Check>
        </Cell>
        <Cell span={5}>{names.fbo}</Cell>
        <Cell span={4}>{text(ticket.payload.dispatcher)}</Cell>
      </tr>
      <Band>SERVICIOS PRESTADOS POR EL FBO</Band>
      <tr>
        <Cell span={12}>
          <Checks options={FBO_SERVICES} chosen={services} />
          {services
            .filter((code) => !FBO_SERVICES.some(([known]) => known === code))
            .map((code) => (
              <Check key={code} on>
                {names.fboService(code).toUpperCase()}
              </Check>
            ))}
        </Cell>
      </tr>
    </>
  );
}

function routeEnds(data: FlightFormat): { from: string; to: string } {
  const first = data.legs[0];
  if (!first) return { from: '', to: '' };
  return { from: first.from, to: data.legs.map((leg) => leg.to).join(' / ') };
}

export function AirOperationFormat({
  ticket,
  data,
  names,
  captain,
  signatures,
}: FlightProps & { captain: string; signatures: ClosingSignature[] }) {
  const route = routeEnds(data);
  const note = (label: string, value: string) => (
    <tr>
      <Cell span={12} className="h-16 whitespace-pre-line align-top">
        <b>{label}:</b> {value}
      </Cell>
    </tr>
  );
  return (
    <article data-testid="format-air">
      <Letterhead title={'FORMATO DE REPORTE DE LAS\nOPERACIONES AÉREAS'} />
      <div className="mb-2 flex justify-between font-bold">
        <p>FECHA: {data.date}</p>
        <p>
          <span className="text-[#c00000]">Número de Control:</span> {ticket.control_number}
        </p>
      </div>
      <table className="w-full table-fixed border-collapse">
        <tbody>
          <AircraftAndPurpose ticket={ticket} data={data} names={names} />
          <Band>DATOS DEL VUELO</Band>
          <tr>
            <Cell span={4} head>
              CAPITÁN DE NAVE
            </Cell>
            <Cell span={5} head>
              RUTA
            </Cell>
            <Cell span={3} head>
              TIEMPO DE VUELO
            </Cell>
          </tr>
          <tr>
            <Cell span={4}>{captain}</Cell>
            <Cell span={2}>
              <b>DESDE:</b> {route.from}
            </Cell>
            <Cell span={3}>
              <b>HASTA:</b> {route.to}
            </Cell>
            <Cell span={3} className="text-center">
              {data.flightTime}
            </Cell>
          </tr>
          <ServiceAndFbo ticket={ticket} data={data} names={names} />
          <Band>ASISTENCIA DEL OPERADOR DE BASE FIJA (FBO) EN EL EXTERIOR</Band>
          <tr>
            <Cell span={12}>
              <Checks
                options={FOREIGN_SERVICES}
                chosen={listOf(ticket.payload.foreign_support_services)}
              />
            </Cell>
          </tr>
          <Band>SERVICIOS DE APOYO EN TIERRA - OPERACIONES NACIONALES</Band>
          <tr>
            <Cell span={3} head>
              CANT. REMOLQUES
            </Cell>
            <Cell span={9} head>
              ABASTECIMIENTO DE COMBUSTIBLE
            </Cell>
          </tr>
          <tr>
            <Cell span={3} className="text-center">
              {data.towCount}
            </Cell>
            <Cell span={5}>
              <b>BROKER:</b> {names.fuelSupplier}
            </Cell>
            <Cell span={4}>
              <b>CANT. DE COMBUSTIBLE:</b> {data.fuelLiters == null ? '' : `${data.fuelLiters} L`}
            </Cell>
          </tr>
          <tr>
            <Cell span={6}>
              <b>REPORTAJES DE LA AERONAVE:</b> <Check on={data.reported === true}>SÍ</Check>
              <Check on={data.reported === false}>NO</Check>
            </Cell>
            <Cell span={6}>
              <Check on={data.available === true}>DISPONIBLE</Check>
              <Check on={data.available === false}>INDISPONIBLE</Check>
            </Cell>
          </tr>
          <tr>
            <Cell span={12}>
              <b>CÓDIGO ATA FALLA:</b> {data.ataCode}
            </Cell>
          </tr>
          {note('DESCRIPCIÓN DE LA FALLA', data.failure)}
          {note('MEDIDA CORRECTIVA', data.corrective)}
          {note('OBSERVACIONES', text(ticket.payload.observations))}
          <tr>
            {SIGNATURES.map(([code, label]) => (
              <Cell key={code} span={3} head>
                {label}
              </Cell>
            ))}
          </tr>
          <tr>
            {SIGNATURES.map(([code]) => {
              const signature = signatures.find((item) => item.step_code === code);
              return (
                <Cell key={code} span={3} className="h-20 text-center text-[9px]">
                  {signature && (
                    <>
                      <img
                        src={signature.signature_url}
                        alt={signature.user_name}
                        className="mx-auto max-h-12"
                      />
                      {signature.user_name}
                    </>
                  )}
                </Cell>
              );
            })}
          </tr>
        </tbody>
      </table>
      <Letterfoot />
    </article>
  );
}

export function GroundOperationFormat({
  ticket,
  data,
  names,
  captain,
  copilot,
}: FlightProps & { captain: string; copilot: string }) {
  const route = routeEnds(data);
  const blanks = Math.max(0, EMPTY_TOW_ROWS - data.towLines.length);
  const ice = (
    <Cell span={2} className="text-center">
      <Check on={false}>SÍ</Check>
      <Check on={false}>NO</Check>
    </Cell>
  );
  return (
    <article data-testid="format-ground">
      <Letterhead title={'FORMATO DE REPORTE DE LAS\nOPERACIONES EN TIERRA'} />
      <p className="mb-2 font-bold">FECHA: {data.date}</p>
      <table className="w-full table-fixed border-collapse">
        <tbody>
          <AircraftAndPurpose ticket={ticket} data={data} names={names} />
          <Band>DATOS DEL VUELO</Band>
          <tr>
            <Cell span={4} head>
              CAPITÁN
            </Cell>
            <Cell span={4} head>
              COPILOTO
            </Cell>
            <Cell span={4} head>
              RUTA
            </Cell>
          </tr>
          <tr>
            <Cell span={4}>{captain}</Cell>
            <Cell span={4}>{copilot}</Cell>
            <Cell span={4}>
              <b>DESDE:</b> {route.from} <b className="ml-2">HASTA:</b> {route.to}
            </Cell>
          </tr>
          <ServiceAndFbo ticket={ticket} data={data} names={names} />
          <Band>SERVICIOS DE APOYO EN TIERRA - REMOLQUES</Band>
          <tr>
            <Cell span={6} head>
              FECHA / OPERADOR / DESDE / HASTA
            </Cell>
            <Cell span={2} head>
              COSTO
            </Cell>
            <Cell span={2} head>
              HIELO (5$)
            </Cell>
            <Cell span={2} head>
              TOTAL
            </Cell>
          </tr>
          {[...data.towLines, ...Array<string>(blanks).fill('')].map((line, index) => (
            <tr key={index} className="h-7">
              <Cell span={6}>{line}</Cell>
              <Cell span={2} />
              {ice}
              <Cell span={2} />
            </tr>
          ))}
          <Band>ABASTECIMIENTO DE COMBUSTIBLE</Band>
          <tr>
            <Cell span={12}>
              <b>BROKER:</b> {names.fuelSupplier}
            </Cell>
          </tr>
          <tr>
            <Cell span={6}>
              <b>Boleta Nro.:</b> {text(ticket.payload.fuel_slip)}
            </Cell>
            <Cell span={6}>
              <b>CANT. DE COMBUSTIBLE:</b> {data.fuelLiters == null ? '' : `${data.fuelLiters} L`}
            </Cell>
          </tr>
          <tr>
            <Cell span={12} className="h-24 whitespace-pre-line align-top">
              <b>OBSERVACIONES:</b> {text(ticket.payload.fuel_notes)}
            </Cell>
          </tr>
        </tbody>
      </table>
      <Letterfoot />
    </article>
  );
}

/** Columna del papel donde va el monto; sin columna propia, se escribe junto al concepto. */
function column(row: ExpenseLine): 'bolivars' | 'cardBolivars' | 'cardDollars' | null {
  if (row.currency === 'VES') return row.card ? 'cardBolivars' : 'bolivars';
  return row.card && row.currency === 'USD' ? 'cardDollars' : null;
}

export function TripExpensesFormat({
  ticket,
  data,
  sheet,
  captain,
  copilot,
}: Omit<FlightProps, 'names'> & { sheet: ExpenseSheet; captain: string; copilot: string }) {
  const blankLegs = Math.max(0, LEG_ROWS - data.legs.length);
  const blankRows = Math.max(0, EXPENSE_ROWS - sheet.rows.length);
  const bolivars = sheet.totals.find((total) => total.currency === 'VES');
  const others = sheet.totals.filter((total) => total.currency !== 'VES');
  const cardTotal = (currency: string) => {
    const total = sheet.cardTotals.find((item) => item.currency === currency);
    return total ? money(total.amount) : '';
  };
  const summary = (label: string, value = '') => (
    <tr key={label}>
      <td colSpan={4} className="px-1.5 py-1 text-right">
        {label}
      </td>
      <Cell span={3} className="text-right">
        {value}
      </Cell>
      <td colSpan={5} />
    </tr>
  );
  return (
    <article data-testid="format-expenses">
      <Letterhead title="REPORTE DE EGRESOS POR VIAJES" />
      <table className="mb-3 w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <Cell span={6}>
              <b>Reporte de Egresos Nro.:</b>
            </Cell>
            <Cell span={6}>
              <b>Avión:</b> {text(ticket.payload.aircraft)} · {ticket.code}
            </Cell>
          </tr>
          <tr>
            <Cell span={6}>
              <b>Capitán:</b> {captain}
            </Cell>
            <Cell span={6}>
              <b>Copiloto:</b> {copilot}
            </Cell>
          </tr>
        </tbody>
      </table>
      <table className="w-full table-fixed border-collapse">
        <tbody>
          <tr>
            {['Fecha', 'Salida', 'Llegada', 'Tiempo'].map((label) => (
              <Cell key={label} span={3} head>
                {label}
              </Cell>
            ))}
          </tr>
          {data.legs.map((leg, index) => (
            <tr key={index} className="text-center">
              <Cell span={3}>{paperDate(leg.date)}</Cell>
              <Cell span={3}>{leg.from}</Cell>
              <Cell span={3}>{leg.to}</Cell>
              <Cell span={3}>{paperHours(leg.minutes)}</Cell>
            </tr>
          ))}
          {Array.from({ length: blankLegs }, (_, index) => (
            <tr key={`leg-${index}`} className="h-5">
              <Cell span={3} />
              <Cell span={3} />
              <Cell span={3} />
              <Cell span={3} />
            </tr>
          ))}
          <tr>
            <Cell span={12}>
              <b>PAX:</b> {data.passengerNames.join(', ')}
            </Cell>
          </tr>
          <Band>Detalle de Egresos</Band>
          <tr>
            <Cell span={4} head>
              Conceptos
            </Cell>
            <Cell span={3} head>
              Bolívares
            </Cell>
            <Cell span={2} head>
              TDC Bs.
            </Cell>
            <Cell span={3} head>
              TDC $
            </Cell>
          </tr>
          {sheet.rows.map((row) => (
            <tr key={row.code}>
              <Cell span={4}>
                {row.concept}
                {!column(row) && ` (${row.card ? 'TDC ' : ''}${row.currency} ${money(row.amount)})`}
              </Cell>
              <Cell span={3} className="text-right">
                {column(row) === 'bolivars' && money(row.amount)}
              </Cell>
              <Cell span={2} className="text-right">
                {column(row) === 'cardBolivars' && money(row.amount)}
              </Cell>
              <Cell span={3} className="text-right">
                {column(row) === 'cardDollars' && money(row.amount)}
              </Cell>
            </tr>
          ))}
          {Array.from({ length: blankRows }, (_, index) => (
            <tr key={`row-${index}`} className="h-5">
              <Cell span={4} />
              <Cell span={3} />
              <Cell span={2} />
              <Cell span={3} />
            </tr>
          ))}
          <tr>
            <td colSpan={4} className="px-1.5 py-1 text-right">
              Total del Vuelo:
            </td>
            <Cell span={3} className="text-right">
              {bolivars && money(bolivars.amount)}
            </Cell>
            <Cell span={2} className="text-right">
              {cardTotal('VES')}
            </Cell>
            <Cell span={3} className="text-right">
              {cardTotal('USD')}
            </Cell>
          </tr>
          {others.map((total) =>
            summary(`Total en ${total.currency}:`, `${total.currency} ${money(total.amount)}`),
          )}
          {summary('Saldo Anterior:')}
          {summary('Más: Fondos Recibidos:')}
          {summary('Menos: Egresos Reportados:', bolivars ? money(bolivars.amount) : '')}
          {summary('Saldo Actual:')}
        </tbody>
      </table>
      <div className="mt-8 flex justify-around">
        <p>Elaborado por: ____________________</p>
        <p>Revisado por: ____________________</p>
      </div>
    </article>
  );
}
