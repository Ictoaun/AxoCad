# AxoCad
Architectural exploded axonometric site mapping. Version: 1.2.0 (development). Immutable baseline: Atlas Contour (20 December 2026).

## Use
Open [dist/AxoCAD.html](dist/AxoCAD.html) in a browser. The standalone build has no npm runtime dependency. A live site fetch needs internet access; saved projects and the sample site work offline. The eight layers are Buildings, Roads, Paths, Car parks, Plaza, Green Space, Beach and Water. Unclassified surfaces remain neutral rather than fabricated.

## Develop
Install Node.js 22+; run:
```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
# or, after browser installation:
npm run test:all
```
`npm run build` recreates the single HTML from ordered source sections. They share classic-script scope and initialization order intentionally. Original bytes in `baseline/` must never be edited. `CHECK_BASELINE=1 npm test` applies only to the initial reconstruction revision.

CI verifies the built artifact and baseline checksum, exercises actual Chromium, offline fixtures, visual comparisons, geometry, analysis and exports, and uploads test evidence and standalone HTML. Test and release procedures: [quality gates](docs/QUALITY_GATES.md). Review [data sources and licensing](docs/DATA_SOURCES.md) before distribution, especially commercial use. [Geographic fixtures](tests/fixtures/README.md) and [roadmap](ROADMAP.md) document coverage and limitations. No project-wide code licence has been selected.

Use feature branches and pull requests; keep main stable. Stable release publication is manual after all acceptance checks. See [changelog](CHANGELOG.md).
