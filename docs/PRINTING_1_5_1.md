# AxoCad v1.5.1 · 3D printing and hybrid fabrication

Development build for review. Keep the approved v1.4.2 installation until these changes have been tested with your equipment.

## First model

1. Open **Fabricate**. Laser cutting stays the default. Choose **3D printing** under Manufacturing method. The visible site layers supply the full-detail geometry. Leave the map camera, explosion and visual height controls as you prefer.
2. In **Model** set the scale denominator, printer dimensions, foundation and water treatment. A 240 m site at 1:1000 spans 240 mm. Allow for edge spacing, key projections and build height. Choose Flat or load a DEM under Analysis → 3D Topography before choosing Loaded terrain. Physical height uses the same scale as the plan. Water depth in mm is an intentional recess, never a measured riverbed.
3. Choose integrated building masses, separate components or omission. Raised parts stay separate. Bridge decks require tagged source spans. Under Tiles & alignment choose a grid and optional tabs and matching sockets. A joint may split a building. Increase the tile count or scale denominator for oversize terrain.
4. **Parts** isolates a mesh. Inspect its dimensions, find it by ID or material, override the print material and repack. **Beds** shows upright arrangements grouped by material. The worker reuses the checked geometry for a material change. Check IDs after changing the source, scale, clipping, visibility or subdivision. IDs follow the generated order.
5. Read **Export** warnings and download the report. Resolve errors before continuing. Use the ZIP for the complete manufacturing set. Inspect every layer in a slicer and make a fit coupon before committing material.

## Hybrid model

Configure the stack, stock, engraving, scale, tiling and optional acrylic water insert in Laser cutting first. Choose **Laser + 3D printing**. The hybrid job uses that scale and stack, substitutes engraved seats for printed buildings and omits duplicate cut decks when printing them. It places separate printed masses at their highest sampled seat. Check the physical bearing around water, sloped grades and raised parts. The print preview shows the printed components in place. Inspect the laser profiles separately. Use the regenerated **Laser.zip** in this package to cut the matching profiles.

- **Site.3mf** retains assembly coordinates of the printed parts. The centre of the site is XY zero, east is +X, north is +Y and Z is up. The laser plate outline and schedule use the same reference.
- **Beds/Bed_*.3mf** places objects on the bed in mm. Material names are labels. Select machine, filament, support strategy and process settings in your slicer.
- **Parts/** contains binary STL and indexed OBJ. Open in mm. Add the relevant lo vector in **Assembly.json** to restore a local part to its assembly position. The report includes machine settings, bounds, bed transforms, source counts, checks and credits. Keep these files together.
- The regular 1:1 CAD and visual-model exports remain separate. Print parts are closed manufacturing meshes with level massing roofs. Decorative details, textures and printed road inlays are outside this workflow. Use the laser engravings for surface detail.

## Geometry and checks

The print worker builds CSG solids from the master footprint rings, holes and clipped terrain triangles. It creates a skirt and flat underside, subtracts the chosen water volume, seats the building profiles and cuts tiles. A circular site with a DEM and a recess is cut to the final rim after forming the water volume. This avoids coincident vertical faces around the edge. The surrounding temporary grid is discarded. A water insert follows the DEM with the selected lateral clearance and, when clearance is enabled, up to 0.001 mm of underside relief.

The gate checks finite vertices, edge incidence, consistent winding, nonzero area, positive signed volume, exact STL vertex welding after translation, disconnected shells, size and build limits. Site span tolerance is 0.002 mm. After bounding-box pruning the CSG check flags inter-part overlap above 0.00001 mm³, with an axis tolerance of 0.00001 mm. Disconnected components get separate files. Sub-resolution disconnected fragments below 0.00001 mm³ can be removed. A vertical knife-edge contact can receive a 0.01 mm local cut above the foundation to avoid a non-manifold STL weld. Failed circular rim meshes with incident edges shorter than 0.00005 mm can be rebuilt at file precision. Volume change, topology and intersections are rechecked. These interventions are reported and apply only to the print solids.

Thin footprints, short edges, small bounds and minimum remaining foundation warn of possible loss of detail. These tests cannot detect every local thin wall, triangle self-intersection, unsupported span, key breakage, bed clip, thermal effect or print failure. Bed layout uses fixed upright orientation and shelf packing. Mesh intersections are checked between printed parts. The laser seat uses sampled heights and needs a separate bearing and interference check. No slicer, physical printer, native AutoCAD or cutter approval is implied.

## Reproduce the development checks

Run from the repository after installing locked dependencies and Playwright Chromium. The examples use stored fixtures offline. Optional readers are separate Python tools and do not ship in the app.

```sh
npm run test:all
node scripts/print-examples.mjs test-results/print
python scripts/read-print.py test-results/print/*.zip
```

Independent checks used lib3mf 2.5.0 in strict mode, trimesh 5.2.6, NumPy and manifold3d 4.0.0. The last shares the kernel family used by the browser. The script checks 3MF units, placement transforms, spacing, dimensions and orientation. It reopens STL with exact-coordinate welding and OBJ with original indexing and checks extents, topology, positive volume and face counts. Extract the inner Laser.zip to a separate directory and run `python scripts/read-fabrication.py DIRECTORY` with ezdxf and Shapely.

| Example | Results from local Chromium | Review before making |
|---|---|---|
| Nairn riverfront, 680 m radius | 170 × 170 × 7.377 mm at 1:8000, 46,836 triangles, 2.28 s in the modelling worker | 1,233 estimated heights, 431 building profiles below the 0.8 mm feature test. Four point contacts relieved and one tiny fragment removed. Use a larger scale and tiles to retain fine buildings. |
| Keyed ramp and circular hills | Each has four aligned tiles and three water pieces at 1:1000. The curved DEM test also exercised 9, 33, 65 and 129 nodes per axis. | Synthetic geometry. Inspect clearances, support and the divided water insert. |
| Hybrid | 20 × 20 × 12 mm building, separate 1 mm deck, 3 laser sheets. 13 DXFs, 14 SVGs, 48 closed cut profiles and 456 polylines read back. | Synthetic test with a 2 mm MDF base, 1 mm mountboard plies and 1 mm acrylic. Check both deck ends, loose components and fine engraving. |
| Leicester, Highlands, Venice, Manhattan, Sydney | Flat foundations on five partial OSM extracts. | Regression samples with incomplete coverage. No surveyed heights. |

Across nine packages, 22 STL/OBJ pairs, nine assembly 3MFs and 18 bed 3MFs passed readback. Maximum STL/OBJ dimension difference from the digital manifest was less than 0.000001 mm. This measures file conversion only. No physical precision or geographical accuracy follows from it. See [fixture credits](../tests/fixtures/README.md) and [geographical checks](GEOGRAPHY_1_5_0.md). Worker time excludes startup, packaging and download and varies by device.
