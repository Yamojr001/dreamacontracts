# dreama-contracts

Single shared contract repository for the **Dreama** platform (`dreama-api`, `dreama-app`, `dreama-web`).

## Contents

- `openapi.yaml` — Authoritative OpenAPI 3.1.0 REST v1 contract for all user and admin endpoints.
- `rules/drid-2.0.0.json` — Versioned DRID rules configuration served by `GET /v1/rules/current` and cached offline by Flutter.
- `fixtures/` — Shared golden test fixtures executed in CI by Laravel (`tests/Golden`), Flutter (`test/golden`), and React (`src/validation`).
- `tokens/dreama-tokens.json` — Canonical design tokens exported from the **Dreama Clinical Design System** (Stitch project `10849387239106131093`).
- `i18n/en.json` & `i18n/ha.json` — Canonical English and Hausa (`ɓ, ɗ, ƙ, ƴ`) message catalog keyed by engine output keys.
- `data/nigeria_states_lgas.json` — Reference dataset of Nigeria's 36 states + FCT and LGAs for analytics-only profile fields (`P1`, `P2`).

## Commands

```bash
npm run validate         # Validate rules, fixtures, i18n key parity, tokens, and states/LGAs
npm run build:tokens     # Generate CSS variables & Dart token constants into dist/
```

## Locked Medical & Engineering Decisions

- **OGTT fasting window:** `8 to 14 hours`
- **Glucose plausibility bounds:** `20.0 <= mg/dL <= 600.0` (matching PHP `GlucoseUnit::plausible()`)
- **Score precision:** Float calculation (`100.0 * top / bottom`) with continuous tier cutoffs (`<= 25.0`, `<= 50.0`, `<= 75.0`, `<= 100.0`)
- **DRID v2 sub-score curves:** Strictly data-driven in `rules/drid-2.0.0.json` (`subscores` populated verbatim from the DRID v2 specification — never guessed or hardcoded).
