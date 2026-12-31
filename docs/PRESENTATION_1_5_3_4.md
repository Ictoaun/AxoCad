# AxoCad v1.5.3.4 review notes

Compared with merged main `675ff19`. Development branch only. Open the generated HTML directly in Chromium. For the offline regression suite use `npm run test:all` with Playwright installed. Run `node tests/performance.mjs path/to/v33.html dist/AxoCAD.html` for alternating measurements. No baseline file changes.

## What changed on paper

The earlier wall closed the terrain texture before buildings were drawn. Foundation strokes, shadows and rail details were still painted afterwards. The terrain depth mask tests folds in the top mesh and cannot represent a vertical cut face. The new final site pass joins visible strips along the clipped, DEM-sampled boundary down to the plate underside. For the convex site shapes the near wall occludes the interior below its projected edge. Annotations are drawn afterwards. The wall uses cached model samples, including intersections with cell diagonals. The old separate 100-unit square for guides and plates was outside the 96-unit drawing extent and wrong for circles.

- **Style → Drawing & edges** controls the wall independently of the fine outline. Both are drawing elements. Turning off the wall can expose the open cut. Flat assembled plates respect plate visibility. Thin exploded overlays retain adjustable fill.
- **Labels → Keep labels in place** stores the initial paper layout as fractions of the drawing. Leader targets still project from each plate. Dissolved views now link back to their original layer. Visibility changes preserve slots. Movement and individual adjustments remain separate. Realign recalculates the layout and clears offsets. Reflow can occur on changed label settings, stack edits, a newly visible layer without a slot or a different page size.
- Default white paper is independent of the interface. The transparent preview uses a CSS checkerboard. PNG keeps alpha, SVG omits the background rectangle and the existing JPEG and raster PDF sheets flatten to white. Old non-default themes recover their previous paper as Custom. The Vellum Hardscape fill uses the v1.5.3.1 parking value `#e6d7b9`. Existing deliberate layer colours win.
- Visibility invalidation used to empty the contour cache until the next DEM calculation. Recompute on DEM or interval change, keeping paths available to CAD and fabrication.

## Source and geometry findings

At **52.641709, −1.145496**, 500 m square, a context capture of 2,818 OSM elements reproduced the 15 parking features. Direct and compact live queries to Dresel returned 2,105 and 2,070 elements using the 29 December 2026 OSM base. These include context. Replaying each with the existing OS and OpenFreeMap captures produced 15 non-duplicated Hardscape features. This is not a measurement of worldwide provider availability.

The west-bank way [155059768](https://www.openstreetmap.org/way/155059768) represents about 41,513 m² of brownfield with no surface tag. A [council consultation](https://consultations.leicester.gov.uk/sec/repton-street-development/consult_view/) closed in March 2019 and cannot establish today's paving. It would be wrong to fill the whole site. The quality report records this parcel among examples of unknown material. Gross parcel areas can contain mapped features and must not be added as blank area.

| Matched input | Earlier | Development |
|---|---:|---:|
| Repton Street Hardscape intersecting ground buildings | 1,078.377 m² | 0.000 m² |
| West Leicester, 52.642647, −1.141376 | 1,119.911 m² | 0.000 m² |
| Leicester junction, 52.642022, −1.143522 | 1,105.370 m² | 0.000 m² |
| Terrace case, 52.642022, −1.143866 | 1,105.318 m² | 0.000 m² |
| Watermead Hardscape intersecting Green Space | 6,497.567 m² | 0.000 m² |

Shapely intersections of clipped project polygons in local metres, excluding raised structures and canopies. Internal consistency only. The detailed pass alone still left 82.477 m² at Repton Street because the OS footprints arrived later. A second comparison handles those intersections, flags generalised edges and withholds a complete subtraction when evidence contradicts an entire parcel. Five detailed parking boundaries and two supplemental intersections changed. Cycle stands within the Lidl parking area add no new land. The nearby lot [660989386](https://www.openstreetmap.org/way/660989386) now excludes two buildings.

The Watermead extract contained 157 nested bay areas. Six lot polygons retain the net coverage to approximately 0.1 m². Clipping slivers below the existing 0.05 m² intake threshold are excluded. The report retains up to 300 absorbed source identifiers, not individual stall markings. Park land-use envelopes keep openings for supported hardstanding. Positive physical vegetation, mapped ground buildings, water, beach and transport areas take precedence. Elevated crossings are exempt. Raw ground ownership can remain ambiguous for a use-only parking tag, incomplete relation or missing footprint.

A separate 3,868-element **partial** Utrecht response at 52.0909, 5.1103 contained seven previously missed cycle parking areas, 268.09 m² of additional mapped use. The net Hardscape selection changed from 103 to 108 pieces. About 4,519 m² of old surface was removed through overlap handling and classification changes. A pedestrian deck with paving is now a path above water, and an untyped bridge outline alone cannot establish a ground surface. These are mapped uses, not proof of surface composition. No new provider was needed. See [source review](DATA_SOURCES.md).

## Reproduction and performance

- At 2° pitch, 2× relief, 1.58 zoom and yaw zero the synthetic sample had 727 stray pixels among 52,338 foreground probes. The same Chromium viewport yielded zero after the fix, outline off. All 552 sampled square and round rim vertices matched the DEM and adjoining endpoints within 1e-7 slab units. The separate green occlusion test also covers close zoom and the GPU preference. Hardware acceleration remains device dependent.
- Saved label layouts matched through assembly, orbit, one hidden layer and reopening. Readback of a 1700 × 960 paired PNG counted 722,954 fully transparent pixels. Both transparent SVG samples had zero full-page fills. The PDF is still a JPEG-backed sheet.
- Eight independent ezdxf reads covered the London Eye, a rural square and circle, the sample, the junction and three Repton replays. 5,446 polylines, zero audit errors or fixes, and sub-0.000001 mm Hardscape exterior discrepancies against the same project coordinates. Camera changes produced identical DXF output. Directed edge checks on 477 Eye-area and 11 sample OBJ objects found no unmatched pairs. These checks do not certify native software import, survey accuracy or fabrication.

Median of three alternating local Chromium 143 runs, milliseconds unless indicated. First eight rows use the synthetic 1,024-building district. Last three use a 767-building Leicester project with synthetic stress relief. Times include submission of drawing commands and do not measure monitor refresh.

| Measurement | v1.5.3.3 | v1.5.3.4 |
|---|---:|---:|
| Parse | 52.7 | 67.2 |
| Load | 142.4 | 152.1 |
| Grid | 79.0 | 90.4 |
| First drape | 378.4 | 373.0 |
| Orbit | 132.6 | 135.7 |
| Repeated frame | 49.3 | 69.9 |
| Retained JS, KiB | 2,889 | 3,037 |
| Backing allocation, KiB | 1,439 | 1,439 |
| Low-angle orbit | 190.2 | 183.8 |
| Zoom | 127.9 | 138.5 |
| Assembly transition | 165.6 | 139.0 |

Timing varied considerably. The candidate's repeated frame and parse times were higher here. No claim of a general speed-up. No buildings rebuilt during the measured low orbit or 4,096-building stress orbit. The latter rendered at about 488 ms per orbit step on this host. Dense sites can still lag. Check native GPUs, extreme zoom and small page layouts manually. The optional initial reconstruction test only applies to the original revision. The immutable baseline checksum is tested separately.
