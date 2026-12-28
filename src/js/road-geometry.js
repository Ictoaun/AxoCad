    // =========================================================================
    // 4. SEAMLESS BOOLEAN SDF ROAD UNION ENGINE (FIXES SKETCHUP ROADS!)
    // =========================================================================
    function distPtToSeg(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
      if (len2 < 1e-9) return Math.hypot(px - x1, py - y1);
      const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function rdpOpen(pts, eps) {
      if (pts.length <= 2) return pts;
      const a = pts[0], b = pts[pts.length - 1];
      let maxD = -1, idx = 0;
      for (let i = 1; i < pts.length - 1; i++) {
        const d = distPtToSeg(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]);
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > eps) {
        const left = rdpOpen(pts.slice(0, idx + 1), eps);
        const right = rdpOpen(pts.slice(idx), eps);
        return left.slice(0, -1).concat(right);
      }
      return [a, b];
    }

    function rdpClosed(pts, eps) {
      if (pts.length <= 5) return pts;
      let maxD = -1, far = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
        if (d > maxD) { maxD = d; far = i; }
      }
      if (far === 0) return pts;
      const half1 = rdpOpen(pts.slice(0, far + 1), eps);
      const half2 = rdpOpen(pts.slice(far).concat([pts[0]]), eps);
      const out = half1.slice(0, -1).concat(half2.slice(0, -1));
      return out.length >= 4 ? out : pts;
    }

    /**
     * Intersects a road SDF with the site plate while it is still a distance field.
     * Positive values are outside; max(roadSdf, plateSdf) performs a true SDF
     * intersection. This guarantees road contours close at the actual site edge,
     * rather than creating open rings that later become filled colour plates.
     */
    function clipRoadSDFToPlate(sdf, G, minCoord, span, shape = "square", halfExtent = 48) {
      const cell = span / (G - 1);
      for (let r = 0; r < G; r++) {
        const y = minCoord + r * cell, row = r * G;
        for (let c = 0; c < G; c++) {
          const x = minCoord + c * cell;
          const plateDistance = shape === "circle"
            ? Math.hypot(x, y) - halfExtent
            : Math.max(Math.abs(x) - halfExtent, Math.abs(y) - halfExtent);
          const i = row + c;
          if (plateDistance > sdf[i]) sdf[i] = plateDistance;
        }
      }
      return sdf;
    }

    /** Computes exact signed-distance field of all capsule road segments into a Float32Array. */
    function rasterizeRoadSDF(segs, G, minCoord, span) {
      const sdf = new Float32Array(G * G).fill(1e6);
      if (!segs.length) return sdf;
      const cell = span / (G - 1);
      const invCell = 1 / cell;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        // Prevent sub-pixel dotted aliasing on ultra-narrow footpaths
        const hw = Math.max(s.hw, cell * 0.62);
        const pad = hw + cell * 2.0;
        const c0 = clamp(Math.floor((Math.min(s.x1, s.x2) - pad - minCoord) * invCell), 0, G - 1);
        const c1 = clamp(Math.ceil((Math.max(s.x1, s.x2) + pad - minCoord) * invCell), 0, G - 1);
        const r0 = clamp(Math.floor((Math.min(s.y1, s.y2) - pad - minCoord) * invCell), 0, G - 1);
        const r1 = clamp(Math.ceil((Math.max(s.y1, s.y2) + pad - minCoord) * invCell), 0, G - 1);

        const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len2 = dx * dx + dy * dy;
        for (let r = r0; r <= r1; r++) {
          const py = minCoord + r * cell;
          const rowOff = r * G;
          for (let c = c0; c <= c1; c++) {
            const px = minCoord + c * cell;
            let dist;
            if (len2 < 1e-9) dist = Math.hypot(px - s.x1, py - s.y1);
            else {
              const t = clamp(((px - s.x1) * dx + (py - s.y1) * dy) / len2, 0, 1);
              dist = Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
            }
            const d = dist - hw;
            if (d < sdf[rowOff + c]) sdf[rowOff + c] = d;
          }
        }
      }
      return sdf;
    }

    /** Exact Marching Squares zero-isosurface extraction with guaranteed closed oriented rings. */
    function extractSDFContours(sdf, G, minCoord, span) {
      const cell = span / (G - 1);
      const hEdgeId = (r, c) => r * G + c;                 // horizontal edge between (r,c)-(r,c+1)
      const vEdgeId = (r, c) => G * G + r * G + c;         // vertical edge between (r,c)-(r+1,c)
      const interp = (a, b) => Math.abs(b - a) < 1e-7 ? 0.5 : clamp((0 - a) / (b - a), 0.01, 0.99);

      const coords = new Map();
      const adj = new Map(); // fromEdgeId -> [toEdgeId, ...]

      const addEdgePt = (id, x, y) => { if (!coords.has(id)) coords.set(id, [x, y]); };
      const addDirSeg = (fromId, toId) => {
        if (fromId === toId) return;
        let list = adj.get(fromId);
        if (!list) { list = []; adj.set(fromId, list); }
        list.push(toId);
      };

      for (let r = 0; r < G - 1; r++) {
        const y0 = minCoord + r * cell, y1 = y0 + cell;
        for (let c = 0; c < G - 1; c++) {
          const x0 = minCoord + c * cell, x1 = x0 + cell;
          const v0 = sdf[r * G + c], v1 = sdf[r * G + c + 1];
          const v2 = sdf[(r + 1) * G + c + 1], v3 = sdf[(r + 1) * G + c];
          const mask = (v0 <= 0 ? 8 : 0) | (v1 <= 0 ? 4 : 0) | (v2 <= 0 ? 2 : 0) | (v3 <= 0 ? 1 : 0);
          if (mask === 0 || mask === 15) continue;

          const eT = hEdgeId(r, c), eR = vEdgeId(r, c + 1), eB = hEdgeId(r + 1, c), eL = vEdgeId(r, c);
          if ((v0 <= 0) !== (v1 <= 0)) addEdgePt(eT, x0 + interp(v0, v1) * cell, y0);
          if ((v1 <= 0) !== (v2 <= 0)) addEdgePt(eR, x1, y0 + interp(v1, v2) * cell);
          if ((v2 <= 0) !== (v3 <= 0)) addEdgePt(eB, x1 - interp(v2, v3) * cell, y1);
          if ((v3 <= 0) !== (v0 <= 0)) addEdgePt(eL, x0, y1 - interp(v3, v0) * cell);

          // Oriented so INSIDE (sdf <= 0) is strictly on the LEFT in (x right, y down) coords
          switch (mask) {
            case 8: addDirSeg(eL, eT); break;
            case 4: addDirSeg(eT, eR); break;
            case 2: addDirSeg(eR, eB); break;
            case 1: addDirSeg(eB, eL); break;
            case 7: addDirSeg(eT, eL); break;
            case 11: addDirSeg(eR, eT); break;
            case 13: addDirSeg(eB, eR); break;
            case 14: addDirSeg(eL, eB); break;
            case 12: addDirSeg(eL, eR); break;
            case 3: addDirSeg(eR, eL); break;
            case 9: addDirSeg(eB, eT); break;
            case 6: addDirSeg(eT, eB); break;
            case 10: {
              const center = (v0 + v1 + v2 + v3) * 0.25;
              if (center <= 0) { addDirSeg(eL, eB); addDirSeg(eR, eT); }
              else { addDirSeg(eL, eT); addDirSeg(eR, eB); }
              break;
            }
            case 5: {
              const center = (v0 + v1 + v2 + v3) * 0.25;
              if (center <= 0) { addDirSeg(eT, eL); addDirSeg(eB, eR); }
              else { addDirSeg(eT, eR); addDirSeg(eB, eL); }
              break;
            }
          }
        }
      }

      const loops = [];
      for (const [startEdge, list] of adj.entries()) {
        while (list.length > 0) {
          const pts = [];
          let cur = startEdge, closed = false;
          let guard = coords.size + 1;
          while (guard-- > 0) {
            const p = coords.get(cur);
            if (p) pts.push(p);
            const outs = adj.get(cur);
            if (!outs || !outs.length) break;
            const next = outs.pop();
            if (next === startEdge) { closed = true; break; }
            cur = next;
          }
          // Never close an open contour by implication. An incomplete chain is
          // discarded instead of becoming a spurious filled road polygon.
          if (closed && pts.length >= 4) {
            const simp = rdpClosed(pts, cell * 0.22);
            const area = Math.abs(signedPolyArea(simp));
            if (simp.length >= 3 && area > cell * cell * 1.1 && isSimpleRing(simp)) {
              loops.push(simp);
            }
          }
        }
      }
      return loops;
    }

    /** Returns a stable point strictly inside a ring (works for concave rings too). */
    function getRingInteriorProbe(ring) {
      if (!Array.isArray(ring) || ring.length < 3) return null;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      ring.forEach(p => { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
      if (!(maxX > minX && maxY > minY)) return null;
      // Scan a series of interior rows and select the widest valid inside interval.
      let best = null, bestWidth = -Infinity;
      for (let row = 1; row < 64; row++) {
        const y = minY + (maxY - minY) * row / 64, xs = [];
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[j], b = ring[i];
          if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
            xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
          }
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const w = xs[i + 1] - xs[i];
          if (w <= bestWidth || w <= 1e-7) continue;
          const p = [(xs[i] + xs[i + 1]) * 0.5, y];
          if (pointInPoly(p[0], p[1], ring)) { best = p; bestWidth = w; }
        }
      }
      if (best) return best;
      // Fallback to the area centroid only when it is inside the actual ring.
      let crossSum = 0, cx = 0, cy = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], cross = a[0] * b[1] - b[0] * a[1];
        crossSum += cross; cx += (a[0] + b[0]) * cross; cy += (a[1] + b[1]) * cross;
      }
      if (Math.abs(crossSum) > 1e-9) {
        const p = [cx / (3 * crossSum), cy / (3 * crossSum)];
        if (pointInPoly(p[0], p[1], ring)) return p;
      }
      return null;
    }

    /** Clips a polygon-with-holes hierarchy to the [-50, 50] plate border & bridges holes safely. */
    function buildPolygonsWithHoles(loops, clipRect = null) {
      if (!loops || !loops.length) return [];
      const items = loops.map(ring => {
        if (!Array.isArray(ring) || ring.length < 3) return null;
        const sourceRing = ensureCCW(ring);
        const probe = getRingInteriorProbe(sourceRing);
        if (!probe) return null;
        const area = Math.abs(signedPolyArea(sourceRing));
        if (area < 1e-5) return null;
        return { sourceRing, probe, area, clipped: null, children: [], parent: null, depth: 0 };
      }).filter(Boolean).sort((a, b) => b.area - a.area);

      // Determine topology on the original rings, before clipping to the site plate.
      for (let i = 0; i < items.length; i++) {
        let bestParent = null;
        for (let j = i - 1; j >= 0; j--) {
          if (items[j].area <= items[i].area) continue;
          if (pointInPoly(items[i].probe[0], items[i].probe[1], items[j].sourceRing)) {
            if (!bestParent || items[j].area < bestParent.area) bestParent = items[j];
          }
        }
        if (bestParent) {
          items[i].parent = bestParent;
          items[i].depth = bestParent.depth + 1;
          bestParent.children.push(items[i]);
        }
      }

      if (clipRect) {
        items.forEach(it => {
          const clipped = clipPolygonToConvex(it.sourceRing, clipRect);
          it.clipped = clipped.length >= 3 && Math.abs(signedPolyArea(clipped)) > 1e-5 ? ensureCCW(clipped) : null;
        });
      } else items.forEach(it => { it.clipped = it.sourceRing; });

      const out = [];
      items.forEach(it => {
        if (it.depth % 2 !== 0 || !it.clipped) return;
        const holes = [];
        it.children.forEach(ch => {
          if (!ch.clipped) return;
          // Hole contours that have opened onto the clipped plate edge are not a
          // valid inner ring for a CAD face; omit them rather than creating a bad face.
          const inside = ch.clipped.every(p => pointInPoly(p[0], p[1], it.clipped));
          if (inside) holes.push([...ensureCCW(ch.clipped)].reverse());
        });
        out.push({ outer: ensureCCW(it.clipped), holes });
      });
      return out;
    }

    /** Bridges interior hole rings into an outer CCW ring using rightmost-vertex horizontal ray visibility. */
    function bridgeHolesIntoOuter(outerCCW, holesCW) {
      let poly = ensureCCW(outerCCW).map(p => [p[0], p[1]]);
      if (!holesCW || !holesCW.length) return poly;

      const sortedHoles = holesCW.map(h => {
        let maxX = -Infinity, maxIdx = 0;
        h.forEach((p, i) => { if (p[0] > maxX) { maxX = p[0]; maxIdx = i; } });
        return { ring: h.map(p => [p[0], p[1]]), maxX, maxIdx };
      }).sort((a, b) => b.maxX - a.maxX);

      const segIntersect = (a, b, c, d) => {
        const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
        const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
        const denom = cross(r, s);
        if (Math.abs(denom) < 1e-10) return false;
        const ca = [c[0] - a[0], c[1] - a[1]];
        const t = cross(ca, s) / denom, u = cross(ca, r) / denom;
        return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
      };

      const isVisible = (a, b, ring) => {
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length;
          if (segIntersect(a, b, ring[i], ring[j])) return false;
        }
        return true;
      };

      for (const h of sortedHoles) {
        const m = h.ring[h.maxIdx];
        // Find nearest visible outer vertex with x >= m.x - 1e-5 (fallback: nearest visible overall)
        let bestIdx = -1, bestDist = Infinity;
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i];
          if (p[0] < m[0] - 1e-4) continue;
          const d = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2;
          if (d < bestDist && isVisible(m, p, poly)) { bestDist = d; bestIdx = i; }
        }
        if (bestIdx < 0) {
          for (let i = 0; i < poly.length; i++) {
            const d = (poly[i][0] - m[0]) ** 2 + (poly[i][1] - m[1]) ** 2;
            if (d < bestDist && isVisible(m, poly[i], poly)) { bestDist = d; bestIdx = i; }
          }
        }
        if (bestIdx < 0) continue;

        const rotatedHole = [];
        for (let k = 0; k < h.ring.length; k++) rotatedHole.push(h.ring[(h.maxIdx + k) % h.ring.length]);
        const nextPoly = [
          ...poly.slice(0, bestIdx + 1),
          ...rotatedHole,
          rotatedHole[0],
          poly[bestIdx],
          ...poly.slice(bestIdx + 1)
        ];
        poly = nextPoly;
      }
      return poly;
    }

    /**
     * Collects all road & footpath segments from layers and builds seamless non-overlapping
     * boolean-unioned polygon hierarchies! Footpaths are subtracted against carriageways so
     * they terminate cleanly at curb lines without ever overlapping intersections.
     */
    function getUnifiedRoadSurfaces(physicalWidth,groundOnly=false) {
      const mps = getMetersPerSlab();
      const ws = physicalWidth ?? (state.roadWidthScale || 1.0);
      const roadLayers = state.layers.filter(l => l.visible && (l.kind === "road" || l.kind === "footpath"));
      // Geometry-sensitive signature: counts alone allowed a stale road union to
      // survive coordinate edits, width edits and same-count layer replacement.
      let sig = 2166136261;
      const mix = value => { const str = String(value); for (let i = 0; i < str.length; i++) { sig ^= str.charCodeAt(i); sig = Math.imul(sig, 16777619); } };
      mix(groundOnly);mix(state.siteRadiusM); mix(state.siteClipShape || "square"); mix(ws);
      roadLayers.forEach(l => { mix(l.name); mix(l.kind); l.primitives.forEach(p => { mix(p.type);mix(!!p.bridge); mix(p.widthM || p.w || 0); if (p.type === "line") { mix(p.x1); mix(p.y1); mix(p.x2); mix(p.y2); } else if (Array.isArray(p.points)) p.points.forEach(q => { mix(q[0]); mix(q[1]); }); }); });
      const key = `${state.siteRadiusM}|${ws.toFixed(2)}|${sig >>> 0}`;
      if (cachedRoadUnion && cachedRoadUnion.key === key) return cachedRoadUnion;

      const carriageSegs = [], footSegs = [];
      const pushSegs = (arr, x1, y1, x2, y2, hwSlab) => {
        if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) arr.push({ x1, y1, x2, y2, hw: hwSlab });
      };

      roadLayers.forEach(l => {
        l.primitives.forEach(p => {
          if(groundOnly&&p.bridge)return;
          const defaultM = l.kind === "footpath" ? 1.8 : (p.widthM || (p.w ? p.w * 4.4 : 4.8));
          const widthM = (p.widthM || defaultM) * ws;
          const hwSlab = (widthM * 0.5) / mps;
          const target = (l.kind === "footpath" || p.isFootpath) ? footSegs : carriageSegs;

          if (p.type === "line") {
            pushSegs(target, p.x1, p.y1, p.x2, p.y2, hwSlab);
          } else if (p.type === "polyline" && Array.isArray(p.points) && p.points.length >= 2) {
            for (let i = 0; i < p.points.length - 1; i++) {
              pushSegs(target, p.points[i][0], p.points[i][1], p.points[i + 1][0], p.points[i + 1][1], hwSlab);
            }
          }
        });
      });

      // Resolve carriageways at approximately 1.1 m per SDF cell. Narrow residential
      // streets were only 2–3 cells wide in the old 2.2 m grid, producing jagged edges,
      // inconsistent road widths and fragile contours at closely spaced junctions.
      const physicalSpanM = 104 * mps;
      let G = clamp(Math.ceil(physicalSpanM / 1.1) + 1, 513, 2049);
      if (G % 2 === 0) G++;
      const minCoord = -52, span = 104;
      const clipShape = state.siteClipShape === "circle" ? "circle" : "square";

      const sdfCar = carriageSegs.length ? rasterizeRoadSDF(carriageSegs, G, minCoord, span) : null;
      const sdfFoot = footSegs.length ? rasterizeRoadSDF(footSegs, G, minCoord, span) : null;

      // First subtract carriageways from paths, then intersect both networks with
      // the plate's signed-distance field. Doing this before contour extraction keeps
      // clipped blocks and junctions topologically closed.
      if (sdfFoot && sdfCar) {
        for (let i = 0; i < sdfFoot.length; i++) sdfFoot[i] = Math.max(sdfFoot[i], -sdfCar[i]);
      }
      if (sdfCar) clipRoadSDFToPlate(sdfCar, G, minCoord, span, clipShape, 48);
      if (sdfFoot) clipRoadSDFToPlate(sdfFoot, G, minCoord, span, clipShape, 48);

      let carriagePolys = [];
      if (sdfCar) {
        const carLoops = extractSDFContours(sdfCar, G, minCoord, span);
        // The contours already include the site boundary; do not clip a second time.
        carriagePolys = buildPolygonsWithHoles(carLoops);
      }

      let footPolys = [];
      if (sdfFoot) {
        const footLoops = extractSDFContours(sdfFoot, G, minCoord, span);
        footPolys = buildPolygonsWithHoles(footLoops);
      }

      cachedRoadUnion = { carriagePolys, footPolys, key };
      return cachedRoadUnion;
    }

    /**
     * Scanline tessellation for concave polygons and polygons with holes.
     * Even-odd fill is evaluated across every ring, so holes and islands remain
     * truly empty in the exported mesh. Returns coordinate triangles, not indices.
     */
    function triangulatePolygonWithHoles(outerRing, holeRings = []) {
      const cleanRing = raw => {
        if (!Array.isArray(raw)) return [];
        const out = [];
        raw.forEach(pt => {
          if (!Array.isArray(pt) || !Number.isFinite(Number(pt[0])) || !Number.isFinite(Number(pt[1]))) return;
          const q = [Number(pt[0]), Number(pt[1])], prev = out[out.length - 1];
          if (!prev || Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 1e-8) out.push(q);
        });
        if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-8) out.pop();
        return out.length >= 3 ? out : [];
      };
      const rings = [outerRing, ...(holeRings || [])].map(cleanRing).filter(r => r.length >= 3);
      if (!rings.length) return [];
      const ys = rings.flatMap(r => r.map(p => p[1])).sort((a, b) => a - b).filter((y, i, arr) => !i || Math.abs(y - arr[i - 1]) > 1e-8);
      const triangles = [];
      const addTriangle = (a, b, c) => {
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(cross) < 1e-9) return;
        triangles.push(cross > 0 ? [a, b, c] : [a, c, b]);
      };
      const edgeXAt = (edge, y) => {
        const dy = edge.b[1] - edge.a[1];
        if (Math.abs(dy) < 1e-12) return (edge.a[0] + edge.b[0]) * 0.5;
        return edge.a[0] + ((y - edge.a[1]) / dy) * (edge.b[0] - edge.a[0]);
      };
      for (let band = 0; band < ys.length - 1; band++) {
        const y0 = ys[band], y1 = ys[band + 1];
        if (y1 - y0 < 1e-8) continue;
        const ym = (y0 + y1) * 0.5, crossings = [];
        rings.forEach(ring => {
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            if ((a[1] <= ym && b[1] > ym) || (b[1] <= ym && a[1] > ym)) {
              const edge = { a, b };
              crossings.push({ x: edgeXAt(edge, ym), edge });
            }
          }
        });
        crossings.sort((a, b) => a.x - b.x);
        if (crossings.length < 2 || crossings.length % 2 !== 0) continue;
        for (let i = 0; i + 1 < crossings.length; i += 2) {
          const left = crossings[i].edge, right = crossings[i + 1].edge;
          const q0 = [edgeXAt(left, y0), y0], q1 = [edgeXAt(right, y0), y0];
          const q2 = [edgeXAt(right, y1), y1], q3 = [edgeXAt(left, y1), y1];
          addTriangle(q0, q1, q2);
          addTriangle(q0, q2, q3);
        }
      }
      return triangles;
    }

    /** Clips a 2D polygon against the terrain grid cells so draped roads smoothly conform to hills. */
    function clipPolyToTerrainGrid(polyCCW, gridSize) {
      const cell = 100 / (gridSize - 1);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      polyCCW.forEach(p => { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; });
      const c0 = clamp(Math.floor((minX + 50) / cell), 0, gridSize - 2);
      const c1 = clamp(Math.floor((maxX + 50) / cell), 0, gridSize - 2);
      const r0 = clamp(Math.floor((minY + 50) / cell), 0, gridSize - 2);
      const r1 = clamp(Math.floor((maxY + 50) / cell), 0, gridSize - 2);

      const pieces = [];
      for (let r = r0; r <= r1; r++) {
        const y0 = -50 + r * cell, y1 = y0 + cell;
        for (let c = c0; c <= c1; c++) {
          const x0 = -50 + c * cell, x1 = x0 + cell;
          // A triangle contained in a cell and on one side of its diagonal
          // needs no box or face intersections. Never merge across a ridge.
          const contained=minX>=x0&&maxX<=x1&&minY>=y0&&maxY<=y1;
          const lower=y0-x0;
          const upperFace=contained&&polyCCW.every(q=>q[1]-q[0]<=lower);
          if(upperFace||(contained&&polyCCW.every(q=>q[1]-q[0]>=lower))){
            const p=polyCCW.slice();
            if(Math.abs(signedPolyArea(p))>1e-6){
              p.faceId=2*(r*(gridSize-1)+c)+(upperFace?0:1);
              pieces.push(p);
            }
            continue;
          }
          const box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
          const cp = clipPolygonToConvex(polyCCW, box);
          if(cp.length<3)continue;
          for(const [k,tri] of [[0,[box[0],box[1],box[2]]],[1,[box[0],box[2],box[3]]]]){
            const p=clipPolygonToConvex(cp,tri);
            if(p.length>=3&&Math.abs(signedPolyArea(p))>1e-6){
              // Non-index metadata is used by the depth-ordered viewport renderer.
              p.faceId=2*(r*(gridSize-1)+c)+k;pieces.push(p);
            }
          }
        }
      }
      return pieces;
    }

    // Grid-conforming geometry shared by the viewport, SVG and CAD exporters.
    const buildingDatumCache=new WeakMap();
    let groundBucketCache=null;
    function calloutGutter(w){return Math.min(270,Math.max(125,w*0.24));}
    function explodedTerrainBase(){
      const t=state.terrain;
      return state.explosion>0&&t.enabled&&t.showMesh&&t.heightsM?Math.max(0,(t.maxM-t.minM)*(t.reliefScale??1)/getMetersPerSlab())+3:0;
    }
    function drapePieces(p,N){
      renderStats.clippedFeatures++;
      const parts=[];
      for(const tri of triangulatePolygonWithHoles(p.points||p.outer,p.holes||[]))
        parts.push(...clipPolyToTerrainGrid(ensureCCW(tri),N));
      return parts;
    }
    function terrainSegmentPoints(a,b,N){
      const cell=100/(N-1),dx=b[0]-a[0],dy=b[1]-a[1],ts=[0,1];
      const crossings=(v,d,base,step)=>{if(Math.abs(d)<1e-9)return;let lo=Math.min(v,v+d),hi=Math.max(v,v+d);
        for(let k=Math.ceil((lo-base)/step);k<=Math.floor((hi-base)/step);k++){
          const t=(base+k*step-v)/d;if(t>1e-8&&t<1-1e-8)ts.push(t);
        }};
      crossings(a[0],dx,-50,cell);crossings(a[1],dy,-50,cell);
      // Every NW-SE face edge lies on y-x=k*cell.
      crossings(a[1]-a[0],dy-dx,0,cell);
      return ts.sort((a,b)=>a-b).filter((t,i,s)=>i===0||t-s[i-1]>1e-8).map(t=>[a[0]+dx*t,a[1]+dy*t]);
    }
    function terrainBuildingDatum(p,physical=false){
      const t=state.terrain;
      let datum=buildingDatumCache.get(p);
      if(!datum||datum.heights!==t.heightsM||datum.radius!==state.siteRadiusM||
        datum.points!==p.points||datum.holes!==p.holes||datum.grid!==t.gridSize){
        // Physical extrema are independent of visual exaggeration. Compute
        // once and share with solar, wind, section, viewport and CAD consumers.
        let min=Infinity,max=-Infinity;
        const scan=q=>{
          const z=sampleTerrainPhysicalSlabZ(q[0],q[1]);
          min=Math.min(min,z);max=Math.max(max,z);
        };
        for(const poly of drapePieces(p,t.gridSize))for(const q of poly)scan(q);
        if(!Number.isFinite(max))for(const q of p.points||[])scan(q);
        datum={min:Number.isFinite(min)?min:0,max:Number.isFinite(max)?max:0,
          heights:t.heightsM,radius:state.siteRadiusM,points:p.points,holes:p.holes,grid:t.gridSize};
        buildingDatumCache.set(p,datum);
      }
      if(physical)return datum;
      const scale=t.enabled?(t.reliefScale??1):0;
      if(datum.scale!==scale){
        datum.scale=scale;
        const a=datum.min*scale,b=datum.max*scale;
        datum.display={min:Math.min(a,b),max:Math.max(a,b)};
      }
      return datum.display;
    }
    function conformBuildingWalls(walls,p){
      if((p.minH||0)>0.05)return;
      const datum=terrainBuildingDatum(p).max, foundations=[];
      for(const f of walls){
        const a=f.pts3[0],b=f.pts3[1];
        const bottom=terrainSegmentPoints(a,b,state.terrain.gridSize).map(([x,y])=>[x,y,sampleTerrainSlabZ(x,y)-0.015]);
        if(bottom.some(q=>datum-q[2]>0.05)){
          const aTop=[a[0],a[1],datum],bTop=[b[0],b[1],datum];
          foundations.push({...f,pts3:[...bottom,bTop,aTop],foundation:true,subtle:true});
          f.pts3=[aTop,bTop,...f.pts3.slice(2)];
        }else f.pts3=[...bottom,...f.pts3.slice(2)];
      }
      walls.push(...foundations);
    }
    function terrainFeatureFill(l,p,theme){
      if(l.customColor)return l.fill||l.color||theme.terrainBase;
      return ({green:p.fill||theme.defaultGreen,water:theme.defaultWater,beach:theme.defaultBeach,parking:theme.parkingSurface,plaza:theme.defaultPlaza,rail:theme.railSurface,road:theme.roadSurface,footpath:theme.footpathSurface})[l.kind]||p.fill||l.fill||l.color||theme.terrainBase;
    }
    function getDrapedGroundBuckets(layers,vector=true){
      const N=state.terrain.gridSize, signature=[N,state.siteRadiusM,state.siteClipShape,state.extrude,state.roadWidthScale,...layers.flatMap(l=>[l,l.primitives,l.primitives.length,l.extrude])];
      if(groundBucketCache&&signature.length===groundBucketCache.sig.length&&signature.every((v,i)=>v===groundBucketCache.sig[i])){
        return prepareGroundFaces(groundBucketCache.buckets,N,vector);
      }
      const buckets=new Map();buckets.plan=[];
      const add=(layer,p)=>buckets.plan.push({layer,p});
      const union=layers.some(l=>["road","footpath"].includes(l.kind))?getUnifiedRoadSurfaces(undefined,true):null;
      for(const l of layers){
        if(l.kind==="rail"){
          const track={...l,primitives:l.primitives.filter(p=>!p.bridge&&!p.referenceOnly)};
          for(const [points,...holes] of cadTransport([track],cadSitePlate()).rail)add(l,{type:"poly",points,holes});
          continue;
        }
        for(const p of l.primitives)if(!p.bridge&&p.type==="poly"&&!(p.h&&l.extrude&&state.extrude))add(l,p);
        if(!union||!["road","footpath"].includes(l.kind))continue;
        const polys=l.kind==="road"?union.carriagePolys:union.footPolys;
        for(const p of polys)add(l,p);
        if(!polys.length){
          for(const p of l.primitives){
            if(p.bridge)continue;
            const pts=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.type==="polyline"?p.points:null;
            if(!pts)continue;
            const half=(p.widthM||(l.kind==="road"?4.8:1.8))*(state.roadWidthScale||1)/(2*getMetersPerSlab());
            for(let i=1;i<pts.length;i++){
              const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<1e-5)continue;
              const nx=-dy/len*half,ny=dx/len*half;
              const ring=clipPolygonToConvex(ensureCCW([[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]]),buildClipPolygon(48,state.siteClipShape));
              if(ring.length>=3)add(l,{points:ring});
            }
          }
        }
      }
      buckets.layers=[...new Set(buckets.plan.map(item=>item.layer))];
      groundBucketCache={sig:signature,buckets};
      return prepareGroundFaces(buckets,N,vector);
    }
    function prepareGroundFaces(buckets,N,vector){
      // The colour texture only needs plan geometry. Build face intersections
      // on demand for close-up vector rendering and presentation exports.
      if(vector&&!buckets.ready){
        for(const {layer,p} of buckets.plan)for(const poly of drapePieces(p,N)){
          let list=buckets.get(poly.faceId);
          if(!list)buckets.set(poly.faceId,list=[]);
          list.push({layer,p,poly});
        }
        buckets.ready=true;
      }
      return buckets;
    }
    let drapedTextureCache=null;
    function terrainAreaStyle(layer,p,theme,analysis){
      const fill=terrainFeatureFill(layer,p,theme),transport=["rail","road","footpath"].includes(layer.kind);
      const dim=analysis&&["green","plaza","parking","beach"].includes(layer.kind);
      const transparent=!transport&&!layer.solidOnly&&layer.kind!=="building";
      return {fill:dim?null:transparent?hexToRgba(fill,0.24):fill,
        stroke:dim?(theme.isDark?"rgba(255,255,255,0.22)":"rgba(15,23,42,0.20)"):(transparent?layer.color:(layer.kind==="green"&&state.greenOutlines&&!p.canopy&&!p.estimatedCover?shadeHex(fill,0.72):null))};
    }
    // Colour the plan once, then texture the actual depth-sorted terrain faces.
    // This prevents hairline seams where individually expanded terrain triangles overlap.
    function getDrapedTexture(base,buckets,theme,analysis,printSize=0){
      const overview=state.siteRadiusM<=500?512:state.siteRadiusM<=1000?2048:4096;
      const size=Math.max(overview,printSize);
      const styles=buckets.layers.map(l=>[l.opacity,l.solidOnly,l.color,l.fill,l.customColor].join(",")).join("|");
      const key=[state.theme,cachedTerrainTexKey,!!base,!!analysis,state.greenOutlines,styles].join("|");
      if(!printSize&&drapedTextureCache?.buckets===buckets&&drapedTextureCache.key===key)return drapedTextureCache;
      const tex=document.createElement("canvas");tex.width=tex.height=size;const pen=tex.getContext("2d");
      if(!pen)return null;
      if(base)pen.drawImage(base.tex,0,0,size,size);
      const scale=(size-1)/100;pen.setTransform(scale,0,0,scale,(size-1)/2,(size-1)/2);
      const trace=ring=>{if(!ring?.length)return;pen.moveTo(...ring[0]);for(let i=1;i<ring.length;i++)pen.lineTo(...ring[i]);pen.closePath();};
      for(const {layer,p} of buckets.plan){
        const style=terrainAreaStyle(layer,p,theme,analysis);
        pen.globalAlpha=clamp(Number(layer.opacity??1),0,1);pen.beginPath();trace(p.points||p.outer);for(const h of p.holes||[])trace(h);
        if(style.fill){pen.fillStyle=style.fill;pen.fill("evenodd");}
        if(style.stroke){pen.strokeStyle=style.stroke;pen.lineWidth=0.08;pen.lineJoin="round";pen.stroke();}
      }
      if(printSize)return {tex,size};
      drapedTextureCache={key,buckets,tex,size};return drapedTextureCache;
    }

    /**
     * Hertel-Mehlhorn Coplanar Convex Face Merger:
     * Merges adjacent triangles inside a flat group along shared edges whenever the
     * combined polygon remains strictly convex & <= maxVerts (eliminates SketchUp diagonals!).
     */
    function mergeCoplanarTrisToPolys(tris, maxVerts = 24) {
      // Each stored edge belongs to a specific ring. A merge replaces
      // the ring and invalidates every previously cached edge offset.
      const keyPt = v => v.map(x=>+x.toFixed(7)).join(",");
      const faces = tris.map(t => ({ pts: [...t.v], n: t.n, alive: true }));

      const isConvex3D = (pts, n) => {
        if (pts.length < 3) return false;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - b[0], vy = c[1] - b[1], vz = c[2] - b[2];
          const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
          if (cx * n[0] + cy * n[1] + cz * n[2] < -1e-4) return false;
        }
        return true;
      };

      let merged = true, passes = 0;
      while (merged && passes++ < 3) {
        merged = false;
        const edgeMap = new Map();
        for (let fi = 0; fi < faces.length; fi++) {
          const f = faces[fi]; if (!f.alive) continue;
          const m = f.pts.length;
          for (let ei = 0; ei < m; ei++) {
            const kA = keyPt(f.pts[ei]), kB = keyPt(f.pts[(ei + 1) % m]);
            const revKey = `${kB}->${kA}`;
            if (edgeMap.has(revKey)) {
              const other = edgeMap.get(revKey);
              const f2 = faces[other.fi];
              if (!f2.alive || other.fi === fi || other.ring!==f2.pts) continue;
              const dot = f.n[0] * f2.n[0] + f.n[1] * f2.n[1] + f.n[2] * f2.n[2];
              if (dot > 1-1e-10 && f.pts.length + f2.pts.length - 2 <= maxVerts) {
                // Stitch f1 and f2 dropping shared edge
                const cand = [];
                for (let k = 0; k < m; k++) {
                  const idx = (ei + 1 + k) % m;
                  cand.push(f.pts[idx]);
                }
                const m2 = f2.pts.length;
                for (let k = 1; k < m2 - 1; k++) {
                  cand.push(f2.pts[(other.ei + 1 + k) % m2]);
                }
                if (new Set(cand.map(keyPt)).size===cand.length && isConvex3D(cand, f.n)) {
                  f.pts = cand; f2.alive = false;
                  edgeMap.delete(revKey);
                  merged = true;
                  break;
                }
              }
            } else {
              edgeMap.set(`${kA}->${kB}`, { fi, ei, ring:f.pts });
            }
          }
        }
      }
      return faces.filter(f => f.alive).map(f => ({ v: f.pts, n: f.n }));
    }

