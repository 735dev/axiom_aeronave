export type ClientKind = 'natural' | 'legal';
export type ClientDocumentType = 'cedula' | 'rif' | 'passport';

export interface Client {
  id: string;
  code: string;
  full_name: string;
  kind: ClientKind;
  document_type: ClientDocumentType;
  document_number: string;
  passport_number?: string | null;
  is_foreign?: boolean;
  is_active: boolean;
  created_at: string;
}

export interface ClientPayload {
  full_name: string;
  kind: ClientKind;
  document_type: ClientDocumentType;
  document_number: string;
  passport_number?: string | null;
  is_foreign?: boolean;
  is_active?: boolean;
  code?: string;
}

export interface PersonDocument {
  kind: string;
  number: string;
  label?: string | null;
  file_name?: string | null;
}

export type FlightStatus = 'fit' | 'unfit';

export interface Person {
  id: string;
  client_id: string;
  client_name: string;
  client_code?: string;
  full_name: string;
  nationality: string;
  birth_date: string;
  is_foreign: boolean;
  document: string;
  passport_number?: string | null;
  passport_expires_on?: string | null;
  birth_record?: string | null;
  documents?: PersonDocument[];
  travels_with_parents?: boolean | null;
  notarized_permit?: string | null;
  has_disability?: boolean;
  disability_note?: string | null;
  flight_status?: FlightStatus;
  is_active: boolean;
  created_at: string;
}

export interface PersonPayload {
  client_id: string;
  full_name: string;
  nationality: string;
  birth_date: string;
  is_foreign: boolean;
  document?: string;
  passport_number?: string | null;
  passport_expires_on?: string | null;
  birth_record?: string | null;
  documents?: PersonDocument[];
  travels_with_parents?: boolean | null;
  notarized_permit?: string | null;
  has_disability?: boolean;
  disability_note?: string | null;
  flight_status?: FlightStatus;
  is_active?: boolean;
}
