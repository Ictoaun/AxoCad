# AxoCad roadmap

Main includes #24 and #25. The v1.5.3.4 presentation and mapping changes are on a review branch. See [validation and residual risks](docs/PRESENTATION_1_5_3_4.md).

## v1.5.3.4 — Check before merging

- Inspect the front rim on native desktop and mobile GPUs at grazing angles and at high zoom. Compare print output with the live view and profile dense sites on real hardware.
- Verify current use of the west Leicester parcel and individual house outlines using appropriately licensed independent evidence. Keep unresolved boundaries neutral.
- Validate unusual structures, paths over roads and legacy Hardscape migrations on saved projects. Check automatic provider access under normal browser policies.
- Require a green final commit and manual approval before merging. Keep v1.5.4 on hold.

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
