# AxoCad v1.4.1 · Architectural fabrication suite

Development build for manual review. Keep the v1.4.0 main branch until approval. Use the eight existing map layers and the same metric site frame as the 1:1 CAD drawings. Blank ground carries the model. No additional map layer or site editor is required.

## First model

1. Load a site or a saved project. Check the site extent and the visible map layers. Hidden map layers are excluded from the calculation. The visibility switches inside the fabrication preview affect the preview only.
2. Open **Fabrication suite** in the export controls. For a flat city with real steps between surfaces, choose **Urban relief**. Try **Riverfront** for a 1 mm road and path step, 4 mm surface drop, an extra 3 mm bed, a clear insert and separate bridges. These are editable model dimensions.
3. For a landscape, first load elevations under **Analysis → 3D Topography**. Choose Terrain, Exhibition or an explicit slicing method. Set either the scale denominator or the finished site span in millimetres. Changing tile size keeps this scale.
4. Set stock, foundation, optional offsets and water treatment. Select **Calculate & check**. The same button cancels a running job. A changed site or configuration needs a fresh calculation.
5. Inspect the reported span, total height, vertical factors, actual steps, stock requirements and warnings. Move the section across the water and inspect the lower layers with the insert hidden. Use a numbered item and **Plate settings** to edit it. **Adjust parts** on a cutting sheet tests a manual translation.
6. Review all warnings. Choose a numbered part, tile or sheet for an individual vector export or download the manufacturing ZIP. The report remains available for rejected jobs. Save both the project and any reusable fabrication settings.

Use **one** representation for manufacture. The packed layouts, unsplit profiles, tile files and operation references repeat the same work in different arrangements. DXF and SVG are alternatives. Import at 100% in millimetres. The overview is an assembly reference. Keep Cut, Engrave, Score, Registration and Assembly separate. Disable reference marks in production. Use the placement schedule to undo stock rotations.

## Geometry and stock

- Flat mode builds plies to accommodate recesses independently of the elevation model. Signed surface offsets apply relative to local ground. The unshifted surface is zero. Water takes priority over ground transport. Tagged decks are generated as separate templates when enabled. The foundation stays intact unless explicitly cut.
- Automatic stock slicing advances by ply thickness in mm × scale denominator ÷ (1,000 × vertical factor) metres. At 1:500 a 3 mm ply advances 1.5 m at true scale. Count mode divides the available elevation range by the requested count. Interval and explicit increasing elevations use metres. Custom stock uses bottom-to-top millimetres. The physical stack quantises heights. Review achieved depths, especially near low ground. More cuts do not increase DEM resolution.
- Banks can be vertical or step above, below or on both sides of the mapped water surface. Bank presets initialise editable offsets. Canal and retaining wall start with vertical profiles. Offset contours may disappear in narrow channels. Underwater profiles and physical kerbs are design choices. No measured bathymetry is inferred. On stepped terrain an insert occupies the lowest removed ply and its top is one insert thickness above that floor. An opaque insert conceals the bed.
- Plate IDs identify roles and level order within a configuration. Changing source geometry or level counts can change their meaning. Review overrides after structural changes. Bulk assignments preserve overrides. Equal plies divide one parent thickness and can be recombined by setting the count to one. Arbitrary unrelated plates cannot be joined. A custom stack controls its own ply thicknesses. Save reusable stock in the configuration and, where supported, browser storage.
- Building parts retain holes. Stacked massing rounds scaled height to the nearest ply with a one-ply minimum. Block mode specifies blank heights. The placement schedule flags variation sampled at footprint vertices. Bridge decks follow tagged geometry. Beam, arch, truss, parapet and pier profiles are representative elevation templates. Check their local axes and trim to bearing height. Small decks can fall back to plain profiles.
- A regular grid, stock-based grid or explicit pitch subdivides the site. Adjustable shifts, stagger, straight, tab and dovetail seams operate on plate outlines. The optional shift search scores cuts through building and deck bounds. It cannot protect every island. Individual tile frames add space between neighbouring modules. External frames add to the outer dimensions. Keep a jig when using deliberate joint gaps.
- Kerf is the measured full cut width. The tool centreline is offset by half the width around external and internal rings. Zero disables compensation. Avoid compensating again in the cutter. Changing material, thickness or machine requires a new test coupon. Plate paths use the same metric master geometry as the conventional CAD outputs.

## Packing, processing and validation

Sheets are grouped by material, thickness, dimensions, permitted rotation and kerf. A rectangular first pass provides the comparison. Candidate placements can test actual polygon collisions and use suitable holes with **Use cutouts**. Dense sheets switch to a cheaper shelf search after 88 placements. Loose islands on a single plate retain their relative positions. A simpler arrangement wins if the proposed one uses more sheets. Utilisation uses nominal part area divided by stock area. The reusable strip estimate counts a clear edge strip per sheet. Travel and offcut priorities are heuristics. There is no common-line cutting or machine toolpath optimisation.

The previous stop combined a fixed 120-section ceiling with a 5.5 million grid-work threshold. The worker now reports progress and retains the master site and up to 250,000 contour points per session. A large grid produces a warning. Predicted working memory and actual geometry complexity still have safeguards. Cancellation terminates the worker. Changing material or colour can reuse contour sections, although packing and validation run again. ZIP encoding also runs in a worker. Browsers must allow local Blob workers. The build embeds the pinned Clipper offset library and its notices. No remote processing service is needed.

Check the report for open or self-intersecting cuts, degeneracy, duplicate operations, kerf topology changes, tile area changes, unsupported parts, stock fit and placement collisions. Critical errors block manufacturing downloads. A partial layout may omit stock that does not fit. Enlarge the stock or tile it before using the package. Warnings identify geometry needing review. They cannot establish structural integrity, every local web width, machine compatibility or correct material fit. Inspect the layout and the loose parts as well as the assembled preview. Side elevations are separate patterns. The preview does not simulate joints or contact forces.

