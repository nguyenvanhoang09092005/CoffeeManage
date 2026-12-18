import type { PayslipDetail } from './payroll.js';

function toPdfAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatVndAscii(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(amount));
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${grouped} VND`;
}

function formatMinutesAsHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h${String(mins).padStart(2, '0')}m`;
}

/**
 * Generates a valid, zero-dependency single-page A4 PDF (%PDF-1.4) for a payslip.
 * Uses standard Helvetica Type 1 fonts with ASCII-normalized Vietnamese for universal viewer support.
 */
export function generatePayslipPdf(payslip: PayslipDetail): Buffer {
  const lines: Array<{ text: string; bold?: boolean; size?: number }> = [
    { text: 'PHIEU LUONG NHAN VIEN / EMPLOYEE PAYSLIP', bold: true, size: 15 },
    {
      text: `Ky luong: ${payslip.period_code} (${payslip.period_start} -> ${payslip.period_end}) | Trang thai: ${payslip.period_status.toUpperCase()}`,
      size: 10,
    },
    {
      text: `Chi nhanh: ${payslip.branch_name} | Nhan vien: ${payslip.employee_name}`,
      size: 10,
    },
    {
      text: `Hinh thuc: ${payslip.pay_type === 'monthly' ? 'Luong thang' : 'Luong gio'} | Quy tac lam tron: ${payslip.rounding_rule}`,
      size: 10,
    },
    { text: '--------------------------------------------------------------------------------', size: 9 },
    { text: '1. TONG HOP GIO CONG', bold: true, size: 11 },
    {
      text: `Gio thuong: ${formatMinutesAsHours(payslip.worked_minutes)} | OT thuong (150%): ${formatMinutesAsHours(payslip.ot_weekday_minutes)} | OT tuan (200%): ${formatMinutesAsHours(payslip.ot_weekend_minutes)} | OT le (300%): ${formatMinutesAsHours(payslip.ot_holiday_minutes)} | Ca dem: ${formatMinutesAsHours(payslip.night_minutes)}`,
      size: 9,
    },
    { text: '--------------------------------------------------------------------------------', size: 9 },
    { text: '2. CHI TIET CAC KHOAN THU NHAP & KHAU TRU', bold: true, size: 11 },
  ];

  for (const item of payslip.lines) {
    const label = toPdfAscii(item.label).slice(0, 46).padEnd(48, ' ');
    const amount = formatVndAscii(item.amount_vnd).padStart(18, ' ');
    lines.push({ text: `${label} ${amount}`, size: 9 });
  }

  lines.push({
    text: '--------------------------------------------------------------------------------',
    size: 9,
  });
  lines.push({ text: '3. TONG KET', bold: true, size: 11 });
  lines.push({ text: `Tong thu nhap (Gross):        ${formatVndAscii(payslip.gross_vnd)}`, size: 10 });
  lines.push({
    text: `Bao hiem NLĐ (BHXH/YT/TN):   -${formatVndAscii(payslip.insurance_employee_vnd)}`,
    size: 10,
  });
  lines.push({
    text: `Thu nhap tinh thue TNCN:      ${formatVndAscii(payslip.taxable_income_vnd)}`,
    size: 10,
  });
  lines.push({ text: `Thue TNCN khau tru:          -${formatVndAscii(payslip.pit_vnd)}`, size: 10 });
  lines.push({ text: `Ung luong trong ky:          -${formatVndAscii(payslip.advances_vnd)}`, size: 10 });
  lines.push({ text: `Khau tru / dieu chinh (-):   -${formatVndAscii(payslip.deductions_vnd)}`, size: 10 });
  lines.push({
    text: `THUC LINH (NET PAY):          ${formatVndAscii(payslip.net_vnd)}`,
    bold: true,
    size: 12,
  });

  if (payslip.warnings.length > 0) {
    lines.push({
      text: '--------------------------------------------------------------------------------',
      size: 9,
    });
    lines.push({ text: 'CANH BAO / LUU Y:', bold: true, size: 10 });
    for (const warning of payslip.warnings) {
      lines.push({ text: `- [${warning.code}] ${warning.message}`, size: 8 });
    }
  }

  lines.push({
    text: '--------------------------------------------------------------------------------',
    size: 9,
  });
  lines.push({
    text: 'Tai lieu bao mat noi bo. Moi luot xem va xuat phieu luong deu duoc ghi nhan audit_log.',
    size: 8,
  });

  const streamOps: string[] = ['BT'];
  let y = 800;
  for (const row of lines) {
    if (y < 42) break;
    const font = row.bold ? '/F2' : '/F1';
    const size = row.size ?? 10;
    streamOps.push(`${font} ${size} Tf`);
    streamOps.push(`1 0 0 1 42 ${y} Tm`);
    streamOps.push(`(${toPdfAscii(row.text)}) Tj`);
    y -= size + 6;
  }
  streamOps.push('ET');
  const contentStream = `${streamOps.join('\n')}\n`;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'ascii')} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'ascii')];
  const offsets: number[] = [0];
  let currentOffset = chunks[0]!.length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'ascii');
    chunks.push(buf);
    currentOffset += buf.length;
  }

  const xrefStart = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`;

  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'ascii'));
  return Buffer.concat(chunks);
}
