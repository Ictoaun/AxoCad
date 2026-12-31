# AxoCad v1.5.3.4 — Mapping, rendering and presentation refinement

- Draw a joined foreground wall after buildings, foundations, shadows and route graphics. Share the real clipped plate boundary across guides, labels and the terrain. Cache perimeter samples and avoid empty depth masks.
- Separate the paper colour from the interface. Added white, transparent and custom paper, optional fine edge lines, fixed paper positions, explicit label realignment and the historic parking fill for Hardscape. Keep saved custom colours and previous non-default theme backgrounds.
- Keep DEM contours across presentation changes and verify equal CAD output on project restoration.
- Expand supported paved surface tags and secondary parking types in direct and fallback queries. Reconcile overlapping ground footprints and contained parking polygons, report uncertain trims and keep unsupported zoning neutral. Paved pedestrian bridges keep their mapped grade.
- Added live-source replay and analytical tests. See [measurements and limits](docs/PRESENTATION_1_5_3_4.md). This is a development build pending manual approval.

## v1.5.3.3 — Geometry, surface and mapping refinement

Merged after v1.5.3.2.

- Closed foreground terrain rims after ground overlays. Used front-facing triangles, bounded depth sampling and a cached view mask for live folds. Kept analytical clipping for output.
- Constrained estimated still-water heights to supported lake and pond interiors. Kept original grid observations, exclusions and conflicts.
- Moved Paths above Roads, preserved complete master outlines and clipped observed green coverage against vector obstacles in a cancellable worker. Tree symbols no longer punch holes in estimated grass.
- Resolved mapped open structures from parts and preserved courtyard walls and irregular perimeters. Added guarded schematic wheel fallback, independent road classification checks, verified OS glasshouse footprints and quality information.
- Added failing-before regressions, UK extracts and [validation results](docs/PRESENTATION_1_5_3_4.md).

## v1.5.3.2 — Hardscape and terrain reliability

PR #24 combined the two paved-area categories into Hardscape, migrated style settings, improved transport network recovery, split surfaces on DEM faces and introduced ridge occlusion and graded abutments. The sidewall regression above covers a separate failure case.

# AxoCad v1.5.3.1 — Mapping accuracy and geometry stability

- Closed missing outer turns at mapped junctions, joined unambiguous vector tile splits, matched deck widths to styled approaches and removed the artificial bridge lift on unconstrained flat drawings. Preserved water beneath decks and added shared-end abutment faces for raised surfaces.
- Anchored rail marks by map distance. Removed camera-dependent line thinning, screen occupancy filtering and width rounding from road drawing.
- Enabled worldwide tile checks and regional OS recovery automatically. Added conservative secondary footprint reconciliation, a smaller retry query, indexed polygon clipping for supplementary surfaces and explicit parking, garden and woodland tags. Removed the GB switch.
- Retained the nine categories after reviewing Hardscape. The separate parking and plaza classifications preserve individual styles, callouts, analysis, exports and saved manufacturing operations.
- Added a focused Leicester crossing fixture, automatic international recovery checks, geometry and camera controls, plus [evidence and known limitations](docs/MAPPING_1_5_3_1.md). Development review only.

# AxoCad v1.5.3 — Geographical completeness and network geometry

- Added optional OS OpenMap Local building recovery in Great Britain, exact interior checks for shared walls, tile-edge polygon reconstruction and acquisition diagnostics.
- Improved tagged building and network dimensions, ground and bridge separation, connected road outlines and visible path crossings. Retained open paths below overpasses. Check master profiles on their integer grid to preserve tiny valid openings within large networks.
- Added adjustable projected rail centrelines with transverse marks and a synthetic, offline nine-layer sample. Preserved metric track geometry, legacy projects, nine callouts and the immutable baseline.
- Added physical area, elevation, project, style, outage and retry regressions. See [measurements and limitations](docs/GEOGRAPHY_1_5_3.md). Fabrication changes remain in the [next stage](ROADMAP.md).

# AxoCad v1.5.2 — Fabrication accuracy, railway mapping and reliability

