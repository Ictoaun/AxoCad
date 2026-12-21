# Research and engineering roadmap

## v1.4.0 manual review

Run the [acceptance checklist](docs/CAD_1_4_0.md) on the development build. Confirm AutoCAD dimensions and long polylines, source building selection, Nairn water inserts, minimum web thickness, kerf and real material fit. Resolve the five joined building contacts before claiming a printable joined model. Keep the original baseline and approved main unchanged during review.

## Candidates after acceptance

Evaluate building seating and repeated massing templates, measured kerf compensation, nesting, editable hatches and labelled contours. Gate new exchange formats on independent import and licensing tests. Preserve the specialist site-generation and export scope.

## Priorities across releases

1. Baseline: immutable original, reproducible standalone build, CI. Gate: byte equality and syntax.
2. Browser regression: initial Chromium suite, offline fixtures, mirror failure mocks, group callouts, save/load, clipping, analysis and downloads implemented. Expand to Firefox and interactive picker, native CAD validation, individual overrides, cancel races and approved visual snapshots. See docs/QUALITY_GATES.md.
3. Terrain: test steep slopes, saddles, cliffs and coastlines; compare surface and export meshes, foundations and roof datums; evaluate UK EA LiDAR and global DEM with vertical datum and resolution checks. Gate: no floating or buried surfaces beyond documented tolerance.
4. Data: evaluate Overture and regional open mapping; audit license, provenance, availability, CORS, quotas, caching and export rights before enabling. Deduplicate by geometry and source priority. Use Leicester, Highlands, Eryri, Venice, Sydney and antimeridian fixtures.
5. Imagery: investigate openly licensed high-resolution aerial imagery, semantic segmentation and confidence calibration. Sentinel/WorldCover remain coarse fallback; never infer narrow paths or private gardens from unsupported pixels. Compare against manually labelled holdout tiles; measure per-class IoU, precision, recall and unknown coverage. Keep estimates distinguishable.
6. Performance. The v1.3 branch adds paired Chromium timings, worker parsing, geometry reuse, spatial queries and an optional WebGL 2 terrain pass. Next, profile high-density building draws, large vector exports, real GPU memory and frame pacing on user hardware. See [performance notes](docs/PERFORMANCE.md).
7. Presentation: preserve eight layers, improve grouped callouts, typography and print layouts; validate PNG/SVG and CAD import in external applications.
8. Release: versioned, checksummed draft artifact workflow and acceptance checklist implemented. Stable publication blocked until live/provider, licensing, accessibility and native CAD checks pass.
