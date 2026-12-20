# AxoCad v1.0.0 development preparation — verification
20 December 2026. Local run against GitHub development head 48f9a293ff3c5528c06cfaacf697297e44f8d69d and the new test suite before committing. App source and distribution are unchanged. Verified baseline SHA-256: `afc74d1529d28fb139cf0cfab30fd07be4181de8c0073e580e6c4ae49a161343`. Generated distribution Git blob: `80f3d222c54d303401e7296eb67a92126cca2435` (identical to branch head).
 
Node v24.24.0; Playwright 1.57.0; Chromium 143.0.7499.0 headless (compatible npm-packaged browser used locally because normal browser CDN was unavailable). GitHub Actions uses Node 22 and Playwright's pinned Chromium download. Four active Node tests pass; initial-only byte reconstruction explicitly skipped. Browser suite: 19 check groups passed; no uncaught browser errors. Browser evidence is regenerated and uploaded by CI. Visual comparisons use the same browser and rendered original, not static screenshots from another environment.

| Real partial fixture | Parse ms | Initial load ms | Median warm render ms | Reference render ms |
|---|---:|---:|---:|---:|
| leicester | 15.5 | 30.6 | 0.9 | 1.0 |
| highlands | 13.1 | 38.3 | 0.3 | 0.2 |
| venice | 8.7 | 33.5 | 1.6 | 1.5 |
| manhattan | 3.6 | 16.9 | 1.1 | 1.7 |
| sydney | 3.4 | 15.0 | 1.8 | 2.6 |

Dense benchmark: 463 features; parse 6.2 ms, initial load 35.3 ms, median warm render 5.8 ms. These runs are small synthetic/captured extracts on one environment, not a device-wide performance guarantee or measurement of network fetch time.

## Accuracy checks
- Building area 400.00 m² (expected 400); meadow with hole 1500.00 m² (expected 1,500); parking 500.00 m² (expected 500).
- 8 m intersecting carriageway union 3789.92 m² (expected ≈3,776, tolerance ±150); water area 3380.00 m² (expected ≈3,380); clip and finite coordinates passed.
- Analytic ramp 26.565° (expected 26.565°), aspect 270°, center height 62.5 m. Directed coast covers exactly 50% (sea side only).
- 24 water/land disagreement cells neutral, inferred cover tagged with provenance; no fabricated paving.
- 2,612 finite triangles across 11 export groups; PNG/SVG/GeoJSON/DXF/DAE/OBJ+MTL/STL/glTF downloaded and checked for basic validity.
- Assembled, exploded, steep reference comparisons: RGB MAE 0, changed fraction 0 for all three; inspected full-size steep and exploded viewport captures.
- Group drag, equal spacing, saved project round trip, analysis overlays, antimeridian, service mirror fallback and total failure retention passed.

## Remaining blockers
Do not promote stable on this evidence alone: real provider availability and licence/attribution gaps, independent geographical accuracy, cross-browser/manual UI and native CAD imports still need validation. Partial fixtures cannot establish map completeness. No paid services or infrastructure were enabled. See issue tracker:
- #2 provider terms/attribution
- #3 worldwide coverage / road and water
- #4 terrain alignment
- #5 imagery and coverage accuracy
- #6 callout polish
- #7 native CAD/export acceptance
- #8 performance and cross-browser