- Added a ninth Rails layer across import, themes, terrain, callouts, quality reports, CAD, model export, laser, print and project recovery. Retained independent highway use on converted trails and tram streets. Separated tagged decks from the ground beneath them.
- Replaced signed surface offsets and overlapping trace switches with explicit operations. Added local through-cuts, optional floor marks, stock-aware inlays and raised parts. Check final strokes for ownership after rounding. Added per-profile counts and an independent DXF surface audit.
- Restored the laser context in hybrid previews, preserved the selected print bed on rebuild and prevented method changes from overwriting integrated buildings. Added depth-tested mesh previews, orbit, pan, zoom, fit, reset, batch materials and inspection of rail components.
- Refined measured widths, roof rises, smaller tagged structures, mapped trails, water and wetland classifications. Missing grade or survey evidence stays unknown. Added regressions for the Highlands, rail junctions, legacy drawings and mixed stock.
- See [verification and remaining limits](docs/FABRICATION_1_5_2.md). Merged in PR 21.

# AxoCad v1.5.1 — 3D printing and hybrid fabrication (review)

- Added a separate manufacturing workflow for scaled solid terrain, integrated or loose buildings, bridge decks, recessed water, inserts, keyed tiles and material-specific beds. Preserved laser defaults.
- Added cancellable offline geometry processing, checked millimetre 3MF assemblies and bed files, local STL/OBJ pairs, a manifest and coordinated hybrid laser packages.
- Fixed collapsing vertices around circular DEM recesses and coincident edges after STL welding. Added [readback and regression procedures](docs/PRINTING_1_5_1.md) with limitations.

# AxoCad v1.5.0 — Geographical Intelligence (review)

- Reconciled building parts, relation members, thin channels and dimension tags. Added source references, local terrain gap handling and a geographical quality download.
- Added a reproducible [six-site comparison](docs/GEOGRAPHY_1_5_0.md) and reviewed ten sources. No new paid or live data dependency.

# AxoCad v1.4.2 — Interface and fabrication refinement

- Added a four-step studio with automatic background previews, cancellable jobs and filtered, sortable inspection of individual layers, components, tiles and nested sheets.
- New presets default to landscape 1000 × 700 mm. Kept project-specific dimensions, grain settings and custom stock.
- Added pending edit protection, batch plate changes, per-sheet stock reassignment, per-part colour previews and tile-aware assembled and section previews.
- Prevented inactive fabrication fields affecting calculations. Fixed the worker package ignoring a late DWG choice. Added mobile sizing, project and ZIP checks.

# AxoCad v1.4.1 — Architectural fabrication suite (development)

- Consolidated physical model settings, previews and manufacturing packages. Retained separate true-scale CAD, 3D and presentation outputs.
- Added flat relief, independent transport steps, reversible bank settings, water inserts, editable bridge profiles, building stacks, numbered mixed-stock plates and reversible lamination splits.
- Replaced the 120-section stop with estimated resource checks, progress, a bounded contour cache and cancellable background calculations and ZIP encoding.
- Added tile controls, perimeter frames, joint clearance, optional kerf offsets, per-stock rotation, checked sheet placement and a baseline packing comparison.
- Repaired overlapping geographical surfaces in digital models by partitioning the map before terrain triangulation. Preserved the terrain cap for solid-base STL output.
- Added browser coverage for hidden controls, stock edits, physical geometry and downloads, plus reproducible example generation and independent CAD and mesh inspection. See [v1.4.1 measurements and limitations](docs/FABRICATION_1_4_1.md).

# AxoCad v1.4.0 — Professional CAD, true-scale exports and layered models (development)

- Introduced a shared metric site frame, exact millimetre scale, full-detail road and path outlines, DWG extent headers, editable DXF mesh entities and CAD geometry reports.
- Removed display scaling and elevation offsets from physical geometry. Clipped the terrain, subdivided unequal building edges, removed repeated mapped triangles and corrected stale polygon-merge offsets.
- Added selectable source-building OBJ output and welded joined shells. Added a compatibility option for long DWG drawings after independent readback exposed a missing road.
- Added physical terrain sections, exposed engraving, optional foundation, recessed water and insert templates, building and bridge templates, placement marks, guarded pilot holes, previews, schedules, layout drawings and printable assembly diagrams.
- Added analytical and geographic regression cases and optional independent readback scripts. See [measurements, compatibility limits and manual acceptance](docs/CAD_1_4_0.md). This is a development branch awaiting owner approval.

