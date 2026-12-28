import { describe, expect, it } from 'vitest';
import type { Attachment } from '../types/ticket.types';
import { expensePaymentIssue, expensePaymentProofLabel } from './expensePayment';

const support = { document_type: 'comprobante' } as Attachment;
const proof = { document_type: 'pago_gasto' } as Attachment;

describe('acreditación de pago', () => {
  it('exige medio de pago aunque exista factura o comprobante de pago', () => {
    expect(expensePaymentIssue({ concept: 'fuel' }, [support])).toBe('tickets.payment.methodRequired');
    expect(expensePaymentIssue({ concept: 'fuel' }, [support, proof])).toBe('tickets.payment.methodRequired');
  });

  it.each(['mobile', 'cash', 'transfer', 'card', 'other'])('exige el adjunto de pago para %s', (method) => {
    const data = { concept: 'fuel', payment_method: method };
    expect(expensePaymentIssue(data, [support])).toBe('tickets.payment.proofRequired');
    expect(expensePaymentIssue(data, [support, proof])).toBeNull();
  });

  it('admite costos internos sin un desembolso y exige evidencia si se registra uno', () => {
    expect(expensePaymentIssue({ concept: 'towing' }, [])).toBeNull();
    expect(expensePaymentIssue({ concept: 'fuel', source: 'fixed' }, [])).toBe('tickets.payment.methodRequired');
    expect(expensePaymentIssue({ concept: 'towing', payment_method: 'cash' }, [])).toBe('tickets.payment.proofRequired');
    expect(expensePaymentIssue({ concept: 'towing' }, [proof])).toBe('tickets.payment.methodRequired');
  });

  it('identifica el tipo de comprobante por el medio elegido', () => {
    expect(expensePaymentProofLabel('cash')).toBe('tickets.payment.cashProof');
    expect(expensePaymentProofLabel('mobile')).toBe('tickets.payment.mobileProof');
  });
});
