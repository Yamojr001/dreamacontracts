#!/usr/bin/env python3
"""DRID v2.0.0 reference implementation (integer arithmetic only for scoring).

This file is the executable form of the locked specification. The PHP and Dart
engines must produce the same output as this file for every fixture in
drid-golden-fixtures.json. Port the arithmetic exactly: no floats in scoring.
"""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json
import pathlib
import sys

ENGINE_VERSION = "drid-2.0.0"
WEIGHTS = {"glucose": 35, "body": 15, "family": 15, "age": 10,
           "bp": 10, "activity": 8, "female_hx": 7, "prior_high_glucose": 10}
TIERS = ["Low", "Moderate", "High", "Very High"]
CLASSIC = {"urination", "thirst", "weight_loss", "hunger"}
LOCKED_REASONS = {
    "diagnostic_range",
    "prediabetes_range",
    "random_high_with_symptoms",
    "classic_symptoms",
    "sudden_onset",
    "symptoms",
}


def dec_round(v):
    """Round half up to a whole number (decimal-safe)."""
    return int(Decimal(str(v)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def to_mgdl(value, unit):
    """Convert to whole mg/dL, rounding half up AFTER conversion."""
    if unit == "mmol":
        hundredths = dec_round(Decimal(str(value)) * 100)
        return (hundredths * 18 + 50) // 100
    return dec_round(value)


def detect_unit(v):
    if v < 20:
        return "mmol"
    if v < 40:
        return "ambiguous"
    return "mgdl"


def plausible_mgdl(mg):
    return 20 <= mg <= 600


def bmi_tenths(weight_kg, height_cm):
    wt10 = dec_round(Decimal(str(weight_kg)) * 10)
    h2 = height_cm * height_cm
    return (2 * wt10 * 10000 + h2) // (2 * h2)


def hba1c_tenths(pct):
    return dec_round(Decimal(str(pct)) * 10)


def glucose_uncertain(i):
    if i.get("glucose_value") is None:
        return False
    return (i.get("fasted_8h") is not True) or bool(i.get("reading_context_issue"))


def subscores(i):
    """Sub-scores in tenths (0, 3, 5, 7 or 10), or None when not answered."""
    s = {}
    cand = []
    if i.get("glucose_value") is not None:
        mg = to_mgdl(i["glucose_value"], i["glucose_unit"])
        cand.append(0 if mg < 100 else 5 if mg < 126 else 10)
    if i.get("hba1c_percent") is not None:
        t = hba1c_tenths(i["hba1c_percent"])
        cand.append(0 if t < 57 else 5 if t < 65 else 10)
    s["glucose"] = max(cand) if cand else None

    body = []
    if i.get("height_cm") is not None and i.get("weight_kg") is not None:
        b = bmi_tenths(i["weight_kg"], i["height_cm"])
        body.append(0 if b < 250 else 5 if b < 300 else 10)
    if i.get("waist_cm") is not None:
        thr = 94 if i["sex"] == "male" else 80
        body.append(10 if dec_round(i["waist_cm"]) >= thr else 0)
    s["body"] = max(body) if body else None

    s["family"] = {"parent_or_sibling": 10, "other_relative": 5, "none": 0}.get(i.get("family_history"))

    a = i["age_years"]
    s["age"] = 0 if a < 35 else 3 if a < 45 else 7 if a < 65 else 10

    sy, di = i.get("systolic"), i.get("diastolic")
    if i.get("on_bp_medication"):
        s["bp"] = 10
    elif sy is not None and di is not None:
        s["bp"] = 10 if (sy >= 130 or di >= 80) else 3 if sy >= 120 else 0
    else:
        s["bp"] = None

    s["activity"] = {"under_60": 10, "60_to_149": 5, "150_plus": 0}.get(i.get("activity_band"))

    if i["sex"] == "female" and i.get("female_history") is not None:
        s["female_hx"] = 10 if i["female_history"] else 0
    else:
        s["female_hx"] = None

    s["prior_high_glucose"] = {"yes": 10, "no": 0}.get(i.get("prior_high_glucose"))
    return s


def evaluate(i, today):
    if i.get("diagnosed"):
        return {"kind": "monitoring"}
    if i.get("emergency_symptoms"):
        return {"kind": "alert", "alert_type": "emergency"}

    g_mg = None
    if i.get("glucose_value") is not None:
        g_mg = to_mgdl(i["glucose_value"], i["glucose_unit"])
        if g_mg < 54:
            return {"kind": "alert", "alert_type": "severe_hypoglycemia"}
        if g_mg < 70:
            return {"kind": "alert", "alert_type": "hypoglycemia"}
        if g_mg > 250:
            return {"kind": "alert", "alert_type": "severe_hyperglycemia"}

    if i.get("pregnant_now"):
        return {"kind": "referral", "reason": "pregnancy"}

    subs = subscores(i)
    answered = {k: v for k, v in subs.items() if v is not None}
    W = sum(WEIGHTS[k] for k in answered)
    T = sum(WEIGHTS[k] * v for k, v in answered.items())
    score = (20 * T + W) // (2 * W)
    tier = 0 if score <= 25 else 1 if score <= 50 else 2 if score <= 75 else 3
    reasons = []

    uncertain = glucose_uncertain(i)
    a1c10 = hba1c_tenths(i["hba1c_percent"]) if i.get("hba1c_percent") is not None else None
    c = len(CLASSIC & set(i.get("classic_symptoms", [])))
    k = len(set(i.get("supporting_symptoms", [])))
    has_any_symptoms = (c >= 1) or (k >= 1)

    # ADA/WHO glucose & diagnostic overrides (final tier = higher of DRID tier and override tier)
    in_diagnostic = ((g_mg is not None and g_mg >= 126 and not uncertain)
                     or (a1c10 is not None and a1c10 >= 65)
                     or i.get("ogtt_overall") == "diabetes")
    random_high_symptoms = (g_mg is not None and g_mg >= 200
                            and i.get("fasted_8h") is not True
                            and has_any_symptoms)
    in_prediabetes = ((g_mg is not None and 100 <= g_mg < 126 and not uncertain)
                      or i.get("ogtt_overall") == "prediabetes")

    if in_diagnostic:
        tier = max(tier, 2)
        reasons.append("diagnostic_range")
    elif random_high_symptoms:
        tier = max(tier, 2)
        reasons.append("random_high_with_symptoms")
        if i.get("sudden_onset"):
            tier = 3
            reasons.append("sudden_onset")
    elif in_prediabetes:
        tier = max(tier, 1)
        reasons.append("prediabetes_range")

    if not random_high_symptoms:
        if c >= 2:
            tier = max(tier, 2)
            reasons.append("classic_symptoms")
            if i.get("sudden_onset"):
                tier = 3
                reasons.append("sudden_onset")
        elif c == 1 or k >= 2:
            tier = min(tier + 1, 3)
            reasons.append("symptoms")

    lab_ok = False
    if i.get("lab_date") and (g_mg is not None or a1c10 is not None):
        days = (today - date.fromisoformat(i["lab_date"])).days
        value_ok = a1c10 is not None or (g_mg is not None and not uncertain)
        lab_ok = 0 <= days <= 90 and value_ok
    n = len(answered)
    conf = "High" if (lab_ok and n >= 5) else "Medium" if (n >= 5 or (lab_ok and n >= 3)) else "Low"

    return {"kind": "result", "score": score, "tier": TIERS[tier],
            "confidence": conf, "reasons": reasons}


# ---------- OGTT ----------
def ogtt_fasting(mg):
    return "diabetes" if mg >= 126 else "prediabetes" if mg >= 100 else "normal"


def ogtt_two_hour(mg):
    return "diabetes" if mg >= 200 else "prediabetes" if mg >= 140 else "normal"


def ogtt(i):
    b = to_mgdl(i["baseline_value"], i["baseline_unit"])
    if b < 70:
        return {"stop": "low"}
    if b > 250:
        return {"stop": "high"}
    t = to_mgdl(i["second_value"], i["second_unit"])
    f, h = ogtt_fasting(b), ogtt_two_hour(t)
    order = ["normal", "prediabetes", "diabetes"]
    overall = order[max(order.index(f), order.index(h))]
    return {"stop": None, "fasting_category": f, "two_hour_category": h,
            "overall": overall, "late": i["minutes_after_drink"] > 130}


def run_fixtures(fixture_path):
    data = json.loads(pathlib.Path(fixture_path).read_text(encoding="utf-8"))
    total = 0
    failures = []

    for c in data["screening_cases"]:
        total += 1
        actual = evaluate(c["input"], date.fromisoformat(c["today"]))
        exp = c["expect"]
        if "reasons" in actual:
            actual["reasons"] = [r for r in actual["reasons"] if r in LOCKED_REASONS]
        if actual != exp:
            failures.append(f"screening::{c['name']}: got {actual}, expected {exp}")

    for c in data["ogtt_cases"]:
        total += 1
        actual = ogtt(c["input"])
        if actual != c["expect"]:
            failures.append(f"ogtt::{c['name']}: got {actual}, expected {c['expect']}")

    for c in data["unit_detect_cases"]:
        total += 1
        actual = detect_unit(c["value"])
        if actual != c["expect"]:
            failures.append(f"unit_detect::{c['value']}: got {actual}, expected {c['expect']}")

    for c in data["convert_cases"]:
        total += 1
        actual = to_mgdl(c["value"], c["unit"])
        if actual != c["expect_mgdl"]:
            failures.append(f"convert::{c['value']} {c['unit']}: got {actual}, expected {c['expect_mgdl']}")

    for c in data["plausible_cases"]:
        total += 1
        actual = plausible_mgdl(c["mgdl"])
        if actual != c["expect"]:
            failures.append(f"plausible::{c['mgdl']}: got {actual}, expected {c['expect']}")

    for c in data["bmi_cases"]:
        total += 1
        actual = bmi_tenths(c["weight_kg"], c["height_cm"])
        if actual != c["expect_bmi_tenths"]:
            failures.append(f"bmi::{c['weight_kg']}/{c['height_cm']}: got {actual}, expected {c['expect_bmi_tenths']}")

    if failures:
        for f in failures:
            print(f"FAIL: {f}", file=sys.stderr)
        sys.exit(1)
    print(f"PASS: Python DRID v2.0.0 reference passed all {total} golden fixture cases.")


if __name__ == "__main__":
    default_path = pathlib.Path(__file__).resolve().parent.parent / "fixtures" / "drid-golden-fixtures.json"
    run_fixtures(sys.argv[1] if len(sys.argv) > 1 else default_path)