# AxoCad v1.3.3 — Mapping accuracy & geometry refinement (development)

- Confirmed the Nairn bank protrusions originate in competing vector/satellite water masks rather than the Canvas/GPU renderer. The detailed source geometry is preserved. Exact supplementary vector faces no longer pass through a raster mask; overlapping copies of mapped banks are withheld.
- Only independent satellite wet observations are accepted. Connected components adjacent to mapped water, isolated cells, and sub-resolution cut-out remnants are suppressed. Keep real independent mapped and classified bodies, islands and bridge crossings; unknown geography remains neutral.
- Consolidate existing title, subtitle and scale controls into Corner information. Choose the information and attribution corners independently; source credits cannot be hidden. Remove the optional AxoCad watermark.
- Add multi-radius Nairn comparisons, native classification conflict tests, polygon validity checks, zoom/orientation sweeps and export/UI tests. Preserve eight layers, original baseline, full-detail outputs and performance engine; no additional runtime services or dependencies.
- Build the named standalone `dist/AxoCad_v1.3.3.html`. See [source comparison, verification and limitations](docs/MAPPING_1_3_3.md).

# AxoCad v1.3.2 — Water, clipping and output quality (development)

## Mapping

- Keep the existing eight layers and original source geometry. A mapped river ending at the exact apex of an acute coastal inlet can look severed even when its whole upstream centreline is covered. A local width estimate now follows the opening between the two adjacent banks. It requires an aligned downstream endpoint and is limited by the incoming width, the shorter bank segment, the site boundary, mapped land, at-grade transport and island holes. The new area is identified as an estimate in project and geographic data and excluded as a flood source.
- Clip complex polygon boundaries and holes together. Preserve disconnected arms and turn edge-crossing holes into notches, including buffered waterways, mapped buildings and vector tile water. Keep a tagged water multipolygon outer from covering the relation’s island a second time. Background parsing uses the same geometry code.
- In the drafting options, **Tree dots** hides point crowns without hiding woods, hedges or tree rows. **Satellite water** hides the coarse classified water overlay without changing the search or deleting saved data. Source attribution stays with the drawing. Reload the site from its sources to recompute geometry saved by older builds.

## Camera and drawing

- Zoom from 5% to 2,400%. Wheel and pinch zoom follow the pointer or gesture centre. Two-finger movement pans and rotates. The slider and buttons use the same limits. Adjusting pitch from the fixed military projection switches to orthographic.
- Fit presets for four isometrics, a low view, dimetric, north-up plan and perspective. Plan reaches true 90°. Keep group and individual leader positions, layer styles, analysis and project import.
- **Watermark** adds the AxoCad signature only when enabled. The editable title block and presentation frame remain separate. Transport exports retain short paths, subpixel widths and all source vertices. Cap strokes are clipped at the site boundary.
- **Export → Presentation sheet** offers A0 to A5, portrait or landscape, PNG, JPEG and PDF. Fit the current angle, plan, exploded or paired views. Physical page dimensions, image print density and effective pixel count are set explicitly. Header PNG and SVG still use the current framing.
- The build reads the package version for the app name, export signature and file suffix. It also creates a versioned standalone copy alongside the canonical tracked HTML.

## Models and fabrication

- Export editable polylines with holes and area roads to 2D DXF or binary DWG. Export 3D surface faces to either CAD format. A compressed, offline worker handles DWG encoding.
- Buildings include undersides, openings through courtyards, and shared vertex indices across roof, wall and base materials in COLLADA. The flat building exporter computes the exposed surfaces at each height band. Matching party walls are removed, and corner-only contacts no longer weld separate shells together.
- **Export → Laser-cut model** uses model millimetres, a chosen scale and two drawing layers. Red **Cut** carries the perimeter and optional interior building sockets. Blue **Engrave** carries selected visible features and optional contours. Edge buildings move to engraving. The tool removes repeated identical segments. Check material, paths, kerf and dimensions before machining.

