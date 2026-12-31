# AxoCad v1.5.3.4

**Mapping, rendering and presentation refinement · development build under review.** Download [the standalone HTML](dist/AxoCAD.html) and open it locally. Start with the built-in sample, enable terrain and draping, then orbit at a low pitch. Try the Leicester access roads at **52.668003, −1.113288** with a 500 m radius and a square boundary. For the London Eye use **51.50332, −0.11957**, a 200 m radius and an oblique view from the east or west. Live sites require network access. Saved drawings and the sample work offline.

Use **Layers → Style → Drawing & edges** to choose white, transparent or custom paper. A solid terrain perimeter is on by default. Its optional fine line has a separate colour and weight. **Layers → Labels → Keep labels in place** holds the label column through camera and assembly changes. Drag the column or Shift-drag a single row in group mode. **Realign Callouts** clears manual displacements and recalculates the layout.

Try **52.641709, −1.145496**, 500 m square, for the Repton Street riverside case. [What was mapped and what remains unknown](docs/PRESENTATION_1_5_3_4.md).

The default order from top to bottom is **Buildings, Rails, Paths, Roads, Hardscape, Green Space, Beach, Water**. Pedestrian crossings take visual precedence at grade. Mapped bridge levels and both metric route profiles remain separate. Hardscape retains source classifications. Legacy projects keep their offsets, receive a combined Hardscape style and move adjacent Paths above Roads on import. Individual tree symbols can be hidden independently of the ground.

In **Layers → Style → Rail symbols**, spacing follows track distance in metres. Weight and tick length stay in drawing pixels. In Great Britain the automatic OS comparison can transfer up to 96 MB of compressed members per grid square. See [test evidence and limits](docs/PRESENTATION_1_5_3_4.md) and the [fabrication guide](docs/FABRICATION_1_5_2.md).

Generate architectural site maps, analyse the landscape and export editable 1:1 CAD plans, assembled models and scaled fabrication profiles. This development build retains the [v1.3.3 mapping improvements](docs/MAPPING_1_3_3.md) and [immutable AxoCad 1.0 baseline](baseline/AxoCad_1.0.html). Start with the [v1.4.1 fabrication guide](docs/FABRICATION_1_4_1.md) for examples, measurements and manual checks. See the [v1.4.0 CAD notes](docs/CAD_1_4_0.md) for the underlying drawing conventions.

[Geographical quality and measured changes](docs/GEOGRAPHY_1_5_0.md) · Check estimated dimensions and missing source evidence before relying on exports.

[3D printing and hybrid guide](docs/PRINTING_1_5_1.md) · Open **Fabricate → Manufacturing method** to choose Laser cutting, 3D printing or Laser + 3D printing. Review bed fit, material, minimum features and supports in your slicer. For a hybrid model set up the laser stack first.

## Fabrication studio

In **Model → Surface treatments**, choose which features to engrave, score, cut or form from separate stock. **Cut one ply** follows the exposed surface. Recesses use whole plies and show the achievable depth. Trace the floor only when you want a second operation there. Water, buildings and bridge components have their own settings.

Use **Parts** to isolate printable meshes, search by role or bed and apply a material to the selected part or matching group. Drag to orbit, Shift-drag to pan and scroll to zoom. **Fit** keeps the viewing direction. **Reset** restores the original view.

New models use **1000 mm wide × 700 mm high** landscape stock. Open a project to keep its own dimensions. Presets reset settings. The model width controls site scale. Changing sheet size changes packing.

- **Layers** lists numbered parts in assembly order. Filter to the stack or separate components. Select a number to isolate it. Change multiple materials or thicknesses before applying once. Details sets colour, stock, kerf, grain and role defaults. Individual settings take precedence. Split plies use the parent settings.
- **Sheets** displays nested stock. Search by sheet, material or part and use the arrows beneath the preview. Select Stock to reassign those pieces and repack. The assignment follows pieces across renumbering. Changing a plate or subdivision can invalidate it. Review any warnings and use the placement schedule for tile stock. Change thickness and kerf in Layers before specifying sheet stock.
- **Export** distinguishes checks, the complete package and an individual selected view. Review warnings, including any unpacked parts. A partial layout needs larger stock or tiling. Isolated previews show toolpaths and assembly previews show nominal parts. Test cut and dry fit before production.

## Export a site
- For a drawing, choose 1:1 metres or millimetres in CAD & 3D modelling. Use DXF for complete closed rings or DWG for AutoCAD 2000 exchange. Check the scale against a known dimension.
- For separate building objects, enable **OBJ · separate source buildings** and keep the accompanying MTL.
- For a physical model, open **Fabricate**. Start with **Urban relief** or **Riverfront** for flat ground with physical depth. For a landscape, load elevations in Analysis and use the Terrain or Exhibition preset.
- Follow **Model → Layers → Sheets → Export**. Changes refresh the preview automatically. Review sections, individual plates, materials, tiles and stock layouts. The ZIP includes DXF, SVG, a PDF guide, validation and schedules. Test fit a small area before production.
- For site analysis or presentation, continue using the existing map, layer, camera, callout and sheet workflows.

## Use
Open [dist/AxoCAD.html](dist/AxoCAD.html) in a browser. The standalone build has no npm runtime dependency. A live site fetch needs internet access; saved projects and the sample site work offline. Unknown surfaces stay neutral.

Canvas is the default. To try the optional WebGL 2 terrain pass, open **Analysis → 3D Topography → GPU terrain** with a terrain surface visible. The label beside the checkbox shows the active renderer. See [performance results, fallback behaviour and limits](docs/PERFORMANCE.md).

## Develop
Install Node.js 22+; run:
```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
# or, after browser installation:
npm run test:all
```
`npm run build` creates the canonical HTML and a byte-identical versioned download, currently `dist/AxoCad_v1.5.3.4.html`. Build dependencies are locked in package-lock.json. They share classic-script scope and initialization order intentionally. Original bytes in `baseline/` must never be edited. `CHECK_BASELINE=1 npm test` applies only to the initial reconstruction revision.

CI verifies the built artifact and baseline checksum, exercises actual Chromium, offline fixtures, visual comparisons, geometry, analysis and exports, and uploads test evidence and standalone HTML. Test and release procedures: [quality gates](docs/QUALITY_GATES.md). Review [data sources and licensing](docs/DATA_SOURCES.md) before distribution, especially commercial use. [Geographic fixtures](tests/fixtures/README.md) and [roadmap](ROADMAP.md) document coverage and limitations. No project-wide code licence has been selected.

Use feature branches and pull requests; keep main stable. Stable release publication is manual after all acceptance checks. See [changelog](CHANGELOG.md).
