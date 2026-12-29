# Research and engineering roadmap

## v1.5.3.1 — Mapping review

Review [PR 23](https://github.com/Ictoaun/AxoCad/pull/23) on top of v1.5.3 (PR 22). Keep main unchanged pending explicit approval. Inspect the Leicester canal crossing in the [comparison notes](docs/MAPPING_1_5_3_1.md), the railway sample, real terrace blocks and mapped car parks. Track unresolved approach grades, unverified terrace divisions and missing evidence when only generalised tiles load. Recheck source terms and browser availability before adding regional providers. Preserve separate parking and plaza data.

## v1.5.4 — Fabrication precision and printing reliability

Open issues from owner feedback. The stage one controls are regression inputs. No global manufacturing fix is implied.

| Priority and workflow | Evidence and next acceptance check |
|---|---|
| High · missing road, path, rail cutouts | Reproduced upstream profile loss and crossing subtraction. Recompare Leicester and tests/network-checks.mjs at each boundary from master to layer subtraction, tolerance filtering, kerf, tiling, placement and exported DXF. Account for every rejected component and distinguish a missing source from a dropped operation. |
| High · buried or duplicate engraving and underlying cuts | Reported on real jobs. The five-sheet rail control passes. Use ownership-checks, stepped Nairn and mixed stocks. Clip each operation to exposed material, keep intentional registration and sockets, and measure duplicate, outside and hidden lengths independently. Verify floors on and off. |
| High · thickness, seating and recess depth | Check 1, 2, 3, 5 mm and mixed stocks. Compare requested and achievable steps, foundation protection, insert clearances and component seating after reassignment. Reject impossible depths with an explanation. |
| High · rail and bridge manufacturing | Trace separate decks, raised track stock and water inserts through cutting and print previews. Check abutment support, landings and hybrid registration on steep terrain. Never manufacture the drawing marks. |
| High · printing and hybrid reliability | Repeat studio open, change, cancel and reopen with Nairn and Railway.json. Compare preview bounds against independent STL, OBJ and 3MF measurements. Check disconnected pieces, winding, intersections, wall thickness, seats, common origin and build volume. Confirm in a slicer and perform physical fit tests before production claims. |
| Medium · management and controls | Keep Model → Layers & Components → Sheets / Beds → Export. Make physical ownership explicit per layer. Check filtering, previous/next, individual and batch material changes and stock-to-bed assignment. Retain 1000 × 700 mm landscape defaults and custom jobs. Remove redundant presets only after a workflow test. |
| High · production validation | Read back every layer and sheet independently, compare operation lengths, flag thin webs and unsupported islands, and block invalid packages. Cross-check genuine drawing units and sheet orientation in downstream software. |

## v1.5.5 — Consolidation, optimisation and quality assurance

Profile memory and cache invalidation on dense sites, test repeated imports in additional browsers, review old code paths, add larger independent station and coast comparisons and repeat visual and export acceptance. Keep manufacturing and survey limitations visible.

## v1.5.2 — Merged in PR 21

Remaining work includes live station and tramway surveys, measured bridge clearances, arbitrary 3D seat machining, pitched printable roofs, physical fit trials, dedicated slicer imports and larger audits of multi-level rail crossings. Preserve unknowns when there is no source evidence.

## v1.4.2 — Fabrication studio

Four stages with numbered stock review and landscape defaults. Continue physical fit checks for bridge seats, thin islands, clear inserts and tiled joints. Keep independent CAD import checks and compare saved projects against earlier reports.

## Development sequence

Review [v1.5.0 mapping tests](docs/GEOGRAPHY_1_5_0.md), unresolved roof-only parts and source permissions. Review [v1.5.1 print examples](docs/PRINTING_1_5_1.md), native slicer import, unsupported seats and real joint clearances before accepting the hybrid workflow. Each development release requires separate review before merging.

## Candidates after acceptance

Prioritise the remaining nine joined contact edges, bearing and shim schedules for uneven terrain, improved support and thin-web tests, physically oriented loose bridge elevations, machine-specific fit trials and more efficient large-group sheet packing. Investigate common-line cutting only with verified operation order and cutter clearances. Gate new exchange formats on independent import and licensing tests.

## Priorities across releases

1. Baseline: immutable original, reproducible standalone build, CI. Gate: byte equality and syntax.
2. Browser regression: initial Chromium suite, offline fixtures, mirror failure mocks, group callouts, save/load, clipping, analysis and downloads implemented. Expand to Firefox and interactive picker, native CAD validation, individual overrides, cancel races and approved visual snapshots. See docs/QUALITY_GATES.md.
3. Terrain: test steep slopes, saddles, cliffs and coastlines; compare surface and export meshes, foundations and roof datums; evaluate UK EA LiDAR and global DEM with vertical datum and resolution checks. Gate: no floating or buried surfaces beyond documented tolerance.
4. Data: evaluate Overture and regional open mapping; audit license, provenance, availability, CORS, quotas, caching and export rights before enabling. Deduplicate by geometry and source priority. Use Leicester, Highlands, Eryri, Venice, Sydney and antimeridian fixtures.
5. Imagery: investigate openly licensed high-resolution aerial imagery, semantic segmentation and confidence calibration. Sentinel/WorldCover remain coarse fallback; never infer narrow paths or private gardens from unsupported pixels. Compare against manually labelled holdout tiles; measure per-class IoU, precision, recall and unknown coverage. Keep estimates distinguishable.
6. Performance. The v1.3 branch adds paired Chromium timings, worker parsing, geometry reuse, spatial queries and an optional WebGL 2 terrain pass. Next, profile high-density building draws, large vector exports, real GPU memory and frame pacing on user hardware. See [performance notes](docs/PERFORMANCE.md).
7. Presentation: preserve nine geographical layers, improve grouped callouts, typography and print layouts; validate PNG/SVG and CAD import in external applications.
8. Release: versioned, checksummed draft artifact workflow and acceptance checklist implemented. Stable publication blocked until live/provider, licensing, accessibility and native CAD checks pass.
