    let deckCache;
    function visibleDecks(layers,draped){
      const transport=layers.filter(l=>["rail","road","footpath"].includes(l.kind));
      const sig=[state.siteRadiusM,state.siteClipShape,draped,state.terrain.heightsM,state.terrain.reliefScale,
        ...transport.flatMap(l=>[l,l.primitives,l.primitives.length])];
      if(deckCache?.sig.length===sig.length&&deckCache.sig.every((v,i)=>sig[i]===v))return deckCache.parts;
      const parts=deckSurfaces(transport,cadSitePlate(),draped?sampleTerrainSlabZ:()=>0,draped,draped?state.terrain.reliefScale??1:1);
      deckCache={parts,sig};return parts;
    }

    // =========================================================================
    // 5. 3D PROJECTION, ROOFS, TRIANGULATION & ARCHITECTURAL RENDERER
    // =========================================================================
    const OSM_COLOR_NAMES = {
      white: "#f8fafc", offwhite: "#f1f5f9", cream: "#f5f0e1", ivory: "#fffff0", beige: "#e6dcc8",
      yellow: "#ead79a", ochre: "#c99b52", orange: "#d98254", brown: "#8b634b", lightbrown: "#b38b6d",
      darkbrown: "#5c4033", red: "#b85c52", darkred: "#7f3632", terracotta: "#c06c52", brick: "#a55846",
      pink: "#d9a7a7", green: "#6c9c78", darkgreen: "#3e6249", blue: "#5d84a8", darkblue: "#354e6b",
      lightblue: "#9abbd6", slate: "#5e6a75", grey: "#9aa4b0", gray: "#9aa4b0", lightgrey: "#cbd5e1",
      lightgray: "#cbd5e1", darkgrey: "#5b6570", darkgray: "#5b6570", charcoal: "#3c434a", black: "#272c33",
      sandstone: "#d6be9c", limestone: "#dfd9cc", copper: "#5d9b84", bronze: "#7a664b", silver: "#cfd6de",
      gold: "#c9a64d", maroon: "#6e3232", tan: "#cbb18b", timber: "#9c7853", wood: "#9c7853", stone: "#bab4a9"
    };

    function normalizeOsmColor(raw) {
      if (!raw) return null;
      const s = String(raw).trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(s)) return s;
      if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
      if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
      return OSM_COLOR_NAMES[s.replace(/[\s_-]+/g, "")] || null;
    }

    function signedPolyArea(pts) {
      let a = 0;
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
      }
      return a * 0.5;
    }

    function ensureCCW(pts) {
      if (!pts || pts.length < 3) return pts || [];
      return signedPolyArea(pts) < 0 ? [...pts].reverse() : pts;
    }

    function computeFaceNormal(pts3) {
      if (pts3.length < 3) return [0, 0, 1];
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts3.length; i++) {
        const a = pts3[i], b = pts3[(i + 1) % pts3.length];
        nx += (a[1] - b[1]) * (a[2] + b[2]);
        ny += (a[2] - b[2]) * (a[0] + b[0]);
        nz += (a[0] - b[0]) * (a[1] + b[1]);
      }
      const len = Math.hypot(nx, ny, nz);
      return len > 1e-6 ? [nx / len, ny / len, nz / len] : [0, 0, 1];
    }

    function triangulatePolygon2D(rawPts) {
      if (!rawPts || rawPts.length < 3) return [];
      const area = signedPolyArea(rawPts);
      const pts = area < 0 ? [...rawPts].reverse() : rawPts;
      const idxMap = area < 0 ? rawPts.map((_, i) => rawPts.length - 1 - i) : rawPts.map((_, i) => i);
      const active = pts.map((_, i) => i), tris = [];
      const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const ptInTri = (p, a, b, c) => cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;

      let guard = pts.length * pts.length + 10;
      while (active.length > 3 && guard-- > 0) {
        let clipped = false;
        for (let i = 0; i < active.length; i++) {
          const iPrev = active[(i - 1 + active.length) % active.length], iCur = active[i], iNext = active[(i + 1) % active.length];
          const a = pts[iPrev], b = pts[iCur], c = pts[iNext];
          if (cross(a, b, c) <= 1e-9) continue;
          let empty = true;
          for (let j = 0; j < active.length; j++) {
            const t = active[j];
            if (t === iPrev || t === iCur || t === iNext) continue;
            if (ptInTri(pts[t], a, b, c)) { empty = false; break; }
          }
          if (empty) { tris.push([idxMap[iPrev], idxMap[iCur], idxMap[iNext]]); active.splice(i, 1); clipped = true; break; }
        }
        if (!clipped) break;
      }
      if (active.length === 3) tris.push([idxMap[active[0]], idxMap[active[1]], idxMap[active[2]]]);
      else for (let i = 1; i < active.length - 1; i++) tris.push([idxMap[active[0]], idxMap[active[i]], idxMap[active[i + 1]]]);
      return tris;
    }

    function getOrientedBox(pts, roofOrient = "along", roofDir = null) {
      let cx = 0, cy = 0; pts.forEach(p => { cx += p[0]; cy += p[1]; }); cx /= pts.length; cy /= pts.length;
      let ang = 0;
      if (Number.isFinite(roofDir)) {
        // U follows the ridge. Positive V descends in screen Y, while
        // OSM bearings are clockwise from geographic north.
        const rad = ((roofDir-180) * Math.PI) / 180;
        ang = Math.atan2(Math.sin(rad), Math.cos(rad));
      } else {
        let sumSin = 0, sumCos = 0;
        for (let i = 0; i < pts.length; i++) {
          const j = (i + 1) % pts.length, dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1], len = Math.hypot(dx, dy);
          if (len < 1e-4) continue;
          const a = Math.atan2(dy, dx); sumCos += len * Math.cos(2 * a); sumSin += len * Math.sin(2 * a);
        }
        ang = 0.5 * Math.atan2(sumSin, sumCos);
      }
      const measure = theta => {
        const ux = Math.cos(theta), uy = Math.sin(theta), vx = -uy, vy = ux;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        pts.forEach(p => {
          const dx = p[0] - cx, dy = p[1] - cy, u = dx * ux + dy * uy, v = dx * vx + dy * vy;
          if (u < minU) minU = u; if (u > maxU) maxU = u; if (v < minV) minV = v; if (v > maxV) maxV = v;
        });
        return { ux, uy, vx, vy, minU, maxU, minV, maxV, lenU: maxU - minU, lenV: maxV - minV };
      };
      let box = measure(ang);
      if (!Number.isFinite(roofDir)) {
        if (box.lenV > box.lenU) box = measure(ang + Math.PI / 2);
        if (roofOrient === "across") box = measure(Math.atan2(box.uy, box.ux) + Math.PI / 2);
      }
      return { ...box, cx, cy, obbArea: box.lenU * box.lenV, uv: (u, v) => [cx + u * box.ux + v * box.vx, cy + u * box.uy + v * box.vy] };
    }

    function buildExtrudedFaces(p, zLayer, hScale, useRoofs, zSkirtBottom = null) {
      const totalH = Math.max(0.03/getMetersPerSlab(), (p.h || 0) * hScale);
      const minH = Math.max(0, Math.min(totalH - 0.02/getMetersPerSlab(), (p.minH || 0) * hScale));
      const rawRoofH = (useRoofs && p.roofShape && p.roofShape !== "flat") ? Math.max(0, (p.roofH || 0) * hScale) : 0;
      const roofH = Math.min(rawRoofH, (totalH - minH) * 0.78);
      const z0 = (zSkirtBottom !== null && minH <= 0.05) ? zSkirtBottom : (zLayer + minH);
      const zPeak = zLayer + totalH, zEave = zPeak - roofH;
      const shape = (useRoofs && roofH > 0.10/getMetersPerSlab() && p.roofShape) ? p.roofShape : "flat";
      const ccw = ensureCCW(p.points);
      let cx = 0, cy = 0; ccw.forEach(pt => { cx += pt[0]; cy += pt[1]; }); cx /= ccw.length; cy /= ccw.length;

      const obb = getOrientedBox(ccw, p.roofOrient || "along", p.roofDir ?? null);
      const isCleanRect = ccw.length >= 4 && ccw.length <= 6 && (!p.holes || !p.holes.length) && (obb.obbArea > 1e-4 ? Math.abs(signedPolyArea(ccw)) / obb.obbArea : 0) > 0.985;
      const walls = [], roofs = [];
      const pushWall = (pts3, nx, ny, subtle = false) => walls.push({ pts3, n: [nx, ny, 0], subtle });
      const pushRoof = (pts3, subtle = false) => { let n = computeFaceNormal(pts3); if (n[2] < 0) n = [-n[0], -n[1], -n[2]]; roofs.push({ pts3, n, subtle }); };
      const addStandardWalls = (ring, zTop, flipNormal = false) => {
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length, a = ring[i], b = ring[j], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
          if (len < 1e-8) continue;
          const s = flipNormal ? -1 : 1;
          pushWall([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], zTop], [a[0], a[1], zTop]], s * dy / len, s * (-dx / len));
        }
      };

      const { minU, maxU, minV, maxV, uv } = obb;
      const midV = (minV + maxV) / 2, hu = (maxU - minU) / 2, hv = (maxV - minV) / 2;

      if (shape === "gabled" && isCleanRect) {
        const c0 = uv(minU, minV), c1 = uv(maxU, minV), c2 = uv(maxU, maxV), c3 = uv(minU, maxV), r0 = uv(minU, midV), r1 = uv(maxU, midV);
        pushWall([[c0[0], c0[1], z0], [c1[0], c1[1], z0], [c1[0], c1[1], zEave], [c0[0], c0[1], zEave]], -obb.vx, -obb.vy);
        pushWall([[c2[0], c2[1], z0], [c3[0], c3[1], z0], [c3[0], c3[1], zEave], [c2[0], c2[1], zEave]], obb.vx, obb.vy);
        pushWall([[c1[0], c1[1], z0], [c2[0], c2[1], z0], [c2[0], c2[1], zEave], [r1[0], r1[1], zPeak], [c1[0], c1[1], zEave]], obb.ux, obb.uy);
        pushWall([[c3[0], c3[1], z0], [c0[0], c0[1], z0], [c0[0], c0[1], zEave], [r0[0], r0[1], zPeak], [c3[0], c3[1], zEave]], -obb.ux, -obb.uy);
        pushRoof([[c0[0], c0[1], zEave], [c1[0], c1[1], zEave], [r1[0], r1[1], zPeak], [r0[0], r0[1], zPeak]]);
        pushRoof([[c2[0], c2[1], zEave], [c3[0], c3[1], zEave], [r0[0], r0[1], zPeak], [r1[0], r1[1], zPeak]]);
      } else if ((shape === "hipped" || shape === "half-hipped") && isCleanRect) {
        const c0 = uv(minU, minV), c1 = uv(maxU, minV), c2 = uv(maxU, maxV), c3 = uv(minU, maxV);
        const inset = shape === "half-hipped" ? Math.min(hu * 0.45, hv * 0.5) : Math.min(hu * 0.85, hv);
        const r0 = uv(minU + inset, midV), r1 = uv(maxU - inset, midV);
        addStandardWalls([c0, c1, c2, c3], zEave);
        pushRoof([[c0[0], c0[1], zEave], [c1[0], c1[1], zEave], [r1[0], r1[1], zPeak], [r0[0], r0[1], zPeak]]);
        pushRoof([[c2[0], c2[1], zEave], [c3[0], c3[1], zEave], [r0[0], r0[1], zPeak], [r1[0], r1[1], zPeak]]);
        pushRoof([[c1[0], c1[1], zEave], [c2[0], c2[1], zEave], [r1[0], r1[1], zPeak]]);
        pushRoof([[c3[0], c3[1], zEave], [c0[0], c0[1], zEave], [r0[0], r0[1], zPeak]]);
      } else if (shape === "skillion" && isCleanRect) {
        const c0 = uv(minU, minV), c1 = uv(maxU, minV), c2 = uv(maxU, maxV), c3 = uv(minU, maxV);
        pushWall([[c0[0], c0[1], z0], [c1[0], c1[1], z0], [c1[0], c1[1], zPeak], [c0[0], c0[1], zPeak]], -obb.vx, -obb.vy);
        pushWall([[c2[0], c2[1], z0], [c3[0], c3[1], z0], [c3[0], c3[1], zEave], [c2[0], c2[1], zEave]], obb.vx, obb.vy);
        pushWall([[c1[0], c1[1], z0], [c2[0], c2[1], z0], [c2[0], c2[1], zEave], [c1[0], c1[1], zPeak]], obb.ux, obb.uy);
        pushWall([[c3[0], c3[1], z0], [c0[0], c0[1], z0], [c0[0], c0[1], zPeak], [c3[0], c3[1], zEave]], -obb.ux, -obb.uy);
        pushRoof([[c0[0], c0[1], zPeak], [c1[0], c1[1], zPeak], [c2[0], c2[1], zEave], [c3[0], c3[1], zEave]]);
      } else if (shape === "pyramidal" && (!p.holes || !p.holes.length)) {
        addStandardWalls(ccw, zEave);
        for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([[ccw[i][0], ccw[i][1], zEave], [ccw[j][0], ccw[j][1], zEave], [cx, cy, zPeak]]); }
      } else if (shape === "dome" || shape === "onion") {
        addStandardWalls(ccw, zEave);
        let prev = ccw.map(pt => [pt[0], pt[1], zEave]);
        for (let r = 1; r <= 3; r++) {
          const frac = r / 4, phi = frac * (Math.PI / 2);
          const rad = shape === "onion" ? Math.max(0.08, Math.sin((1 - frac) * Math.PI * 0.75) * 1.05) : Math.cos(phi);
          const zR = zEave + Math.sin(phi) * roofH;
          const next = ccw.map(pt => [cx + (pt[0] - cx) * rad, cy + (pt[1] - cy) * rad, zR]);
          for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([prev[i], prev[j], next[j], next[i]], true); }
          prev = next;
        }
        for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([prev[i], prev[j], [cx, cy, zPeak]], true); }
      } else if (shape === "mansard" && (!p.holes || !p.holes.length)) {
        addStandardWalls(ccw, zEave);
        const inset = ccw.map(pt => [cx + (pt[0] - cx) * 0.72, cy + (pt[1] - cy) * 0.72]);
        for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([[ccw[i][0], ccw[i][1], zEave], [ccw[j][0], ccw[j][1], zEave], [inset[j][0], inset[j][1], zPeak], [inset[i][0], inset[i][1], zPeak]]); }
        pushRoof(inset.map(pt => [pt[0], pt[1], zPeak]));
      } else {
        addStandardWalls(ccw, zPeak);
        if (p.holes && p.holes.length) {
          p.holes.forEach(h => addStandardWalls(ensureCCW(h), zPeak, true));
          const bridged = bridgeHolesIntoOuter(ccw, p.holes.map(h => [...ensureCCW(h)].reverse()));
          pushRoof(bridged.map(pt => [pt[0], pt[1], zPeak]));
        } else {
          pushRoof(ccw.map(pt => [pt[0], pt[1], zPeak]));
        }
      }
      return { walls, roofs };
    }

    // Calculate trigonometry once for a frame, including perspective views.
    function cameraProjector() {
      const yawRad = (state.yaw * Math.PI) / 180, cosY = Math.cos(yawRad), sinY = Math.sin(yawRad);
      const pRad = (clamp(state.pitch ?? 32, 1, 90) * Math.PI) / 180, sinP = Math.sin(pRad), cosP = Math.cos(pRad);
      const mode=state.projection;
      const fovDist=Math.max(105,250/clamp(state.perspFov||1,0.35,2.2));
      return (x,y,z)=>{
        const rx=x*cosY-y*sinY, ry=x*sinY+y*cosY;
        let px=rx,py=ry*sinP-z*cosP,depth=ry*cosP+z*sinP;
        if(mode==="mil"){py=ry*.72-z;depth=ry*.72+z*.69;}
        else if(mode==="dim")py=ry*sinP*.8-z*Math.max(.45,cosP*1.04);
        else if(mode==="persp"){
          const scale=fovDist/Math.max(22,fovDist-Math.min(fovDist-22,depth));
          px*=scale;py*=scale;
        }
        return {x:px,y:py,depth};
      };
    }
    function project3D(x,y,z){return cameraProjector()(x,y,z);}

    function pickScaleMeters(radiusM, unitScale) {
      if (!Number.isFinite(radiusM) || radiusM <= 0) return null;
      const mpp = (radiusM / 48) / Math.max(0.01, unitScale);
      const cands = [1,2,5,10,20,25,50,100,200,250,500,1000,2000,5000,10000,20000];
      let best = cands[0];
      for (const c of cands) if (Math.abs(c - mpp * 95) < Math.abs(best - mpp * 95)) best = c;
      return { meters: best, px: best / mpp };
    }

    function isTerrainDraped() {
      return state.terrain.enabled && state.terrain.drape && state.terrain.heightsM && state.explosion === 0;
    }

    function colorForBuildingHeightM(hM) {
      if (hM < 6) return "#bae6fd";
      if (hM < 12) return "#38bdf8";
      if (hM < 20) return "#f59e0b";
      if (hM < 35) return "#f97316";
      return "#dc2626";
    }

    function truncateText(context, text, maxW) {
      const s = String(text ?? ""); if (!s || maxW <= 8) return "";
      if (context.measureText(s).width <= maxW) return s;
      let lo = 0, hi = s.length;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (context.measureText(s.slice(0, mid) + "…").width <= maxW) lo = mid; else hi = mid - 1; }
      return lo > 0 ? s.slice(0, lo) + "…" : "…";
    }
    function estimateTextWidthPx(text, fs, bold = false) { return String(text ?? "").length * fs * (bold ? 0.62 : 0.56); }
    function truncateSvgText(text, fs, maxW, bold = false) {
      const s = String(text ?? ""), maxChars = Math.max(3, Math.floor(maxW / (fs * (bold ? 0.62 : 0.56))));
      return s.length > maxChars ? s.slice(0, maxChars - 1) + "…" : s;
    }

    let framePending = false;
    function scheduleScene(){
      if(framePending)return;
      framePending=true;
      requestAnimationFrame(()=>{framePending=false;renderScene();});
    }
    function renderScene(svgCollector = null, exportOpts = null) {
      const isSvg = Array.isArray(svgCollector);
      const targetCtx = exportOpts ? exportOpts.ctx : ctx;
      const dpr = exportOpts ? (exportOpts.scale || 1) : (window.devicePixelRatio || 1);
      const rect = viewport.getBoundingClientRect();
      const W = exportOpts ? exportOpts.width : Math.max(100, rect.width);
      const H = exportOpts ? exportOpts.height : Math.max(100, rect.height);

      if (!isSvg) {
        if (!exportOpts) {
          const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
          if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        }
        targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const theme = THEMES[state.theme] || THEMES.vellum;
      if (isSvg) {
        svgCollector.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
        svgCollector.push(`<title>${escapeXml((state.diagramTitle || state.docName || "AxoCAD Site Drawing").trim())}</title>`);
        svgCollector.push(`<desc>${escapeXml((state.diagramSub || "Axonometric site analysis drawing").trim())}</desc>`);
        svgCollector.push(`<rect width="${W}" height="${H}" fill="${theme.bg}"/>`);
      } else {
        targetCtx.fillStyle = theme.bg;
        targetCtx.fillRect(0, 0, W, H);
      }

      const visibleLayers = presentationLayers().filter(l => l.visible);
      // Assemble land cover below water while preserving the editable exploded stack.
      if (!state.explosion || isTerrainDraped()) {
        const priority={green:0,beach:1,water:2,plaza:3,parking:4,footpath:5,road:6,rail:7,building:8};
        const cover = visibleLayers.filter(l=>Object.hasOwn(priority,l.kind));
        cover.sort((a,b)=>priority[a.kind]-priority[b.kind]);
        let k=0;
        visibleLayers.forEach((layer,i)=>{if(Object.hasOwn(priority,layer.kind)) visibleLayers[i]=cover[k++];});
      }
      const sun = getActiveSun(), sunVec = sun.vecSlab;
      const draped = isTerrainDraped();
      const exporting=isSvg||!!exportOpts;
      if(!exporting){
        renderStats.terrainFaces=0;renderStats.terrainStride=1;
      }
      // For distant large sites, rasterise the exact road unions at a
      // higher resolution instead of splitting every polygon at every cell.
      const unitScale = (Math.min(W, H) / 205) * state.zoom;
      // Paint intact source rings at twice the projected PNG scale. Independent
      // antialiasing of ground fragments exposes seams inside solid surfaces.
      // Use the full DEM either way. Oversize and perspective exports stay vector.
      const printSize=exportOpts?Math.max(1024,Math.ceil(200*unitScale*dpr)):0;
      let vectorDrape=isSvg||(exportOpts?printSize>4096||state.projection==="persp":
        state.zoom>1.6||state.siteRadiusM>2500);
      const drapedBuckets=draped?getDrapedGroundBuckets(visibleLayers,vectorDrape):null;

      // Docked labels occupy a dedicated edge gutter. Moving the axo centre away
      // from that gutter prevents callouts from sitting over the site footprint.
      const calloutReserve = calloutGutter(W);
      const rightReserve = state.calloutSide === "right" ? calloutReserve : 0;
      const leftReserve = state.calloutSide === "left" ? calloutReserve : 0;
      const cx = W / 2 + state.panX - rightReserve * 0.5 + leftReserve * 0.5;
      const stackBase=explodedTerrainBase();
      const zMaxTotal = draped ? 0 : stackBase+Math.max(0, visibleLayers.length - 1) * state.explosion * 0.8;
      const terrainMidZ = state.terrain.enabled && state.terrain.heightsM
        ? ((state.terrain.maxM - state.terrain.minM) * 0.35 * state.terrain.reliefScale) / getMetersPerSlab() : 0;
      const zMidOffset = project3D(0, 0, zMaxTotal / 2 + (draped ? terrainMidZ : 0)).y * unitScale;
      const cy = H / 2 + state.panY - zMidOffset;

      const project=cameraProjector();
      const toScreen = (x, y, z) => { const p = project(x, y, z); return { x: cx + p.x * unitScale, y: cy + p.y * unitScale, depth: p.depth }; };
      const drawLine = (p1, p2, stroke, width = 1, dash = []) => {
        if (isSvg) {
          const da = dash.length ? ` stroke-dasharray="${dash.join(",")}"` : "";
          svgCollector.push(`<line x1="${p1.x.toFixed(3)}" y1="${p1.y.toFixed(3)}" x2="${p2.x.toFixed(3)}" y2="${p2.y.toFixed(3)}" stroke="${escapeXml(stroke)}" stroke-width="${width.toFixed(2)}" stroke-linecap="round"${da}/>`);
        } else {
          targetCtx.beginPath(); targetCtx.setLineDash(dash); targetCtx.moveTo(p1.x, p1.y); targetCtx.lineTo(p2.x, p2.y);
          targetCtx.strokeStyle = stroke; targetCtx.lineWidth = width; targetCtx.lineCap = "round"; targetCtx.stroke(); targetCtx.setLineDash([]);
        }
      };

      const drawPolyPath = (pts, fill, stroke, width = 1, target = null) => {
        if (!pts.length) return;
        const cObj = target || targetCtx;
        if (isSvg && !target) {
          const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(" ") + " Z";
          svgCollector.push(`<path d="${d}" fill="${escapeXml(fill || "none")}" stroke="${escapeXml((stroke && width > 0) ? stroke : "none")}" stroke-width="${(stroke && width > 0) ? width.toFixed(2) : "0"}" stroke-linejoin="round"/>`);
        } else {
          cObj.beginPath(); pts.forEach((p, i) => (i === 0 ? cObj.moveTo(p.x, p.y) : cObj.lineTo(p.x, p.y))); cObj.closePath();
          if (fill) { cObj.fillStyle = fill; cObj.fill(); }
          if (stroke && width > 0) { cObj.strokeStyle = stroke; cObj.lineWidth = width; cObj.lineJoin = "round"; cObj.stroke(); }
        }
      };

      const drawCompoundPoly = (outerPts, holePtsArr, fill, stroke, width = 0.7) => {
        if (isSvg) {
          let d = outerPts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(" ") + " Z";
          (holePtsArr || []).forEach(h => { d += " " + h.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(" ") + " Z"; });
          svgCollector.push(`<path d="${d}" fill-rule="evenodd" fill="${escapeXml(fill || "none")}" stroke="${escapeXml(stroke && width > 0 ? stroke : "none")}" stroke-width="${width.toFixed(2)}" stroke-linejoin="round"/>`);
        } else {
          targetCtx.beginPath();
          outerPts.forEach((p, i) => (i === 0 ? targetCtx.moveTo(p.x, p.y) : targetCtx.lineTo(p.x, p.y)));
          targetCtx.closePath();
          (holePtsArr || []).forEach(h => {
            h.forEach((p, i) => (i === 0 ? targetCtx.moveTo(p.x, p.y) : targetCtx.lineTo(p.x, p.y)));
            targetCtx.closePath();
          });
          if (fill) { targetCtx.fillStyle = fill; targetCtx.fill("evenodd"); }
          if (stroke && width > 0) { targetCtx.strokeStyle = stroke; targetCtx.lineWidth = width; targetCtx.lineJoin = "round"; targetCtx.stroke(); }
        }
      };

      // Map symbols live exclusively in drawing space. Carry the phase through
      // bends and DEM subdivisions. Cull colliding marks, never track centrelines.
      const marks=new Map(),railEnds=new Map();
      const drawRails=(layer,items,zAt,onDeck=false)=>{
        const stroke=layer.customColor?layer.color:theme.railSurface;
        const weight=clamp(state.railLineWidth,.4,3)*clamp(lw,.7,1.5);
        const step=clamp(state.railSpacing,6,32),half=Math.min(clamp(state.railTickLength,0,12),step*.82)/2;
        const cell=Math.max(2,half*2+weight*.5);
        const detailed=half>0&&(exporting||unitScale/getMetersPerSlab()>.17);
        const free=(x,y)=>{
          const u=Math.floor(x/cell),v=Math.floor(y/cell);
          for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
            const a=marks.get(i+","+j);
            if(a&&Math.hypot(a.x-x,a.y-y)<cell)return false;
          }
          marks.set(u+","+v,{x,y});return true;
        };
        const lines=[],ticks=[];
        for(const p of items){
          if(p.referenceOnly||p.buried||p.type==="poly")continue;
          const source=p.points||[[p.x1,p.y1],[p.x2,p.y2]];
          if(source.length<2)continue;
          const points=[source[0]];
          for(let i=1;i<source.length;i++){
            if(draped&&!onDeck)points.push(...terrainSegmentPoints(source[i-1],source[i],state.terrain.gridSize).slice(1));
            else points.push(source[i]);
          }
          const path=points.map(([x,y],i)=>{
            const joint=!onDeck&&(i===0||i===points.length-1)?railEnds.get(cadKey([x,y])):undefined;
            return toScreen(x,y,joint??(zAt(x,y)+.1));
          });
          lines.push(path);
          if(!detailed)continue;
          let next=step/2;
          for(let i=1;i<path.length;i++){
            const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
            if(!Number.isFinite(d)||d<1e-7)continue;
            // Bound mark generation to the visible segment at extreme zoom.
            let lo=0,hi=d;
            for(const [o,t,limit] of [[a.x,dx/d,W],[a.y,dy/d,H]]){
              if(Math.abs(t)<1e-10){if(o< -cell||o>limit+cell)hi=-1;continue;}
              const s=(-cell-o)/t,e=(limit+cell-o)/t;
              lo=Math.max(lo,Math.min(s,e));hi=Math.min(hi,Math.max(s,e));
            }
            for(let k=next+step*Math.max(0,Math.ceil((lo-next)/step));k<=hi;k+=step){
              const x=a.x+dx*k/d,y=a.y+dy*k/d;
              if(!free(x,y))continue;
              const u=half*dy/d,v=half*dx/d;
              ticks.push([{x:x+u,y:y-v},{x:x-u,y:y+v}]);
            }
            next=((next-d)%step+step)%step;
          }
        }
        for(const [key,paths,width] of [["centrelines",lines,weight],["sleepers",ticks,weight*.83]]){
          if(!paths.length)continue;
          if(isSvg){
            const d=paths.map(r=>r.map((q,i)=>(i?"L":"M")+q.x.toFixed(3)+","+q.y.toFixed(3)).join(" ")).join(" ");
            svgCollector.push(`<path data-rail="${key}" d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${width.toFixed(3)}" stroke-linejoin="round" stroke-linecap="round"/>`);
          }else{
            targetCtx.save();targetCtx.beginPath();targetCtx.setLineDash([]);
            for(const r of paths)r.forEach((q,i)=>i?targetCtx.lineTo(q.x,q.y):targetCtx.moveTo(q.x,q.y));
            targetCtx.strokeStyle=stroke;targetCtx.lineWidth=width;targetCtx.lineCap=targetCtx.lineJoin="round";
            targetCtx.stroke();targetCtx.restore();
          }
        }
      };

      let planFaces;
      const drawTransportNetwork = (layer, zAt) => {
        const isFoot = layer.kind === "footpath",isRail=layer.kind==="rail";
        const edgeCol = isRail?theme.railSurface:isFoot ? (theme.footpathEdge || theme.roadEdge) : theme.roadEdge;
        const fillCol = isRail?theme.railSurface:isFoot ? (theme.footpathSurface || theme.roadSurface) : theme.roadSurface;
        const customFill = layer.customColor ? (layer.fill || layer.color) : null;
        const finalFill = customFill || fillCol;
        const pxPerM = unitScale / getMetersPerSlab();
        const detail = clamp((pxPerM - 0.075) / 0.45, 0, 1);
        // Match the true-width plan for connected networks. Preserve named
        // imports and single, very short editable strokes in vector outputs.
        if(state.showUnifiedRoads&&visibleLayers.filter(l=>l.kind===layer.kind).length===1&&
            (layer.primitives.length>1||layer.primitives.some(p=>p.type==="poly")||
             visibleLayers.some(l=>l.kind===layer.kind&&l.primitives.some(p=>p.bridge)))){
          planFaces??=getUnifiedRoadSurfaces(undefined,!state.explosion);
          const project=ring=>ring.map(([x,y])=>toScreen(x,y,zAt(x,y)));
          const edgeWidth=Math.min((isFoot?.27:.47)*lw,pxPerM*(isFoot?.22:.5));
          for(const face of isFoot?planFaces.footPolys:planFaces.carriagePolys){
            drawCompoundPoly(project(face.outer),face.holes.map(project),finalFill,edgeCol,edgeWidth);
          }
          return;
        }
        const farLod = !exporting && detail < 0.24;
        const widthScale = isRail?1:clamp(Number(state.roadWidthScale) || 1, 0.55, 1.8);
        const lineScale = clamp(lw, 0.75, 1.45);
        

        // Area mapped roads and pedestrian areas share the road palette. At small
        // scales, simplify their outlines and omit sub-pixel polygons that create blobs.
        layer.primitives.forEach(p => {
          if (p.type !== "poly" || !Array.isArray(p.points) || p.points.length < 3) return;
          const areaTolerance = (0.015 + 0.55 * (1 - detail)) / Math.max(0.1, unitScale);
          const areaPts = !exporting && !p.holes?.length && p.points.length > 28 && detail < 0.98 ? simplifyClosedRingDP(p.points, areaTolerance) : p.points;
          if (areaPts.length < 3) return;
          const zLift = isFoot ? 0.075 : 0.095;
          const outer = areaPts.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1]) + zLift));
          const holes = (p.holes || []).map(h => h.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1]) + zLift)));
          if (farLod) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            outer.forEach(pt => { minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y); });
            if (Math.max(0, maxX - minX) * Math.max(0, maxY - minY) < 1.25) return;
          }
          const areaFill = hexToRgba(finalFill, 0.76 + 0.20 * detail);
          const areaEdge = detail < 0.32 ? null : edgeCol;
          drawCompoundPoly(outer, holes, areaFill, areaEdge, (0.22 + 0.22 * detail) * lw);
        });

        const roadPriority = highway => {
          const h = String(highway || "").toLowerCase().split(/[;,]/)[0].trim();
          const priorities = { motorway: 9, motorway_link: 8, trunk: 8, trunk_link: 7, primary: 7, primary_link: 6, secondary: 6, secondary_link: 5, tertiary: 5, tertiary_link: 4, unclassified: 4, residential: 3, living_street: 3, pedestrian: 2, service: 2, track: 2, cycleway: 2, footway: 1, path: 1, steps: 1, bridleway: 1 };
          return priorities[h] || (isFoot ? 1 : 3);
        };
        const simplifyTolerance = (0.045 + 0.74 * (1 - detail)) / Math.max(0.1, unitScale);
        const minWidthPx = isFoot ? 0.70 + 0.68 * detail : 0.58 + 1.10 * detail;
        const maxWidthPx = isFoot ? 0.95 + 6.55 * detail : 1.30 + 13.70 * detail;
        const defaultWidthM = isRail?3:isFoot ? 1.8 : 4.8;
        const candidates = [];

        layer.primitives.forEach(p => {
          let rawPts = null;
          if (p.type === "line") rawPts = [[p.x1, p.y1], [p.x2, p.y2]];
          else if (p.type === "polyline" && Array.isArray(p.points)) rawPts = p.points;
          if (!rawPts || rawPts.length < 2) return;
          const pts = [];
          rawPts.forEach(q => {
            if (!Array.isArray(q) || !Number.isFinite(Number(q[0])) || !Number.isFinite(Number(q[1]))) return;
            const prev = pts[pts.length - 1];
            if (!prev || Math.hypot(q[0] - prev[0], q[1] - prev[1]) > (exporting?0:0.025)) pts.push(q);
          });
          if (pts.length < 2) return;
          const drawPts = !isRail&&!exporting && detail < 0.995 ? simplifyPolylineDP(pts, simplifyTolerance) : pts;
          if (drawPts.length < 2) return;
          const zLift = isFoot ? 0.075 : 0.095;
          const screenPts = drawPts.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1]) + zLift));
          let lengthPx = 0;
          for (let i = 1; i < screenPts.length; i++) lengthPx += Math.hypot(screenPts[i].x - screenPts[i - 1].x, screenPts[i].y - screenPts[i - 1].y);
          const priority = roadPriority(p.highway);
          const minPathPx = (priority >= 6 ? 1.7 : (isFoot ? 0.45 : 2.6)) + (1 - detail) * (priority >= 6 || isFoot ? 0.7 : 1.7);
          if (!isRail&&!exporting && detail < 0.46 && lengthPx < minPathPx) return;
          const widthM = clamp((Number(p.widthM) || defaultWidthM) * widthScale, 0.3, isFoot ? 12.0 : 45.0);
          const physicalPx = widthM * pxPerM * (0.82 + 0.22 * detail);
          const screenWidth = exporting ? widthM*pxPerM : isRail?Math.max(.52,widthM*pxPerM):clamp(physicalPx, minWidthPx, maxWidthPx) * lineScale;
          candidates.push({ screenPts, width: screenWidth, priority, lengthPx });
        });

        // Screen-space generalisation removes near-parallel duplicates that are
        // closer than the output pixel grid can resolve. Crossings are preserved.
        const occupied = new Map(), filtered = [];
        // The extra screen-space pass is reserved for genuinely dense, zoomed-out
        // networks; small sites keep the faster direct path rendering.
        const densityLod = !isRail&&!exporting && detail < 0.72 && candidates.length > 120;
        if (densityLod) candidates.sort((a, b) => b.priority - a.priority || b.lengthPx - a.lengthPx);
        const cellSize = 2.15 - 0.55 * detail, sampleStep = Math.max(2.8, cellSize * 1.55);
        const angleDiff = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
        const collectSamples = pts => {
          const samples = []; let carry = 0;
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
            if (len < 1e-5) continue;
            const angle = ((Math.atan2(dy, dx) % Math.PI) + Math.PI) % Math.PI;
            let dist = sampleStep - carry;
            while (dist < len) {
              const t = dist / len, x = a.x + dx * t, y = a.y + dy * t;
              samples.push({ key: `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`, angle });
              dist += sampleStep;
            }
            carry = Math.max(0, len - (dist - sampleStep));
            if (i === 1) samples.push({ key: `${Math.floor(a.x / cellSize)},${Math.floor(a.y / cellSize)}`, angle });
            if (i === pts.length - 1) samples.push({ key: `${Math.floor(b.x / cellSize)},${Math.floor(b.y / cellSize)}`, angle });
          }
          if (!samples.length && pts.length > 1) {
            const a = pts[0], b = pts[pts.length - 1], angle = ((Math.atan2(b.y - a.y, b.x - a.x) % Math.PI) + Math.PI) % Math.PI;
            samples.push({ key: `${Math.floor(a.x / cellSize)},${Math.floor(a.y / cellSize)}`, angle });
          }
          return samples;
        };
        candidates.forEach(candidate => {
          const samples = densityLod ? collectSamples(candidate.screenPts) : [];
          let overlaps = 0;
          if (densityLod && samples.length >= 4) {
            samples.forEach(sample => {
              const existing = occupied.get(sample.key) || [];
              if (existing.some(angle => angleDiff(angle, sample.angle) < 0.34)) overlaps++;
            });
            if (overlaps / samples.length > 0.82) return;
          }
          filtered.push(candidate);
          if (densityLod) samples.forEach(sample => {
            const existing = occupied.get(sample.key) || [];
            existing.push(sample.angle); occupied.set(sample.key, existing);
          });
        });

        if (!filtered.length) return;
        const groups = new Map();
        filtered.forEach(candidate => {
          const widthKey = exporting ? candidate.width : Math.round(candidate.width * 4) / 4;
          let group = groups.get(widthKey);
          if (!group) { group = { width: widthKey, paths: [] }; groups.set(widthKey, group); }
          group.paths.push(candidate.screenPts);
        });
        const ordered = [...groups.values()].sort((a, b) => b.width - a.width);
        const drawPass = (stroke, extraWidth, alpha = 1) => {
          if (isSvg) {
            ordered.forEach(group => {
              const w = group.width + (exporting?Math.min(extraWidth,group.width*.09):extraWidth);
              const d = group.paths.map(path => path.map((pt, i) => `${i ? "L" : "M"}${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(" ")).join(" ");
              svgCollector.push(`<path d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${w.toFixed(5)}" stroke-linecap="round" stroke-linejoin="round" opacity="${clamp(alpha, 0, 1).toFixed(3)}"/>`);
            });
          } else {
            // The layer renderer already applies layer.opacity to the canvas.
            targetCtx.save(); targetCtx.globalAlpha *= clamp(alpha, 0, 1);
            ordered.forEach(group => {
              targetCtx.beginPath();
              group.paths.forEach(path => path.forEach((pt, i) => i === 0 ? targetCtx.moveTo(pt.x, pt.y) : targetCtx.lineTo(pt.x, pt.y)));
              targetCtx.strokeStyle = stroke; targetCtx.lineWidth = group.width + (exporting?Math.min(extraWidth,group.width*.09):extraWidth);
              targetCtx.lineCap = "round"; targetCtx.lineJoin = "round"; targetCtx.setLineDash([]); targetCtx.stroke();
            });
            targetCtx.restore();
          }
        };
        const casing = exporting ? 1 : clamp((detail - 0.14) / 0.58, 0, 1);
        if (state.showUnifiedRoads && casing > 0.015) drawPass(edgeCol, (isFoot ? 0.32 : 0.58) * casing, 0.62 + 0.30 * casing);
        drawPass(finalFill, 0, 1);
      };
      const PLATE = 50, corners = [[-PLATE, -PLATE], [PLATE, -PLATE], [PLATE, PLATE], [-PLATE, PLATE]];
      const lw = state.lineweight, layerAnchors = [];

      // Prepare analysis data lazily when needed
      const needSolar = state.analysisOverlay === "solar" || (state.showShadows && (state.shadowMode === "cumulative" || state.shadowMode === "irradiance"));
      const solarData = needSolar ? getSolarAnalysis() : null;
      const windGrid = state.analysisOverlay === "wind" ? getWindShelterGrid() : null;
      if (state.analysisOverlay === "flood" || state.showFlowPaths) recomputeFloodRisk();

      // 1. Render Terrain Plinth & Heatmap Surface
      const analysisVisible = state.analysisOverlay!=="none" || (state.showShadows && state.shadowMode!=="instant");
      if(!exporting&&!analysisVisible&&(!state.terrain.enabled||!state.terrain.showMesh||!state.terrain.heightsM))setTerrainBackend("Canvas");
      if ((state.terrain.enabled && state.terrain.heightsM) || analysisVisible) {
        const t = state.terrain, N = t.gridSize, cell = 100 / (N - 1);
        const showMesh = t.showMesh || state.analysisOverlay !== "none" || (state.showShadows && state.shadowMode !== "instant");
        if (!cachedSlopeData && t.heightsM) recomputeSlopeAspect();
        // Match the heatmap to the analysis mask, including the circular option.
        if(analysisVisible){
          const boundary=buildClipPolygon(48,state.siteClipShape).map(([x,y])=>toScreen(x,y,sampleTerrainSlabZ(x,y)));
          if(isSvg){
            const points=boundary.map(p=>p.x.toFixed(3)+","+p.y.toFixed(3)).join(" ");
            svgCollector.push(`<defs><clipPath id="analysisBounds"><polygon points="${points}"/></clipPath></defs><g clip-path="url(#analysisBounds)">`);
          }else{
            targetCtx.save();targetCtx.beginPath();
            boundary.forEach(({x,y},i)=>i?targetCtx.lineTo(x,y):targetCtx.moveTo(x,y));
            targetCtx.closePath();targetCtx.clip();
          }
        }

        if (t.enabled && t.showMesh && (t.reliefScale ?? 1.0) > 0.05) {
          const zBot = -2.4, skirts = [];
          const pushS = (ax, ay, az, bx, by, bz) => {
            const p0 = toScreen(ax, ay, zBot), p1 = toScreen(bx, by, zBot), p2 = toScreen(bx, by, bz), p3 = toScreen(ax, ay, az);
            skirts.push({ pts: [p0, p1, p2, p3], depth: (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25 });
          };
          for (let c = 0; c < N - 1; c++) {
            const x0 = -50 + c * cell, x1 = x0 + cell;
            pushS(x0, -50, gridNodeSlabZ(0, c), x1, -50, gridNodeSlabZ(0, c + 1));
            pushS(x1, 50, gridNodeSlabZ(N - 1, c + 1), x0, 50, gridNodeSlabZ(N - 1, c));
          }
          for (let r = 0; r < N - 1; r++) {
            const y0 = -50 + r * cell, y1 = y0 + cell;
            pushS(-50, y1, gridNodeSlabZ(r + 1, 0), -50, y0, gridNodeSlabZ(r, 0));
            pushS(50, y0, gridNodeSlabZ(r, N - 1), 50, y1, gridNodeSlabZ(r + 1, N - 1));
          }
          skirts.sort((a, b) => a.depth - b.depth);
          skirts.forEach(f => drawPolyPath(f.pts, theme.skirtColor, theme.plateStroke, 0.35 * lw));
        }

        if (showMesh || draped) {
          const wireCol=t.showWireframe?(theme.isDark?"rgba(148,163,184,0.28)":"rgba(15,23,42,0.16)"):null;
          const baseTexture=!isSvg&&showMesh?getOrBuildTerrainTexture(theme,sunVec,solarData,windGrid):null;
          let texture=baseTexture;
          if(!vectorDrape&&drapedBuckets){
            texture=getDrapedTexture(baseTexture,drapedBuckets,theme,analysisVisible,printSize);
            if(!texture){
              // A memory-constrained browser can reject a large plan canvas.
              // Retain all mapped ground by taking the exact vector path.
              vectorDrape=true;
              prepareGroundFaces(drapedBuckets,N,true);
              texture=baseTexture;
            }
          }
          if(!exporting&&!wireCol&&texture&&!(draped&&vectorDrape)){
            paintTerrainPreview(targetCtx,texture,toScreen,{W,H,dpr,cx,cy,unitScale,analysisVisible});
          }else{
            if(!exporting){setTerrainBackend("Canvas");renderStats.terrainFaces=2*(N-1)**2;renderStats.terrainStride=1;}
            const quads = [];
            for (let r = 0; r < N - 1; r++) {
              const y0 = -50 + r * cell, y1 = y0 + cell;
              for (let c = 0; c < N - 1; c++) {
                const x0 = -50 + c * cell, x1 = x0 + cell;
                const p0 = toScreen(x0, y0, gridNodeSlabZ(r, c)), p1 = toScreen(x1, y0, gridNodeSlabZ(r, c + 1));
                const p2 = toScreen(x1, y1, gridNodeSlabZ(r + 1, c + 1)), p3 = toScreen(x0, y1, gridNodeSlabZ(r + 1, c));
                quads.push({ r, c, x0, y0, x1, y1, pts: [p0, p1, p2, p3], depth: (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25 });
              }
            }
            const faces=[];
            for(const q of quads){
              for(const [k,ids] of [[0,[0,1,2]],[1,[0,2,3]]]){
                const pts=ids.map(i=>q.pts[i]);
                faces.push({q,k,ids,pts,depth:pts.reduce((a,p)=>a+p.depth,0)/3,faceId:2*(q.r*(N-1)+q.c)+k});
              }
            }
            faces.sort((a,b)=>a.depth-b.depth);
            // A half CSS pixel leaves uncovered antialiased edges in 1× PNG.
            // Allow enough source texels for the expanded clip at print scale.
            const overlap=exportOpts?Math.max(.5,1.2/dpr):.5;
            const padding=exportOpts&&texture?Math.max(2,Math.ceil(3*texture.size/(100*unitScale))):2;
            for(const f of faces){
              const q=f.q;
              if(showMesh||texture){
                if(texture){
                  const uvs=(texture.size-1)/(N-1);
                  const uv=[[q.c*uvs,q.r*uvs],[(q.c+1)*uvs,q.r*uvs],[(q.c+1)*uvs,(q.r+1)*uvs],[q.c*uvs,(q.r+1)*uvs]];
                  drawTexturedTri(targetCtx,texture.tex,texture.size,...f.pts,...f.ids.map(i=>uv[i]),overlap,padding);
                }else{
                  const [r,g,b]=evaluateTerrainPixelRgb((q.x0+q.x1)/2,(q.y0+q.y1)/2,theme,sunVec,solarData,windGrid);
                  const fill=rgbToHex(r,g,b);
                  drawPolyPath(f.pts,fill,fill,0.35);
                }
                if(wireCol)drawPolyPath(f.pts,null,wireCol,0.35*lw);
              }
              const pieces=vectorDrape?drapedBuckets?.get(f.faceId):null;
              if(pieces)for(const item of pieces){
                const {layer,p,poly}=item;
                const style=terrainAreaStyle(layer,p,theme,analysisVisible),fill=style.fill;
                if(!fill)continue;
                const pts=poly.map(([x,y])=>toScreen(x,y,sampleTerrainSlabZ(x,y)+0.005));
                const opacity=clamp(Number(layer.opacity??1),0,1);
                if(isSvg)svgCollector.push(`<g opacity="${opacity}">`);
                else{targetCtx.save();targetCtx.globalAlpha=opacity;}
                drawPolyPath(pts,fill,opacity>=0.99&&!fill.startsWith("rgba")?fill:null,opacity>=0.99&&!fill.startsWith("rgba")?0.20:0);
                if(isSvg)svgCollector.push("</g>");else targetCtx.restore();
              }
            }
          }
        }

        if (t.enabled && t.showContours && cachedContours.length) {
          cachedContours.forEach(seg => {
            drawLine(
              toScreen(seg.x1, seg.y1, sampleTerrainSlabZ(seg.x1, seg.y1) + 0.10),
              toScreen(seg.x2, seg.y2, sampleTerrainSlabZ(seg.x2, seg.y2) + 0.10),
              seg.major ? theme.contourMajor : theme.contourMinor,
              (seg.major ? 0.95 : 0.45) * lw
            );
          });
        }

        // Real D8 Hydrology Drainage Flow Paths
        if (state.showFlowPaths && cachedHydro && cachedHydro.streams.length) {
          const flowCol = theme.isDark ? "#38bdf8" : "#0284c7";
          cachedHydro.streams.forEach(st => {
            drawLine(
              toScreen(st.x1, st.y1, sampleTerrainSlabZ(st.x1, st.y1) + 0.18),
              toScreen(st.x2, st.y2, sampleTerrainSlabZ(st.x2, st.y2) + 0.18),
              flowCol, st.weight * 0.72 * lw
            );
          });
        }
        if(analysisVisible){if(isSvg)svgCollector.push("</g>");else targetCtx.restore();}
      }

      // Use a neutral paper base for unclassified ground. This belongs to the
      // presentation only and adds no area to exports of GIS or analysis data.
      if(!state.explosion && visibleLayers.length && state.showPlates && state.plateOpacity>0 &&
          !analysisVisible && !draped && !(state.terrain.enabled && state.terrain.showMesh && state.terrain.heightsM)){
        const outline=buildClipPolygon(48,state.siteClipShape).map(([x,y])=>toScreen(x,y,0));
        drawPolyPath(outline,hexToRgba(theme.terrainBase,Math.min(1,state.plateOpacity/22)),null,0);
      }

      // 2. Corner Explode Guides
      if (!draped && state.showGuides && state.explosion > 0 && visibleLayers.length > 1) {
        const zMax = stackBase+(visibleLayers.length - 1) * state.explosion * 0.8;
        corners.forEach(([x, y]) => drawLine(toScreen(x, y, stackBase), toScreen(x, y, zMax), theme.guideColor, 0.8, [3, 3]));
      }

      // Helper for Instant Cast Shadows
      const renderCastShadows = (bldgLayer, zBase) => {
        if (!state.showShadows || state.shadowMode !== "instant" || !state.extrude || sun.altDeg <= 2.5 || sunVec[2] <= 0.04) return;
        const shadowPieces=getShadowGeometry(bldgLayer,sunVec,draped);
        if(!shadowPieces.length)return;
        const drawPieces=target=>{
          for(const data of shadowPieces){
            let i=0;
            while(i<data.length){
              const count=data[i++],points=new Array(count);
              for(let j=0;j<count;j++)points[j]=toScreen(data[i++],data[i++],zBase+data[i++]+0.14);
              drawPolyPath(points,theme.shadowColor,null,0,target);
            }
          }
        };
        const alpha = clamp(state.shadowOpacity ?? 0.28, 0.08, 0.78);
        if (isSvg) {
          svgCollector.push(`<g opacity="${alpha.toFixed(2)}">`);
          drawPieces(null);
          svgCollector.push(`</g>`);
        } else {
          if (shadowCanvas.width !== Math.round(W * dpr) || shadowCanvas.height !== Math.round(H * dpr)) { shadowCanvas.width = Math.round(W * dpr); shadowCanvas.height = Math.round(H * dpr); }
          shadowCtx.setTransform(dpr, 0, 0, dpr, 0, 0); shadowCtx.clearRect(0, 0, W, H);
          drawPieces(shadowCtx);
          targetCtx.save(); targetCtx.globalAlpha = alpha; targetCtx.setTransform(1, 0, 0, 1, 0, 0); targetCtx.drawImage(shadowCanvas, 0, 0); targetCtx.restore(); targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      };

      // The live view uses continuous vector strokes for roads; SDF union is reserved for 3D CAD mesh generation.

      const lastRoute=visibleLayers.findLast(l=>["road","rail","footpath"].includes(l.kind));
      const decks=lastRoute&&(draped||!state.explosion)?visibleDecks(visibleLayers,draped):[];
      for(const deck of decks)if(deck.layer.kind==="rail")for(const p of deck.members)if(p.points?.length){
        for(const q of [p.points[0],p.points.at(-1)])railEnds.set(cadKey(q),(draped?0:stackBase)+deck.z+.11);
      }
      // 3. Draw Layers Bottom-to-Top
      visibleLayers.forEach((layer, idx) => {
        const z = draped ? 0 : stackBase+idx * state.explosion * 0.8;
        const zOff = draped ? idx * 0.045 : 0;
        const isDense = layer.primitives.length > 150;
        const zAt = (x, y) => z + zOff + (draped ? sampleTerrainSlabZ(x, y) : 0);

        let strokeCol = layer.color || (theme.isDark ? "#e2e8f0" : "#0f172a");
        let fillCol = layer.fill || null;
        if (!layer.customColor) {
          if (layer.kind === "green") { strokeCol = theme.defaultGreen; fillCol = theme.defaultGreen; }
          else if (layer.kind === "plaza") { strokeCol = theme.defaultPlaza; fillCol = theme.defaultPlaza; }
          else if (layer.kind === "parking") { strokeCol = theme.parkingEdge || "#a68d64"; fillCol = theme.parkingSurface || "#e6d7b9"; }
          else if (layer.kind === "beach") { strokeCol = theme.defaultBeach || "#e7d3a4"; fillCol = theme.defaultBeach || "#e7d3a4"; }
          else if (layer.kind === "roadArea") { strokeCol = theme.roadEdge; fillCol = theme.roadSurface; }
          else if (layer.kind === "footpathArea") { strokeCol = theme.footpathEdge || theme.roadEdge; fillCol = theme.footpathSurface || theme.roadSurface; }
          else if (layer.kind === "water") { strokeCol = theme.isDark ? "#38bdf8" : "#0284c7"; fillCol = theme.defaultWater; }
          else if (layer.kind === "road" && theme.isDark) strokeCol = "#cbd5e1";
          else if (layer.kind === "footpath" && theme.isDark) strokeCol = "#94a3b8";
          else if (layer.kind === "building" && theme.isDark) strokeCol = "#e2e8f0";
        }

        if (!isSvg) { targetCtx.save(); targetCtx.globalAlpha = layer.opacity ?? 1; }

        if (isSvg) svgCollector.push(`<g opacity="${clamp(Number(layer.opacity ?? 1),0,1)}">`);
        const platePts = corners.map(([x, y]) => toScreen(x, y, draped ? sampleTerrainSlabZ(x,y) : z));
        const plateVisible = state.showPlates && !(analysisVisible && idx===0) && !draped
          && ((!draped && state.explosion > 0) || idx === 0);
        if (plateVisible) {
          const plateAlpha = clamp(Number(state.plateOpacity ?? 16) / 100, 0, 0.55);
          if (isSvg) {
            if (plateAlpha > 0) {
              svgCollector.push(`<g opacity="${plateAlpha.toFixed(3)}">`);
              drawPolyPath(platePts, theme.plateFill, null, 0);
              svgCollector.push(`</g>`);
            }
            // Keep the plate edge legible while its fill stays translucent.
            drawPolyPath(platePts, null, theme.plateStroke, 0.75 * lw);
          } else {
            if (plateAlpha > 0) {
              targetCtx.save(); targetCtx.globalAlpha *= plateAlpha;
              drawPolyPath(platePts, theme.plateFill, null, 0);
              targetCtx.restore();
            }
            drawPolyPath(platePts, null, theme.plateStroke, 0.75 * lw);
          }
        }

        if (state.explosion > 0 || state.calloutSide !== "none") {
          // Bind each leader to one of the four corners of this exact layer plate.
          // This avoids feature-centroid anchors and arbitrary points along an edge.
          layerAnchors.push({
            layer, idx: state.layers.indexOf(sourceLayer.get(layer)||layer)+1,
            edgePoints: platePts.map(pt => ({ x: pt.x, y: pt.y })),
            key: getCalloutPositionKey(layer, idx + 1),
            swatch: (["green", "plaza", "parking", "beach"].includes(layer.kind)) ? (fillCol || strokeCol) : ((layer.kind === "road" || layer.kind === "footpath") ? (layer.kind === "road" ? theme.roadEdge : (theme.footpathEdge || theme.roadEdge)) : strokeCol)
          });
        }

        if (["road","footpath","rail"].includes(layer.kind)) {
          const assembled=draped||!state.explosion;
          if(layer.kind==="rail")for(const p of layer.primitives)if(p.referenceOnly&&p.points){
            const pts=p.points.map(([x,y])=>toScreen(x,y,zAt(x,y)+.1));
            for(let i=1;i<pts.length;i++)drawLine(pts[i-1],pts[i],strokeCol,.85*lw,[3,3]);
          }
          if(!draped){
            // Trim stroke caps at the actual site boundary, in both output paths.
            const clip=buildClipPolygon(48,state.siteClipShape).map(([x,y])=>toScreen(x,y,zAt(x,y)));
            if(isSvg){
              const d=clip.map(p=>p.x.toFixed(4)+","+p.y.toFixed(4)).join(" ");
              svgCollector.push(`<defs><clipPath id="site-${idx}"><polygon points="${d}"/></clipPath></defs><g clip-path="url(#site-${idx})">`);
            }else{
              targetCtx.beginPath();clip.forEach((p,i)=>i?targetCtx.lineTo(p.x,p.y):targetCtx.moveTo(p.x,p.y));targetCtx.closePath();targetCtx.clip();
            }
          }
          const route=layer.primitives.filter(p=>!p.referenceOnly&&(!assembled||!p.bridge));
          if(layer.kind==="rail")drawRails(layer,route,zAt);
          else if(!draped)drawTransportNetwork({...layer,primitives:route},zAt);
          if(!draped&&isSvg)svgCollector.push("</g>");
          if(isSvg)svgCollector.push("</g>");
          if (!isSvg) targetCtx.restore();
          if(assembled&&layer===lastRoute){
            const seen=new Set();
            for(const {layer:l,poly,z:height,members} of decks){
              const top=(draped?0:stackBase)+height+.11;
              const project=r=>r.map(([x,y])=>toScreen(x,y,top));
              if(isSvg)svgCollector.push(`<g opacity="${clamp(Number(l.opacity??1),0,1)}">`);
              else{targetCtx.save();targetCtx.globalAlpha=l.opacity??1;}
              if(l.kind==="rail"){
                const tracks=members.filter(p=>!seen.has(p));
                drawRails(l,tracks,()=>top-.1,true);
                tracks.forEach(p=>seen.add(p));
              }else drawCompoundPoly(project(poly[0]),poly.slice(1).map(project),terrainFeatureFill(l,{},theme),null,0);
              if(isSvg)svgCollector.push("</g>");else targetCtx.restore();
            }
          }
          return;
        }

        if (layer.extrude && state.extrude) {
          if (!isSvg) targetCtx.restore();
          renderCastShadows(layer, z);
          if (!isSvg) { targetCtx.save(); targetCtx.globalAlpha = layer.opacity ?? 1; }
        }

        const bldgEdgeCol = isDense && !theme.isDark ? "rgba(15,23,42,0.28)" : (theme.isDark ? "rgba(226,232,240,0.40)" : strokeCol);
        const bldgWallLw = isDense ? 0.30 * lw : 0.62 * lw;
        const bldgRoofLw = isDense ? 0.42 * lw : 0.85 * lw;

        let sorted = layer.primitives;
        if (state.extrude && layer.extrude) {
          const hScale = state.heightScale || 1;
          const dOf = p => {
              if (p.type !== "poly" || !p.points?.length) return -99999;
              let sx = 0, sy = 0; p.points.forEach(pt => { sx += pt[0]; sy += pt[1]; });
              return project(sx / p.points.length, sy / p.points.length, z).depth + (p.minH || 0) * hScale * 0.6;
            };
          sorted = sorted.map(p=>({p,d:dOf(p)})).sort((a,b)=>a.d-b.d).map(entry=>entry.p);
        }

        sorted.forEach(p => {
          if(draped&&p.type==="poly"&&!(p.h&&layer.extrude&&state.extrude))return;
          if (p.type === "line") {
            const lc = layer.customColor ? strokeCol : (p.color && !theme.isDark ? p.color : strokeCol);
            drawLine(toScreen(p.x1, p.y1, zAt(p.x1, p.y1)), toScreen(p.x2, p.y2, zAt(p.x2, p.y2)), lc, (p.w || (isDense ? 0.55 : 0.95)) * lw, p.dash || []);
          } else if (p.type === "polyline" && p.points?.length >= 2) {
            const isTransport = layer.kind === "road" || layer.kind === "footpath";
            const lc = isTransport
              ? (layer.customColor ? (layer.fill || strokeCol) : (layer.kind === "road" ? theme.roadSurface : theme.footpathSurface))
              : (layer.customColor ? strokeCol : (p.color && !theme.isDark ? p.color : strokeCol));
            const widthM = Number(p.widthM) || (layer.kind === "footpath" ? 1.8 : 4.8);
            const screenWidth = isTransport ? clamp((widthM / getMetersPerSlab()) * unitScale * 1.12, layer.kind === "road" ? 3.6 : 2.35, layer.kind === "road" ? 32 : 16) * clamp(lw, 0.75, 1.6) : (p.w || 0.85) * lw;
            const edge = layer.kind === "road" ? (theme.roadEdge || "#536174") : (theme.footpathEdge || "#8a8176");
            for (let i = 0; i < p.points.length - 1; i++) {
              const a = toScreen(p.points[i][0], p.points[i][1], zAt(p.points[i][0], p.points[i][1]) + (isTransport ? 0.06 : 0));
              const b = toScreen(p.points[i + 1][0], p.points[i + 1][1], zAt(p.points[i + 1][0], p.points[i + 1][1]) + (isTransport ? 0.06 : 0));
              if (isTransport) drawLine(a, b, edge, screenWidth + 1.1, p.dash || []);
              drawLine(a, b, lc, screenWidth, p.dash || []);
            }
          } else if (p.type === "poly" && p.points?.length >= 3) {
            if (p.h && state.extrude && layer.extrude) {
              let zLayerBase = z, zSkirtBottom = null;
              if (draped) {
                const datum=terrainBuildingDatum(p);
                zLayerBase=datum.max; zSkirtBottom=datum.min-0.02;
              }
              const mesh=buildingMesh(p,zLayerBase,zSkirtBottom,!!draped);
              const {walls,roofs}=projectBuilding(mesh,toScreen,sunVec);
              const hMeters = p.h * (state.heightScale || 1) * getMetersPerSlab();
              const isFloodFlagged = state.analysisOverlay === "flood" && state.floodFlagBldgs && cachedFloodRiskBldgs.has(p);
              const heatHex = isFloodFlagged ? "#ef4444" : (state.bldgHeatmap ? colorForBuildingHeightM(hMeters) : null);
              const baseWallHex = heatHex || (state.useOsmColors && p.wallColor ? p.wallColor : (theme.isDark ? "#334155" : "#e6ecf3"));
              const baseRoofHex = heatHex ? shadeHex(heatHex, 1.12) : (state.useOsmColors && p.roofColor ? p.roofColor : (p.fill || fillCol || (theme.isDark ? "#64748b" : "#ffffff")));

              walls.forEach(f => {
                const fac = theme.isDark ? (0.58 + 0.50 * ((f.dot + 1) * 0.5)) : (0.78 + 0.28 * ((f.dot + 1) * 0.5));
                drawPolyPath(f.pts, shadeHex(baseWallHex, f.foundation?fac*0.84:fac), isFloodFlagged ? "#991b1b" : bldgEdgeCol, f.subtle ? bldgWallLw * 0.6 : bldgWallLw);
              });
              roofs.forEach(f => {
                const fac = roofs.length === 1 ? (theme.isDark ? 0.96 : 1.0) : (theme.isDark ? (0.68 + 0.44 * ((f.dot + 1) * 0.5)) : (0.84 + 0.18 * ((f.dot + 1) * 0.5)));
                drawPolyPath(f.pts, shadeHex(baseRoofHex, fac), f.subtle ? hexToRgba(bldgEdgeCol, 0.25) : (isFloodFlagged ? "#991b1b" : bldgEdgeCol), f.subtle ? bldgWallLw * 0.65 : bldgRoofLw);
              });
            } else {
              const dimForAnalysis = (draped || !state.explosion) && analysisVisible && ["green","parking","plaza","beach"].includes(layer.kind);
              const outerS = p.points.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1])));
              const holesS = (p.holes || []).map(h => h.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1]))));
              let polyFill = p.fill || fillCol || null, polyStroke = null, polyWidth = 0;
              if (dimForAnalysis) { polyFill = null; polyStroke = theme.isDark ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.20)"; polyWidth = 0.55 * lw; }
              else if (layer.kind === "green") {
                if (layer.solidOnly) { polyFill = layer.customColor ? (layer.fill || layer.color) : (p.fill || fillCol || theme.defaultGreen); polyStroke = state.greenOutlines && !p.canopy && !p.estimatedCover ? shadeHex(polyFill, theme.isDark ? 1.25 : 0.72) : null; polyWidth = polyStroke ? 0.68 * lw : 0; }
                else { polyFill = polyFill ? hexToRgba(polyFill, 0.24) : null; polyStroke = strokeCol; polyWidth = 0.85 * lw; }
              } else if (["plaza", "water", "parking", "beach", "roadArea", "footpathArea"].includes(layer.kind)) {
                if (layer.solidOnly) {
                  polyFill = layer.customColor ? (layer.fill || layer.color) : (fillCol || strokeCol);
                  polyStroke = null;
                } else { polyFill = polyFill ? hexToRgba(polyFill, 0.24) : null; polyStroke = strokeCol; polyWidth = 0.8 * lw; }
              } else { polyStroke = strokeCol; polyWidth = 0.85 * lw; }
              drawCompoundPoly(outerS, holesS, polyFill, polyStroke, polyWidth);
            }
          }
        });
        if (!isSvg) targetCtx.restore(); else svgCollector.push("</g>");
      });

      // 4. Interactive Section Line A–A' Overlay on 3D Scene
      if (state.showSection) {
        const angRad = (state.sectionAngle * Math.PI) / 180;
        const dx = Math.cos(angRad), dy = Math.sin(angRad);
        const nx = -dy, ny = dx;
        const ox = nx * state.sectionOffset, oy = ny * state.sectionOffset;
        const aPt = clipSegment(ox - dx * 90, oy - dy * 90, ox + dx * 90, oy + dy * 90, 49.5, "square");
        if (aPt) {
          const zA = (draped ? sampleTerrainSlabZ(aPt[0], aPt[1]) : 0) + 1.2;
          const zB = (draped ? sampleTerrainSlabZ(aPt[2], aPt[3]) : 0) + 1.2;
          const sA = toScreen(aPt[0], aPt[1], zA), sB = toScreen(aPt[2], aPt[3], zB);
          drawLine(sA, sB, "#ef4444", 2.0, [6, 4]);
          [[sA, "A"], [sB, "A'"]].forEach(([sp, lbl]) => {
            if (isSvg) {
              svgCollector.push(`<circle cx="${sp.x.toFixed(3)}" cy="${sp.y.toFixed(3)}" r="9" fill="#ef4444" stroke="#ffffff" stroke-width="1.5"/>`);
              svgCollector.push(`<text x="${sp.x.toFixed(3)}" y="${(sp.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${lbl}</text>`);
            } else {
              targetCtx.save();
              targetCtx.beginPath(); targetCtx.arc(sp.x, sp.y, 9.5, 0, Math.PI * 2); targetCtx.fillStyle = "#ef4444"; targetCtx.fill();
              targetCtx.strokeStyle = "#ffffff"; targetCtx.lineWidth = 1.6; targetCtx.stroke();
              targetCtx.fillStyle = "#ffffff"; targetCtx.font = `800 9.5px ${state.fontFamily}`; targetCtx.textAlign = "center"; targetCtx.fillText(lbl, sp.x, sp.y + 3.5);
              targetCtx.restore();
            }
          });
          if(!exporting)renderSectionProfile(aPt);
        }
      }

      // 5. Walkability Rings
      if (state.showWalkRings) {
        const mps = getMetersPerSlab();
        const ringsM = state.siteRadiusM >= 350 ? [100, 250, 400] : [30, 60, 100];
        ringsM.forEach(rm => {
          const rs = rm / mps; if (rs > 52) return;
          const pts = [];
          for (let i = 0; i <= 48; i++) {
            const a = (i / 48) * Math.PI * 2, px = Math.cos(a) * rs, py = Math.sin(a) * rs;
            pts.push(toScreen(px, py, (draped ? sampleTerrainSlabZ(px, py) : 0) + 0.35));
          }
          for (let i = 0; i < pts.length - 1; i++) drawLine(pts[i], pts[i + 1], "#2563eb", 1.15, [4, 4]);
          const lblPt = pts[36], lbl = `${rm}m (${(rm / 80).toFixed(rm >= 100 ? 1 : 0)}m walk)`;
          if (isSvg) svgCollector.push(`<text x="${lblPt.x.toFixed(3)}" y="${(lblPt.y - 3).toFixed(1)}" font-family="${escapeXml(state.fontFamily)}" font-size="9.5" font-weight="700" fill="#2563eb">${escapeXml(lbl)}</text>`);
          else { targetCtx.save(); targetCtx.font = `700 9.5px ${state.fontFamily}`; targetCtx.fillStyle = theme.isDark ? "#60a5fa" : "#1d4ed8"; targetCtx.fillText(lbl, lblPt.x + 3, lblPt.y - 3); targetCtx.restore(); }
        });
      }

      // 6. Wind Flow Streamlines (color-coded by real shelter/exposure factor!)
      if (state.showWind) {
        const wd = ((state.windDirDeg ?? 235) * Math.PI) / 180;
        const blowX = -Math.sin(wd), blowY = Math.cos(wd), perpX = -blowY, perpY = blowX;
        const zWind = (draped ? terrainMidZ * 1.35 : zMaxTotal * 0.45) + 11;
        const wGrid = getWindShelterGrid();
        const spdNorm = clamp((state.windSpeedMs || 6) / 11, 0.55, 1.45);
        [-36, -18, 0, 18, 36].forEach(offset => {
          const sx = -blowX * 38 + perpX * offset, sy = -blowY * 38 + perpY * offset;
          const ex = blowX * 34 * spdNorm + perpX * offset, ey = blowY * 34 * spdNorm + perpY * offset;
          const factor = sampleBilinearNodeGrid(wGrid, state.terrain.gridSize, (sx + ex) * 0.5, (sy + ey) * 0.5);
          const col = factor < 0.65 ? "#10b981" : (factor > 1.08 ? "#ef4444" : (theme.isDark ? "#38bdf8" : "#2563eb"));
          const p0 = toScreen(sx, sy, zWind), p1 = toScreen(ex, ey, zWind);
          drawLine(p0, p1, col, 1.7, [6, 4]);
          drawPolyPath([p1, toScreen(ex - blowX * 5 + perpX * 2.6, ey - blowY * 5 + perpY * 2.6, zWind), toScreen(ex - blowX * 5 - perpX * 2.6, ey - blowY * 5 - perpY * 2.6, zWind)], col, null, 0);
        });
      }

      // 7. Heliodon 3D Sun Path Dome
      if (state.showHeliodon) {
        const domeR = 59, zBaseD = draped ? terrainMidZ * 0.4 : 0;
        const drawArc = (dStr, stroke, width, dash = []) => {
          let prev = null;
          for (let h = 0; h <= 24; h += 0.25) {
            const sp = computeSolarPosition(state.geoLat, state.geoLon, dStr, h, state.sunTz);
            if (sp.altDeg >= 0) {
              const p = toScreen(sp.vecSlab[0] * domeR, sp.vecSlab[1] * domeR, zBaseD + sp.vecSlab[2] * domeR);
              if (prev) drawLine(prev, p, stroke, width, dash); prev = p;
            } else prev = null;
          }
        };
        let prevR = null;
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * Math.PI * 2, pt = toScreen(Math.cos(a) * domeR, Math.sin(a) * domeR, zBaseD);
          if (prevR) drawLine(prevR, pt, theme.isDark ? "rgba(251,191,36,0.35)" : "rgba(180,83,9,0.28)", 1.0);
          prevR = pt;
        }
        const yr = (state.sunDate || "2026-06-21").slice(0, 4);
        drawArc(`${yr}-06-21`, "#f59e0b", 1.25, [4, 3]);
        drawArc(`${yr}-03-21`, "#eab308", 1.0, [2, 3]);
        drawArc(`${yr}-12-21`, "#0ea5e9", 1.25, [4, 3]);
        drawArc(state.sunDate, "#ef4444", 1.9, []);
        if (sun.altDeg > 0) {
          const orbPt = toScreen(sunVec[0] * domeR, sunVec[1] * domeR, zBaseD + sunVec[2] * domeR);
          drawLine(orbPt, toScreen(0, 0, zBaseD + 4), "#f59e0b", 1.5, [5, 3]);
          if (isSvg) svgCollector.push(`<circle cx="${orbPt.x.toFixed(3)}" cy="${orbPt.y.toFixed(3)}" r="8" fill="#fbbf24" stroke="#b45309" stroke-width="1.5"/>`);
          else {
            targetCtx.save(); targetCtx.beginPath(); targetCtx.arc(orbPt.x, orbPt.y, 13, 0, Math.PI * 2); targetCtx.fillStyle = "rgba(251,191,36,0.26)"; targetCtx.fill();
            targetCtx.beginPath(); targetCtx.arc(orbPt.x, orbPt.y, 7.5, 0, Math.PI * 2); targetCtx.fillStyle = "#fbbf24"; targetCtx.fill();
            targetCtx.strokeStyle = "#b45309"; targetCtx.lineWidth = 1.5; targetCtx.stroke(); targetCtx.restore();
          }
        }
      }

      // 8. Minimalist Rotating Architectural North Arrow (always synced to camera yaw!)
      const frameInset = (isSvg || exportOpts) && state.exportFrame!==false ? clamp(Number(state.exportFrameInset??16),6,40):0;
      const paperMargin = Math.max(18,frameInset+14);
      if (state.showNorthArrow) {
        const naOnLeft = state.calloutSide === "left" || (state.calloutSide === "float" && Number(state.calloutX ?? 80) >= 50);
        const naX = naOnLeft ? W-paperMargin-24 : paperMargin+24;
        const naY = paperMargin+24;
        const yawRad = (state.yaw * Math.PI) / 180;
        // North vector in slab coords is (0, -1). Rotated by yaw:
        const nx = Math.sin(yawRad), ny = -Math.cos(yawRad);
        const px = -ny, py = nx;
        const tip = { x: naX + nx * 16, y: naY + ny * 16 };
        const baseL = { x: naX + px * 5.5 - nx * 4, y: naY + py * 5.5 - ny * 4 };
        const baseR = { x: naX - px * 5.5 - nx * 4, y: naY - py * 5.5 - ny * 4 };
        const lbl = { x: naX + nx * 24, y: naY + ny * 24 };
        if (isSvg) {
          svgCollector.push(`<circle cx="${naX}" cy="${naY}" r="18" fill="${theme.calloutBg}" stroke="${theme.calloutBorder}" stroke-width="1" opacity="0.9"/>`);
          svgCollector.push(`<polygon points="${tip.x.toFixed(3)},${tip.y.toFixed(3)} ${baseL.x.toFixed(3)},${baseL.y.toFixed(3)} ${naX},${naY}" fill="${theme.compass}"/>`);
          svgCollector.push(`<polygon points="${tip.x.toFixed(3)},${tip.y.toFixed(3)} ${baseR.x.toFixed(3)},${baseR.y.toFixed(3)} ${naX},${naY}" fill="${theme.calloutBg}" stroke="${theme.compass}" stroke-width="0.9"/>`);
          svgCollector.push(`<text x="${lbl.x.toFixed(3)}" y="${(lbl.y + 3.5).toFixed(1)}" text-anchor="middle" font-family="${escapeXml(state.fontFamily)}" font-size="9.5" font-weight="800" fill="${theme.compass}">N</text>`);
        } else {
          targetCtx.save();
          targetCtx.globalAlpha = 0.92;
          targetCtx.beginPath(); targetCtx.arc(naX, naY, 18, 0, Math.PI * 2); targetCtx.fillStyle = theme.calloutBg; targetCtx.fill();
          targetCtx.strokeStyle = theme.calloutBorder; targetCtx.lineWidth = 1; targetCtx.stroke();
          targetCtx.globalAlpha = 1;
          drawPolyPath([tip, baseL, { x: naX, y: naY }], theme.compass, theme.compass, 0.7);
          drawPolyPath([tip, baseR, { x: naX, y: naY }], theme.calloutBg, theme.compass, 0.9);
          targetCtx.font = `800 9.5px ${state.fontFamily}`; targetCtx.fillStyle = theme.compass; targetCtx.textAlign = "center";
          targetCtx.fillText("N", lbl.x, lbl.y + 3.5);
          targetCtx.restore();
        }
      }

      // 9. Layer Callouts — boundary-anchored, docked or independently movable.
      // Export renders must not alter live pointer hit areas.
      if (!isSvg && !exportOpts) { lastCalloutLayout = null; lastCalloutHitAreas = []; }
      if (state.calloutSide !== "none" && layerAnchors.length) {
        const count = layerAnchors.length;
        const calloutScale = clamp(Number(state.calloutScale ?? 100), 75, 130) / 100;
        const titleSize = 10.5 * calloutScale, subSize = 9.5 * calloutScale;
        const baseBoxH = (state.showCalloutSub ? 38 : 26) * calloutScale;
        const availH = Math.max(60, H - 112);
        const requestedGap = clamp(Number(state.calloutGap ?? 10) * calloutScale, 0, 52);
        const gap = count > 1 ? Math.min(requestedGap, Math.max(0, (availH - count * 22) / (count - 1))) : 0;
        let boxH = Math.min(baseBoxH, Math.max(22, Math.floor((availH - (count - 1) * gap) / count)));
        const follow = state.calloutArrange==="auto" && state.explosion>0 && !draped;
        const pitchPx = Math.abs(project3D(0,0,state.explosion*0.8).y*unitScale);
        if(follow && count>1)boxH=Math.min(boxH,Math.max(20, pitchPx-Math.max(2,gap)));
        boxH=Math.min(boxH,Math.max(12,(availH-gap*(count-1))/count));
        const showSubLine = state.showCalloutSub && boxH >= 32*calloutScale;
        const edgeInset = Math.max(frameInset+12,clamp(Number(state.calloutInset ?? 18), 6, 42));
        const calloutOpacity = clamp(Number(state.calloutOpacity ?? 92), 55, 100) / 100;
        const individualMode = state.calloutArrange === "individual";

        // Always use the deterministic leftmost/rightmost corner of the relevant
        // tile. Dragging or reordering labels cannot change their geometric anchor.
        const chooseEdgePoint = (item, labelOnRight) => {
          const pts = Array.isArray(item.edgePoints) ? item.edgePoints : [];
          if (!pts.length) return { x: cx, y: H / 2 };
          return pts.reduce((best, pt) => {
            if (!best) return pt;
            return labelOnRight ? (pt.x > best.x ? pt : best) : (pt.x < best.x ? pt : best);
          }, null);
        };

        let maxTextW = 104;
        if (!isSvg) targetCtx.save();
        const sortSideRight = state.calloutSide === "right" || (state.calloutSide === "float" && Number(state.calloutX ?? 80) >= 50);
        const sortable = layerAnchors.map(item => ({
          ...item,
          sortEdge: chooseEdgePoint(item, sortSideRight)
        }));
        const orderedCallouts = !follow && state.calloutSort === "layer"
          ? [...sortable].sort((a,b)=>b.idx-a.idx)
          : [...sortable].sort((a, b) => a.sortEdge.y - b.sortEdge.y || b.idx - a.idx);
        const rows = orderedCallouts.map(item => {
          const titleRaw = String(item.layer.name || "Layer").replace(/^\d+\s+/, "");
          const subRaw = showSubLine ? (item.layer.desc ?? "").trim() : "";
          if (isSvg) maxTextW = Math.max(maxTextW, estimateTextWidthPx(titleRaw, titleSize, true), estimateTextWidthPx(subRaw, subSize, false));
          else {
            targetCtx.font = `700 ${titleSize}px ${state.fontFamily}`; maxTextW = Math.max(maxTextW, targetCtx.measureText(titleRaw).width);
            if (subRaw) { targetCtx.font = `${subSize}px ${state.fontFamily}`; maxTextW = Math.max(maxTextW, targetCtx.measureText(subRaw).width); }
          }
          return { ...item, titleRaw, subRaw };
        });

        const maxBoxW = Math.max(118, Math.min(252, Math.floor(W * 0.31)));
        const boxW = clamp(Math.ceil(maxTextW) + 28 * calloutScale, Math.min(Math.round(122 * calloutScale), maxBoxW), maxBoxW);
        const totalH = count * boxH + (count - 1) * gap;
        let marginX, topStart;
        if (state.calloutSide === "right") marginX = clamp(Math.max(...rows.map(r=>r.sortEdge.x))+edgeInset,edgeInset,Math.max(edgeInset,W-boxW-edgeInset));
        else if (state.calloutSide === "left") marginX = clamp(Math.min(...rows.map(r=>r.sortEdge.x))-boxW-edgeInset,edgeInset,Math.max(edgeInset,W-boxW-edgeInset));
        else marginX = clamp(edgeInset + (W - boxW - 2 * edgeInset) * (clamp(Number(state.calloutX ?? 80), 0, 100) / 100), edgeInset, Math.max(edgeInset, W - boxW - edgeInset));
        if (state.calloutSide === "float") topStart = clamp(56 + (H - totalH - 112) * (clamp(Number(state.calloutY ?? 45), 0, 100) / 100), 56, Math.max(56, H - totalH - 56));
        else if (state.calloutAlign === "top") topStart = Math.max(56, edgeInset + 40);
        else if (state.calloutAlign === "bottom") topStart = Math.max(56, H - totalH - edgeInset - 40);
        else topStart = Math.max(60, Math.min(H - totalH - 64, (H - totalH) / 2));

        const positionMap = state.calloutPositions && typeof state.calloutPositions === "object" ? state.calloutPositions : {};
        // One uniform step, following the projected explosion pitch when possible.
        const centers=rows.map(row=>row.sortEdge.y);
        if(follow){
          const low=56+boxH/2,high=Math.max(low,H-56-boxH/2);
          const avg=centers.reduce((a,b)=>a+b,0)/count;
          const projected=count>1?(centers[count-1]-centers[0])/(count-1):0;
          const step=count>1?Math.min((high-low)/(count-1),Math.max(boxH+Math.min(gap,2),projected)):0;
          const start=clamp(avg-step*(count-1)/2,low,Math.max(low,high-step*(count-1)));
          for(let i=0;i<count;i++)centers[i]=start+i*step;
        }
        const placedRows = rows.map((row, i) => {
          const saved = individualMode ? positionMap[row.key] : null;
          let bx = marginX, by = topStart + i * (boxH + gap);
          if(!individualMode){
            const offset=state.calloutOffsets?.[row.key];
            if(follow)by=centers[i]-boxH/2;
            bx+=(Number(offset?.x)||0)*W;
            by+=(Number(offset?.y)||0)*H;
          }
          if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) {
            bx = edgeInset + (W - boxW - 2 * edgeInset) * (clamp(Number(saved.x), 0, 100) / 100);
            by = 56 + (H - boxH - 112) * (clamp(Number(saved.y), 0, 100) / 100);
          }
          return { ...row, bx: clamp(bx, edgeInset, Math.max(edgeInset, W - boxW - edgeInset)), by: clamp(by, 56, Math.max(56, H - boxH - 56)), boxW, boxH };
        });

        const minX=Math.min(...placedRows.map(r=>r.bx)),maxX=Math.max(...placedRows.map(r=>r.bx+r.boxW));
        const minY=Math.min(...placedRows.map(r=>r.by)),maxY=Math.max(...placedRows.map(r=>r.by+r.boxH));
        const gx=clamp((Number(state.calloutGroupOffset?.x)||0)*W,Math.min(0,edgeInset-minX),Math.max(0,W-edgeInset-maxX));
        const gy=clamp((Number(state.calloutGroupOffset?.y)||0)*H,Math.min(0,56-minY),Math.max(0,H-56-maxY));
        for(const r of placedRows){r.bx+=gx;r.by+=gy;}
        if (!isSvg && !exportOpts && placedRows.length) {
          const xs = placedRows.map(r => r.bx), ys = placedRows.map(r => r.by);
          lastCalloutLayout = {
            x: Math.min(...xs), y: Math.min(...ys),
            w: Math.max(...placedRows.map(r => r.bx + boxW)) - Math.min(...xs),
            h: Math.max(...placedRows.map(r => r.by + boxH)) - Math.min(...ys),
            boxW, boxH, edgeInset, appliedGX:gx, appliedGY:gy
          };
          lastCalloutHitAreas = placedRows.map(r => ({ key: r.key, x: r.bx, y: r.by, w: boxW, h: boxH }));
        }

        placedRows.forEach(row => {
          const bx = row.bx, by = row.by, midY = by + boxH / 2;
          const labelOnRight = state.calloutSide==="right" || (state.calloutSide==="float" && bx + boxW * 0.5 >= cx);
          const leadX = labelOnRight ? bx : bx + boxW;
          const edgeAnchor = chooseEdgePoint(row, labelOnRight);
          const elbowX = leadX + (edgeAnchor.x - leadX) * 0.48;
          const padX = 11 * calloutScale, stripeW = 3.5 * calloutScale;
          const titleY = row.subRaw ? by + Math.round(boxH * 0.42) : by + Math.round(boxH * 0.5 + titleSize * 0.34);
          const subY = by + Math.round(boxH * 0.78);
          const leaderWidth = clamp(Number(state.calloutLeaderWidth ?? 1), 0.5, 2.5) * Math.max(0.85, calloutScale);
          const leaderStyle = String(state.calloutLeaderStyle || "elbow");
          const leaderStraight = leaderStyle.includes("straight") || Math.abs(midY-edgeAnchor.y)<0.05;
          const leaderArrow = leaderStyle.startsWith("arrow");
          const leaderDash = leaderStyle === "dashed" ? [6, 4] : leaderStyle === "dotted" ? [1.2, 3.2] : [];
          const labelEdgePoint = { x: leadX, y: midY };
          const leaderPoints = leaderStraight
            ? [labelEdgePoint, edgeAnchor]
            : [labelEdgePoint, { x: elbowX, y: midY }, { x: elbowX, y: edgeAnchor.y }, edgeAnchor];
          const drawCalloutLeader = () => {
            if (leaderPoints.length < 2) return;
            if (isSvg) {
              const d = leaderPoints.map((pt, j) => `${j ? "L" : "M"}${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(" ");
              const dash = leaderDash.length ? ` stroke-dasharray="${leaderDash.join(" ")}"` : "";
              svgCollector.push(`<path d="${d}" fill="none" stroke="${theme.leader}" stroke-width="${leaderWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`);
            } else {
              targetCtx.save(); targetCtx.beginPath();
              leaderPoints.forEach((pt, j) => j ? targetCtx.lineTo(pt.x, pt.y) : targetCtx.moveTo(pt.x, pt.y));
              targetCtx.strokeStyle = theme.leader; targetCtx.lineWidth = leaderWidth;
              targetCtx.lineCap = "round"; targetCtx.lineJoin = "round"; targetCtx.setLineDash(leaderDash); targetCtx.stroke(); targetCtx.restore();
            }
            if (leaderArrow) {
              const tip = edgeAnchor, next = leaderPoints[leaderPoints.length - 2], dx = tip.x - next.x, dy = tip.y - next.y, len = Math.max(0.001, Math.hypot(dx, dy));
              const ux = dx / len, uy = dy / len, size = 7 * calloutScale, wing = 3.2 * calloutScale;
              const base = { x: tip.x - ux * size, y: tip.y - uy * size };
              const pts = [tip, { x: base.x - uy * wing, y: base.y + ux * wing }, { x: base.x + uy * wing, y: base.y - ux * wing }];
              if (isSvg) svgCollector.push(`<polygon points="${pts.map(pt => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(" ")}" fill="${theme.leader}"/>`);
              else { targetCtx.save(); targetCtx.fillStyle = theme.leader; targetCtx.beginPath(); pts.forEach((pt,j)=>j?targetCtx.lineTo(pt.x,pt.y):targetCtx.moveTo(pt.x,pt.y)); targetCtx.closePath(); targetCtx.fill(); targetCtx.restore(); }
            } else {
              if (isSvg) svgCollector.push(`<circle cx="${edgeAnchor.x.toFixed(3)}" cy="${edgeAnchor.y.toFixed(3)}" r="${(2.4 * calloutScale).toFixed(2)}" fill="${theme.leader}"/>`);
              else { targetCtx.beginPath(); targetCtx.arc(edgeAnchor.x, edgeAnchor.y, 2.4 * calloutScale, 0, Math.PI * 2); targetCtx.fillStyle = theme.leader; targetCtx.fill(); }
            }
          };
          if (state.showCalloutLeaders) drawCalloutLeader();

          if (isSvg) {
            svgCollector.push(`<rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="${5 * calloutScale}" fill="${theme.calloutBg}" fill-opacity="${calloutOpacity.toFixed(2)}" stroke="${theme.calloutBorder}" stroke-width="1"/>`);
            svgCollector.push(`<rect x="${bx + 1}" y="${by + 1}" width="${stripeW}" height="${boxH - 2}" rx="${2 * calloutScale}" fill="${escapeXml(row.swatch || "#334155")}" fill-opacity="${calloutOpacity.toFixed(2)}"/>`);
            svgCollector.push(`<text x="${bx + padX}" y="${titleY}" font-family="${escapeXml(state.fontFamily)}" font-size="${titleSize.toFixed(2)}" font-weight="700" fill="${theme.calloutText}">${escapeXml(truncateSvgText(row.titleRaw, titleSize, boxW - padX - 10 * calloutScale, true))}</text>`);
            if (row.subRaw) svgCollector.push(`<text x="${bx + padX}" y="${subY}" font-family="${escapeXml(state.fontFamily)}" font-size="${subSize.toFixed(2)}" fill="${theme.calloutSub}">${escapeXml(truncateSvgText(row.subRaw, subSize, boxW - padX - 10 * calloutScale, false))}</text>`);
          } else {
            targetCtx.fillStyle = theme.calloutBg; targetCtx.strokeStyle = theme.calloutBorder; targetCtx.lineWidth = 1;
            targetCtx.beginPath(); if (targetCtx.roundRect) targetCtx.roundRect(bx, by, boxW, boxH, 5 * calloutScale); else targetCtx.rect(bx, by, boxW, boxH);
            targetCtx.save(); targetCtx.globalAlpha *= calloutOpacity; targetCtx.fill(); targetCtx.restore(); targetCtx.stroke();
            targetCtx.save(); targetCtx.globalAlpha *= calloutOpacity; targetCtx.fillStyle = row.swatch || "#334155"; targetCtx.fillRect(bx + 1, by + 1, stripeW, boxH - 2); targetCtx.restore();
            targetCtx.textAlign = "left";
            targetCtx.fillStyle = theme.calloutText; targetCtx.font = `700 ${titleSize}px ${state.fontFamily}`;
            targetCtx.fillText(truncateText(targetCtx, row.titleRaw, boxW - padX - 10 * calloutScale), bx + padX, titleY);
            if (row.subRaw) { targetCtx.fillStyle = theme.calloutSub; targetCtx.font = `${subSize}px ${state.fontFamily}`; targetCtx.fillText(truncateText(targetCtx, row.subRaw, boxW - padX - 10 * calloutScale), bx + padX, subY); }
          }
        });
        if (!isSvg) targetCtx.restore();
      }

      const originalBottomPad = (exportOpts || isSvg) ? paperMargin+4 : (state.showSection ? 196 : 62);
      const creditLines=[];
      const creditWidth=Math.max(60,W-2*paperMargin);
      for(const line of exportOpts?.omitCredits?[]:sourceCredits(state.dataSources)){
        let row="";
        for(const word of line.split(" ")){if(row&&estimateTextWidthPx(row+" "+word,10,false)>creditWidth){creditLines.push(row);row=word;}else row+=(row?" ":"")+word;}
        if(row)creditLines.push(row);
      }
      const bottomPad=originalBottomPad+(creditLines.length?creditLines.length*12+8:0);
      // 10. Analysis Legend Card
      const showLegend = state.showLegend && (state.analysisOverlay !== "none" || state.bldgHeatmap || (state.showShadows && state.shadowMode !== "instant") || state.showWind);
      let legW = 0, legH = 0;
      if (showLegend) {
        const items = [];
        let title = "SITE ANALYSIS";
        const activeMode = state.analysisOverlay!=="none" ? state.analysisOverlay : (state.showShadows && state.shadowMode === "cumulative") ? "shadow_hrs"
          : (state.showShadows && state.shadowMode === "irradiance") ? "shadow_kwh" : state.analysisOverlay;

        if (activeMode === "elevation") {
          title = `ELEVATION (${state.terrain.minM.toFixed(0)}–${state.terrain.maxM.toFixed(0)}m)`;
          items.push(["#2256a8", "Low"], ["#58b886", "Lower-Mid"], ["#f2c656", "Upper-Mid"], ["#e88044", "High"], ["#b63a38", "Peak"]);
        } else if (activeMode === "flood" && cachedFloodGrid) {
          if (state.floodMode === "surge") {
            if (cachedFloodGrid.surgeSourceCells) {
              title = `CONNECTED FLOOD (+${state.floodLevelM.toFixed(1)}m · ${cachedFloodGrid.pct.toFixed(0)}%)`;
              items.push(["#1e3a8a", "Deep >2.5m"], ["#0369a1", "Severe 1–2.5m"], ["#0ea5e9", "Mod 0.3–1m"], ["#7dd3fc", "Shallow <0.3m"], ["#cee4d4", "Low, not connected"]);
            } else {
              title = "NO MAPPED SURGE SOURCE";
              items.push(["#e5ebf2", "No mapped water source found"]);
            }
          } else {
            title = `PLUVIAL RUNOFF (${state.rainEventMmH} mm/h)`;
            items.push(["#1e3a8a", "Ponding >0.45m"], ["#0284c7", "Pool 0.15–0.45m"], ["#7dd3fc", "High Runoff (TWI)"], ["#fde047", "Wetness Path"]);
          }
          if (cachedFloodGrid.affectedCount > 0 && state.floodFlagBldgs) items.push(["#ef4444", `${cachedFloodGrid.affectedCount} Bldg(s) At Risk`]);
        } else if (activeMode === "slope") {
          title = `HORN 3×3 SLOPE (Avg ${cachedSlopeData ? cachedSlopeData.avgSlope.toFixed(1) : 0}°)`;
          items.push(["#22c55e", "0–4° Accessible"], ["#84cc16", "4–10° Buildable"], ["#facc15", "10–18° Mod"], ["#f97316", "18–26° Steep"], ["#dc2626", ">26° Very Steep"]);
        } else if (activeMode === "aspect") {
          title = `SOLAR ASPECT (${cachedSlopeData ? cachedSlopeData.optimalAspectPct.toFixed(0) : 0}% Opt.)`;
          items.push(["#ef4444", "South (Warm)"], ["#f59e0b", "SE / SW"], ["#06b6d4", "E / W"], ["#1e40af", "North (Shade)"]);
        } else if ((activeMode === "solar" || activeMode === "shadow_kwh") && solarData) {
          title = `CLEAR-SKY kWh/m²/d (Avg ${solarData.meanKwh.toFixed(2)})`;
          items.push(["#312e81", "Deep Shade"], ["#2563eb", "Low"], ["#10b981", "Moderate"], ["#facc15", "High"], ["#ea580c", `Peak ${solarData.peakKwh.toFixed(1)}`]);
        } else if (activeMode === "shadow_hrs" && solarData) {
          title = `SUN-HOURS / DAY (Avg ${solarData.meanHrs.toFixed(1)}h)`;
          items.push(["#312e81", "Deep Shade"], ["#2563eb", "Low"], ["#10b981", "Moderate"], ["#facc15", "High"], ["#ea580c", `Max ${solarData.dayHours.toFixed(0)}h`]);
        } else if (activeMode === "wind") {
          title = `WIND SHELTER (${state.windDirDeg}° ${compassLabel(state.windDirDeg)})`;
          items.push(["#10b981", "Sheltered Wake (<0.6×)"], ["#38bdf8", "Moderate"], ["#f59e0b", "Exposed (1.0×)"], ["#dc2626", "Ridge Speedup (>1.1×)"]);
        }
        if (state.bldgHeatmap) items.push(["#bae6fd", "Bldg <6m"], ["#38bdf8", "6–12m"], ["#f59e0b", "12–20m"], ["#f97316", "20–35m"], ["#dc2626", ">35m"]);
        if (state.showWind && activeMode !== "wind") items.push(["#2563eb", `Wind ${state.windDirDeg}° ${compassLabel(state.windDirDeg)} ${state.windSpeedMs}m/s`]);

        legW = clamp(Math.max(158, estimateTextWidthPx(title, 9, true) + 22), 158, Math.min(264, W - 36));
        legH = 24 + items.length * 14.5;
        const calloutsOnRight = state.calloutSide === "right" || (state.calloutSide === "float" && Number(state.calloutX ?? 80) >= 50);
        const lx = calloutsOnRight ? paperMargin : W-legW-paperMargin;
        const ly = H - legH - bottomPad;

        if (isSvg) {
          svgCollector.push(`<rect x="${lx}" y="${ly}" width="${legW}" height="${legH}" rx="6" fill="${theme.calloutBg}" stroke="${theme.calloutBorder}" stroke-width="1" opacity="0.96"/>`);
          svgCollector.push(`<text x="${lx + 10}" y="${ly + 14}" font-family="${escapeXml(state.fontFamily)}" font-size="9" font-weight="800" fill="${theme.calloutText}">${escapeXml(truncateSvgText(title, 9, legW - 18, true))}</text>`);
          items.forEach(([col, txt], i) => {
            const ry = ly + 23 + i * 14.5;
            svgCollector.push(`<rect x="${lx + 10}" y="${ry - 4}" width="10" height="8" rx="2" fill="${col}"/>`);
            svgCollector.push(`<text x="${lx + 25}" y="${ry + 3}" font-family="${escapeXml(state.fontFamily)}" font-size="9" fill="${theme.calloutSub}">${escapeXml(truncateSvgText(txt, 9, legW - 32, false))}</text>`);
          });
        } else {
          targetCtx.save(); targetCtx.globalAlpha = 0.95; targetCtx.fillStyle = theme.calloutBg; targetCtx.strokeStyle = theme.calloutBorder; targetCtx.lineWidth = 1;
          targetCtx.beginPath(); if (targetCtx.roundRect) targetCtx.roundRect(lx, ly, legW, legH, 6); else targetCtx.rect(lx, ly, legW, legH);
          targetCtx.fill(); targetCtx.stroke(); targetCtx.globalAlpha = 1;
          targetCtx.textAlign = "left"; targetCtx.fillStyle = theme.calloutText; targetCtx.font = `800 9px ${state.fontFamily}`;
          targetCtx.fillText(truncateText(targetCtx, title, legW - 18), lx + 10, ly + 14);
          items.forEach(([col, txt], i) => {
            const ry = ly + 23 + i * 14.5;
            targetCtx.fillStyle = col; targetCtx.fillRect(lx + 10, ry - 4, 10, 8);
            targetCtx.fillStyle = theme.calloutSub; targetCtx.font = `9px ${state.fontFamily}`;
            targetCtx.fillText(truncateText(targetCtx, txt, legW - 32), lx + 25, ry + 3);
          });
          targetCtx.restore();
        }
      }

      // 11. Title Block & Scale Bar
      const autoRight = state.calloutSide === "left" || (state.calloutSide === "float" && Number(state.calloutX ?? 80) >= 50);
      const cornerRight = state.infoCorner==="right"||(state.infoCorner!=="left"&&autoRight);
      const anchorX = cornerRight ? W-paperMargin : paperMargin;
      const legendRight=!(state.calloutSide==="right"||(state.calloutSide==="float"&&Number(state.calloutX??80)>=50));
      const sameSide=showLegend&&legendRight===cornerRight;
      const tbX=anchorX;
      const titleY=H-bottomPad-(sameSide?legH+14:0);
      const maxTbW = Math.max(60,W-2*paperMargin-(showLegend&&!sameSide?legW+16:0));
      if (state.showTitleBlock && ((state.diagramTitle || "").trim() || (state.diagramSub || "").trim())) {
        const tStr = (state.diagramTitle || "").trim(), sStr = state.showDiagramSubtitle!==false?(state.diagramSub || "").trim():"";
        if (isSvg) {
          const anc = cornerRight ? "end" : "start";
          if (tStr) svgCollector.push(`<text x="${tbX}" y="${sStr ? titleY - 14 : titleY}" text-anchor="${anc}" font-family="${escapeXml(state.fontFamily)}" font-size="13.5" font-weight="800" fill="${theme.calloutText}">${escapeXml(truncateSvgText(tStr, 13.5, maxTbW, true))}</text>`);
          if (sStr) svgCollector.push(`<text x="${tbX}" y="${titleY}" text-anchor="${anc}" font-family="${escapeXml(state.fontFamily)}" font-size="10" fill="${theme.calloutSub}">${escapeXml(truncateSvgText(sStr, 10, maxTbW, false))}</text>`);
        } else {
          targetCtx.save(); targetCtx.textAlign = cornerRight ? "right" : "left";
          if (tStr) { targetCtx.fillStyle = theme.calloutText; targetCtx.font = `800 13.5px ${state.fontFamily}`; targetCtx.fillText(truncateText(targetCtx, tStr, maxTbW), tbX, sStr ? titleY - 14 : titleY); }
          if (sStr) { targetCtx.fillStyle = theme.calloutSub; targetCtx.font = `10px ${state.fontFamily}`; targetCtx.fillText(truncateText(targetCtx, sStr, maxTbW), tbX, titleY); }
          targetCtx.restore();
        }
      }

      if (state.showScaleBar && state.siteRadiusM) {
        const sb = pickScaleMeters(state.siteRadiusM, unitScale);
        if (sb) {
          const yB = titleY - (state.showTitleBlock ? 34 : 8);
          const x0 = cornerRight ? tbX - sb.px : tbX, x1 = x0 + sb.px, lbl = sb.meters >= 1000 ? `${(sb.meters / 1000).toFixed(sb.meters % 1000 ? 1 : 0)} km` : `${sb.meters} m`;
          drawLine({ x: x0, y: yB }, { x: x1, y: yB }, theme.compass, 1.4);
          drawLine({ x: x0, y: yB - 4 }, { x: x0, y: yB + 4 }, theme.compass, 1.2);
          drawLine({ x: x1, y: yB - 4 }, { x: x1, y: yB + 4 }, theme.compass, 1.2);
          if (isSvg) {
            svgCollector.push(`<text x="${x0}" y="${yB - 5}" font-size="9" font-weight="700" fill="${theme.calloutSub}">0</text>`);
            svgCollector.push(`<text x="${x1}" y="${yB - 5}" text-anchor="end" font-size="9" font-weight="700" fill="${theme.calloutText}">${escapeXml(lbl)}</text>`);
          } else {
            targetCtx.save(); targetCtx.font = `700 9px ${state.fontFamily}`; targetCtx.fillStyle = theme.calloutSub; targetCtx.textAlign = "left"; targetCtx.fillText("0", x0, yB - 5);
            targetCtx.fillStyle = theme.calloutText; targetCtx.textAlign = "right"; targetCtx.fillText(lbl, x1, yB - 5); targetCtx.restore();
          }
        }
      }

      if(creditLines.length){
        const right=state.creditCorner==="right",x=right?W-paperMargin:paperMargin;
        creditLines.forEach((line,i)=>{
          const y=H-originalBottomPad-(creditLines.length-1-i)*12;
          if(isSvg)svgCollector.push(`<text x="${x}" y="${y}" text-anchor="${right?"end":"start"}" font-size="10" fill="${theme.calloutText}">${escapeXml(line)}</text>`);
          else {targetCtx.save();targetCtx.font=`10px ${state.fontFamily}`;targetCtx.fillStyle=theme.calloutText;targetCtx.textAlign=right?"right":"left";targetCtx.fillText(line,x,y);targetCtx.restore();}
        });
      }
      // Exports get a quiet presentation frame. The interactive viewport stays uncluttered.
      if ((exportOpts || isSvg) && state.exportFrame !== false) {
        const fi = clamp(Number(state.exportFrameInset ?? 16), 6, 40);
        if (isSvg) {
          svgCollector.push(`<rect x="${fi}" y="${fi}" width="${Math.max(0, W - fi * 2)}" height="${Math.max(0, H - fi * 2)}" fill="none" stroke="${theme.plateStroke}" stroke-opacity="0.68" stroke-width="1"/>`);
        } else {
          targetCtx.save(); targetCtx.strokeStyle = theme.plateStroke; targetCtx.globalAlpha = 0.68; targetCtx.lineWidth = 1;
          targetCtx.strokeRect(fi, fi, Math.max(0, W - fi * 2), Math.max(0, H - fi * 2)); targetCtx.restore();
        }
      }
      if (isSvg) svgCollector.push(`</svg>`);
    }

