import {
  FieldDef,
  StatusDef,
  StepDef,
  Ticket,
  TicketType,
} from '@/features/tickets/types/ticket.types';

const ATA_CHAPTERS = [
  {
    "value": "05",
    "label": "05 · Límites de tiempo y revisiones"
  },
  {
    "value": "06",
    "label": "06 · Dimensiones y áreas"
  },
  {
    "value": "07",
    "label": "07 · Elevación y apuntalamiento"
  },
  {
    "value": "08",
    "label": "08 · Pesaje y balance"
  },
  {
    "value": "09",
    "label": "09 · Remolque y rodaje"
  },
  {
    "value": "10",
    "label": "10 · Estacionamiento y amarre"
  },
  {
    "value": "11",
    "label": "11 · Letreros y marcas"
  },
  {
    "value": "12",
    "label": "12 · Servicio"
  },
  {
    "value": "20",
    "label": "20 · Prácticas estándar"
  },
  {
    "value": "21",
    "label": "21 · Aire acondicionado y presurización"
  },
  {
    "value": "22",
    "label": "22 · Vuelo automático"
  },
  {
    "value": "23",
    "label": "23 · Comunicaciones"
  },
  {
    "value": "24",
    "label": "24 · Energía eléctrica"
  },
  {
    "value": "25",
    "label": "25 · Equipos y mobiliario"
  },
  {
    "value": "26",
    "label": "26 · Protección contra incendios"
  },
  {
    "value": "27",
    "label": "27 · Controles de vuelo"
  },
  {
    "value": "28",
    "label": "28 · Combustible"
  },
  {
    "value": "29",
    "label": "29 · Sistema hidráulico"
  },
  {
    "value": "30",
    "label": "30 · Protección contra hielo y lluvia"
  },
  {
    "value": "31",
    "label": "31 · Instrumentos y registros"
  },
  {
    "value": "32",
    "label": "32 · Tren de aterrizaje"
  },
  {
    "value": "33",
    "label": "33 · Luces"
  },
  {
    "value": "34",
    "label": "34 · Navegación"
  },
  {
    "value": "35",
    "label": "35 · Oxígeno"
  },
  {
    "value": "36",
    "label": "36 · Sistema neumático"
  },
  {
    "value": "37",
    "label": "37 · Vacío"
  },
  {
    "value": "38",
    "label": "38 · Agua y residuos"
  },
  {
    "value": "45",
    "label": "45 · Sistema central de mantenimiento"
  },
  {
    "value": "46",
    "label": "46 · Sistemas de información"
  },
  {
    "value": "49",
    "label": "49 · Unidad de potencia auxiliar"
  },
  {
    "value": "50",
    "label": "50 · Compartimentos de carga"
  },
  {
    "value": "51",
    "label": "51 · Prácticas estándar de estructuras"
  },
  {
    "value": "52",
    "label": "52 · Puertas"
  },
  {
    "value": "53",
    "label": "53 · Fuselaje"
  },
  {
    "value": "54",
    "label": "54 · Góndolas y pilones"
  },
  {
    "value": "55",
    "label": "55 · Estabilizadores"
  },
  {
    "value": "56",
    "label": "56 · Ventanas"
  },
  {
    "value": "57",
    "label": "57 · Alas"
  },
  {
    "value": "61",
    "label": "61 · Hélices"
  },
  {
    "value": "62",
    "label": "62 · Rotor principal"
  },
  {
    "value": "63",
    "label": "63 · Transmisión del rotor principal"
  },
  {
    "value": "64",
    "label": "64 · Rotor de cola"
  },
  {
    "value": "65",
    "label": "65 · Transmisión del rotor de cola"
  },
  {
    "value": "66",
    "label": "66 · Plegado de rotor y pilón"
  },
  {
    "value": "67",
    "label": "67 · Controles del rotor"
  },
  {
    "value": "71",
    "label": "71 · Planta motriz"
  },
  {
    "value": "72",
    "label": "72 · Motor"
  },
  {
    "value": "73",
    "label": "73 · Combustible y control del motor"
  },
  {
    "value": "74",
    "label": "74 · Encendido"
  },
  {
    "value": "75",
    "label": "75 · Aire del motor"
  },
  {
    "value": "76",
    "label": "76 · Controles del motor"
  },
  {
    "value": "77",
    "label": "77 · Indicaciones del motor"
  },
  {
    "value": "78",
    "label": "78 · Escape"
  },
  {
    "value": "79",
    "label": "79 · Aceite"
  },
  {
    "value": "80",
    "label": "80 · Arranque"
  },
  {
    "value": "81",
    "label": "81 · Turboalimentación"
  },
  {
    "value": "82",
    "label": "82 · Inyección de agua"
  },
  {
    "value": "83",
    "label": "83 · Cajas de accesorios"
  },
  {
    "value": "84",
    "label": "84 · Aumento de propulsión"
  }
];

function field(
  key: string,
  label: string,
  type: FieldDef['type'],
  order: number,
  extra: Partial<FieldDef> = {},
): FieldDef {
  return {
    id: `f-${key}-${order}`,
    key,
    label,
    type,
    required: extra.required ?? false,
    width: extra.width ?? 'full',
    sort_order: order,
    ...extra,
  };
}

