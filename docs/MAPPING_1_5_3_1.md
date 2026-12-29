# AxoCad v1.5.3.1 · Mapping accuracy and geometry stability

Review branch [PR 23](https://github.com/Ictoaun/AxoCad/pull/23) is based on v1.5.3 at `857098c`. The application version is 1.5.3.1. The private npm manifest uses 1.5.3-1 for SemVer parsing and displayVersion for the standalone name and release checks. No new fabrication workflow or dependency.

## Leicester crossing

Choose square, radius 500 m, 52.642022, −1.143522. Use the road and path bridges over the canal roughly 52 m east and 104 m south of centre. Compare in plan, at yaw −36° and pitch 48° with 24× zoom, then explode. Inspect source ways 4805529 and 1282186702. The test in `tests/stability-checks.mjs` uses eleven selected ways and verifies deck joins, the underlying water, CAD path invariance and tile boundaries.

Three different errors contributed to broken networks.

1. The detailed endpoints coincided. v1.5.3 raised projected decks an additional 0.11 slab units, equivalent to 1.146 m here, above separate butt ends. Wider sites exaggerated this discrepancy. A flat drawing without height evidence now uses the full joined footprint with crossing order. Draped decks and explicit heights remain separate. The model has end faces at shared approach nodes inside the site. A minimum 20 mm separation in 3D still distinguishes coincident levels. These are schematic surfaces. A tagged layer number supplies ordering, never a surveyed height or approach gradient.
2. The ground-only pass skipped bridge ends before constructing joins. Whole discs at other ends could protrude beyond a narrow shoulder or T junction. End-direction sectors now fill only uncovered bends, computed with the integer strip normals. An initial floating-point implementation produced a one-grid-unit self-intersection in a vector road. Testing the generalised tiles separately caught it. Projected road rendering now avoids camera-dependent width buckets and screen-cell culling. Display width styling also applies to deck widths, while CAD always uses source widths.
3. Independent tile quantisation split one river bridge centreline by about 4.5 mm and the adjacent path by 36 mm. Matching is limited to unique reciprocal pairs on the same tile edge, class, layer and structure with near-opposite tangents, within a single tile coordinate step. Ambiguous crossings and unrelated free ends stay separate.

## Matched replays

The final replay used 2,012 Overpass elements with OSM base time 2026-12-28 21:21:02 UTC fetched using the new full query. Both builds received the same response, four recorded z14 OpenFreeMap tiles and OS OpenMap Local SK member 18a805ff. OS was explicitly enabled in the older workflow. The comparison omits raster estimates to isolate the vector data. Independent Shapely 2.2.0 checks used the union of the actual ground and deck polygons in plan. Area missing means the portion of that version's full transport plan absent from the assembled projection. These values quantify internal consistency, not survey accuracy.

| Leicester measurement | v1.5.3 | v1.5.3.1 |
|---|---:|---:|
| Road area missing, m² | 6.287756 | 0.000077 |
| Path area missing, m² | 2.587353 | 0.000107 |
| Road area missing, tile fallback, m² | 7.251194 | 0.000105 |
| Path area missing, tile fallback, m² | 3.004832 | 0.000115 |
| Detailed plus supplementary building pieces | 689 | 691 |
| Unique building footprint, m² | 229,422.46 | 229,604.60 |
| Duplicate building coverage, tile fallback, m² | 1,137.77 | 0.00 |
| Tagged green plus vector additions, m² | 173,869.45 | 173,861.40 |
| Green in tile fallback, m² | 152,280.39 | 158,356.25 |
| Car park coverage, m² | 32,947.03 | 32,947.03 |
| Water coverage, m² | 50,339.42 | 50,339.42 |

There were 553 primary building pieces and 138 supplementary OS outlines. OS records 1051338 and 1051350 retained 56.41 and 125.73 m² after trimming a combined 0.194 m² against existing footprints. No area overlap was measured with the detailed buildings. An earlier, offset OSM capture replayed in the same frame showed a larger 304 m² change. Use the fresh, correctly centred figures above. No count here represents verified dwellings or property lines.

The secondary-source filter only accepts single intact footprints losing at most 3% and 3 m², with unchanged holes. It rejects conflicting structures, protected water and crossing centrelines. A separate pass within the generalised tile feed removes fully covered parents or near-duplicates covered at least 99% by multiple smaller outlines with only narrow remnants. Small edge overlaps within that feed are limited to 3% and 4 m², or 5% below 2 m². In the fallback case it removed two duplicate block outlines and clipped 54 edge conflicts. The net area discarded from the coarse parents was about 5.75 m². Larger ambiguous overlaps remain flagged. OS is an independent cartographic source with generalised geometry. A terrace captured only as a block remains one block.

## Surfaces, symbols and limitations

- Polygon clipping replaced a 640-cell surface mask for vector supplementation. A whole-site subtraction was costly, so the final pass indexes nearby blockers and only tests transport against surviving candidates. The detailed replay discarded an 8.04 m² rasterised green remnant. A controlled 5 km site retained a 12 m² parking bay, 29 m² of adjacent plaza excluding a building, and a 45 m² narrow green strip. Urban zoning alone supplies none of these classes.
- The detailed site has 17 clipped car park features. The fallback tiles returned no parking polygons here. Parking cannot safely be inferred from retail zoning, driveways or generic pavement. A single Hardscape layer would hide this absence and remove independent styling, analysis and operation selection. Keep Car parks and Plaza separate. No project migration is required.
- The railway sample at 1.4× and 1.65× zoom retained 47 of 47 mark centres after inverse zoom, within 0.002 normalised drawing pixels. Before, counts were 103 and 119 with zero coincident centres at this tolerance. Another control verifies fixed 6 m spacing through three yaw, pitch, pan and zoom combinations. The mark normal follows the projected tangent. Marks fade when crowded and restart on each source line. Spacing is a cartographic interval in metres, independent of gauge. Older projects retain the numeric setting. Weight and length are still drawing pixels.
- An OSM server status probe returned 503. A subsequent detailed request succeeded. The application replay used HTTP responses from captured payloads, including the two real OS ZIP ranges. Repeating that load reused cached source records without additional requests. No guarantee is made about live provider access from a particular browser or location. See [provider limits and credits](DATA_SOURCES.md).

## Verification

- Run `npm ci` and `npm run test:all` with the pinned Chromium installed. Local Chromium 143 returned 41 unit passes, one intentionally skipped initial reconstruction test, 39 browser checks and no uncaught browser errors. The immutable baseline checksum test passed. Visual controls included assembled, exploded, steep, WebGL 2, context loss and Canvas fallback. Local tests covered legacy project import, six analysis modes, presentation sheets, CAD, models, laser, print and hybrid packages. The last local UI hint edit was followed by rebuilding, unit and offline checks. CI reruns the full suite on the review commit.
- `node scripts/geo-benchmark.mjs` runs the original Leicester, canal, Highlands, Venice, Manhattan, Sydney and Nairn fixtures. The raw geometry checks found no non-simple outer rings on either build. Nairn reported zero gaps at 14,503 river samples across three radii and two boundary types. Dense railway and switch cases use synthetic mapped layouts. No dedicated live station survey.
- Independent ezdxf 1.4.5 and Shapely checks of the Leicester 1:1 mm plans reported zero audit errors, fixes, open polylines or invalid rings. The detailed drawing had 88 road rings and 57 path rings. A control measured 10,000 × 20,000 mm. DWG uses the existing acad-ts writer and readback checks. No desktop AutoCAD, slicer certification or machine cutting was performed. The Nairn print preview at 1:8000 with bridges disabled fitted all 46,836 triangles and reported seven warnings.
- Three alternating benchmark runs per build on the synthetic 1,024-building site gave median flat draw 43.7 → 38.1 ms, orbit 108.5 → 87.5 ms, first drape 264.7 → 226.8 ms, load 74.6 → 84.3 ms and heap 2,237 → 2,256 KiB. Timings varied with concurrent work. These are local samples, not universal speed guarantees. The 4,096-building stress run rebuilt zero building meshes during the orbit check.

Contains OS data © Crown copyright and database right 2026. [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. OpenFreeMap © OpenMapTiles. Retain attribution on redistribution.
