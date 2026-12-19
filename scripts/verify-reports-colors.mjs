#!/usr/bin/env node
/**
 * WCAG 2.1 contrast + color-vision deficiency (protanopia, deuteranopia, tritanopia)
 * verification script for CoffeeManage Reports Dashboard tokens.
 *
 * Reads CSS custom properties directly from apps/web/src/styles/globals.css
 * (not bundled into the web app).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CSS_PATH = path.join(ROOT, 'apps/web/src/styles/globals.css');

// ---- Color math helpers ----

function hexToRgb(hex) {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function blendAlpha(fgRgb, bgRgb, alpha) {
  return [
    fgRgb[0] * alpha + bgRgb[0] * (1 - alpha),
    fgRgb[1] * alpha + bgRgb[1] * (1 - alpha),
    fgRgb[2] * alpha + bgRgb[2] * (1 - alpha),
  ];
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v) {
  const c = Math.max(0, Math.min(1, v));
  return (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(rgb1, rgb2) {
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Machado et al. (2009) severity 1.0 linear-RGB CVD simulation matrices
const CVD_MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function simulateCvd(rgb, type) {
  const lin = rgb.map(srgbToLinear);
  const m = CVD_MATRICES[type];
  const outLin = [
    m[0][0] * lin[0] + m[0][1] * lin[1] + m[0][2] * lin[2],
    m[1][0] * lin[0] + m[1][1] * lin[1] + m[1][2] * lin[2],
    m[2][0] * lin[0] + m[2][1] * lin[1] + m[2][2] * lin[2],
  ];
  return outLin.map(linearToSrgb);
}

// CIE Lab & Delta E (CIE76) for perceptual distance
function rgbToLab(rgb) {
  const [r, g, b] = rgb.map(srgbToLinear);
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.072175) / 1.0;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;

  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE(rgb1, rgb2) {
  const [l1, a1, b1] = rgbToLab(rgb1);
  const [l2, a2, b2] = rgbToLab(rgb2);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

// ---- Parse CSS tokens from globals.css ----

function parseCssBlock(css, selectorRegex) {
  const match = css.match(selectorRegex);
  if (!match) return {};
  const body = match[1];
  const tokens = {};
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/i);
    if (m) {
      tokens[m[1]] = m[2].trim();
    }
  }
  return tokens;
}

const css = fs.readFileSync(CSS_PATH, 'utf8');
const themeTokens = parseCssBlock(css, /@theme\s*\{([\s\S]*?)\}/);
const rootTokens = parseCssBlock(css, /:root\s*\{([\s\S]*?)\}/);
const darkTokens = parseCssBlock(css, /\.dark\s*\{([\s\S]*?)\}/);

const light = { ...themeTokens, ...rootTokens };
const dark = { ...themeTokens, ...rootTokens, ...darkTokens };

function fmtRatio(r) {
  return `${r.toFixed(2)}:1`;
}

function checkMode(modeName, tokens, cardHex) {
  const cardRgb = hexToRgb(cardHex);
  console.log(`\n============================================================`);
  console.log(`MODE: ${modeName.toUpperCase()} (Card surface: ${cardHex})`);
  console.log(`============================================================`);

  const contrastChecks = [
    // Text on card (>= 4.5:1)
    { name: 'Chữ chính (--color-foreground)', fg: tokens['--color-foreground'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Chữ phụ (--color-muted-foreground)', fg: tokens['--color-muted-foreground'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Link / nút text (--chart-primary)', fg: tokens['--chart-primary'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Trạng thái Ổn (text trên card)', fg: tokens['--status-ok'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Trạng thái Cần chú ý (text trên card)', fg: tokens['--status-warn'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Trạng thái Khẩn cấp (text trên card)', fg: tokens['--status-critical'], bg: cardHex, min: 4.5, kind: 'text' },
    { name: 'Trạng thái Ổn (text trên ok-bg)', fg: tokens['--status-ok'], bg: tokens['--status-ok-bg'], min: 4.5, kind: 'text' },
    { name: 'Trạng thái Cần chú ý (text trên warn-bg)', fg: tokens['--status-warn'], bg: tokens['--status-warn-bg'], min: 4.5, kind: 'text' },
    { name: 'Trạng thái Khẩn cấp (text trên critical-bg)', fg: tokens['--status-critical'], bg: tokens['--status-critical-bg'], min: 4.5, kind: 'text' },
    // Non-text marks on card (>= 3.0:1)
    { name: 'Chuỗi chính mark (--chart-primary)', fg: tokens['--chart-primary'], bg: cardHex, min: 3.0, kind: 'mark' },
    { name: 'Kỳ trước mark (--chart-compare)', fg: tokens['--chart-compare'], bg: cardHex, min: 3.0, kind: 'mark' },
    { name: 'Mục tiêu mark (--chart-target)', fg: tokens['--chart-target'], bg: cardHex, min: 3.0, kind: 'mark' },
    { name: 'Tiền mặt mark (--chart-cash)', fg: tokens['--chart-cash'], bg: cardHex, min: 3.0, kind: 'mark' },
    { name: 'VietQR mark (--chart-vietqr)', fg: tokens['--chart-vietqr'], bg: cardHex, min: 3.0, kind: 'mark' },
    { name: 'Focus ring (--color-ring)', fg: tokens['--color-ring'], bg: cardHex, min: 3.0, kind: 'mark' },
  ];

  // Peak hours scale steps: check if explicit tokens exist, else simulate current opacity steps
  const hasExplicitPeakSteps = Boolean(tokens['--chart-heat-1']);
  const peakSteps = hasExplicitPeakSteps
    ? [1, 2, 3, 4].map((step) => ({
        label: `Bậc ${step} (--chart-heat-${step})`,
        hex: tokens[`--chart-heat-${step}`],
        rgb: hexToRgb(tokens[`--chart-heat-${step}`]),
      }))
    : [0.2, 0.45, 0.72, 1.0].map((op, i) => {
        const blended = blendAlpha(hexToRgb(tokens['--chart-primary']), cardRgb, op);
        return {
          label: `Bậc ${i + 1} (opacity ${op})`,
          hex: rgbToHex(blended),
          rgb: blended,
        };
      });

  console.log('\n--- 1. WCAG 2.1 Contrast ---');
  let failures = 0;
  for (const c of contrastChecks) {
    const ratio = contrastRatio(hexToRgb(c.fg), hexToRgb(c.bg));
    const pass = ratio >= c.min;
    if (!pass) failures++;
    console.log(
      `${pass ? 'PASS' : 'FAIL'} | ${c.name.padEnd(45)} | ${c.fg} on ${c.bg} | ${fmtRatio(ratio).padStart(7)} (min ${c.min}:1)`,
    );
  }

  console.log('\n--- 2. Peak Hours Scale Steps (vs card & adjacent steps) ---');
  for (let i = 0; i < peakSteps.length; i++) {
    const s = peakSteps[i];
    const ratioCard = contrastRatio(s.rgb, cardRgb);
    const passCard = ratioCard >= 3.0;
    console.log(
      `${passCard ? 'PASS' : 'WARN'} | ${s.label.padEnd(28)} | ${s.hex} | vs card ${fmtRatio(ratioCard)}`,
    );
    if (i > 0) {
      const prev = peakSteps[i - 1];
      const dE = deltaE(prev.rgb, s.rgb);
      const adjRatio = contrastRatio(prev.rgb, s.rgb);
      const dEP = deltaE(simulateCvd(prev.rgb, 'protanopia'), simulateCvd(s.rgb, 'protanopia'));
      const dED = deltaE(simulateCvd(prev.rgb, 'deuteranopia'), simulateCvd(s.rgb, 'deuteranopia'));
      const dET = deltaE(simulateCvd(prev.rgb, 'tritanopia'), simulateCvd(s.rgb, 'tritanopia'));
      const minDE = Math.min(dE, dEP, dED, dET);
      const okAdj = minDE >= 10;
      if (!okAdj) failures++;
      console.log(
        `  ${okAdj ? 'PASS' : 'FAIL'} adjacent ${i}->${i + 1}: ratio=${fmtRatio(adjRatio)} | ΔE normal=${dE.toFixed(1)}, protan=${dEP.toFixed(1)}, deutan=${dED.toFixed(1)}, tritan=${dET.toFixed(1)}`,
      );
    }
  }

  console.log('\n--- 3. Colorblind Simulation (CVD) Pair Separability ---');
  const pairs = [
    { name: 'Chuỗi chính vs Xám kỳ trước', a: tokens['--chart-primary'], b: tokens['--chart-compare'] },
    { name: 'Tiền mặt vs VietQR', a: tokens['--chart-cash'], b: tokens['--chart-vietqr'] },
    { name: 'Ổn vs Cần chú ý', a: tokens['--status-ok'], b: tokens['--status-warn'] },
    { name: 'Ổn vs Khẩn cấp', a: tokens['--status-ok'], b: tokens['--status-critical'] },
    { name: 'Cần chú ý vs Khẩn cấp', a: tokens['--status-warn'], b: tokens['--status-critical'] },
  ];

  for (const p of pairs) {
    const rgbA = hexToRgb(p.a);
    const rgbB = hexToRgb(p.b);
    const normalDE = deltaE(rgbA, rgbB);
    const results = {};
    for (const cvd of ['protanopia', 'deuteranopia', 'tritanopia']) {
      const sA = simulateCvd(rgbA, cvd);
      const sB = simulateCvd(rgbB, cvd);
      results[cvd] = {
        de: deltaE(sA, sB),
        ratio: contrastRatio(sA, sB),
      };
    }
    const minDE = Math.min(results.protanopia.de, results.deuteranopia.de, results.tritanopia.de);
    const flag = minDE < 12 ? 'LOW_SEP' : 'OK_SEP';
    console.log(
      `${flag.padEnd(7)} | ${p.name.padEnd(28)} | ΔE normal=${normalDE.toFixed(1)} | protan=${results.protanopia.de.toFixed(1)} (${fmtRatio(results.protanopia.ratio)}) | deutan=${results.deuteranopia.de.toFixed(1)} (${fmtRatio(results.deuteranopia.ratio)}) | tritan=${results.tritanopia.de.toFixed(1)} (${fmtRatio(results.tritanopia.ratio)})`,
    );
  }

  return failures;
}

const lightFails = checkMode('light', light, light['--color-card']);
const darkFails = checkMode('dark', dark, dark['--color-card']);

console.log(`\nSummary: light failures = ${lightFails}, dark failures = ${darkFails}`);
if (process.argv.includes('--strict') && (lightFails > 0 || darkFails > 0)) {
  process.exit(1);
}
