# Quality gates and release checklist

## Run the reproducible checks
Node.js 22+, then `npm ci`, `npx playwright install chromium`, `npm run test:all`. On Linux CI use `npx playwright install --with-deps chromium`. Windows/macOS can use Playwright's installed Chromium. For a locally installed compatible browser set BROWSER_EXECUTABLE. Optional Firefox smoke run: install Firefox via Playwright and set BROWSER=firefox; Chromium is the required, tested initial gate. Tests open the actual standalone files via file://, use fresh contexts and block all external network traffic except deliberate, intercepted provider responses. No API key or paid service is required.

Browser reports and images/downloads are in test-results/ (ignored locally); CI uploads them for short-term review. Automated checks do not validate data service legal terms or native CAD imports.

## Required automated gates
| Gate | Acceptance |
|---|---|
| Baseline and build | Fixed SHA-256 for original Contour file; built classic script parses; generated dist must equal committed dist. Initial-only byte reconstruction is explicitly skipped on modified versions. |
| Layer classification | Nine independent categories. The railway fixture populates all nine. Converted trackways remain available to hikers. Verify station buildings, underground references and level crossings. |
| Geometry | Finite clipped points, analytic building 400 m² ±1, meadow with 10×10 m hole 1,500 m² ±2, parking 500 m² ±1, 8 m road cross ≈3,776 m² ±150, explicit-width river and pond 3,000–3,700 m². Directed coast must cover east half only ±1%. |
| Terrain | Fixed steep rendering and 50% eastward ramp: slope ≈26.565° ±0.05°, aspect 270° ±0.1°, centre height within 0.01 m. Six analysis modes have finite SVG. Synthetic terrain must not be called real DEM. |
| Coverage | Mock raster conflict stays unknown; estimates marked and source IDs retained; no fabricated car park/plaza. Antimeridian and circular clip checks. Mirror outage retains previous scene. |
| Callouts | Nine labels on the rail fixture, eight on the original site with empty Rails hidden, equal steps, group drag changes x by expected amount, positions persisted through project round-trip. Corner alignment assessed in the visual comparison. |
| Rendering | Compare 96×72 downsampled RGB viewport against rendered immutable Contour baseline in same browser, theme, camera and fixture (assembled/exploded/steep); mean absolute channel error ≤5 and ≤8% pixels with channel mean difference >25. Capture full-size screenshots for inspection. Actual future intentional design changes require reviewed visual expectations; never edit baseline to make tests pass. |
| Exports | Download PNG/SVG, GeoJSON, glTF, OBJ+MTL, DXF, STL and DAE; check signatures/structure and finite 3D vertices/normals. These tests do not establish watertightness or native CAD import interoperability. |
| Performance | Real fixture parse <3 s, initial load <5 s, median of five warm render calls <100 ms and <max(50 ms, 3× baseline). Dense case (441 buildings, 22 transport ways) initial load <10 s, median warm render <250 ms. These are coarse regression ceilings, not a promise of constant 60 FPS on all hardware. Record timing, browser and fixture size; don't compare different machines as a speedup claim. |

## Additional v1.3 checks

- Verify the worker parser against synchronous output on all five geographical fixtures and both synthetic sites including the rail junction. Test cancellation, ordered batches and worker failure.
- Verify grouped and individual callout edits, project persistence, a section profile, all six overlays, finite export geometry, a subpixel path in SVG and full 65×65 grid output despite reduced preview detail.
- Compare GPU and Canvas pixels when WebGL 2 is available. The full viewport must have mean absolute channel error below 3 and fewer than 4% of pixels with mean channel change over 25. Check exact SVG, PNG raster and CAD group equality across the renderer switch. Simulate an unavailable context, and force loss when supported. A skipped WebGL run cannot establish GPU compatibility.
- Run [the paired performance and 4,096-building stress tests](PERFORMANCE.md). The normal PR job fetches one pinned v1.3.0 commit for the comparison. Application network requests remain intercepted during the tests. Chromium is required for the CDP measurements, including when the separate browser compatibility suite is run in Firefox.

## Manufacturing checks

Require the [v1.5.2 ownership and print checks](FABRICATION_1_5_2.md) before sign-off. Verify exposed interval ownership, board depths, component seating, rails, method switches, preview pixels, saved settings and operation counts. A failed critical check must prevent the manufacturing package. External DXF and mesh readback is a separate reproducible local check.

