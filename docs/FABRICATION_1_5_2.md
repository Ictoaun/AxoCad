# AxoCad v1.5.2 | Fabrication and railway review

This standalone development build continues from the approved v1.5.1 tree. The two earlier HTML files are unchanged historical comparisons. Use v1.5.2 for the corrections below. The immutable Contour baseline stays separate.

## Reading an exploded map

Buildings, Rails, Roads, Paths, Car parks, Plaza, Green Space, Beach and Water form the default stack from top to bottom. Empty categories start hidden. Opening a legacy eight-category project inserts empty Rails and retains keyed callouts. Fetch a site again to obtain mapped railway data. A drawing that deliberately contains custom imported layers retains them.

Operational railway ways include main lines, narrow gauge, sidings, yards, light rail and trams. Switches follow the actual ways. A yard outline alone supplies no track. Mapped width takes precedence. The fallback drafting envelopes are 3 m, 2.5 m for trams and 2 m for narrow gauge. Gauge is independent metadata. Estimated widths, conflicts, statuses and reference counts are recorded in the quality download. A mapped station building stays in Buildings. Platforms use Plaza or Paths according to area and line geometry.

Optional inactive and underground ways use dashed references in the map and flagged records in GeoJSON. These lines have no physical footprint in master CAD, models or manufacturing. The Highlands regression includes two present-day tracks on former railways. Hiding their former use must leave both routes visible. An explicit shared street can carry a tram. Detailed level crossings remain editable in the plan. A single visible model skin gives water first priority and rails precedence over adjoining road surface. Tagged decks are additional surfaces. The map estimates deck placement above the highest intersecting DEM sample. A 20 mm drafting separation distinguishes stacked faces in model space. OSM layer numbers specify order only. Untagged crossings, embankment heights and approach gradients need source confirmation.

## Choosing an operation

Use the four stages in Fabricate. Start with Flat site for a city or Terrain for a loaded DEM. New laser stock is 1000 mm wide by 700 mm high. Set foundation, scale, thickness and usable stock before assigning surface operations. Individual or batch changes on Layers can replace defaults. Sheets shows the nested pieces. The visibility menu changes the preview only.

| Treatment | What the equipment file contains |
|---|---|
| Engrave or Score | One surface operation per exposed interval. A contour crossing transfers to the next visible ply. |
| Cut one ply | One opening in the local top ply, following steps. A foundation remains unless the shoreline through-opening is explicitly enabled. |
| Recess | Cuts down through whole plies. Read the achieved range and check warnings before export. |
| Trace floor | Optional inset contour on the exposed floor. Inspect narrow parts where no trace fits. |
| Separate insert | Opening plus independently seated profiles. Check the clearance per side and allocated stock. |
| Raised component or raised plies | Independent stock on the supporting face or added stepped material. Verify the support and height. |
| Ignore | Suppresses operations for that feature. Registration and assembly marks have independent controls. |

Buildings use footprint marks, sockets, individual blanks or stacked masses. Water offers a single cut, full opening to the base, recession or separate insert. A water recess and submerged shelves are model settings. They convey no measured bathymetry. A mapped deck can be a separate component. Do not manufacture both a full parent and its tile copies, or both loose profiles and the nested sheets. The Reference files contain duplicate views for inspection only.

### Why concealed marks appeared

The former interval splitter considered the terrain solids alone. Cutting a hole could expose an unrelated green or path boundary on a lower ply. Components seated in the hole were absent from that test. The revised splitter intersects each outline with terrain, stock openings and component masks before assigning an exposed owner. Recess-floor marks require explicit permission. A second interval check reads rounded manufacturing coordinates. Very short ambiguous marks below both the tolerance and 0.005 mm are listed in the ownership log. Unexpected hidden marks and geometry errors block manufacturing. A collapsed inlay requires a smaller clearance. Registration and intentional building placement guides are audited separately.

An analytical crossing had four unintended lower segments in v1.5.1 and zero in v1.5.2. The water-insert case also fell from four to zero. A 3 mm recess removes three 1 mm plies or one 3 mm ply. With 1 mm stock above 3 mm stock, a requested 3 mm drop needs two whole plies totalling 4 mm. A conventional through-cut cannot stop inside a sheet. On slopes, the depth range covers possible stack levels and the assembly may reach the protected base. Check the actual local edges on individual sheets. A post-slicing lamination split repeats the parent cut on each constituent ply and marks only the exposed copy. Use separately numbered terrain plies for independent cutting depths.

## Printing and hybrid assembly

The previous hybrid preview contained only printable components. It omitted their laser support. Changing methods could overwrite the building mode and rebuilding from Beds could display the assembly instead. These behaviours were reproduced on the v1.5.1 file. A universal blank screen was not reproduced. Missing terrain still requires a DEM or Flat ground.

The preview uses the exported vertices and triangle indices with software depth testing. Laser plates in hybrid views use nominal profiles, thickness and assembly height. Kerf, movable trim and stock placement are manufacturing details. Drag to orbit, Shift-drag to pan and scroll to zoom. Fit recentres without changing direction. Reset restores the home camera. The Beds view remains a top view. Changing material labels repacks the current print solids. Parts allows filtered batch assignments. Critical geometry errors disable manufacturing downloads.

