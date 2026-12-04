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
  is_active: boolean;
  created_at: string;
}

export interface ClientPayload {
  full_name: string;
  kind: ClientKind;
  document_type: ClientDocumentType;
  document_number: string;
  passport_number?: string | null;
  is_active?: boolean;
}

export interface Person {
  id: string;
  client_id: string;
  client_name: string;
  full_name: string;
  nationality: string;
  birth_date: string;
  is_foreign: boolean;
  document: string;
  passport_number?: string | null;
  passport_expires_on?: string | null;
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
  is_active?: boolean;
}
