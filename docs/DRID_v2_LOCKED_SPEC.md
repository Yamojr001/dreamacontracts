# DRID v2 Locked Specification (engine drid-2.0.0)

This is the exact rule set the PHP and Dart engines implement. It is executable in `reference/drid_reference.py`, and `fixtures/drid-golden-fixtures.json` holds all 184 expected results.

## 1. Conventions
- **No floating point in scoring.** Sub-scores are stored in integer tenths (`s10`): `0, 3, 5, 7, 10`.
- **Round half up** everywhere a rounding step is named: for positive integers `n, d`, `(2n + d) div (2d)`.
- Tiers are integers `0..3` inside the engine (`Low`, `Moderate`, `High`, `Very High`).
- All glucose comparisons use **whole mg/dL**.
- OGTT fasting prep window (confirmed by project owner): **8 to 14 hours**.

## 2. Input Normalisation
- **Glucose in mg/dL:** round half up to whole integer.
- **Glucose in mmol/L:** `hundredths = round_half_up(value * 100)`, `mgdl = (hundredths * 18 + 50) div 100`.
- **HbA1c:** `a1c10 = round_half_up(value * 10)`.
- **BMI:** `wt10 = round_half_up(weight_kg * 10)`, `bmi10 = (2 * wt10 * 10000 + h*h) div (2 * h*h)`.
- **Waist:** round half up to whole cm.
- **Plausible glucose:** `20 <= mgdl <= 600` after conversion.
- **Client unit detection:** `< 20 -> mmol`, `20..39.9 -> ambiguous`, `>= 40 -> mgdl`.

## 3. Pipeline
1. Monitoring gate (`diagnosed == true`) -> `monitoring`
2. Emergency gate (`emergency_symptoms == true`) -> `alert: emergency`
3. Glucose alerts (whole rounded mg/dL, any source): `< 70 -> hypoglycemia`, `> 250 -> severe_hyperglycemia`
4. Pregnancy referral (`pregnant_now == true`) -> `referral: pregnancy` (no score)
5. Integer weighted score: `W = sum(weight)`, `T = sum(weight * s10)`, `score = (20*T + W) div (2*W)` -> tier `<=25 Low`, `<=50 Moderate`, `<=75 High`, `<=100 Very High`
6. Diagnostic override (`g_mg >= 126 && !uncertain` OR `a1c10 >= 65` OR `ogtt_overall == "diabetes"`): `tier = max(tier, 2)`, reason `diagnostic_range` (applies regardless of lab age; HbA1c is never uncertain)
7. Symptom escalation: `c >= 2` -> `max(tier, 2)` (`classic_symptoms`) and if `sudden_onset` -> `tier = 3` (`sudden_onset`); else `c == 1 || k >= 2` -> `min(tier + 1, 3)` (`symptoms`)
8. Confidence: `lab_ok = 0 <= days <= 90 && (a1c10 != null || (g_mg != null && !uncertain))`; `High` if `lab_ok && n >= 5`, `Medium` if `n >= 5 || (lab_ok && n >= 3)`, else `Low`.

## 4. Clinician Open Decisions Tracked
- Sparse-input score behavior (`sparse_glucose_130_only`: currently option (a), score 78 with Low confidence)
- OGTT stop thresholds (`70`/`250`) and 10-minute late limit (`> 130 min`)
- `hunger` in classic symptoms and provisional `sudden_onset` rule
- Waist thresholds (`94` male / `80` female) and pilot weight refit
