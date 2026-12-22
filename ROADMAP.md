# Research and engineering roadmap

## v1.4.1 manual review

Keep [the fabrication suite](docs/FABRICATION_1_4_1.md) on its review branch until the owner approves. Check Nairn bridge seats, clear insert support and thin islands, a tiled joint and a material coupon. Inspect DAE face boundaries in the intended importer and measure the AutoCAD calibration drawing. Keep the immutable baseline and the approved main branch unchanged.

## Candidates after acceptance

Prioritise the remaining nine joined contact edges, bearing and shim schedules for uneven terrain, improved support and thin-web tests, physically oriented loose bridge elevations, machine-specific fit trials and more efficient large-group sheet packing. Investigate common-line cutting only with verified operation order and cutter clearances. Gate new exchange formats on independent import and licensing tests.

## Priorities across releases

1. Baseline: immutable original, reproducible standalone build, CI. Gate: byte equality and syntax.
2. Browser regression: initial Chromium suite, offline fixtures, mirror failure mocks, group callouts, save/load, clipping, analysis and downloads implemented. Expand to Firefox and interactive picker, native CAD validation, individual overrides, cancel races and approved visual snapshots. See docs/QUALITY_GATES.md.
3. Terrain: test steep slopes, saddles, cliffs and coastlines; compare surface and export meshes, foundations and roof datums; evaluate UK EA LiDAR and global DEM with vertical datum and resolution checks. Gate: no floating or buried surfaces beyond documented tolerance.
4. Data: evaluate Overture and regional open mapping; audit license, provenance, availability, CORS, quotas, caching and export rights before enabling. Deduplicate by geometry and source priority. Use Leicester, Highlands, Eryri, Venice, Sydney and antimeridian fixtures.
5. Imagery: investigate openly licensed high-resolution aerial imagery, semantic segmentation and confidence calibration. Sentinel/WorldCover remain coarse fallback; never infer narrow paths or private gardens from unsupported pixels. Compare against manually labelled holdout tiles; measure per-class IoU, precision, recall and unknown coverage. Keep estimates distinguishable.
6. Performance. The v1.3 branch adds paired Chromium timings, worker parsing, geometry reuse, spatial queries and an optional WebGL 2 terrain pass. Next, profile high-density building draws, large vector exports, real GPU memory and frame pacing on user hardware. See [performance notes](docs/PERFORMANCE.md).
7. Presentation: preserve eight layers, improve grouped callouts, typography and print layouts; validate PNG/SVG and CAD import in external applications.
8. Release: versioned, checksummed draft artifact workflow and acceptance checklist implemented. Stable publication blocked until live/provider, licensing, accessibility and native CAD checks pass.
