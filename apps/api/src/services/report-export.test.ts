import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildCsvBuffer, buildXlsxBuffer, type ExportSheet } from './report-export.js';

function listZipEntries(buf: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const raw = buf.subarray(dataStart, dataStart + compressedSize);
    const content =
      compression === 0 ? raw.toString('utf8') : inflateRawSync(raw).toString('utf8');
    entries.set(name, content);
    offset = dataStart + compressedSize;
  }
  return entries;
}

describe('report-export', () => {
  const sampleSheets: ExportSheet[] = [
    {
      name: 'Doanh thu',
      headers: ['Ngày', 'Phương thức', 'Doanh thu (VND)', 'Ghi chú'],
      rows: [
        ['2026-11-10', 'cash', 70000, 'Cà phê "đặc biệt", đá'],
        ['2026-11-10', 'vietqr', 45000, '=SUM(A1:A2)'],
      ],
    },
    {
      name: 'Top món',
      headers: ['Món', 'SL', 'Doanh thu (VND)'],
      rows: [['Bạc xỉu & Sữa', 2, 70000]],
    },
  ];

  it('generates UTF-8 BOM CSV with RFC4180 quoting and CSV formula-injection neutralization', () => {
    const buf = buildCsvBuffer(sampleSheets);
    expect(buf.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    const text = buf.subarray(3).toString('utf8');
    expect(text).toContain('Doanh thu');
    expect(text).toContain('"Cà phê ""đặc biệt"", đá"');
    expect(text).toContain("'=SUM(A1:A2)");
    expect(text).not.toContain(',=SUM(A1:A2)');
  });

  it('generates a valid OOXML .xlsx zip archive with multiple sheets and XML escaping', () => {
    const buf = buildXlsxBuffer(sampleSheets);
    expect(buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

    const entries = listZipEntries(buf);
    expect(entries.has('[Content_Types].xml')).toBe(true);
    expect(entries.has('_rels/.rels')).toBe(true);
    expect(entries.has('xl/workbook.xml')).toBe(true);
    expect(entries.has('xl/_rels/workbook.xml.rels')).toBe(true);
    expect(entries.has('xl/styles.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet1.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet2.xml')).toBe(true);

    const sheet1 = entries.get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheet1).toContain('<v>70000</v>');
    expect(sheet1).toContain('&apos;=SUM(A1:A2)');

    const sheet2 = entries.get('xl/worksheets/sheet2.xml') ?? '';
    expect(sheet2).toContain('Bạc xỉu &amp; Sữa');
  });
});