function status(
  code: string,
  name: string,
  color: StatusDef['color'],
  order: number,
  extra: Partial<StatusDef> = {},
): StatusDef {
  return {
    id: `s-${code}-${order}`,
    code,
    name,
    color,
    sort_order: order,
    is_initial: extra.is_initial ?? order === 1,
    is_final: extra.is_final ?? false,
    counts_as_committed: extra.counts_as_committed ?? true,
    advance_rules: extra.advance_rules,
  };
}

function step(
  code: string,
  name: string,
  order: number,
  roleId?: string,
  roleName?: string,
  required = true,
  requiresSignature = false,
): StepDef {
  return {
    id: `st-${code}-${order}`,
    code,
    name,
    role_id: roleId,
    role_name: roleName,
    required,
    requires_signature: requiresSignature,
    sort_order: order,
  };
}

const OPEN_STATUSES: StatusDef[] = [
  status('open', 'Abierto', 'info', 1, { is_initial: true }),
  status('in_progress', 'En proceso', 'warning', 2),
  status('blocked', 'Bloqueado', 'danger', 3),
  status('done', 'Resuelto', 'success', 4, { is_final: true }),
  status('cancelled', 'Anulado', 'default', 5, { is_final: true, counts_as_committed: false }),
];

export const ticketTypes: TicketType[] = [
  {
    id: 'tt-op',
    code: 'operation',
    name: 'Operación aérea',
    description: 'Expediente del vuelo. Agrupa todo el trabajo asociado.',
    is_root: true,
    child_type_codes: ['expense', 'technical_report', 'inac_permit'],
    default_role_id: 'r-3',
    default_role_name: 'Piloto',
    blocks_parent_close: false,
    relation_kinds: ['aircraft', 'airport'],
    is_system: true,
    is_active: true,
    tickets_count: 0,
    fields: [
      field('date', 'Fecha', 'date', 1, { required: true, width: 'half', role: 'accounting_date' }),
      field('aircraft', 'Matrícula', 'select', 3, { catalog: 'aircrafts', required: true, width: 'half', role: 'aircraft' }),
      field('aircraft_brand', 'Marca', 'select', 4, { catalog: 'aircraft_brands', width: 'half', role: 'aircraft_brand', read_only: true, help: 'Sale de la matrícula. No se vuelve a escribir.' }),
      field('aircraft_model', 'Modelo', 'select', 5, { catalog: 'aircraft_models', width: 'half', role: 'aircraft_model', depends_on: 'aircraft_brand', read_only: true, help: 'Sale de la matrícula. No se vuelve a escribir.' }),
      field('regime', 'Régimen', 'select', 6, { catalog: 'flight_regimes', width: 'half', help: 'Al elegir la matrícula queda el régimen de esa aeronave. Taxi aéreo solo lista las matrículas habilitadas para ese régimen.' }),
      field('scope', 'Alcance', 'select', 7, { catalog: 'operation_scopes', width: 'half' }),
      field('service_type', 'Tipo de servicio', 'checkbox_group', 8, {
        width: 'full',
        help: 'Con RAV 91: personas, cosas, carga y animales vivos. El resto solo con RAV 135. En RAV 91 pueden ir personas y carga juntas, salvo mercancía peligrosa.',
        options: [
          { value: 'passengers', label: 'Personas' },
          { value: 'baggage', label: 'Cosas' },
          { value: 'cargo', label: 'Carga' },
          { value: 'mail', label: 'Correo' },
          { value: 'cargo_mail', label: 'Carga y correo' },
          { value: 'on_demand', label: 'Servicios especiales (INAC)' },
          { value: 'ambulance', label: 'Transporte de pacientes' },
          { value: 'valuables', label: 'Traslado de valores' },
          { value: 'live_animals', label: 'Animales vivos' },
        ],
      }),
      field('service_condition', 'Condición', 'select', 9, { width: 'half', options: [
        { value: 'round_trip', label: 'Ida y vuelta' },
        { value: 'drop_off', label: 'Solo dejar' },
        { value: 'pick_up', label: 'Solo buscar' },
        { value: 'overnight', label: 'Pernocta' },
        { value: 'stopover', label: 'Escala' },
      ] }),
      field('overnight', '¿Pernocta?', 'checkbox', 10, { width: 'half' }),
      field('origin', 'Desde', 'select', 11, { catalog: 'airports', required: true, width: 'half' }),
      field('destination', 'Hasta', 'select', 12, { catalog: 'airports', required: true, width: 'half' }),
      field('captain', 'Capitán de nave', 'select', 13, { catalog: 'users:pilot', width: 'half' }),
      field('flight_time', 'Tiempo de vuelo', 'text', 14, { width: 'half' }),
      field('departure_time', 'Hora de salida', 'time', 15, { width: 'half' }),
      field('return_date', 'Fecha de retorno', 'date', 16, { width: 'half', help: 'Con ida y vuelta o con pernocta. Puede ser otro día. Si el retorno es otro ticket, se agrupa en la factura.' }),
      field('return_time', 'Hora de retorno', 'time', 16, { width: 'half' }),
      field('return_airport', 'Aeropuerto de retorno', 'select', 16.4, {
        catalog: 'airports',
        width: 'half',
        help: 'Solo con aviación privada (RAV 91) e ida y vuelta. Puede ser otro aeropuerto.',
      }),
      field('leg_alternates', 'Alternos por tramo', 'textarea', 16.6, {
        help: 'Aeropuerto de contingencia, fecha y hora de cada tramo. Los escribe el piloto.',
        step_code: 'planning',
      }),
      field('passengers', 'Cantidad de personas', 'integer', 17, { width: 'half', help: 'Asientos de personas, sin la tripulación. La RAV 135 llega hasta 19 (sección 119.10).' }),
      field('exchange_rate', 'Tasa del día (Bs/USD)', 'number', 18, { width: 'half', role: 'exchange_rate', help: 'La propone el sistema (tasa oficial). Puedes escribirla a mano.' }),
      field('fbo_processed', '¿Tramitado por FBO?', 'checkbox', 19, { width: 'half' }),
      field('fbo_name', 'Nombre del FBO', 'select', 20, { catalog: 'fbos', width: 'half' }),
      field('dispatcher', 'Nombre del despachador', 'text', 21, {
        width: 'half',
        step_code: 'ground',
        help: 'Quien autorizó el despacho. Lo registra apoyo en tierra, no el piloto.',
      }),
      field('fbo_services', 'Servicios prestados por el FBO', 'checkbox_group', 22, { options: [
        { value: 'flight_plan', label: 'Plan de vuelo' }, { value: 'reception', label: 'Recepción de personas y cosas' },
        { value: 'supplies', label: 'Suministros' }, { value: 'ground_support', label: 'Apoyo en tierra' },
      ] }),
      field('foreign_support_services', 'Asistencia FBO en el exterior', 'checkbox_group', 23, { options: [
        { value: 'fuel', label: 'Combustible' }, { value: 'towing', label: 'Remolques' }, { value: 'transfers', label: 'Traslados' },
        { value: 'lodging', label: 'Hospedaje' }, { value: 'supplies', label: 'Suministros' }, { value: 'vip', label: 'Salón VIP' },
        { value: 'ground_support', label: 'Apoyo en tierra' },
      ] }),
      field('ground_support_services', 'Servicios de apoyo en tierra', 'checkbox_group', 24, { options: [
        { value: 'towing', label: 'Remolques' }, { value: 'fuel', label: 'Abastecimiento de combustible' }, { value: 'broker', label: 'Broker' },
      ] }),
      field('tow_count', 'Cantidad de remolques', 'number', 25, { width: 'half', help: 'Los remolques no llevan factura.' }),
      field('fuel_supplier', 'Broker / proveedor de combustible', 'select', 26, { catalog: 'fuel_suppliers', width: 'half', step_code: 'ground', depends_on: 'when:fuel_requested' }),
      field('fuel_quantity', 'Combustible a abastecer (litros)', 'number', 27, { width: 'half', step_code: 'ground', depends_on: 'when:fuel_requested' }),
      field('aircraft_reported', '¿Reportajes de la aeronave?', 'checkbox', 28, { width: 'half' }),
      field('aircraft_availability', 'Disponibilidad', 'select', 29, { width: 'half', options: [
        { value: 'available', label: 'Disponible' },
        { value: 'unavailable', label: 'Indisponible' },
      ] }),
      field('ata_failure_code', 'Código ATA falla', 'text', 30, { width: 'half' }),
      field('failure_description', 'Descripción de la falla', 'textarea', 31),

      field('attachments', 'Adjuntos', 'file', 22, {
        width: 'full',
        help: 'Fotos o PDF de la solicitud, la autorización o cualquier soporte. Se guardan con la operación desde que se abre.',
      }),
      field('observations', 'Observaciones', 'textarea', 33),
      field('manifest', 'Manifiesto de personas', 'file', 34),
      field('schedule', 'Clase de operación', 'select', 35, { width: 'half', help: 'RAV 119, secciones 119.45 y 119.46.', options: [
        { value: 'regular', label: 'Regular' },
        { value: 'non_regular', label: 'No regular' },
      ] }),
      field('flight_rules', 'Reglas de vuelo', 'select', 36, { width: 'half', help: 'RAV 135, capítulo D, y RAV 91.', options: [
        { value: 'vfr', label: 'VFR' },
        { value: 'ifr', label: 'IFR' },
      ] }),
      field('governing_rav', 'Regulación que aplica', 'select', 37, {
        width: 'half',
        help: 'RAV 119, secciones 119.9 a 119.11. Hasta 19 asientos y 5.700 kg: RAV 135.',
        options: [
          { value: 'rav_135', label: 'RAV 135' },
          { value: 'rav_121', label: 'RAV 121' },
          { value: 'rav_125', label: 'RAV 125' },
          { value: 'rav_91', label: 'RAV 91' },
        ],
      }),
      field('alternate', 'Aeródromo de alternativa', 'select', 38, { catalog: 'airports', width: 'half', step_code: 'planning', help: 'RAV 135, capítulo D, cuando el vuelo es IFR.' }),
      field('copilot', 'Copiloto', 'select', 39, { catalog: 'users:copilot', width: 'half', help: 'Sale de la tripulación fija de la matrícula. Rol Copiloto.' }),
      field('dangerous_goods', '¿Transporta mercancías peligrosas?', 'checkbox', 40, { width: 'half', help: 'RAV 135, capítulo L. Exige aprobación específica.' }),
      field('actual_departure', 'Hora real de salida', 'time', 40.1, { step_code: 'requirements' }),
      field('actual_arrival', 'Hora real de llegada', 'time', 40.2, { step_code: 'requirements' }),
      field('arrival_next_day', 'Llegó al día siguiente', 'checkbox', 40.3, { step_code: 'requirements' }),
      field('planned_fuel', 'Combustible previsto (litros)', 'number', 40.4, {
        width: 'half',
        step_code: 'planning',
        help: 'Lo llena el piloto. Apoyo en tierra lo ve en solo lectura.',
      }),
      field('crew_inspection', 'Inspección de 360° de la tripulación', 'checkbox', 40.5, {
        width: 'half',
        step_code: 'preflight',
        help: 'Registra la revisión después del abastecimiento y antes de iniciar el vuelo.',
      }),
      field('passenger_document', 'Documento de pasajero', 'file', 40.55),
      field('dosa_payment_file', 'Comprobante de pago DOSA', 'file', 40.6, { step_code: 'requirements' }),
      field('fuel_slip_file', 'Comprobante de combustible en base', 'file', 40.7, { step_code: 'ground' }),
      field("off_base", "¿Abastecimiento fuera de la base?", "checkbox", 26, {"required": false, "width": "full", "help": "Lo registra el piloto o copiloto si se abasteció fuera de la base.", "edit_permission": "operations.crew", "step_code": "preflight"}),
      field("off_base_fuel_liters", "Litros fuera de la base", "number", 26, {"required": false, "width": "half", "help": "Litros. El monto lo carga administración.", "depends_on": "when:off_base", "edit_permission": "operations.crew", "step_code": "preflight"}),
      field('off_base_fuel_entries', 'Abastecimientos fuera de la base', 'textarea', 26, { width: 'full', depends_on: 'when:off_base', edit_permission: 'operations.crew', step_code: 'preflight' }),
      field("off_base_catering", "Catering fuera de la base", "textarea", 26, {"required": false, "width": "full", "depends_on": "when:off_base", "edit_permission": "operations.crew", "step_code": "preflight"}),
      field("fuel_requested", "¿Combustible?", "checkbox", 51, {"required": false, "width": "half", "step_code": "ground"}),
      field("off_base_fuel_file", "Comprobante de combustible fuera de base", "file", 93, {"required": false, "width": "full", "step_code": "preflight", "edit_permission": "operations.crew", "depends_on": "when:off_base"}),
      field("preflight_findings", "Novedades detectadas en prevuelo", "checkbox_group", 91, {"required": false, "width": "full", "options": [{"value": "fuel", "label": "Combustible o fugas"}, {"value": "engine", "label": "Motor o hélices"}, {"value": "controls", "label": "Controles de vuelo"}, {"value": "electrical", "label": "Instrumentos o sistema eléctrico"}, {"value": "gear", "label": "Tren de aterrizaje o neumáticos"}, {"value": "structure", "label": "Estructura, superficies o puertas"}, {"value": "other", "label": "Otra novedad"}], "step_code": "preflight", "edit_permission": "operations.crew", "help": "Marca únicamente las novedades observadas. Si hay alguna, mantenimiento debe autorizar antes de iniciar el vuelo."}),
      field("preflight_detail", "Descripción de las novedades", "textarea", 92, {"depends_on": "when:preflight_findings", "required": true, "width": "full", "step_code": "preflight", "edit_permission": "operations.crew"}),
      field("preflight_maintenance_note", "Evaluación y acciones de mantenimiento", "textarea", 93, {"required": false, "width": "full", "step_code": "preflight_clearance", "edit_permission": "tickets.edit.technical_report"}),
      field("preflight_airworthy", "Visto bueno de mantenimiento para el vuelo", "checkbox", 94, {"required": false, "width": "half", "step_code": "preflight_clearance", "edit_permission": "tickets.edit.technical_report"}),
      field("preflight_ata_chapter", "Capítulo ATA (si se conoce)", "select", 92, {"depends_on": "when:preflight_findings", "required": false, "width": "half", "step_code": "preflight", "edit_permission": "operations.crew", "options": ATA_CHAPTERS}),
      field('per_diem_invoice', 'Facturas de viáticos', 'file', 40.8, {
        step_code: 'requirements',
        help: 'Si los hubo. Pueden ser cero.',
      }),
      field('ground_supplies', 'Suministros', 'textarea', 41, {
        step_code: 'ground',
        help: 'Sin FBO, apoyo en tierra ve los suministros.',
      }),
      field('cost_invoice', 'Factura de costos', 'file', 42, {
        step_code: 'ground',
        help: 'Sin FBO, la única factura es la de costos.',
      }),
    ],
    statuses: [
      status('planned', 'Programada', 'info', 1, { is_initial: true }),
      status('in_progress', 'En curso', 'warning', 2),
      status('to_sign', 'Por firmar', 'warning', 3),
      status('closed', 'Cerrada', 'success', 4, { is_final: true }),
      status('cancelled', 'Anulada', 'default', 5, { is_final: true, counts_as_committed: false }),
      status('expired', 'Expirada', 'danger', 6, { counts_as_committed: false }),
    ],
    steps: [
      step('planning', 'Planificación', 1, 'r-3', 'Piloto'),
      step('ground', 'Apoyo en tierra', 2, 'r-5', 'Apoyo en tierra'),
      step('preflight', 'Verificación prevuelo', 2.5, 'r-3', 'Piloto', false),
      step('preflight_clearance', 'Visto bueno de mantenimiento', 2.7, 'r-4', 'Mantenimiento', false),
      step('requirements', 'Vuelo de la tripulación', 3, 'r-3', 'Piloto'),
      step('technical', 'Reporte técnico', 4, 'r-3', 'Piloto'),
      step('sign_captain', 'Firma del capitán de nave', 5, 'r-3', 'Piloto', true, true),
      step('sign_maintenance', 'Firma de coordinación de mantenimiento', 6, 'r-4', 'Mantenimiento', true, true),
      step('sign_avsec', 'Firma de coordinación AVSEC', 7, 'r-8', 'Coordinación AVSEC', true, true),
      step('sign_general', 'Firma de la gerencia general', 8, 'r-7', 'Gerencia General', true, true),
    ],
  },
  {
    id: 'tt-exp',
    code: 'expense',
    name: 'Gasto',
    description: 'Renglón de gasto con su comprobante.',
    is_root: false,
    child_type_codes: [],
    default_role_id: 'r-3',
    default_role_name: 'Piloto',
    blocks_parent_close: true,
    relation_kinds: ['aircraft', 'service'],
    is_system: true,
    is_active: true,
    tickets_count: 0,
    fields: [
      field('concept', 'Concepto', 'select', 1, { catalog: 'expense_concepts', required: true, width: 'half', role: 'item' }),
      field('amount', 'Monto', 'money', 2, { required: true, width: 'half', role: 'amount' }),
      field('currency', 'Moneda', 'select', 3, { catalog: 'currencies', required: true, width: 'half', role: 'currency' }),
      field('expense_date', 'Fecha del gasto', 'date', 4, { width: 'half', role: 'accounting_date' }),
      field('quantity', 'Cantidad', 'number', 5, { width: 'half', role: 'quantity' }),
      field('unit', 'Unidad', 'select', 6, { catalog: 'units', width: 'half', role: 'unit' }),
      field('supplier', 'Proveedor', 'select', 7, { catalog: 'suppliers', role: 'supplier' }),
      field('support', 'Comprobante', 'file', 8),
      field("payment_method", "Medio de pago", "select", 11, {"required": false, "width": "half", "options": [{"value": "mobile", "label": "Pago móvil"}, {"value": "cash", "label": "Efectivo"}, {"value": "transfer", "label": "Transferencia"}, {"value": "card", "label": "Tarjeta de crédito"}, {"value": "other", "label": "Otro"}], "step_code": "verify", "edit_permission": "reconciliation.close"}),
      field("payment_proof", "Comprobante de pago o recibido", "file", 12, {"required": false, "width": "full", "step_code": "verify", "edit_permission": "reconciliation.close"}),
      field('notes', 'Observaciones', 'textarea', 9),
    ],
    statuses: [
      status('registered', 'Registrado', 'info', 1, { is_initial: true }),
      status('verified', 'Verificado', 'success', 2, { is_final: true }),
      status('rejected', 'Rechazado', 'danger', 3, { is_final: true, counts_as_committed: false }),
    ],
    steps: [step('verify', 'Verificación', 1, 'r-6', 'Administración', false)],
  },
  {
    id: 'tt-tech',
    code: 'technical_report',
    name: 'Reporte técnico',
    description: 'Novedad de la aeronave. Puede nacer en vuelo o en hangar.',
    is_root: false,
    child_type_codes: [],
    default_role_id: 'r-4',
    default_role_name: 'Mantenimiento',
    blocks_parent_close: true,
    relation_kinds: ['aircraft', 'inventory'],
    is_system: true,
    is_active: true,
    tickets_count: 0,
    fields: [
      field('actual_route_date', 'Fecha real', 'date', 0.5, {
        width: 'half',
        step_code: 'report',
        help: 'Opcional al planear.',
      }),
      field('actual_departure', 'Salida real', 'time', 1, { width: 'half', step_code: 'report', help: 'Opcional al planear.' }),
      field('actual_arrival', 'Llegada real', 'time', 2, {
        width: 'half',
        step_code: 'report',
        help: 'Obligatoria al cerrar el reporte.',
      }),
      field('has_finding', '¿Presentó novedad?', 'checkbox', 3, { width: 'half', step_code: 'report' }),
      field('system', 'Sistema afectado', 'select', 4, {
        depends_on: 'when:has_finding',
        width: 'half',
        options: [
          { value: 'engine', label: 'Motor / planta de poder' },
          { value: 'landing_gear', label: 'Tren de aterrizaje' },
          { value: 'avionics', label: 'Aviónica' },
          { value: 'hydraulic', label: 'Hidráulico' },
          { value: 'electric', label: 'Eléctrico' },
          { value: 'other', label: 'Otro' },
        ],
        step_code: 'report',
      }),
      field("ata_chapter", "Capítulo ATA", "select", 3, {"required": false, "width": "half", "step_code": "report", "depends_on": "when:has_finding", "options": ATA_CHAPTERS}),
      field('ata_failure_code', 'Código ATA detallado (si se conoce)', 'text', 5, { width: 'half', step_code: 'report', depends_on: 'when:has_finding' }),
      field('description', 'Descripción de la falla', 'textarea', 6, { required: true, step_code: 'report', depends_on: 'when:has_finding' }),
      field('photo', 'Evidencia', 'file', 7, { step_code: 'report', depends_on: 'when:has_finding' }),
      field('corrective_action', 'Acción correctiva', 'textarea', 8, {
        edit_permission: 'tickets.edit.technical_report',
        help: 'Lo llena mantenimiento. Los demás lo ven en solo lectura.',
        step_code: 'diagnosis',
      }),
      field('aircraft_status', 'Estado de la aeronave', 'select', 9, {
        catalog: 'aircraft_statuses',
        width: 'half',
        step_code: 'diagnosis',
      }),
      field('requires_workshop', '¿Requiere taller externo?', 'checkbox', 10, { width: 'half', step_code: 'diagnosis' }),
      field('quotes', 'Cotizaciones de OMA', 'textarea', 11, {
        edit_permission: 'tickets.edit.technical_report',
        step_code: 'commercial',
      }),
      field('director_authorization', 'Autorización de Gerencia General', 'textarea', 12, {
        edit_permission: 'tickets.decide_any',
        step_code: 'commercial',
      }),
      field('observations', 'Observaciones', 'textarea', 13, { step_code: 'report' }),
      field('airworthiness_condition', 'Condición de aeronavegabilidad', 'select', 14, {
        width: 'half',
        step_code: 'airworthiness',
        edit_permission: 'tickets.edit.technical_report',
        help: 'RAV 135, capítulo J. Lo registra mantenimiento.',
        options: [
          { value: 'airworthy', label: 'Aeronavegable' },
          { value: 'not_airworthy', label: 'No aeronavegable' },
        ],
      }),
    ],
    statuses: [
      status('reported', 'Reportada', 'info', 1, { is_initial: true }),
      status('in_review', 'En revisión', 'warning', 2),
      status('grounded', 'Aeronave detenida', 'danger', 3, {
        advance_rules: [
          { when: 'step', step_code: 'diagnosis', field_key: 'requires_workshop', equals: true },
          { when: 'step', step_code: 'diagnosis', field_key: 'aircraft_status', equals: 'grounded' },
        ],
      }),
      status('solved', 'Resuelta', 'success', 4, {
        is_final: true,
        advance_rules: [{ when: 'all_required' }],
      }),
      status('no_findings', 'Sin novedad', 'success', 5, {
        is_final: true,
        counts_as_committed: false,
        advance_rules: [
          { when: 'step', step_code: 'report', field_key: 'has_finding', equals: false, only_this_step: true },
        ],
      }),
    ],
    steps: [
      step('report', 'Reporte de la tripulación', 1, 'r-3', 'Piloto'),
      step('diagnosis', 'Coordinación técnica y diagnóstico', 2, 'r-4', 'Mantenimiento'),
      step('movement', 'Traslado al taller y notificación a Gerencia General', 3, 'r-8', 'Coordinación AVSEC'),
      step('commercial', 'Cotización OMA y autorización de inicio', 4, 'r-7', 'Gerencia General / OMA'),
      step('return', 'Retorno al hangar y notificación', 5, 'r-8', 'Coordinación AVSEC'),
      step('verification', 'Verificación técnica y disponibilidad', 6, 'r-4', 'Mantenimiento'),
      step('airworthiness', 'Notificación de aeronavegabilidad', 7, 'r-4', 'Mantenimiento'),
    ],
  },
  {
    id: 'tt-inac',
    code: 'inac_permit',
    name: 'Permiso de vuelo (INAC)',
    description: 'Nacional 24 h, internacional 48 h de anticipación.',
    is_root: false,
    child_type_codes: [],
    default_role_id: 'r-3',
    default_role_name: 'Piloto',
    blocks_parent_close: true,
    relation_kinds: ['aircraft'],
    is_system: false,
    is_active: true,
    tickets_count: 0,
    fields: [
      field('scope', 'Alcance', 'select', 1, { catalog: 'operation_scopes', required: true, width: 'half', edit_permission: 'operations.crew' }),
      field('submitted_at', 'Fecha de solicitud', 'date', 2, { width: 'half', step_code: 'request' }),
      field('navaid_paid', '¿Radioayuda pagada?', 'checkbox', 3, { width: 'half', step_code: 'payment', edit_permission: 'reconciliation.close' }),
      field('approval', 'Respuesta del INAC', 'file', 4, {
        step_code: 'approval',
        help: 'Hace falta un adjunto para poder registrar el permiso.',
      }),
    ],
    statuses: [
      status('requested', 'Solicitado', 'info', 1, { is_initial: true }),
      status('pending_payment', 'Falta radioayuda', 'danger', 2),
      status('approved', 'Aprobado', 'success', 3, { is_final: true }),
    ],
    steps: [
      step('request', 'Solicitud', 1, 'r-3', 'Piloto'),
      step('payment', 'Pago de radioayuda', 2, 'r-6', 'Administración'),
      step('approval', 'Respuesta del INAC', 3, 'r-3', 'Piloto'),
    ],
  },
  {
    id: 'tt-hangar',
    code: 'hangar_incident',
    name: 'Novedad en hangar',
    description: 'Trabajo sin vuelo asociado.',
    is_root: false,
    child_type_codes: [],
    default_role_id: 'r-4',
    default_role_name: 'Mantenimiento',
    blocks_parent_close: false,
    relation_kinds: ['aircraft', 'inventory'],
    is_system: false,
    is_active: true,
    tickets_count: 0,
    fields: [
      field('detected_at', 'Fecha de detección', 'date', 1, { width: 'half' }),
      field('description', 'Descripción', 'textarea', 2, { required: true }),
      field('photo', 'Evidencia', 'file', 3),
      field('area', 'Lugar', 'select', 4, { width: 'half', help: 'RAV 111. Dónde se detectó la novedad de tierra.', options: [
        { value: 'apron', label: 'Plataforma' },
        { value: 'hangar', label: 'Hangar' },
        { value: 'manoeuvring', label: 'Área de maniobras' },
        { value: 'equipment', label: 'Equipo de apoyo en tierra' },
      ] }),
      field('equipment', 'Vehículo o equipo', 'text', 5, { width: 'half', help: 'RAV 111, sección 111.23, si intervino un vehículo o equipo.' }),
    ],
    statuses: OPEN_STATUSES,
    steps: [step('attend', 'Atención', 1, 'r-4', 'Mantenimiento')],
  },
];

