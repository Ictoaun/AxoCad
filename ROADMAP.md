# AxoCad roadmap

Current main: **v1.5.3.1 — Mapping Accuracy & Geometry Stability**. Historical changes belong in [CHANGELOG.md](CHANGELOG.md); technical evidence remains in [docs](docs/).

## v1.5.3.2 — Hardscape & Geographical Completeness (next)

- Merge Car parks and Plaza into Hardscape: parking, paved courtyards, forecourts, plazas and other mapped hardstanding. Retain source classifications internally and migrate saved projects safely.
- Eight visible layers: Buildings, Roads, Paths, Hardscape, Green Space, Beach, Water and Rails.
- Recover missing service/access roads, paths, alleys, cycleways, rural trails, buildings, gardens and vegetation. Audit retrieval, filters, clipping and source reconciliation; evaluate independent worldwide and regional open data, including Overture and OS where applicable.
- Test Leicester 52.642647, -1.141376 and 52.642022, -1.143522 (500 m square), plus international, rural, coastal, mountainous and rail fixtures. Measure coverage against available independent evidence; preserve unknowns, never invent geography.
- Preserve stable transport geometry, bridge approaches, underlying water, fixed railway symbols, true-scale exports and existing fabrication workflows. No stage-two fabrication additions.

## v1.5.4 — Fabrication precision & printing reliability

- Trace road, path, rail and Hardscape operations from master geometry through clipping, recesses, kerf, tiling, nesting and exported files; account for omissions.
- Eliminate unintended buried/duplicate engraving and cuts; respect exposed surfaces, mixed stock, achievable recess depths, foundation protection, inserts and seating.
- Verify bridge and rail components, hybrid alignment, terrain support and registration; never manufacture presentation sleeper marks.
- Repair and validate print previews, cancellation, reopening, part/bed inspection and material changes. Independently read STL, OBJ, 3MF and DXF; check mesh integrity, minimum features, fit and dimensions.
- Retain four-stage studio, 1000 × 700 mm default stock and individual/batch controls. Require slicer and physical fit checks before production claims.

## v1.5.5 — Consolidation, optimisation & quality assurance

- Profile dense sites, memory, caches, GPU and export performance; test repeated imports and additional browsers.
- Audit remaining geometry, terrain, station, coastline, roof, bridge and manufacturing edge cases; remove redundant code without losing functionality.
- Repeat geographical, visual, CAD, fabrication, project migration and offline acceptance tests. Document unresolved limits.

## Later development

| Version | Focus |
|---|---|
| v1.6 | Environmental and site analysis |
| v1.7 | Professional CAD/BIM interoperability |
| v1.8 | Architectural presentation and drawing layouts |
| v1.9 | Reliability, accessibility and project management |
| v2.0 | Professional release, subject to acceptance |

## Standing release gates

- Preserve the byte-identical [AxoCad 1.0 baseline](baseline/AxoCad_1.0.html), standalone builds, project compatibility and architectural styling.
- Use free, appropriately licensed sources; verify attribution, availability, caching and derivative rights. Distinguish mapped, estimated and unknown geometry.
- Maintain full-resolution true-scale exports independently of camera and styling. Verify terrain, topology, clipping, water, callouts and performance.
- Use tested development branches, versioned downloads and explicit approval before merging. See [quality gates](docs/QUALITY_GATES.md), [data sources](docs/DATA_SOURCES.md) and [mapping evidence](docs/MAPPING_1_5_3_1.md).
- Do not claim survey accuracy, native CAD compatibility or physical manufacturing readiness without independent validation.
