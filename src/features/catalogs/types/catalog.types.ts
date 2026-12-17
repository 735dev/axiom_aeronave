export type CatalogKey =
  | 'expense_concepts'
  | 'units'
  | 'currencies'
  | 'daily_rates'
  | 'operation_kinds'
  | 'operation_scopes'
  | 'service_types'
  | 'aircraft_statuses'
  | 'aircrafts'
  | 'aircraft_sheets'
  | 'aircraft_brands'
  | 'aircraft_models'
  | 'flight_regimes'
  | 'airports'
  | 'fbos'
  | 'fbo_services'
  | 'fuel_suppliers'
  | 'suppliers'
  /** Personas activas de un rol (`users:pilot` = capitanes), no un catálogo editable. */
  | `users:${string}`
  | 'locations';

export interface CatalogDefinition {
  key: CatalogKey;
  name: string;
  description: string;
  items_count: number;
}

export interface CatalogItem {
  id: string;
  catalog: CatalogKey;
  code: string;
  name: string;
  extra?: string;
  control?: string | null;
  runway_length_m?: number | null;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
}