function calendarDay(daysFromToday: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysFromToday);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

function iso(daysAgo: number, hour = 9): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function rel(kind: 'aircraft' | 'airport', code: string, label: string) {
  return { id: `rel-${kind}-${code}`, kind, code, label };
}

export const tickets: Ticket[] = [
  {
    id: 'op-4',
    code: 'YV2323-004-26',
    type_code: 'operation',
    type_name: 'Operación aérea',
    type_is_root: true,
    title: 'CCS → PZO · 8 personas',
    status_code: 'in_progress',
    status_name: 'En curso',
    status_color: 'warning',
    status_is_final: false,
    assigned_role_id: 'r-3',
    assigned_role_name: 'Piloto',
    created_by: 'Piloto',
    created_at: iso(0, 7),
    updated_at: iso(0, 17),
    payload: {
      date: calendarDay(1),
      kind: 'wait',
      scope: 'domestic',
      overnight: false,
      origin: 'CCS',
      destination: 'PZO',
      departure_time: '08:00',
      return_time: '16:30',
      passengers: 8,
      aircraft: 'YV2323',
      exchange_rate: 790,
    },
    relations: [rel('aircraft', 'YV2323', 'King Air 200'), rel('airport', 'PZO', 'Puerto Ordaz')],
    decisions: [
      {
        id: 'd-1',
        step_code: 'planning',
        step_name: 'Planificación',
        decision: 'done',
        observation: 'Operación cargada con manifiesto y pasaportes.',
        decided_by: 'Piloto',
        decided_at: iso(0, 7),
      },
      {
        id: 'd-2',
        step_code: 'requirements',
        step_name: 'Requerimientos del piloto',
        decision: 'done',
        decided_by: 'Cap. Rodríguez',
        decided_at: iso(0, 9),
      },
      {
        id: 'd-3',
        step_code: 'ground',
        step_name: 'Apoyo en tierra',
        decision: 'done',
        decided_by: 'Apoyo en Tierra',
        decided_at: iso(0, 11),
      },
    ],
    comments: [],
    files: [],
    attachments: 2,
    children_count: 4,
  },
  {
    id: 'tk-exp-1',
    code: 'TK-0001',
    type_code: 'expense',
    type_name: 'Gasto',
    type_is_root: false,
    title: 'Combustible · 540 litros',
    status_code: 'verified',
    status_name: 'Verificado',
    status_color: 'success',
    status_is_final: true,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-3',
    assigned_role_name: 'Piloto',
    created_by: 'Cap. Rodríguez',
    created_by_id: 'u-2',
    created_at: iso(0, 8),
    updated_at: iso(0, 12),
    closed_at: iso(0, 12),
    payload: { concept: 'fuel', amount: 1850, currency: 'USD', quantity: 540, unit: 'liters' },
    relations: [rel('aircraft', 'YV2323', 'King Air 200')],
    decisions: [],
    comments: [],
    files: [],
    attachments: 1,
    children_count: 0,
  },
  {
    id: 'tk-exp-3',
    code: 'TK-0006',
    type_code: 'expense',
    type_name: 'Gasto',
    type_is_root: false,
    title: 'Handling en tierra',
    status_code: 'verified',
    status_name: 'Verificado',
    status_color: 'success',
    status_is_final: true,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-6',
    assigned_role_name: 'Administración',
    created_by: 'Administración',
    created_at: iso(0, 10),
    updated_at: iso(0, 11),
    closed_at: iso(0, 11),
    payload: { concept: 'ramp', amount: 94800, currency: 'VES' },
    relations: [rel('aircraft', 'YV2323', 'King Air 200')],
    decisions: [],
    comments: [],
    files: [],
    attachments: 1,
    children_count: 0,
  },
  {
    id: 'tk-exp-4',
    code: 'TK-0007',
    type_code: 'expense',
    type_name: 'Gasto',
    type_is_root: false,
    title: 'Catering a bordo',
    status_code: 'rejected',
    status_name: 'Rechazado',
    status_color: 'danger',
    status_is_final: true,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-6',
    assigned_role_name: 'Administración',
    created_by: 'Cap. Rodríguez',
    created_by_id: 'u-2',
    created_at: iso(0, 10),
    updated_at: iso(0, 13),
    closed_at: iso(0, 13),
    payload: { concept: 'catering', amount: 220, currency: 'USD' },
    relations: [],
    decisions: [],
    comments: [],
    files: [],
    attachments: 0,
    children_count: 0,
  },
  {
    id: 'tk-exp-2',
    code: 'TK-0002',
    type_code: 'expense',
    type_name: 'Gasto',
    type_is_root: false,
    title: 'Radioayuda (INAC)',
    status_code: 'registered',
    status_name: 'Registrado',
    status_color: 'info',
    status_is_final: false,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-6',
    assigned_role_name: 'Administración',
    created_by: 'Administración',
    created_at: iso(0, 9),
    updated_at: iso(0, 9),
    payload: { concept: 'navaid', amount: 150, currency: 'USD' },
    relations: [],
    decisions: [],
    comments: [],
    files: [],
    attachments: 0,
    children_count: 0,
  },
  {
    id: 'tk-tech-1',
    code: 'TK-0003',
    type_code: 'technical_report',
    type_name: 'Reporte técnico',
    type_is_root: false,
    title: 'Indicación errática de combustible · motor N°1',
    status_code: 'in_review',
    status_name: 'En revisión',
    status_color: 'warning',
    status_is_final: false,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-4',
    assigned_role_name: 'Mantenimiento',
    created_by: 'Cap. Rodríguez',
    created_by_id: 'u-2',
    created_at: iso(0, 17),
    updated_at: iso(0, 18),
    payload: {
      has_finding: true,
      system: 'engine',
      description: 'Indicación errática de combustible en motor N°1 durante crucero.',
    },
    relations: [rel('aircraft', 'YV2323', 'King Air 200')],
    decisions: [
      {
        id: 'd-4',
        step_code: 'report',
        step_name: 'Reporte de la tripulación',
        decision: 'done',
        observation: 'Parámetros normales el resto del vuelo.',
        decided_by: 'Cap. Rodríguez',
        decided_at: iso(0, 17),
      },
    ],
    comments: [
      {
        id: 'c-1',
        author: 'Gerencia de Mantenimiento',
        body: 'Se intercambian indicadores al aterrizar.',
        created_at: iso(0, 18),
      },
    ],
    files: [],
    attachments: 1,
    children_count: 0,
  },
  {
    id: 'tk-inac-1',
    code: 'TK-0004',
    type_code: 'inac_permit',
    type_name: 'Permiso de vuelo (INAC)',
    type_is_root: false,
    title: 'Permiso nacional · CCS → PZO',
    status_code: 'pending_payment',
    status_name: 'Falta radioayuda',
    status_color: 'danger',
    status_is_final: false,
    parent_id: 'op-4',
    parent_code: 'YV2323-004-26',
    assigned_role_id: 'r-6',
    assigned_role_name: 'Administración',
    created_by: 'Piloto',
    created_at: iso(0, 7),
    updated_at: iso(0, 9),
    due_at: iso(-1, 8),
    payload: { scope: 'domestic', submitted_at: calendarDay(0), navaid_paid: false },
    relations: [rel('aircraft', 'YV2323', 'King Air 200')],
    decisions: [
      {
        id: 'd-5',
        step_code: 'request',
        step_name: 'Solicitud',
        decision: 'done',
        decided_by: 'Piloto',
        decided_at: iso(0, 7),
      },
    ],
    comments: [],
    files: [],
    attachments: 0,
    children_count: 0,
  },
  {
    id: 'op-3',
    code: 'YV2528-003-26',
    type_code: 'operation',
    type_name: 'Operación aérea',
    type_is_root: true,
    title: 'CCS → SVSA · 4 personas',
    status_code: 'closed',
    status_name: 'Cerrada',
    status_color: 'success',
    status_is_final: true,
    assigned_role_id: 'r-3',
    assigned_role_name: 'Piloto',
    created_by: 'Piloto',
    created_at: iso(1, 7),
    updated_at: iso(1, 19),
    closed_at: iso(1, 19),
    payload: {
      date: calendarDay(0),
      kind: 'wait',
      scope: 'domestic',
      origin: 'CCS',
      destination: 'SVSA',
      passengers: 4,
      aircraft: 'YV2528',
      exchange_rate: 788,
    },
    relations: [rel('aircraft', 'YV2528', 'Cheyenne')],
    decisions: [],
    comments: [],
    files: [],
    attachments: 2,
    children_count: 0,
  },
  {
    id: 'tk-hangar-1',
    code: 'TK-0005',
    type_code: 'hangar_incident',
    type_name: 'Novedad en hangar',
    type_is_root: false,
    title: 'Lavado de compresores · YV2323',
    status_code: 'open',
    status_name: 'Abierto',
    status_color: 'info',
    status_is_final: false,
    assigned_role_id: 'r-4',
    assigned_role_name: 'Mantenimiento',
    created_by: 'Gerencia de Mantenimiento',
    created_at: iso(2, 10),
    updated_at: iso(2, 10),
    payload: {
      detected_at: '2026-08-17',
      description: 'Sobrevuelo prolongado sobre el mar. Requiere lavado de compresores.',
    },
    relations: [rel('aircraft', 'YV2323', 'King Air 200')],
    decisions: [],
    comments: [],
    files: [],
    attachments: 1,
    children_count: 0,
  },
];
