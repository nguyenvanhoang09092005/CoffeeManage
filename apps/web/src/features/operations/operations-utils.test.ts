import { describe, expect, it } from 'vitest';
import { buildCloudinaryMenuUrl, validateMenuImageFile } from './cloudinary-url';
import { MockInvoiceProvider } from './invoice-provider';
import { createMemoryOfflineStore } from './offline-store';
import { buildVietQrPayload, generateQrMatrix } from './vietqr';

describe('P3 operations utilities', () => {
  it('transforms Cloudinary URLs with f_auto,q_auto,w_<width> and rejects non-Cloudinary origins', () => {
    const raw =
      'https://res.cloudinary.com/demo-cafe/image/upload/v1700000000/cafe-erp/menu/b1/latte.jpg';
    expect(buildCloudinaryMenuUrl(raw, 320)).toBe(
      'https://res.cloudinary.com/demo-cafe/image/upload/f_auto,q_auto,w_320,c_limit/v1700000000/cafe-erp/menu/b1/latte.jpg',
    );
    expect(buildCloudinaryMenuUrl(raw, 600, { height: 450, crop: 'fill' })).toBe(
      'https://res.cloudinary.com/demo-cafe/image/upload/w_600,h_450,c_fill,f_auto,q_auto/v1700000000/cafe-erp/menu/b1/latte.jpg',
    );

    expect(buildCloudinaryMenuUrl('https://evil.example/a.jpg', 320)).toBeNull();
    expect(buildCloudinaryMenuUrl('javascript:alert(1)', 320)).toBeNull();
    expect(buildCloudinaryMenuUrl('', 320)).toBeNull();
  });

  it('validates menu image file format and 20MB size limit', () => {
    const validFile = new File([new Uint8Array(1024)], 'latte.webp', { type: 'image/webp' });
    expect(validateMenuImageFile(validFile)).toEqual({ ok: true, format: 'webp', size: 1024 });

    const svgFile = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' });
    expect(validateMenuImageFile(svgFile).ok).toBe(false);

    const largeFile = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'huge.png', {
      type: 'image/png',
    });
    expect(validateMenuImageFile(largeFile).ok).toBe(false);
  });

  it('builds valid EMVCo VietQR payload with CRC16 and renders a QR matrix', () => {
    const payload = buildVietQrPayload({
      bankBin: '970415',
      accountNumber: '113366668888',
      amountVnd: 58000,
      description: 'DH-1234',
    });

    expect(payload.startsWith('000201010212')).toBe(true);
    expect(payload).toContain('A000000727');
    expect(payload).toContain('970415');
    expect(payload).toContain('113366668888');
    expect(payload).toContain('540558000');
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);

    const matrix = generateQrMatrix(payload);
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix.length).toBe(matrix[0]?.length);
    // Top-left finder pattern 7x7 outer border
    expect(matrix[0]?.[0]).toBe(true);
    expect(matrix[0]?.[6]).toBe(true);
    expect(matrix[6]?.[0]).toBe(true);
    expect(matrix[1]?.[1]).toBe(false);
  });

  it('issues invoice number and lookup code via MockInvoiceProvider', async () => {
    const provider = new MockInvoiceProvider();
    const res = await provider.issueInvoice({
      orderId: '44444444-4444-4444-4444-444444444441',
      branchId: '11111111-1111-1111-1111-111111111111',
      totalVnd: 58000,
      items: [{ name: 'Cà phê sữa', qty: 2, unitPriceVnd: 29000 }],
    });

    expect(res.provider).toBe('mock');
    expect(res.status).toBe('issued');
    expect(res.invoiceNumber).toMatch(/^MOCK-\d{8}-[A-Z0-9]{6}$/);
    expect(res.lookupCode).toMatch(/^TC-[A-Z0-9]{8}$/);
  });

  it('caches menu and queues unsent orders in offline store', async () => {
    const store = createMemoryOfflineStore();
    await store.saveCachedMenu('branch-1', {
      categories: [{ id: 'c1', branchId: 'branch-1', name: 'Cà phê', sortOrder: 1, isActive: true }],
      items: [
        {
          id: 'm1',
          branchId: 'branch-1',
          categoryId: 'c1',
          category: 'Cà phê',
          name: 'Cà phê sữa',
          priceVnd: 29000,
          imageUrl: null,
          isActive: true,
        },
      ],
      cachedAt: '2026-12-18T10:00:00.000Z',
    });

    const cached = await store.getCachedMenu('branch-1');
    expect(cached?.items).toHaveLength(1);

    await store.enqueueOrder({
      clientKey: '77777777-7777-7777-7777-777777777701',
      branchId: 'branch-1',
      tableLabel: 'Bàn 2',
      items: [{ menuItemId: 'm1', name: 'Cà phê sữa', qty: 1, priceVnd: 29000 }],
      createdAt: '2026-12-18T10:01:00.000Z',
      status: 'unsent',
    });

    expect(await store.listQueuedOrders('branch-1')).toHaveLength(1);
    await store.removeQueuedOrder('77777777-7777-7777-7777-777777777701');
    expect(await store.listQueuedOrders('branch-1')).toHaveLength(0);
  });
});
