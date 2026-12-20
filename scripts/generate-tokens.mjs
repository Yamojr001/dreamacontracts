import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tokens = JSON.parse(fs.readFileSync(path.join(root, 'tokens/dreama-tokens.json'), 'utf8'));
const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });

const toKebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

// 1. CSS variables for dreama-web
const cssLines = [
  '/* Generated from dreama-contracts/tokens/dreama-tokens.json — DO NOT EDIT MANUALLY */',
  ':root {',
];
for (const [k, v] of Object.entries(tokens.colors)) {
  cssLines.push(`  --dreama-color-${toKebab(k)}: ${v};`);
}
for (const [k, v] of Object.entries(tokens.spacing)) {
  cssLines.push(`  --dreama-space-${k}: ${v}px;`);
}
for (const [k, v] of Object.entries(tokens.radius)) {
  cssLines.push(`  --dreama-radius-${k}: ${v}px;`);
}
cssLines.push(`  --dreama-font-heading: "${tokens.typography.fontHeading}", Georgia, serif;`);
cssLines.push(`  --dreama-font-body: "${tokens.typography.fontBody}", system-ui, sans-serif;`);
cssLines.push(`  --dreama-motion-state: ${tokens.motion.stateChangeMs}ms;`);
cssLines.push(`  --dreama-motion-enter: ${tokens.motion.surfaceEnterMs}ms;`);
cssLines.push(`  --dreama-motion-exit: ${tokens.motion.surfaceExitMs}ms;`);
cssLines.push('}');
fs.writeFileSync(path.join(distDir, 'dreama-tokens.css'), cssLines.join('\n') + '\n');

// 2. Dart token constants for dreama-app
const dartHex = (hex) => `0xFF${hex.replace('#', '').toUpperCase()}`;
const dartLines = [
  '// Generated from dreama-contracts/tokens/dreama-tokens.json — DO NOT EDIT MANUALLY',
  'import \'dart:ui\';',
  '',
  'abstract final class DreamaColors {',
];
for (const [k, v] of Object.entries(tokens.colors)) {
  dartLines.push(`  static const Color ${k} = Color(${dartHex(v)});`);
}
dartLines.push('}');
dartLines.push('');
dartLines.push('abstract final class DreamaSpacing {');
for (const [k, v] of Object.entries(tokens.spacing)) {
  const safeKey = /^[0-9]/.test(k) ? `s${k}` : k;
  dartLines.push(`  static const double ${safeKey} = ${v}.0;`);
}
dartLines.push('}');
dartLines.push('');
dartLines.push('abstract final class DreamaRadius {');
for (const [k, v] of Object.entries(tokens.radius)) {
  const safeKey = k === 'default' ? 'standard' : k;
  dartLines.push(`  static const double ${safeKey} = ${v}.0;`);
}
dartLines.push('}');
fs.writeFileSync(path.join(distDir, 'dreama_tokens.dart'), dartLines.join('\n') + '\n');

console.log('Generated dist/dreama-tokens.css and dist/dreama_tokens.dart');
