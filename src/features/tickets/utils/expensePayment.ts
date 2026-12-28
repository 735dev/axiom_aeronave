import { Attachment } from '../types/ticket.types';

const PROOF = 'pago_gasto';
const LABELS: Record<string, string> = {
  mobile: 'tickets.payment.mobileProof',
  cash: 'tickets.payment.cashProof',
  transfer: 'tickets.payment.transferProof',
  card: 'tickets.payment.cardProof',
  other: 'tickets.payment.otherProof',
};

export function expenseRequiresPayment(payload: Record<string, unknown>): boolean {
  return payload.concept !== 'towing';
}

export function expensePaymentProofLabel(method: unknown): string {
  return typeof method === 'string' && Object.hasOwn(LABELS, method) ? LABELS[method]! : 'tickets.payment.proof';
}

export function expensePaymentIssue(payload: Record<string, unknown>, files: readonly Attachment[]): string | null {
  const method = payload.payment_method;
  const hasPaymentProof = files.some((file) => file.document_type === PROOF);
  if (typeof method !== 'string' || !Object.hasOwn(LABELS, method)) {
    return expenseRequiresPayment(payload) || method || hasPaymentProof ? 'tickets.payment.methodRequired' : null;
  }
  return hasPaymentProof ? null : 'tickets.payment.proofRequired';
}
