import { Printer } from 'lucide-react';
import { useState } from 'react';
import { QrCodeSvg } from './QrCodeSvg';
import { Button } from './ui/button';
import { formatVietnamTime, formatVnd, shortOrderCode } from '../features/operations/format';
import type { InvoiceRecord, OrderRecord, PaymentRecord } from '../features/operations/types';

export interface ReceiptPrintViewProps {
  order: OrderRecord;
  payment?: PaymentRecord | null;
  invoice?: InvoiceRecord | null;
  onClose?: () => void;
}

export function ReceiptPrintView({ order, payment, invoice, onClose }: ReceiptPrintViewProps) {
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const billCode = shortOrderCode(order.id);
  const qrData = invoice?.lookupCode
    ? `INV:${invoice.invoiceNumber ?? billCode}|CODE:${invoice.lookupCode}|TOTAL:${order.totalVnd}`
    : `BILL:${billCode}|TOTAL:${order.totalVnd}`;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="group" aria-label="Khổ giấy in bill">
          <Button
            type="button"
            size="sm"
            variant={paperWidth === '58mm' ? 'default' : 'outline'}
            onClick={() => setPaperWidth('58mm')}
          >
            Khổ 58mm
          </Button>
          <Button
            type="button"
            size="sm"
            variant={paperWidth === '80mm' ? 'default' : 'outline'}
            onClick={() => setPaperWidth('80mm')}
          >
            Khổ 80mm
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            In bill ({paperWidth})
          </Button>
          {onClose ? (
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              Đóng
            </Button>
          ) : null}
        </div>
      </div>

      <article
        data-testid="receipt-print-sheet"
        className={`receipt-print-sheet mx-auto rounded border border-dashed border-border bg-white p-3 font-mono text-xs text-black ${
          paperWidth === '58mm' ? 'receipt-58mm max-w-[220px]' : 'receipt-80mm max-w-[302px]'
        }`}
      >
        <div className="border-b border-dashed border-neutral-400 pb-2 text-center">
          <p className="text-sm font-bold">QUÁN CÀ PHÊ NỘI BỘ</p>
          <p>PHIẾU THANH TOÁN #{billCode}</p>
          <p>{formatVietnamTime(payment?.paidAt ?? order.updatedAt)}</p>
          <p>Vị trí: {order.tableLabel || 'Mang đi'}</p>
        </div>

        <table className="my-2 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-dashed border-neutral-400">
              <th className="py-1 font-semibold">Món</th>
              <th className="py-1 text-right font-semibold">SL</th>
              <th className="py-1 text-right font-semibold">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id}>
                <td className="py-0.5 pr-1">{item.menuItemName ?? item.menuItemId.slice(0, 8)}</td>
                <td className="py-0.5 text-right">{item.qty}</td>
                <td className="py-0.5 text-right">
                  {formatVnd(item.qty * item.unitPriceVnd)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-dashed border-neutral-400 pt-2">
          <div className="flex justify-between text-sm font-bold">
            <span>TỔNG CỘNG</span>
            <span>{formatVnd(order.totalVnd)}</span>
          </div>
          {payment ? (
            <div className="mt-1 space-y-0.5">
              <div className="flex justify-between">
                <span>Thanh toán:</span>
                <span>{payment.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản VietQR'}</span>
              </div>
              {payment.method === 'cash' && payment.cashTenderedVnd !== null ? (
                <>
                  <div className="flex justify-between">
                    <span>Khách đưa:</span>
                    <span>{formatVnd(payment.cashTenderedVnd)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Tiền thừa:</span>
                    <span>{formatVnd(payment.changeVnd)}</span>
                  </div>
                </>
              ) : null}
              {payment.transferRef ? (
                <div className="flex justify-between">
                  <span>Mã GD:</span>
                  <span>{payment.transferRef}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {invoice ? (
          <div className="mt-2 border-t border-dashed border-neutral-400 pt-2">
            <p className="font-semibold">Hóa đơn điện tử ({invoice.provider})</p>
            {invoice.invoiceNumber ? <p>Số HĐ: {invoice.invoiceNumber}</p> : null}
            {invoice.lookupCode ? <p>Mã tra cứu: {invoice.lookupCode}</p> : null}
          </div>
        ) : null}

        <div className="mt-3 flex flex-col items-center gap-1 border-t border-dashed border-neutral-400 pt-2">
          <QrCodeSvg value={qrData} size={108} label={`Mã QR phiếu ${billCode}`} />
          <p className="text-[10px]">Cảm ơn quý khách!</p>
        </div>
      </article>
    </div>
  );
}
