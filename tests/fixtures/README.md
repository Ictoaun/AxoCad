# Deterministic geographic fixtures
The five JSON files are **partial selections** from earlier real Overpass responses supplied by Dresel; they are not complete current extracts or ground truth. The original OSM base timestamp is recorded in each file, together with coordinates, radius, source and selection notes. All OSM fixture geometry is © OpenStreetMap contributors, under the [Open Database License 1.0](https://www.openstreetmap.org/copyright). Retain provenance and provide these extracts under ODbL, independently of the application's future code licence.

| File | Center (lat, lon), 120 m radius | Intent |
|---|---|---|
| leicester | 52.6308, -1.142 | Urban roads, paths, car parks and green space |
| highlands | 57.148, -4.674 | Sparse vegetation, trails, waterways |
| venice | 45.4358, 12.3357 | Dense buildings, pedestrian network, canals |
| manhattan | 40.7308, -73.9975 | Dense urban geometry, paths and trees |
| sydney | -33.857, 151.215 | Harbour edge, southern hemisphere, hard surfaces |
| synthetic.mjs | local metric geometry translated to WGS84 | Eight classes, crossing roads, explicit-width river, hole, dateline / circular clip |

Selection keeps up to 15 nearest tagged elements per category with geometry, 450 vertices maximum (Sydney also excludes very large records); metadata not necessary for parsing was removed. Preserve original geometries/tags of retained elements; there is no accuracy claim for omitted features. Complete area coverage is not a test expectation for these partial extracts. Fixtures are not bundled into the standalone HTML.

Additional generated cases in browser.mjs: directed coast and inland building, conflicting 10 m class cells, analytic steep DEM/ramp, 463-feature urban stress case and total-service outage. Coordinate-translated synthetic examples are not actual maps.

Future holdout candidates (not yet acquired): Eryri/Snowdonia (steep slopes and trails); Lincolnshire (rural farmland and drainage); a low-coverage tropical or desert location; a true antimeridian coastal site in Fiji. Obtain suitable ODbL extracts and independent licensed labels before using these as accuracy benchmarks. Keep test and training/heuristic adjustment locations separate.


## Nairn (v1.3.1)
`nairn.json.gz` contains the complete app Overpass response (2,108 elements, OSM base 2026-12-20T21:21:20Z), the four original zoom-14 OpenFreeMap PBF tiles (planet snapshot 20261214_190122_pt), and the original 136×136 PNG class grids from Sentinel-2 2024 (Impact Observatory / Microsoft / Esri, CC BY 4.0) and ESA WorldCover 2021 v200 (CC BY 4.0), retrieved 2026-12-21. Center 57.5867, −3.8689, 680 m radius; exact OSM query and source metadata are embedded in the fixture. These are real provider data, not fabricated geometry or surveyed ground truth. OSM and OSM-derived vector data are © OpenStreetMap contributors, ODbL 1.0; attribution and source URLs are recorded in the fixture and [data sources documentation](../../docs/DATA_SOURCES.md). Raster-derived data are CC BY 4.0, retain the original provider attribution, and contain modified Copernicus Sentinel data. The fixture is test-only and not part of the standalone app.
