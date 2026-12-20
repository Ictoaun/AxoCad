# AxoCad
Architectural exploded axonometric site mapping. Version: 1.0.0 (development). Immutable baseline: Atlas Contour (20 December 2026).

## Development
Install Node.js 22+, then run `npm test` and open `dist/AxoCAD.html`. No npm dependencies are needed for the initial build. `CHECK_BASELINE=1 npm test` verifies byte-for-byte reconstruction on the initial revision (PowerShell: `$env:CHECK_BASELINE='1'; npm test`). The original is in `baseline/`; never edit it. The source is split into ordered classic-script sections and CSS/template; these are not yet isolated ES modules. Shared scope and initialization order are intentionally preserved. CI builds the standalone HTML and uploads it as an artifact. Network map services still require internet access.

Use feature branches and pull requests; keep main stable. Browser and CAD regression suites are future work, not covered by the initial syntax checks. Review data and dependency licensing before public distribution. No project-wide license has been selected.
