# Research and engineering roadmap

## v1.5.2 — Owner review

Use the [fabrication and railway acceptance checks](docs/FABRICATION_1_5_2.md). Inspect the mixed-stock floor traces, underground references, Nairn bank shelves and hybrid alignment before any merge. Keep the development branch open for owner approval.

Remaining work includes live station and tramway surveys, measured bridge clearances, arbitrary 3D seat machining, pitched printable roofs, physical fit trials, dedicated slicer imports and larger audits of multi-level rail crossings. Preserve unknowns when there is no source evidence.

## v1.4.2 — Fabrication studio

Four stages with numbered stock review and landscape defaults. Continue physical fit checks for bridge seats, thin islands, clear inserts and tiled joints. Keep independent CAD import checks and compare saved projects against earlier reports.

## Development sequence

Review [v1.5.0 mapping tests](docs/GEOGRAPHY_1_5_0.md), unresolved roof-only parts and source permissions. Review [v1.5.1 print examples](docs/PRINTING_1_5_1.md), native slicer import, unsupported seats and real joint clearances before accepting the hybrid workflow. Each development release requires separate review before merging.

## Candidates after acceptance

Prioritise the remaining nine joined contact edges, bearing and shim schedules for uneven terrain, improved support and thin-web tests, physically oriented loose bridge elevations, machine-specific fit trials and more efficient large-group sheet packing. Investigate common-line cutting only with verified operation order and cutter clearances. Gate new exchange formats on independent import and licensing tests.

## Priorities across releases

1. Baseline: immutable original, reproducible standalone build, CI. Gate: byte equality and syntax.
2. Browser regression: initial Chromium suite, offline fixtures, mirror failure mocks, group callouts, save/load, clipping, analysis and downloads implemented. Expand to Firefox and interactive picker, native CAD validation, individual overrides, cancel races and approved visual snapshots. See docs/QUALITY_GATES.md.
3. Terrain: test steep slopes, saddles, cliffs and coastlines; compare surface and export meshes, foundations and roof datums; evaluate UK EA LiDAR and global DEM with vertical datum and resolution checks. Gate: no floating or buried surfaces beyond documented tolerance.
4. Data: evaluate Overture and regional open mapping; audit license, provenance, availability, CORS, quotas, caching and export rights before enabling. Deduplicate by geometry and source priority. Use Leicester, Highlands, Eryri, Venice, Sydney and antimeridian fixtures.
5. Imagery: investigate openly licensed high-resolution aerial imagery, semantic segmentation and confidence calibration. Sentinel/WorldCover remain coarse fallback; never infer narrow paths or private gardens from unsupported pixels. Compare against manually labelled holdout tiles; measure per-class IoU, precision, recall and unknown coverage. Keep estimates distinguishable.
6. Performance. The v1.3 branch adds paired Chromium timings, worker parsing, geometry reuse, spatial queries and an optional WebGL 2 terrain pass. Next, profile high-density building draws, large vector exports, real GPU memory and frame pacing on user hardware. See [performance notes](docs/PERFORMANCE.md).
7. Presentation: preserve nine geographical layers, improve grouped callouts, typography and print layouts; validate PNG/SVG and CAD import in external applications.
8. Release: versioned, checksummed draft artifact workflow and acceptance checklist implemented. Stable publication blocked until live/provider, licensing, accessibility and native CAD checks pass.
