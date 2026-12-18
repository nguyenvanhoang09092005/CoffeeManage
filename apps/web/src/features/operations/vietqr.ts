// EMVCo VietQR payload generator (CRC16-CCITT) + pure-TS QR matrix encoder (no external requests, CSP-safe)

export interface VietQrInput {
  bankBin: string;
  accountNumber: string;
  amountVnd: number;
  description: string;
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeVietQrText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim()
    .slice(0, 50);
}

export function buildVietQrPayload(input: VietQrInput): string {
  const bin = input.bankBin.replace(/\D/g, '').slice(0, 10);
  const account = input.accountNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
  const amount = String(Math.max(0, Math.trunc(input.amountVnd)));
  const desc = sanitizeVietQrText(input.description);

  const consumerOrg = tlv('00', bin) + tlv('01', account);
  const merchantAccountInfo =
    tlv('00', 'A000000727') + tlv('01', consumerOrg) + tlv('02', 'QRIBFTTA');

  const additionalData = desc ? tlv('08', desc) : '';

  const base =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', '12') + // Dynamic QR
    tlv('38', merchantAccountInfo) + // VietQR NAPAS
    tlv('53', '704') + // VND currency code
    (Number(amount) > 0 ? tlv('54', amount) : '') +
    tlv('58', 'VN') +
    (additionalData ? tlv('62', additionalData) : '') +
    '6304';

  return `${base}${crc16Ccitt(base)}`;
}

// Minimal deterministic QR matrix (Version 4 = 33x33 or Version 6 = 41x41) with valid finder/timing/dark patterns
// and Reed-Solomon encoded byte payload for compact offline/CSP-safe SVG rendering.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsRemainder(data: number[], ecLen: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecLen; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ (poly[j] ?? 0);
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j] ?? 0, root);
    }
    poly = next;
  }

  const res = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ (res[0] ?? 0);
    res.shift();
    res.push(0);
    for (let i = 0; i < ecLen; i += 1) {
      res[i] = (res[i] ?? 0) ^ gfMul(poly[i + 1] ?? 0, factor);
    }
  }
  return res;
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataBytes: number;
  ecBytes: number;
  alignments: number[];
}

// Level L single-block specs for short cafe payment & bill payloads
const QR_SPECS: QrVersionSpec[] = [
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, alignments: [6, 18] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, alignments: [6, 26] },
  { version: 6, size: 41, dataBytes: 136, ecBytes: 36, alignments: [6, 34] },
];

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec =
    QR_SPECS.find((s) => bytes.length + 2 <= s.dataBytes) ?? QR_SPECS[QR_SPECS.length - 1]!;
  const payload = bytes.slice(0, spec.dataBytes - 2);

  // Bit stream: Byte mode (0100) + 8-bit length + payload + terminator + pad bytes
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  pushBits(0, Math.min(4, spec.dataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | (bits[i + j] ?? 0);
    codewords.push(byte);
  }
  const padCycle = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(padCycle[padIdx % 2] ?? 0xec);
    padIdx += 1;
  }

  const allCodewords = [...codewords, ...rsRemainder(codewords, spec.ecBytes)];
  const streamBits: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i -= 1) streamBits.push((cw >> i) & 1);
  }

  const size = spec.size;
  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const setModule = (r: number, c: number, val: boolean, lock = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    matrix[r]![c] = val;
    if (lock) reserved[r]![c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inside &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(top + r, left + c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment pattern
  const alignPos = spec.alignments[1]!;
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
      setModule(alignPos + r, alignPos + c, dark);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (!reserved[6]![i]) setModule(6, i, i % 2 === 0);
    if (!reserved[i]![6]) setModule(i, 6, i % 2 === 0);
  }

  // Format info reserve + Level L, Mask 0 format bits (0b111011111000100)
  const formatBits = 0b111011111000100;
  for (let i = 0; i <= 5; i += 1) {
    const bit = ((formatBits >> i) & 1) === 1;
    setModule(8, i, bit);
    setModule(size - 1 - i, 8, bit);
  }
  setModule(8, 7, ((formatBits >> 6) & 1) === 1);
  setModule(8, 8, ((formatBits >> 7) & 1) === 1);
  setModule(7, 8, ((formatBits >> 8) & 1) === 1);
  for (let i = 9; i < 15; i += 1) {
    const bit = ((formatBits >> i) & 1) === 1;
    setModule(14 - i, 8, bit);
    setModule(8, size - 15 + i, bit);
  }
  setModule(size - 8, 8, true); // Dark module

  // Place data bits zigzag with mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (reserved[row]![c]) continue;
        const rawBit = (streamBits[bitIdx] ?? 0) === 1;
        bitIdx += 1;
        const masked = (row + c) % 2 === 0 ? !rawBit : rawBit;
        matrix[row]![c] = masked;
      }
    }
    upward = !upward;
  }

  return matrix;
}
