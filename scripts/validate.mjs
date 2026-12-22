import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
let failures = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failures++;
  } else {
    console.log(`PASS: ${msg}`);
  }
}

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
}

// 1. OpenAPI presence & version
const oas = fs.readFileSync(path.join(root, 'openapi.yaml'), 'utf8');
assert(oas.startsWith('openapi: 3.1.0'), 'openapi.yaml declares OpenAPI 3.1.0');
for (const ep of [
  '/auth/request-otp:', '/consents:', '/rules/current:', '/screenings:', '/screenings/sync:', '/ogtt:', '/glucose-logs:', '/me/export:', '/admin/rules:',
  '/change-events/pending:', '/life-events:', '/insights:', '/me/report:', '/shares:', '/doctor/redeem:', '/doctor/patients:', '/admin/changes/overview:',
]) {
  assert(oas.includes(ep), `openapi.yaml contains endpoint ${ep}`);
}

// 2. Locked DRID v2.0.0 rules schema
const rules = readJson('rules/drid-2.0.0.json');
assert(rules.version === 'drid-2.0.0', 'rules version is drid-2.0.0');
assert(rules.status === 'locked_v2_0_0', 'rules status is locked_v2_0_0');
assert(rules.scoring_arithmetic === 'integer_s10_round_half_up', 'rules specifies integer_s10_round_half_up');
assert(rules.ogtt.fasting_hours_min === 8 && rules.ogtt.fasting_hours_max === 14, 'OGTT fasting window is 8 to 14 hours');
assert(rules.plausibility.min_mgdl === 20 && rules.plausibility.max_mgdl === 600, 'Glucose plausibility is 20..600 mg/dL');
assert(rules.weights.prior_high_glucose === 10, 'prior_high_glucose weight is 10');
assert(rules.alerts?.severe_low_mgdl === 54 && rules.alerts?.low_mgdl === 70 && rules.alerts?.high_mgdl === 250, 'ADA severe_low (<54), low (54-69), high (>250) alerts present');
assert(rules.glucose_overrides?.prediabetes_standard === 'ADA' && rules.glucose_overrides?.fasting_elevated_mgdl === 100 && rules.glucose_overrides?.random_with_symptoms_mgdl === 200, 'ADA glucose_overrides present in rules');
assert(rules.subscores_s10 && rules.subscores_s10.bp.high_diastolic_gte === 80, 'locked subscores_s10 present');
assert(rules.change_triggers?.glucose?.min_abs_mgdl === 30 && rules.change_triggers?.glucose?.min_rel_percent === 20, 'change_triggers present in rules');
assert(rules.checkin_limits?.cooldown_days === 14 && rules.checkin_limits?.max_per_90_days === 3, 'checkin_limits present in rules');
assert(rules.pattern_rules?.min_events === 3 && rules.pattern_rules?.min_with_factor === 2, 'pattern_rules present in rules');
assert(rules.small_cell_min === 10, 'small_cell_min == 10 present in rules');

// 2b. Change Check-in golden fixtures
const changeFixtures = readJson('fixtures/change-checkin-fixtures.json');
assert(changeFixtures.detection_cases.length >= 16, `change-checkin detection_cases (${changeFixtures.detection_cases.length}) >= 16`);
assert(changeFixtures.suppression_cases.length >= 9, `change-checkin suppression_cases (${changeFixtures.suppression_cases.length}) >= 9`);
assert(changeFixtures.direction_label_cases.length >= 4, `change-checkin direction_label_cases (${changeFixtures.direction_label_cases.length}) >= 4`);
assert(changeFixtures.pattern_cases.length >= 3, `change-checkin pattern_cases (${changeFixtures.pattern_cases.length}) >= 3`);

// 3. Locked golden fixture contract
const golden = readJson('fixtures/drid-golden-fixtures.json');
const totalCases =
  golden.screening_cases.length +
  golden.ogtt_cases.length +
  golden.unit_detect_cases.length +
  golden.convert_cases.length +
  golden.plausible_cases.length +
  golden.bmi_cases.length;
assert(golden.screening_cases.length === 127, `screening_cases count is ${golden.screening_cases.length}`);
assert(golden.ogtt_cases.length === 22, `ogtt_cases count is ${golden.ogtt_cases.length}`);
assert(totalCases === 194, `Total locked golden fixture cases (${totalCases}) == 194`);

// 4. EN / HA i18n key parity + Hausa hooked glyphs
const en = readJson('i18n/en.json');
const ha = readJson('i18n/ha.json');
function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`]
  );
}
const enKeys = flatten(en).sort();
const haKeys = flatten(ha).sort();
assert(JSON.stringify(enKeys) === JSON.stringify(haKeys), `i18n key parity (${enKeys.length} EN == ${haKeys.length} HA)`);
const haRaw = fs.readFileSync(path.join(root, 'i18n/ha.json'), 'utf8');
assert(/[ɓɗƙƴƁƊƘƳ]/.test(haRaw), 'ha.json contains valid UTF-8 Hausa hooked characters');

// 5. Nigeria 36 states + FCT
const ng = readJson('data/nigeria_states_lgas.json');
assert(ng.states.length === 37, `Nigeria dataset has ${ng.states.length} states (36 states + FCT)`);

// 6. Tokens
const tokens = readJson('tokens/dreama-tokens.json');
assert(tokens.colors.duskIndigo === '#3B3FBF', 'Design token duskIndigo is #3B3FBF');
assert(tokens.colors.borderControl === '#7B8597', 'Design token borderControl is #7B8597 (>=3:1 WCAG 1.4.11)');

if (failures > 0) {
  console.error(`\nContract validation failed with ${failures} error(s).`);
  process.exit(1);
}
console.log(`\nAll dreama-contracts checks passed (${totalCases} locked golden cases).`);
