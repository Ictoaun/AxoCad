# AxoCad v1.5.3 · Geographical completeness and network geometry

Development branch for owner testing. The approved starting point was v1.5.2 on main at `f7f57ed51a17369668273a7342d135145b532762` ([successful main CI](https://github.com/Ictoaun/AxoCad/actions/runs/52307979006)). Review [PR 22](https://github.com/Ictoaun/AxoCad/pull/22) before any merge. The drawing still has exactly nine categories.

## Try it

1. Open the standalone file locally. The **synthetic** sample includes shared walls, a roundabout, crossing tracks, a siding and three bridge spans. Its coordinates provide a demonstration frame only. Never submit this sample as surveyed geography. Select Plan, then explode the plates and switch on the terrain in assembled view.
2. Open **Layers → Style → Rail symbols**. Weight, mark spacing and length are drawing pixels. Set length to zero for a bare centreline. Set colour on Rails. Reference tracks are opt-in, dashed and excluded from normal physical profiles.
3. For the Leicester comparison set **52.642282, −1.142321**, square, **500 m radius**. Load with Buildings selected. Enable **Fill building gaps · Great Britain** before loading for OS outlines. Allow for a substantial download. Outside GB use the existing mapped and vector sources. An offline saved project already contains the accepted geometry.
4. Use **Geographical quality · JSON** for acquisition counts, provider failures, retries, suspected partial coverage, overlaps, exclusions, unknowns and estimated dimensions. Compare like-for-like sources and dates. In CAD select **1:1 millimetres** or **1:1 metres**. Leave the plate scale and camera independent.

## Leicester evidence

The reported screenshot's fallback counts were reproduced from four OpenFreeMap tiles at z14, x 8139–8140 and y 5363–5364. The separate detailed OSM response contained 1,783 elements, with source time 2026-12-27T21:21:36Z. Both lacked outlines along parts of the same streets. OSM-derived vector tiles are correlated evidence. Changing zoom, massing, or ground colour could not supply those buildings.

The buffered tile clip could return an invalid self-touching shell or open courtyard at a tile edge. Intersecting the original polygon and holes together recovered seven additional pieces. The previous occupancy test could reject a neighbouring terrace on edge pixels. The replacement indexes candidate bounds and tests interior overlap, preserves shared walls, checks mapped obstacles and keeps detailed geometry first. It never subdivides an undivided terrace into invented homes. Another source was needed for blocks missing from both feeds.

| Same 1 km square | Building pieces | Footprint union m² | Intersection with OS m² |
|---|---:|---:|---:|
| v1.5.2 vector fallback | 555 | 183,412 | 155,765 |
| v1.5.3 vector fallback only | 562 | 184,231 | 156,523 |
| v1.5.3 vector fallback and OS | 675 | 218,413 | 190,705 |
| Detailed OSM only | 535 | 184,177 | 156,538 |
| Detailed OSM and OS | 648 | 218,359 | 190,720 |
| Detailed, vector and OS | 649 | 218,360 | 190,720 |

The OS worker selected 359 source records by bounds, producing 333 clipped candidates. In the vector replay it accepted 113, rejected 204 overlapping buildings and rejected 16 obstacle conflicts. Shapely found zero invalid footprints and zero positive area of overlap between accepted OS outlines and retained buildings. Some added shapes represent whole terraces. These are counts of clipped pieces, never house counts. The remaining OS area outside the combined vector drawing was 42,194 m². Differences include registration, generalisation, conflicting extents and omissions. OS contributed to the result so the agreement figures cannot measure independent accuracy.

Live downloads were captured separately from deterministic CI. OS building member SK had CRC 18a805ff. The worker read 51,597,301 compressed bytes from a 137,251,364 byte archive, plus range metadata. Local Chromium used the test environment's network proxy with its certificate exception for that retrieval. The shipped file uses normal browser security. Only a small, attributed frozen selection is committed. The evidence package contains local project replays and readback tables. Satellite land cover was excluded from this comparison to isolate footprint evidence.

## Network and deck checks

The original capsule around every segment projected past width changes and bridge ends. Subtracting the road union from the path category also erased the crossing on a 1:1 drawing. The new pass offsets whole source runs at metric widths, unions each class separately, rounds bends and free ends, and terminates decks and their corresponding ground approaches at mapped abutments. Projected rail symbols never enter these polygons. Ground and elevated groups remain separate in assembled 3D. Surface priority for an actual physical operation is a separate manufacturing concern.

| Analytical control, area in m² | v1.5.2 DXF | v1.5.3 DXF | Expected |
|---|---:|---:|---:|
| Two 48 m road runs, 12 m and 4 m wide | 800.488 | 768 | 768 |
| 96 m by 1 m crossing path | 92 | 96 | 96 |
| 20 m by 8 m rail deck | 209.693 | 160 | 160 |

A second defect was measurable even on a valid union. A fixed minimum ring area or tolerance for nearly touching edges rejected the entire connected polygon if a single hole failed. Replaying the same fallback project through v1.5.2 retained only 81 of 83 path components from its own union. A development iteration also dropped a 14,827 m² path component in the detailed case. The final master validates the exact integer grid produced by the profile engine before converting to drawing units. Invalid results stop the export with the affected category. A regression retains the small Leicester ring and independently rejects a bow tie.

| Input replay on final build | Road union and master m² | Path union and master m² | Retained components |
|---|---:|---:|---|
| Leicester fallback with OS | 108,521.842 | 25,653.204 | 10/10 road, 23/23 path |
| Leicester detailed, vector and OS | 110,140.723 | 24,848.609 | 10/10 road, 23/23 path |

Independent ezdxf and Shapely readback agreed with these areas at the displayed precision. Both Leicester files had zero open profiles, zero invalid rings and no audit fixes. The filled extents of a 10 × 20 m footprint were 10,000 × 20,000 mm in DXF and DWG, with an independent courtyard ring. DWG readback used acad-ts. A change in camera, visual height, symbol spacing and display road width left the plan byte-identical. No desktop AutoCAD or physical equipment test was performed.

Tagged spans retain water and lower routes. The deck level uses the highest intersecting terrain position with compatible elevation or minimum-height constraints where present. In the controlled 1 m per drawing unit test a 3 m minimum above ground 1 produced 4, with the crossing of higher grade at 4.02. The 0.02 m separation is schematic. Layer order never supplies measured clearance. A negative layer alone can be an open cutting. Explicit tunnels and underground routes remain excluded. The Venice and Nairn fixtures each lost one surface path when tunnel filtering was corrected. All six geographical fixtures retained their previous sampled coverage at two decimals, with zero non-simple exterior rings.

Rail marks follow projected arc length. A local spacing check suppresses collisions at switches. The renderer samples terrain at mesh crossings and draws bridge centreline segments at deck height. At distant live zoom it can omit ticks. SVG and raster presentations keep full-detail geometry. Marks are symbolic. Their count varies with view and spacing. Adjacent source ways may restart the mark phase at a boundary. Master widths come from mapped or flagged estimated corridor widths, never gauge alone.

## Limits and follow-up

- **High · data gaps.** Leicester confirms missing footprints and partial overlap with coarser outlines. Existing detailed footprints win, so some mixed blocks are intentionally left unresolved. Seek newer independent local footprints and date metadata before changing this rule. OS data is GB only. Read the [source review](DATA_SOURCES.md).
- **High · connectivity.** Crossing, approach and grade controls pass on fixtures. Incomplete bridge tags, separate ways without a shared endpoint, viaduct ramps, grade discontinuities or incompatible vertical datums can still give schematic transitions. Inspect steep sites in section. Do not infer a missing bridge from water overlap. More measured bridge and complex station comparisons belong in the next mapping audit.
- **Medium · reliability.** Partial tile failures, cancellation and unavailable byte ranges are reproducible. Available data is retained and failures recorded. Small or empty categories alone cannot prove incompleteness. Pixel cover and import timings are diagnostic. Absolute accuracy, source freshness and global completeness remain unknown.
- **Medium · browser and geometry.** Exact unions cost CPU at initial load. Reuse cached plans on camera moves. Large source reads need worker and browser memory. The GB conversion approximates British National Grid with a Helmert transform and a local linear frame. Its centre agreed with the same model in pyproj to about 0.0011 m. This only checks the implementation. The source, datum and approximation may have much larger real errors. Very small clipped fragments below 0.05 m² are counted and excluded. Monitor memory, geometric tolerances and cross-browser behaviour during v1.5.5.
- **High · production.** Passing digital checks cannot establish that every device will cut, print or align a model. Inspect the [v1.5.4 issue register](../ROADMAP.md) and review each layer with the intended process before manufacturing.

Contains OS data © Crown copyright and database right 2026. OS OpenMap Local under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. OpenFreeMap and OpenMapTiles. Keep credits with derived drawings.

## Measurements on 28 December 2026

Chromium 143 on the same local host. Median of three runs of the 1,024-building workload in tests/performance.mjs. Other jobs, CPU scheduling, caches and JIT compilation introduce variance. The timings describe observations on this host only.

| Operation | v1.5.2 | v1.5.3 |
|---|---:|---:|
| Parse, ms | 51.3 | 28.9 |
| Scene load, ms | 106.8 | 76.4 |
| Flat scene, ms | 41.2 | 39.1 |
| First terrain drape, ms | 517.8 | 173.8 |
| Orbit, ms | 120.7 | 88.9 |
| Reported JS heap, KiB | 2,345 | 2,229 |
| Controlled plan DXF, bytes | 3,946 | 3,795 |
| Controlled plan DWG, bytes | 4,410 | 4,343 |

The 4,096-building stress fixture completed with 14 batches, SVG output and zero cache rebuilds on repeat. Five-run median DXF generation in scripts/benchmark-cad.mjs was 4.3 vs 3.7 ms. Single DWG calls varied from 148 to 311 ms in this comparison. Individual small-site imports also varied, including a Highlands increase from 3.0 to 11.5 ms. Repeat under controlled load before drawing throughput conclusions. The sample symbol test at one fixed viewport checked 147 perpendicular marks, then 74 after doubling spacing. The offline Nairn printing smoke test at 1:8000 produced 46,836 preview triangles, seven warnings and zero reported errors. It is a regression test, not fabrication certification.

The application commit [f6fc248](https://github.com/Ictoaun/AxoCad/commit/f6fc248c1bd4399d70140886b01f9c57f51128f0) passed [GitHub CI](https://github.com/Ictoaun/AxoCad/actions/runs/52315344149). The tested standalone SHA-256 is `4f451ec676fe950f1f436a3186958f998c8432ee8f0ff39041e1d0ff8012b661`. The subsequent documentation commit preserves the same bytes.
