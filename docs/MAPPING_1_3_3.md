# AxoCad v1.3.3 — Mapping accuracy and geometry refinement

## Confirmed cause, not just the screenshot
The Nairn 680 m fixture uses the original OSM response, four OpenFreeMap vector tiles, and two 136×136 categorical satellite grids. The v1.3.2 water pipeline rasterised even precise backup vector faces, subtracted mapped occupancy, reconstructed boundaries from the mask and expanded the resulting fragments by two mask samples into mapped water. Satellite wet classes were similarly treated as independent evidence after subtracting each existing face. This made slight differences in the source shoreline appear as stepped patches on land. It was not a camera or GPU defect.

Run the source comparison against a prior standalone and this candidate:
```sh
node scripts/compare-water.mjs /path/to/prior/AxoCAD.html
node scripts/compare-water.mjs "$PWD/dist/AxoCAD.html"
```
The script reports polygon areas, overlaps and bounding boxes in square metres. Summed individual polygon areas are not a union; it rounds individual measures.

| 680 m square | v1.3.2 | v1.3.3 |
|---|---:|---:|
| Primary mapped/derived channel polygons | 6 | 6 unchanged |
| Generalised backup water polygons created | 19 | 0 |
| Area of those polygons (approx. m²) | 629 | 0 |
| Satellite water polygons created | 16 | 0 |
| Area of those polygons (approx. m²) | 5,212 | 0 |
| Satellite polygon area outside primary water (approx. m²) | 3,499 | 0 |

The original backup vector faces overlapped the primary mapped water by approximately 99.96% of their summed area. Reconstructing their edges on a raster was unnecessary. A single competing classified strip measured approximately 3,728 m², of which about 2,998 m² was outside primary water. No survey is implied: these are comparisons to the best available mapped geometry, not absolute accuracy estimates.

## Policy
- Compare each secondary vector water face against the union of nearby primary water. Faces with at least 50% overlap are treated as alternative descriptions of the same body. Do not repaint their shorelines.
- For remaining source-supported vector faces, use exact polygon difference, not contour reconstruction, against existing water, island holes, mapped surfaces and at-grade transport. Keep source vertices, valid holes and genuinely separate faces. Bridged segments are not land blockers. In ambiguous boolean failures, skip the candidate rather than invent geometry.
- Identify eight-connected wet observations at the native classification resolution, before masking out other layers. Withhold observations touching or one native cell adjacent to mapped/vector water and isolated single cells. Only independent components can supplement missing water. Remove remainders smaller than half a native cell or narrower than a quarter cell by mean width. Cropping around mapped land uses the conservative occupied mask, and resulting contours are clipped to the site. This is a confidence policy, not increased resolution or physical smoothing.
- Existing exact OSM bank boundaries, islands, coastlines, channel widths and primary geometry are not edited by the fusion rules. Unknown land remains neutral. Re-fetch older saved geography to rebuild it with the new policy; project import preserves saved geometry deliberately.
- The quality note reports classified water cells withheld. No new providers, dependencies, paid services or changes to the immutable baseline.

## Corner information
Drafting Options → Corner information contains title/subtitle, title and subtitle visibility, scale bar, automatic or chosen information corner, and bottom-left/bottom-right source credits. Credits are never hidden by those controls; Canvas and SVG use the same layout. The obsolete optional brand watermark no longer exists. Older project settings are safely ignored for the removed feature. Sheet layouts retain attribution once. Data licensing remains separate from display preferences; for exports and redistribution see DATA_SOURCES.md.

## Verification
The browser suite tests the frozen Nairn data at 340/500/680 m square and circle extents, with smaller classification grids sampled from the original fixture. It sampled 14,503 centreline points in all six clips (no gap); the original 680 m river mouth cross-section checks pass. No secondary water faces remain in these six cases; primary geometry is preserved, all faces validate, worker/parser results are equal. At each square radius it tests three orientations and two zooms; at 680 m draped it also tests 15 camera combinations. Synthetic cases test disconnected tile arms, boundary-cut islands, exact river tips, independently classified water, overlapping vector and satellite conflicts, transport bridges and dry at-grade roads. Independent water still appears.
The broader offline suite tests actual partial OSM extracts in Leicester, Highlands, Venice, Manhattan and Sydney and generated lakes, water polygons, coastlines, antimeridian and terrain fixtures. All polygon rings and holes in those geographic extracts are checked for simplicity and finite clipped coordinates. Existing visual comparison, analysis, callouts, worker and large site stress tests remain. Existing export checks include PNG/SVG, GeoJSON, DXF, DWG readback, OBJ, STL, DAE, glTF, PDF, JPEG, sheet layouts and Cut/Engrave drawings. See test-results from CI for measured performance and exact counts.

### Paired local performance (Chromium 143, synthetic 1,024-building district)
Median of three interleaved runs per build; timing in milliseconds, heap in KiB after GC. These measurements reflect this test machine, not guaranteed UI frame rates on other hardware.

| Metric | v1.3.2 | v1.3.3 |
|---|---:|---:|
| Scene load | 55.7 | 58.2 |
| Flat render | 28.9 | 30.4 |
| First drape | 252.8 | 248.3 |
| Orbit | 79.6 | 78.0 |
| Repeat render | 34.4 | 38.1 |
| JS heap | 2,271 | 2,267 |

All existing test budgets passed; flat and repeat rendering were slightly slower in this sample, within normal timing variation. 4,096-building stress: 14 batches, 259 ms load, 229 ms orbit, no building mesh rebuild on orbit, valid SVG. Nairn draped Canvas/GPU mean absolute pixel difference 0.037 on a 0–255 channel scale, 0.022% pixels differed by more than 25; full export meshes identical. 27 unit passes, one historical baseline-reconstruction-only test skipped as intended, 28 browser checks passed. No unexpected browser errors. The immutable baseline checksum test passed.

## Limitations / acceptance
This is a conservative development candidate, not a global accuracy guarantee. A truly unmapped extension of a mapped water body may be withheld, especially where raster products touch it. Small ponds absent from vector data may be below the classification resolution. The 50% vector match heuristic can still misidentify a radically different snapshot; alternative sources are not independent surveys. Overpass completeness and service availability vary, and global raster classes can be inaccurate. No new global live extracts, independent bank surveys, or external CAD application round trips were performed; existing fixture coverage is partial. WebGL 2 is an optional terrain pass, not an entirely GPU-rendered map. Attribution compliance requires the existing source-licence and service review before publication. No merge or stable release until owner review.