## Accuracy benchmark roadmap
Current geometry accuracy is against analytic exact shapes. Real partial extracts are deterministic classification/geometry regressions, **not independent truth**. For data accuracy, collect independent, openly licensed holdout labels for complete urban, rural, coastal, steep and data-poor tiles. Compare common CRS and raster/grid, report feature precision/recall, per-class IoU, unknown coverage, drift from mapped source, and vertical error (MAE/RMSE with vertical datum). Provisional targets for high-resolution labelled tiles: building/road/water IoU ≥0.85, green ≥0.75, unknown/non-inferred area disclosed, no whole-tile false water, no measurable out-of-clip geometry. Stratify by data resolution and terrain; do not force 100% fill or claim these targets are met until measured. Do not silently re-label unknown or fill with satellite assumptions.

## Manual acceptance (required before stable)
- [ ] All required CI checks green on the exact candidate SHA; no unexpected console errors; inspect full-resolution screenshots in assembled, exploded, steep, zoomed-out and analysis states.
- [ ] Live retrieval at representative sites (UK urban/rural, alpine, coastal, dense city, southern hemisphere and antimeridian), recording time, sources, version, gaps, fallbacks and relative alignment. Check cancellation, server failure, missing DEM and lost connection. No uncontrolled batch tests on volunteer services.
- [ ] Inspect real contour draping, elevated roofs, bridges, river banks and coast direction; no floating or buried features beyond a documented terrain/geometry tolerance.
- [ ] Check group drag, individual override, corner anchors, keyboard orbit and layers/controls at normal and smaller desktop sizes, in Chromium and Firefox.
- [ ] Inspect print PNG/SVG and import CAD formats into at least one real CAD/DCC tool (e.g. Blender/FreeCAD). Validate units, boundaries, holes, normals, materials, closed mesh where relevant, no stray lines. Document supported formats rather than promise native Revit/SKP support.
- [ ] Verify all provider and software licences/terms, per-export attribution, privacy and data provenance; complete DATA_SOURCES.md blockers. Owner accepts public distribution terms or chooses private-only scope.
- [ ] Record limitations, changelog, downloadable HTML checksum and previous known-good release. Owner approves publication.

## Release procedure
Development / experimental work stays on branches; main is reserved for reviewed releases. GitHub Actions `AxoCad CI` runs tests on pull requests, main pushes and manual dispatch, and uploads a version-independent standalone artifact. No scheduled service probing, servers or paid infrastructure; GitHub hosted Actions usage is subject to the repository's quota. Check available included minutes/storage before running repeatedly.

`AxoCad release candidate` can be dispatched from the Actions tab once workflow is on the default branch; select the candidate branch and channel/tag. Tags must match package.json: stable vX.Y.Z (main only), development vX.Y.Z-rc.N, experimental vX.Y.Z-exp.N. It runs the same tests on the exact commit, checks build reproducibility and creates a **draft** with versioned HTML, checksum, changelog, data register and report. It will not overwrite existing release/tag. Only the owner publishes after manual sign-off above; development/experimental drafts are marked prerelease. Never publish stable solely because a syntax/build test passes.

Rollback: retain prior stable tag, download its HTML/checksum under Releases, or use the unchanged baseline for historical recovery. Revert a faulty change in a new PR, no force pushes or tag rewriting.

## v1.5.3 additions

Run `npm run test:all` with the same Chromium gate as the PR. Check `test-results/browser-report.json` for the networks, symbols and recovery sections. No external service is required for these tests.

- `tests/intelligence.test.mjs` exercises a licensed OS extract, split clipping, adjacent houses, duplicate rejection and small structures.
- `tests/retrieval-checks.mjs` simulates an empty tile, HTTP 429/503 responses, partial cache refill, cancellation, polar and antimeridian requests, regional outage, attribution and save/load.
- `tests/network-checks.mjs` checks a width transition, complete paths, unobstructed crossings, abutments, relative grades, explicit tunnels, open cuttings and a tiny hole within a connected path. The invalid bow tie must still fail.
- `tests/symbol-checks.mjs` inspects projected geometry and direction, style round-trip, symbol density, all nine active layers, unchanged physical geometry and the assembled, exploded, terrain and plan screenshots. The studio regression checks stack height with decks both on and off.
- For an additional external check use `python scripts/read-surfaces.py test-results/Railway_Laser.zip` with ezdxf and Shapely. Compare metre and mm exports, subtract hole areas and inspect credits. A passing test on five sheets is limited to that fixture.

Keep live provider comparisons separate from offline runs. See [v1.5.3 measurements](GEOGRAPHY_1_5_3.md) and the [stage two register](../ROADMAP.md).
