# AxoCad v1.3.0 development performance report

[Run 50742958673](https://github.com/Ictoaun/AxoCad/actions/runs/50742958673) compared v1.2 commit `720f7a6` and development build `33bec4d` on one Ubuntu 24.04 runner using Chromium 143.0.7499.4. The benchmark uses the default Canvas path in both versions. The [raw timings](benchmarks/v1.3.0-performance.json) and [browser report](benchmarks/v1.3.0-chromium.json) are retained here for reproducibility.

The benchmark build, before a follow-up PNG seam fix, has SHA-256 `3b5b4e405b0f6f8a07ac64316e5ae3d0f3d3f165b66be89c07d9666f3cdf59b2`.

The current standalone HTML has SHA-256 `1d4dd04d9e863e2762375c1f5ef62262f84caaec7225704f47a0a135028c85cd`. The follow-up changed PNG rendering only. Refer to the [draft PR checks](https://github.com/Ictoaun/AxoCad/pull/12/checks) for the latest repeat run.

## Measured results

The same synthetic 1 km square contains 1,024 buildings, eight roads, eight footpaths and one meadow. The terrain grid is 65×65 with 1.5× display exaggeration. At a 1440×1000 browser viewport and device scale 1, the drawing canvas occupies 1068×946 pixels. The page blocks external requests. Three fresh pages per version run in alternating order. The table shows the median across pages. Each warm frame measurement uses the median of nine calls after two warmups, or five calls after one warmup for instant shadows.

| Measurement | v1.2 | v1.3 dev | Change |
|---|---:|---:|---:|
| Synchronous OSM parse | 14.9 ms | 14.5 ms | −2.7% |
| Parse through first flat drawing | 41.6 ms | 42.2 ms | +1.4% |
| Elevation grid and derived analyses | 29.7 ms | 27.9 ms | −6.1% |
| First draped drawing after grid processing | 271.7 ms | 185.6 ms | −31.7% |
| Rotating flat frame | 22.4 ms | 20.6 ms | −8.0% |
| Rotating terrain frame | 112.0 ms | 54.4 ms | −51.4% |
| Repeated terrain frame at the same camera | 111.6 ms | 25.6 ms | −77.1% |
| Rotating terrain with instant shadows | 247.3 ms | 104.6 ms | −57.7% |
| First wind grid | 55.3 ms | 30.6 ms | −44.7% |
| Retained JavaScript heap delta | 8,438 KiB | 2,232 KiB | −73.5% |
| Retained backing store delta | 186 KiB | 1,468 KiB | +1,282 KiB |

These timings measure synchronous render calls. They exclude browser presentation latency, network time and provider availability. Small changes such as the 0.6 ms increase in initial load may reflect timing noise. Memory readings are Chrome DevTools Protocol deltas from a fresh loaded sample after forced garbage collection, taken before the extra shadow pass. Packed arrays move some storage outside the measured JavaScript heap. The two reported deltas combined fell from about 8.4 MiB to 3.6 MiB. They do not represent total browser memory.

**Large-site trial.** A second synthetic site with 4,096 buildings and 4,129 total features arrived in 14 worker batches. Worker preparation took 92.0 ms and the first flat drawing finished after 186.8 ms including preparation. Three draped rotations averaged 150.2 ms each with zero building mesh rebuilds. The exploded SVG was finite. This trial passed the stress checks, but motion at this density is still slow.

## Accuracy and regression evidence

- 24 unit checks passed. The historical byte-for-byte reconstruction check applies only to the original revision and remains skipped. The immutable Contour checksum and the tracked standalone rebuild both passed.
- All 26 Chromium checks passed with no unexpected errors. Tests covered each layer, the five [geographic fixtures](../tests/fixtures/README.md), coast direction, clipping, holes, the antimeridian, worker parity, cancellation, failed providers, callout spacing and overrides, project reload, a section profile and six analysis modes.
- The analytic fixture measured 400 m² of building area, 1,500 m² of meadow after excluding the hole, 500 m² of parking, 3,789.9 m² of road union and 3,380 m² of water. The 50% ramp returned 26.565° slope and 270° aspect. All paired runs agreed on centre elevation and the wind grid sum.
- On the 96×72 visual comparisons with the Contour reference, assembled and exploded mean channel errors were zero. Steep terrain averaged 0.0045 out of 255. On the separate full-size GPU comparison, the mean difference was 0.083 out of 255 and 0.046% of pixels changed by more than 25. Context loss and unavailable WebGL recovered to Canvas.
- A 65×65 planar ramp used 128 preview triangles. Analysis and the CAD mesh used all 8,192 triangles. Simulated plan allocation failure recovered via exact terrain pieces. SVG, 1× PNG raster and CAD group data were identical across the GPU switch. Separate checks downloaded PNG, SVG, GeoJSON, glTF, DXF, STL, OBJ with MTL and DAE.

## What changes while you work

**Loading.** For live detailed OSM responses of 300 or more elements, a self-contained Blob worker uses the existing parser. Relation members, coastline fragments and holes stay together during parsing. The worker returns up to 384 features per message while the old drawing remains intact. Abort terminates the worker. Blocked workers, unavailable offscreen masks and worker errors fall back to the same parser on the main thread. The result replaces the scene only after validation. This progressively loads features into memory, with a single switch to the finished drawing. Raw JSON decoding, backup fusion, project imports, elevation analysis and file generation still use the main thread.

**Terrain.** The overview texture uses mapped polygons and road unions without computing unused per-face intersections. It is 512 pixels wide up to a 500 m radius, 2,048 up to 1 km and 4,096 for larger map searches. Allocation failure falls back to full vector pieces. Close-up draped views above 1.6× and sites beyond the 2.5 km search range use the original full-grid vector approach. High-resolution vector views and exports can still be expensive.

**Detail.** The live surface tests strides 2, 4 and 8 only when the grid divides evenly. It checks every source elevation against the candidate triangles. The permitted projected vertical deviation is 0.32 device pixels before floating-point rounding. The grid keeps at least eight cells across when reduced. Analysis, perspective, wireframe and downloaded geometry bypass this reduction. Roads retain their original zoom-dependent styling, with viewport simplification and short-line removal disabled during export.

**PNG quality.** Print rendering draws the original, unsimplified ground rings into a separate plan texture at twice the projected raster scale, with a minimum of 1,024 pixels and at least the normal overview resolution. The print pass then uses every source terrain face. This keeps solid fills continuous across triangle edges. Perspective, allocations above 4,096 pixels per side and unavailable plan canvases use the exact vector path. Some rasterisers can still show hairlines between adjacent vector polygons at extreme zoom. SVG and CAD use the full geometric paths. A pixel regression checks the interior of solid water at 1×, 2× and 4×.

**Reuse.** The Canvas pass caches one projected surface up to 4,194,304 pixels. Building meshes and shadow coordinates use packed Float64 arrays. A layer's shadow cache is limited to 8 MiB, with larger results used only for the current draw. The live grid uses Float32 positions and Uint32 indices. Downloads work from the source geometry. Caches use object identity and relevant settings. When adding future editors, replace the affected geometry objects and primitive arrays and invalidate the scene caches. Do not mutate a cached coordinate array in place.

**Acceleration.** The optional WebGL 2 pass uses a depth buffer and an indexed terrain draw. It is restricted to compatible textured views up to 8,388,608 viewport pixels. It reuses uploaded geometry and textures across camera changes. The live renderer switches back to Canvas for unsupported views or graphics failures. The checkbox clears after context loss. Buildings, shadows, callouts and labels remain Canvas overlays. The GPU switch does not change a project, analysis or export.

## How to reproduce

Use Node.js 22 or newer with the pinned Playwright dependency. From the repository root, run

```sh
npm ci
npx playwright install chromium
npm run test:all
```

For a paired run in a clone that contains v1.2, use

```sh
npm run build
mkdir -p test-results
git show 720f7a645efca18c5d8794d2fadcbd790a297731:dist/AxoCAD.html > test-results/v1.2.html
node tests/performance.mjs test-results/v1.2.html dist/AxoCAD.html
```

The repository PR job obtains that commit by SHA and checks the HTML SHA-256 before opening it. Local `npm run benchmark` measures only the current build plus the large-site stress case. In the PR comparison the medians for initial load, flat frame, first terrain frame, rotating terrain and repeated frame must each stay below 1.5 times the reference plus 5 ms. The centre elevation and wind grid sum must match. Results are in `test-results/performance.json` and `test-results/browser-report.json`. The CI job also saves screenshots, sample exports and the verified standalone HTML.

## Remaining limits

- Headless Chromium exercises the WebGL API. It cannot establish a speedup on a particular graphics card. The performance comparison uses Canvas throughout. Test the actual browser, monitor scale and graphics driver before choosing GPU terrain for a presentation.
- A large scene can still take a noticeable time to orbit, especially with thousands of individual buildings, strong shadows or a close-up vector surface. SVG and CAD generation remain synchronous. No universal real-time frame rate is assumed.
- The heap and backing-store deltas omit browser compositor, GPU, canvas surfaces, peak process memory and temporary worker allocations. The largest 4,096² RGBA plan alone can need about 64 MiB before any driver copies.
- The five real OSM extracts are partial, frozen regression fixtures. No new mapping provider or coverage inference was introduced. Live service quality, native CAD interoperability and non-Chromium compatibility still need manual review before a stable release.
