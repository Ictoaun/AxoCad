# v1.5.0 Geographical Intelligence

## Reproduce

Run `node scripts/geo-benchmark.mjs path-to-standalone.html results.json` on both versions with the same six offline extracts. Each measurement takes the median of five imports. Coverage counts occupied pixels in a 384 × 384 map of OSM features, including estimated widths. No live fusion is included. Five fixtures are partial selections. Nairn uses a full 680 m Overpass extract. See [fixture provenance](../tests/fixtures/README.md).

| Site | v1.4.2 coverage % | v1.5.0 coverage % | Old / new median ms | New direct references / features | Invalid exterior rings |
|---|---:|---:|---:|---:|---:|
| Leicester | 49.65 | 50.39 | 31.2 / 24.9 | 53 / 56 | 0 |
| Highlands | 4.57 | 4.57 | 5 / 8.2 | 3 / 4 | 0 |
| Venice | 16.84 | 16.84 | 34 / 26 | 39 / 44 | 0 |
| Manhattan | 27.57 | 27.57 | 5.5 / 15.7 | 62 / 62 | 0 |
| Sydney | 53.78 | 65.5 | 3.9 / 24.4 | 20 / 20 | 0 |
| Nairn | 64.65 | 64.63 | 136.6 / 172.4 | 1926 / 1932 | 0 |

Timings vary with host load. These measurements do not establish a speedup. Coverage is a completeness indicator. There is no independent positional or vertical ground truth. Increased coverage can also reflect an estimated parent height. Nairn retains thin stream widths below the distance grid resolution. The 3,000-segment vector buffer budget limits extreme cases, which retain a flagged grid fallback.

## Corrections and limits

The old centroid rule dropped the entire building outline when one low part fell inside it. A 200 m² test lost 160 m². Subtracting only contained ground parts restores 200 m² to within 0.00001 m². The residual parent retains its original height provenance. Overhead roof-only parts missing bearing levels are withheld and counted as unresolved. Partial or intersecting parents, irregular roofs and overlapping vertical volumes still require review. Compass tags and roof pitch inform supported shapes. Decimal metres, feet and inches and carriageway width tags now preserve 3.2004 m and 7.2 m in cases that returned defaults of 8 and 4.8 m.

The same importer feeds the worker, scene and manufacturing geometry. Tagged multipolygon members no longer paint over same-class courtyards. Added rural path, hedgerow, crop, garden, channel, beach and hardstanding classifications to the query and parser. A 0.6 m stream at 2 km radius retains its analytical width. A mapped bridge remains a separate source for physical decks. The existing water suite checks bank continuity and island preservation separately.

Terrain sampling now requests neighbouring edge pixels for interpolation, uses 65 nodes for regional sites above 75 m radius, and fills isolated missing nodes only from bracketing values. Larger unsupported gaps reject the grid. The site centre remains the local origin and physical foundations use sampled terrain extrema. Denser grids cannot improve the source's inherent vertical accuracy.

Under CAD checks, Geographical quality downloads a report on all loaded features. A single estimated attribute marks the feature estimated. The absence of acquisition records in old projects means unknown. Satellite conflict cells are not feature counts. Review [the source register](DATA_SOURCES.md) before distributing any project.