See [verification and limitations](docs/OUTPUT_1_3_2.md).

# AxoCad 1.3.1 — Water Geometry & Mapping Reliability (development)

- Reproduced a source-fusion shoreline seam at Nairn (57.5867, −3.8689, 680 m) using the original Overpass, OpenFreeMap and Sentinel-derived inputs. Water supplements can overlap mapped water by two mask samples, only where the source supports water. This eliminates most of the observed dry strip without expanding across unknown cells or mapped land.
- Preserve a one-lattice-cell join between buffered waterway centrelines and mapped banks, including correct handling of off-site buffer samples; protect explicit island holes.
- Preserve mapped road and path bridge metadata so source-supported water can continue beneath crossings. Continue masking ordinary roads, buildings and conflicting mapped surfaces.
- Reconstruct disconnected generalized water polygons and boundary-cut island notches at vector tile ownership edges from their actual source footprints; do not join disconnected arms with an invented chord.
- Preserve eight layers, project compatibility, v1.3 worker and rendering engine, full-resolution export grid, styling, callouts, analysis, and immutable baseline. No new services or dependencies.
- Add frozen Nairn data and regression tests for the real estuary, worker parity, circular clipping, bridges, islands, nominal tile clipping, GPU/Canvas and CAD geometry; compare performance to the pinned v1.3.0 main commit. See [water reliability report](docs/WATER_RELIABILITY.md).

# AxoCad 1.3.0 — Performance & Rendering Engine (development)

## Using this build

- Open the standalone HTML. Canvas remains the default. In **Analysis → 3D Topography**, tick **GPU terrain** to try WebGL 2. The adjacent label shows which renderer is actually drawing the terrain. The setting lasts for this session and stays out of project files.
- Buildings, Roads, Paths, Car parks, Plaza, Green Space, Beach and Water are unchanged. Existing saved projects, layer settings, architectural palettes, group and individual callouts, analysis and export controls remain available.
- Large detailed map requests prepare geometry in the background, with feature counts as the batches arrive. Cancelling during preparation leaves the previous drawing in place. Live site data still requires internet access.

## Rendering and geometry

- Avoid ground polygon intersections while a texture alone can draw the site. Generate exact triangle buckets when needed for a close-up or a download. Skip redundant clips for triangles wholly within a terrain face.
- Reuse the physical building elevation range across display and analysis. Keep visual exaggeration independent of physical measurements. Store projected building inputs and instant shadow cuts in packed double-precision buffers.
- Build a shared indexed terrain grid. Coarsen the live grid only within a small screen error budget. Keep the source diagonal and full grid for analysis, wireframes, close-up draped vectors and exports.
- Reuse a bounded Canvas terrain image when the camera and surface are unchanged. Optional WebGL 2 draws the live textured mesh in one indexed call. Retain Canvas for buildings, shadows, labels, wireframes, perspective and fallback. Handle context loss and unavailable WebGL automatically.
- Use an index of bounding boxes for sunlight occlusion, sky exposure, wind shelter and building part matching. Preserve the existing polygon and height tests.
- Overlap detailed OSM processing with backup data retrieval. Assemble worker results in ordered batches and validate before replacing the drawing. Fit the new drawing before its first render.
- Remove internal triangle lines from ordinary draped PNGs using a separate high-resolution plan drawn from intact source rings. Add water-fill pixel checks at 1×, 2× and 4×.
- Preserve short and closely spaced transport geometry in SVG and PNG, including 1× PNG. Apply distance filtering only to the live view. Preserve the full CAD topography grid.

## Verification and limits

See [benchmarks and limitations](docs/PERFORMANCE.md) for measured results, test cases and reproduction steps. This build introduces no new providers, keys, servers or paid dependencies. Data quality still depends on the available source maps and elevation data. The original Contour reference in `baseline/` is unchanged. This is an unmerged test build.

# AxoCad 1.2.0 — Precision Mapping & Terrain (development)