## Measurements

Recorded in headless Chromium 143 using the standalone file with network requests blocked. Times are representative single calculations in this environment and exclude file encoding. The simple and selected layouts in each row use identical geometry and stock.

| Fixture | Site and reported height in mm | Sheets, simple → selected | Utilisation | Calculation |
|---|---|---|---|---|
| Leicester flat | 240 × 240 × 4, framed span 256.4 | 4 → 4 | 23.30% | 118 ms |
| Nairn riverfront | 544 × 544 × 11 stack, 13 overall | 10 → 10 | 46.83% | 4,400 ms |
| Nairn terrain | 544 × 544 × 12, 22 tile profiles | 17 → 16 | 41.48% | 1,493 ms |

The tiled model saved one 400 × 400 mm sheet, or 5.9%. Its five terrain levels use mixed stock above a 3 mm base. The 4 mm requested water recess varies from 1 to 4 mm where terrain runs out. The riverfront model achieves 4 mm on a flat stack. Review its five bridge bearings, partial insert support, narrow kerbs and 373 loose terrain components before considering manufacture. A separate synthetic cutout placement reduced two sheets to one.

Independent ezdxf and Shapely readback checked 111 DXFs, including repeated representations, 1,393 closed cut profiles and 101 SVG files with XML parsing. No DXF audit errors or automatic fixes. All six zero-gap, zero-kerf tiled assemblies reconstructed within 0.001 mm² of the parent by symmetric difference. This is digital arithmetic precision. It is unrelated to laser precision. The 10 × 20 m DWG calibration read 10,000 × 20,000 in millimetres in GDAL. A 240 mm nominal test profile with 0.12 mm kerf gave a 240.12 mm outer toolpath.

The 1:1 calibration benchmark retained 3,826-byte DXF and 4,377-byte DWG files. Sample DXF median was 3.3 → 2.4 ms and a single DWG operation was 158 → 128 ms. Timing noise is significant. The more complete Nairn parts job took about 1.16 s versus 0.83 s previously, including the additional packing work. The 4,096-building stress test completed in 14 batches with zero orbit rebuilds. A 9 × 9 analytical ramp produced 130 sections and supported cancellation and contour reuse.

### DAE comparison

The old export kept the entire underlying terrain beneath independently drawn, overlapping classifications. Cutting previously triangulated geometry at DEM cell boundaries also created long narrow fragments. The revised surface path resolves mapped ownership before triangulating the clipped terrain regions, retains holes and merges suitable coplanar faces. STL can retain its closed terrain cap. Building shells remain separate from the terrain.

| Nairn 680 m radius square | v1.4.0 | v1.4.1 |
|---|---:|---:|
| DAE bytes | 6,117,478 | 5,679,742 |
| Top polygons | 29,965 | 28,986 |
| Sum of projected top areas in m² | 3,153,424.267 | 1,849,600.0003 |
| Thin projected polygons | 753 | 251 |
| Non-positive projected top faces | 0 | 0 |

The intended square covers 1,849,600 m². The diagnostic excludes buildings and the terrain base and counts a polygon as thin when its absolute projected area is below 0.001 times its longest projected edge squared. Some narrow faces follow genuine boundaries. Total area alone cannot exclude local errors. The mesh checks also exercise winding, clipping and correspondence with the terrain.

Assimp imported both DAEs, both OBJ variants, STL and glTF. Blender 4.3.2 imported the individual OBJ with 1,233 building objects and zero objects with non-manifold edges. The joined Nairn model has zero open building edges and nine shared contacts with excess incidence. Prefer separate OBJ objects for editing. These are meshes. No native CAD solids or single printable union are implied. FreeCAD import could not be verified in the headless environment. AutoCAD, SketchUp, Rhino and physical laser tests remain outstanding. Use DXF for complex paths. Optional sheet DWGs skip profiles longer than 1,800 vertices and record omissions in the ZIP.

## Reproduce and accept

Run from the repository root after installing the pinned dependencies and Chromium. The last two commands use optional local audit tools, ezdxf with Shapely 2 and libassimp 5 respectively. Supply the v1.4.0 DAE separately for a comparison.

```sh
npm run test:all
node scripts/fabrication-examples.mjs test-results/examples
node scripts/site-samples.mjs test-results/nairn
python scripts/read-fabrication.py test-results/examples
python scripts/measure-nairn.py prior/Nairn_v1.4.0.dae test-results/examples/Nairn_v1.4.1.dae
```

The local run passed 27 unit tests and 30 browser checks. The initial-reconstruction-only check was skipped. The baseline checksum still runs. Tests cover six locations, the eight classes, analysis, callouts, Canvas, WebGL 2 fallback, presentation exports, project round trips, stock controls, clipping, alignment, cancellation and stress. Nairn uses recorded OSM, OpenFreeMap, land cover and a sampled 65 × 65 Terrarium elevation grid. The Leicester, Venice, Manhattan, Highlands and Sydney fixtures are partial real map selections. Elevation-dependent tests at those five locations use a synthetic valley. See [fixture provenance](../tests/fixtures/README.md) and [source credits](DATA_SOURCES.md).

Before approval, open the file offline, reload one project, check the visible map layers and verify the physical span against a known distance. Compare the water section with the stepped plates. Check the layout and warnings, test one slot, one kerb, a bridge and an insert, then dry-fit two adjoining tiles. Confirm the expected units in the intended CAD software and inspect the DAE in the intended modeller. Do not send the whole example directly to a cutter.
