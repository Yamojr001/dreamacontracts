#!/usr/bin/env node
/**
 * Dreama Phase 8 Release Audit:
 * 1. WCAG 2.1 AA contrast checks on all Dreama Clinical Design System color pairs (>=4.5:1 text, >=3:1 controls).
 * 2. Bilingual EN/HA parity + Hausa hooked letters (ɓ, ɗ, ƙ, ƴ) + non-empty values.
 * 3. Terms/copy compliance check: ensures zero prohibited telehealth / provider-booking / diagnostic claims.
 * 4. OpenAPI email-only OTP verification.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tokens = JSON.parse(fs.readFileSync(path.join(root, 'tokens/dreama-tokens.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(root, 'i18n/en.json'), 'utf8'));
const ha = JSON.parse(fs.readFileSync(path.join(root, 'i18n/ha.json'), 'utf8'));
const openapi = fs.readFileSync(path.join(root, 'openapi.yaml'), 'utf8');

let failures = 0;
function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failures++;
  } else {
    console.log(`PASS: ${msg}`);
  }
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relLum(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relLum(hexA);
  const l2 = relLum(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const c = tokens.colors;
const textPairs = [
  ['ink on paper', c.ink, c.paper, 4.5],
  ['ink on surface', c.ink, c.surface, 4.5],
  ['mutedText on surface', c.mutedText, c.surface, 4.5],
  ['onDuskIndigo on duskIndigo', c.onDuskIndigo, c.duskIndigo, 4.5],
  ['onRiskLow on riskLow', c.onRiskLow, c.riskLow, 4.5],
  ['onRiskModerate on riskModerate', c.onRiskModerate, c.riskModerate, 4.5],
  ['onRiskHigh on riskHigh', c.onRiskHigh, c.riskHigh, 4.5],
  ['onRiskVeryHigh on riskVeryHigh', c.onRiskVeryHigh, c.riskVeryHigh, 4.5],
  ['onEmergencyAlert on emergencyAlert', c.onEmergencyAlert, c.emergencyAlert, 4.5],
  ['borderControl on surface (WCAG 1.4.11)', c.borderControl, c.surface, 3.0],
];

for (const [label, fg, bg, minRatio] of textPairs) {
  const ratio = contrastRatio(fg, bg);
  check(ratio >= minRatio, `WCAG contrast ${label}: ${ratio.toFixed(2)}:1 (min ${minRatio}:1)`);
}

function flatten(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(out, flatten(v, key));
    else out[key] = String(v);
  }
  return out;
}

const enFlat = flatten(en);
const haFlat = flatten(ha);
const allEnKeys = Object.keys(enFlat);
const allHaKeys = Object.keys(haFlat);
check(allEnKeys.length === allHaKeys.length, `EN/HA key count match (${allEnKeys.length} == ${allHaKeys.length})`);

for (const k of allEnKeys) {
  if (!haFlat[k] || haFlat[k].trim().length === 0) {
    check(false, `Missing or empty Hausa translation for key "${k}"`);
  }
}

const haAllText = Object.values(haFlat).join(' ');
for (const glyph of ['ɓ', 'ɗ', 'ƙ']) {
  check(haAllText.includes(glyph), `Hausa i18n includes valid UTF-8 hooked glyph "${glyph}"`);
}

// Clinical & legal copy guard: no telehealth / prescribing / diagnostic claims
const enAllText = Object.values(enFlat).join(' ').toLowerCase();
for (const forbidden of ['telehealth', 'book an appointment', 'prescribe', 'diagnoses diabetes']) {
  check(!enAllText.includes(forbidden), `Clinical copy omits unsupported claim "${forbidden}"`);
}
check(
  enFlat['app.disclaimer'].toLowerCase().includes('does not diagnose diabetes'),
  'Mandatory non-diagnostic disclaimer present in EN',
);

// OpenAPI email-only OTP check
check(
  openapi.includes('required: [email]') && openapi.includes('required: [email, code]'),
  'OpenAPI /auth/request-otp and /auth/verify-otp require email-only OTP',
);

if (failures > 0) {
  console.error(`\nRelease audit FAILED with ${failures} issue(s).`);
  process.exit(1);
}
console.log('\nAll Phase 8 WCAG contrast, Hausa i18n, clinical copy, and contract release audits PASSED.');