- Fetch Real DEM tries England's EA 1 m DTM WCS or USGS 3DEP where the bounding box suggests coverage. Falls back to Terrarium then Open-Meteo on unavailable, partial, unsupported or misaligned grids. Regional service compatibility still needs live checks.
- Adaptive 25–65 node meshes per side, manual 17–65 choices, bilinear Terrarium sampling and a nine-tile ceiling. Spacing describes the mesh. It cannot establish the accuracy of the underlying elevation.
- Six decimal places for site selection, aligned satellite export bounds, additional wetland and vegetation tags, and transport priority over ambiguous sand and water tags.
- Clean repeated vertices and zero-area spikes before validating rings. Skip malformed OSM ways. Show per-layer detailed, generalized, satellite and estimated width counts under Show details.
- Reuse coverage masks for all-detailed scenes, skip redundant vector building scans, expire cached OSM data from original fetch, and retain up to four validated regional grids for five minutes in memory.
- Added offline terrain, georeferencing, cleanup, surface, attribution, stale-request and 65-grid browser tests. The eight layers, standalone distribution and immutable reference remain in place.

# v1.1 development — geographical intelligence / satellite fusion

- Fuse existing ESA WorldCover 2021 and Impact Observatory 2024 land-cover classifications into the eight existing layers automatically. Preserve mapped footprints and island cutouts; classify vegetation and water only when supported by the supplied datasets.
- Distinguish agreement, single-source evidence, contradictory cells and unknown/ambiguous cells. Both datasets use Sentinel-2 imagery; agreement is not a calibrated confidence or accuracy percentage. Do not infer private gardens, road widths, buildings, parking, plaza or beach from generic built-up/bare/snow pixels.
- Trace one mask per semantic class instead of separate masks per source: fewer seams and slivers; preserve a raster antialias exclusion margin at existing mapped edges. Credit contributing datasets and carry class-level evidence and effective sampling resolution in GeoJSON and project data.
- Recover separate missing building footprints from OpenFreeMap when detailed OSM already contains buildings. Reject occupied or adjacent duplicates, overlaps with mapped roads/paths/water and undersampled or tiny candidates. No satellite-derived fabricated buildings.
- Added deterministic unit regression for palette decoding, conflicting classifications, provider outage and bounded grid fusion, plus browser cases for partial building recovery, merged satellite areas, masked footprints and north-up alignment.
- Local unit checks: 9 passed, 1 intentionally skipped (historical byte-equality check). Browser regression requires GitHub Actions; local Chromium installation is incomplete. No stable release or claim of verified live worldwide accuracy.

# v1.1 development — stage 1

- Preserve detailed OSM provider names on cached requests.
- Recognise additional low vegetation, moss and tree-cover tags.
- Report approximate feature counts and source names after loading; coverage is not accuracy.
- Add classification regression tests. Stable release remains gated; building recovery, Overture and geometry improvements remain pending.

# AxoCad v1.0.0 (development)

## Development preparation (20 December 2026)
- Pinned Playwright and lockfile; real Chromium regression suite for standalone offline app, all eight layers, callout group drag and saved project, six overlays, finite meshes and eight export formats.
- Added five attributed real OSM partial fixtures, synthetic metric and antimeridian cases, coast-direction, raster conflict and dense-site benchmarks.
- Added same-browser immutable baseline visual comparison, screenshots, machine-readable benchmark evidence and CI artifact upload with reproducible build gate.
- Added manual draft release workflow for stable, development and experimental channels; checksum, candidate report and release acceptance checklist.
- Added source/licensing register and documented known release blockers. No paid service or application runtime changes; original baseline and existing app distribution preserved byte-for-byte relative to the development head.

- Standardised application branding and package version.
- Expanded rural path retrieval to include standalone footway and cycleway tags, matching the existing classifier.
- Preserved the original Atlas Contour baseline and all eight layers.

# AxoCAD Atlas Contour — changelog
20 December 2026 · Successor to Atlas Fusion

