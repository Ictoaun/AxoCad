# Research and engineering roadmap
1. Baseline: immutable original, reproducible standalone build, CI. Gate: byte equality and syntax.
2. Browser regression: Playwright Chromium/Firefox, offline fixtures and network failure mocks; test grouped callouts, save/load, clipping, analysis and downloads. Gate: no console errors, finite geometry, visual comparisons.
3. Terrain: test steep slopes, saddles, cliffs and coastlines; compare surface and export meshes, foundations and roof datums; evaluate UK EA LiDAR and global DEM with vertical datum and resolution checks. Gate: no floating or buried surfaces beyond documented tolerance.
4. Data: evaluate Overture and regional open mapping; audit license, provenance, availability, CORS, quotas, caching and export rights before enabling. Deduplicate by geometry and source priority. Use Leicester, Highlands, Eryri, Venice, Sydney and antimeridian fixtures.
5. Imagery: investigate openly licensed high-resolution aerial imagery, semantic segmentation and confidence calibration. Sentinel/WorldCover remain coarse fallback; never infer narrow paths or private gardens from unsupported pixels. Compare against manually labelled holdout tiles; measure per-class IoU, precision, recall and unknown coverage. Keep estimates distinguishable.
6. Performance: profile browser memory, mesh generation, requests and exports; benchmark fixed sites, move expensive processing to workers only after regression tests.
7. Presentation: preserve eight layers, improve grouped callouts, typography and print layouts; validate PNG/SVG and CAD import in external applications.
8. Release: versioned standalone artifact, changelog, source attribution, regression report and rollback instructions.
