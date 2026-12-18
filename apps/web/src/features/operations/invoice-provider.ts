export interface IssueInvoiceItem {
  name: string;
  qty: number;
  unitPriceVnd: number;
}

export interface IssueInvoiceInput {
  orderId: string;
  branchId: string;
  totalVnd: number;
  items: IssueInvoiceItem[];
}

export interface IssueInvoiceResult {
  provider: string;
  status: 'issued' | 'failed';
  invoiceNumber: string | null;
  lookupCode: string | null;
  issuedAt: string | null;
  providerPayload: Record<string, unknown>;
  errorMessage?: string;
}

export interface InvoiceProvider {
  readonly name: string;
  issueInvoice(input: IssueInvoiceInput): Promise<IssueInvoiceResult>;
}

export class MockInvoiceProvider implements InvoiceProvider {
  readonly name = 'mock';

  async issueInvoice(input: IssueInvoiceInput): Promise<IssueInvoiceResult> {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    const cleanId = input.orderId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const suffix = (cleanId.slice(-6) || '000001').padStart(6, '0');
    const lookupSuffix = (cleanId.slice(0, 8) || 'MOCK0001').padStart(8, '0');

    return {
      provider: this.name,
      status: 'issued',
      invoiceNumber: `MOCK-${y}${m}${d}-${suffix}`,
      lookupCode: `TC-${lookupSuffix}`,
      issuedAt: now.toISOString(),
      providerPayload: {
        mock: true,
        orderId: input.orderId,
        branchId: input.branchId,
        totalVnd: input.totalVnd,
        lineCount: input.items.length,
      },
    };
  }
}
