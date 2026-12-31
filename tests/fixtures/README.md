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

## Nairn elevation grid for fabrication
`nairn-dem.json` is an offline test fixture derived from Mapzen Terrain Tiles served via [AWS](https://registry.opendata.aws/terrain-tiles/). Terrarium tiles z13 (x 4007–4008, y 2484–2485) were sampled at pixel centres with bilinear interpolation into a 65 × 65 grid for the 680 m radius case. The grid extends to 50/48 of the site radius. Rows run north to south. Heights in metres are rounded to 0.01 m. The sample interval is about 22.14 m, and the source accuracy is coarser than the printed precision. No measured depths or surveyed building heights are provided.

European elevation derived from EU-DEM using Copernicus data and information funded by the European Union. UK elevation © Environment Agency copyright and/or database right 2015. All rights reserved. Global SRTM and GMTED2010 data courtesy of USGS, ETOPO1 courtesy of NOAA. See the [provider attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). This derived fixture is separate from the application and code licence.

## Leicester 500 m square radius

The file `leicester-terraces-os.json` contains twelve generalised building polygons from the SK Building shapefile in [OS OpenMap Local](https://www.ordnancesurvey.co.uk/products/os-open-map-local), selected on 28 December 2026 from gaps in the OSM site. Contains OS data © Crown copyright and database right 2026. Available under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Coordinates in British National Grid metres. IDs are record numbers within this edition. The sample tests reconstruction and shared boundaries. It provides no independent survey or property counts.

## Leicester canal crossing

`leicester-canal.json` retains eleven OpenStreetMap ways including road bridge 4805529, path bridge 1282186702 and the underlying water. Selected from the 27 December 2026 extract for regression at 52.642022, −1.143522, 500 m square radius. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). This is a focused crossing fixture. The original Leicester and terrace fixtures remain separate.

The selected Leicester west ways in `leicester-west.json` are a 500 m square-radius regression case from an Overpass capture via Dresel, © OpenStreetMap contributors, ODbL 1.0. It includes mapped parking, parking aisles, cycleways and the brownfield parcel. It is a partial extract, unsuitable for total coverage counts.

## v1.5.3.3 partial regressions

- `open-structure.json` contains two observation wheel and support envelopes with twelve representative parts. © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright), via Dresel Overpass. The selection tests overlap handling and worker parity. It cannot reproduce the complete wheel.
- `local-access.json` contains four OS OpenMap Local SK lines from Road.shp in British National Grid and the verified class from Road.dbf. Contains OS data © Crown copyright and database right 2026. [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The edition key records both CRC values. Use for clipping and duplicate rejection, never a survey control.

## Repton Street, Leicester

`leicester-repton.json` contains ten selected OSM ways at 52.641709, −1.145496, 500 m square. The capture records the 29 December 2026 OSM base timestamp. Includes a disused industrial parcel, mapped parking, nested cycle stands and two ground-level building intersections. © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). The fixture checks import decisions and topology. It does not establish a current survey of the site.