A printed rail can be integrated with the terrain or supplied separately. Hybrid mode takes scale from the laser model, splits strips by laser support height and treats printable buildings as separate parts. Check bearing surfaces, transitions, overhangs, thin strips and support requirements in a slicer. Roofs on print masses stay level. Architectural 3D exports retain supported roof geometry. Hybrid seating checks nominal profile intersections. They do not simulate adhesives, cutter taper, printer shrinkage or mechanical loads.

## Local acceptance evidence

The final offline Chromium run passed 35 active unit tests and 35 browser checks. The opt-in test for recreating the initial revision is skipped on later builds. The separate baseline hash passed. The browser suite covers Canvas, WebGL 2, fallback, visual comparisons, project migration, CAD, analysis, presentation sheets, 20 physical-operation cases, 130 slices, worker cancellation and 4,096 buildings. Visual mean absolute channel differences from the immutable baseline were 0.189 assembled, 0.131 exploded and 0.185 on steep terrain.

- Partial frozen Leicester, Nairn, Venice, Manhattan, Highlands and Sydney extracts produced zero non-simple outer rings on all three versions. Their sampled coverage percentages did not change. This is a consistency test only. It gives no absolute accuracy in metres or guarantee of complete mapping.
- The synthetic junction exercised nine surface track lines, six optional references, nine callouts, parallel tracks, switches, a shared tramway, station, platform, circular clipping and a river bridge. Independent DWG readback found five closed Rails outlines after union. A separate 10 by 20 m calibration measured 10,000 by 20,000 mm.
- DXF readback covered 63 source profiles across six examples including two hybrid laser archives. The 33,460 engraving and scoring entities had zero measured length outside material, under checked upper surfaces or repeated along coincident lines. The independent check uses a 0.0001 mm boundary allowance and 0.001 mm aggregate threshold. It checks original profiles, with assembly references, registration and stock nests excluded from the engraving count. The separate reader inspected 152 DXFs and 147 SVGs including layouts and tiles.
- Twelve print packages contained 49 components. Independent readback used lib3mf, trimesh and manifold3d. The largest measured dimensional discrepancy was under 0.000003 mm. The modelling and verification tools share the Manifold kernel family. These are numerical file checks. No physical cutting, printing, external slicer or commercial CAD import is certified.
- Nairn's 680 m radius riverfront model at 1:8000 contains 46,836 triangles. The source supplied 1,233 estimated building heights. At that scale 431 profiles failed the 0.8 mm footprint test. Four point contacts received a local 0.01 mm relief. One numerical fragment was excluded. Seven ambiguous short marks were excluded and recorded on the riverfront laser example. Inspect fine islands, minimum widths and supports before workshop use.

### Performance

Local Chromium, three alternating samples per version, 1,024 synthetic buildings. Results are medians from one machine. Timings vary with host load. This district measures ordinary map overhead and has no dense rail yard.

| Measurement | v1.5.1 | v1.5.2 |
|---|---:|---:|
| Parser, ms | 24.7 | 24.2 |
| Load, ms | 62.7 | 65.6 |
| Flat view, ms | 30.2 | 30.8 |
| First drape, ms | 284.7 | 258.5 |
| Orbit, ms | 86.2 | 85.6 |
| Repeat, ms | 41.9 | 38.2 |
| Heap, KiB | 2,332 | 2,351 |

The 4,096-building comparison run used 14 batches, 277 ms to load and 244 ms per orbit frame. It rebuilt zero cached buildings during orbit. Dense models can still be slow. Print geometry runs in a worker. The print preview rasterises on the interface thread.

### Reproduce

Run the commands from the repository root with the pinned browser installed. The last three commands use optional independent Python readers documented in the scripts. Extract the nested Laser.zip into a separate folder for hybrid laser inspection.

```sh
npm ci
npm run test:all
node scripts/fabrication-examples.mjs test-results/laser
node scripts/print-examples.mjs test-results/print
python scripts/read-fabrication.py test-results/laser
python scripts/read-surfaces.py test-results/laser/*.zip test-results/Railway_Laser.zip
python scripts/read-print.py test-results/print/*.zip test-results/Railway_{Print,Solid,Hybrid}.zip
```

### Manual sign-off

1. Reopen a legacy project and compare its callouts, scale, sheet size and visible layers. Check a known station against a current local reference.
2. Compare each visible surface with the corresponding numbered DXF. Confirm that only deliberate sockets, alignment and registration pass below the exposed skin.
3. Measure a calibration rectangle in your CAD program, confirm the millimetre convention and disable duplicate kerf compensation. Follow the stock and component schedules.
4. Inspect the 3MF in your slicer. Check bed dimensions, support, minimum walls and alignment. Make a small fit coupon before committing to a full sheet or large print.
5. Test a mixed-stock recess and a bridge seat on the intended equipment. Approval for merge remains with the owner.