## Terrain and geometry
- Terrain sampling now follows the exact triangular mesh planes, including severe slope changes and saddle cells. Surface polygons are clipped onto those same mesh triangles, preserving holes and tile boundaries.
- Roads and paths retain their physical widths and are draped onto the terrain, with a segmented fallback for failed unions.
- Ground textures are cached for standard Canvas rendering; detailed vector geometry is used at high zoom, for larger sites and for detailed exports. This reduces repeated geometry work and visible seams.
- Buildings retain level roofs and use terrain-conforming foundation faces. The footprint datum considers interior terrain as well as perimeter elevations, reducing floating or buried buildings.
- Exploded plates sit above the highest terrain; the existing eight layers remain flat and separated for legibility. Assembled mode avoids opaque plate fills obscuring draped geometry.
- Building heights, analysis sampling, camera fit, shadows and CAD foundations were updated for the revised terrain representation.

## Map completeness
- Retains OSM, backup vector feeds, Sentinel-2 10 m Land Cover 2024 and ESA WorldCover 2021 v200.
- Recovers distinct missing roads and paths from backup vectors, even when the relevant layer already contains features. Parallel duplicates and routes conflicting with mapped features are rejected.
- Both satellite classifications must agree before exposed natural terrain is inferred; it is rendered in a distinct neutral natural-ground tone within Green Space, not as fabricated grass.
- Conservative neighbourhood recovery fills isolated green gaps only when supported by surrounding independent classification evidence.
- Mapped geometry takes precedence. Conflicting or unavailable evidence remains neutral rather than inventing water, gardens or paving. Estimated water is excluded from flood sources.
- All eight existing layers remain: Buildings, Roads, Paths, Car parks, Plaza, Green Space, Beach, Water. No additional rural feature toggles or layers were introduced.

## Callouts and UI
- Default Follow Corners / Move Together mode: drag any label to move the entire group, with consistent spacing and persistent offsets.
- Shift-drag moves one label when group movement is active (or the group in individual mode).
- Double-click to reset the group; Shift-double-click resets an individual label. Realign restores automatic placement without discarding line or label styling.
- Anchors follow the corresponding layer corner; spacing tracks projected explosion distance when space permits. A smaller automatic gutter reduces excessive distance from the tile.
- Existing custom placement, line styles, layer visibility, palettes, analysis and export controls remain available. Callout arrangement and appearance settings are grouped to reduce clutter.

## Verification
- JavaScript syntax and eight-layer regression suite passed.
- Geometry checks: clipped square/circular bounds, disconnected water, islands, invalid polygons, date-line handling, neighbourhood recovery and route deduplication.
- Terrain checks: deliberate extreme slopes, 1,976 clipped pieces in synthetic test, foundation datum, finite CAD geometry, terrain interpolation and assembled/exploded rendering.
- Callout checks: projected pitch agreement at four explosion distances; movement of all eight labels as a group, individual movement, reset and project offset persistence.
- Analysis checks: elevation, slope, aspect, solar, wind, flood, flat-ground solar/wind and narrow-building shadow ray.
- Export checks: SVG/PNG and CAD generation (DXF, COLLADA, glTF, STL), GeoJSON round-trip, and transactional rejection of a corrupted project.
- Earlier geographic responses replayed for Leicester, the Scottish Highlands and Sydney.
- Fresh real-world Eryri mountain test near 53.068 N, 4.076 W: 480 m square, 52 OSM elements, two satellite classification responses and two elevation tiles. Elevation range was approximately 755–1,045 m. At 2× terrain exaggeration the assembled and exploded renders passed; estimated occupancy increased from about 89% mapped to approximately 100% (rounded, including 11% supplementary/estimated). The result included 33 paths, 39 green-area polygons and one building.
- Native Canvas rendering and simulated DOM interactions were tested. Full Chromium testing could not run because its executable was absent from the environment. Export generation was tested, but files were not imported into native CAD software.

## Limits and design choices
- Satellite classification is 10 m resolution; this is not a new high-resolution aerial-image segmentation or garden-footprint detection service. Small lawns, thin trails, narrow banks and ambiguous urban materials may remain unresolved.
- Coverage statistics are approximate, not an accuracy guarantee. Unclassified areas retain neutral ground rather than receiving unsupported categories.
- Exaggerated terrain and building foundations are schematic architectural visualisations; extreme hills can still challenge painter-order occlusion. They are not surveyed or engineered geometry.
- The single HTML file still needs internet access for external mapping services and its existing dependencies. Provider outages and query limits can affect availability.
- Atlas Fusion has been retained unchanged as a fallback.
