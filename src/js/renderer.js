    let deckCache;
    function visibleDecks(layers,draped){
      const transport=layers.filter(l=>["rail","road","footpath"].includes(l.kind));
      const sig=[state.siteRadiusM,state.siteClipShape,state.roadWidthScale,draped,state.terrain.heightsM,state.terrain.reliefScale,
        ...transport.flatMap(l=>[l,l.primitives,l.primitives.length])];
      if(deckCache?.sig.length===sig.length&&deckCache.sig.every((v,i)=>sig[i]===v))return deckCache.parts;
      const parts=deckSurfaces(transport,cadSitePlate(),draped?sampleTerrainSlabZ:()=>0,draped,draped?state.terrain.reliefScale??1:1,state.roadWidthScale||1);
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

    // A schematic rim only, in the plane of the mapped long axis. The
    // opening and axial thickness are presentation conventions, not a survey.
    function wheelMesh(p,base,scale){
      const q=p.points,edges=q.map(([x,y],i)=>[q[(i+1)%4][0]-x,q[(i+1)%4][1]-y]);
      const length=v=>Math.hypot(...v);
      edges.sort((a,b)=>length(b)-length(a));
      const r=length(edges[0])/2,d=Math.abs(signedPolyArea(q))/(4*r);
      const [u,v]=edges[0].map(n=>n/(2*r));
      const cx=q.reduce((a,b)=>a+b[0],0)/4,cy=q.reduce((a,b)=>a+b[1],0)/4;
      const rz=(p.h-p.minH)*scale/2,cz=base+p.minH*scale+rz;
      const ring=Array.from({length:64},(_,i)=>{
        const a=i*Math.PI/32;
        const at=(k,z)=>[cx+u*k*r*Math.cos(a)-v*z,cy+v*k*r*Math.cos(a)+u*z,cz+rz*k*Math.sin(a)];
        return [at(1,-d),at(1,d),at(.94,d),at(.94,-d)];
      });
      const walls=[];
      ring.forEach((section,i)=>{
        const next=ring[(i+1)%ring.length];
        for(let j=0;j<4;j++){
          const k=(j+1)%4,pts3=[section[j],section[k],next[k],next[j]];
          walls.push({pts3,n:computeFaceNormal(pts3),subtle:true});
        }
      });
      return {walls,roofs:[]};
    }

    // Use recorded equator coordinates, not a bounding box. Each band is
    // planar, and each pole is one vertex shared by a fan of triangles.
    function globeMesh(p,base,scale){
      const ring=ensureCCW(p.points),n=ring.length;
      const cx=ring.reduce((s,q)=>s+q[0],0)/n,cy=ring.reduce((s,q)=>s+q[1],0)/n;
      const z0=base+(p.minH||0)*scale,z1=base+p.h*scale,faces=[];
      const bottom=[cx,cy,z0],top=[cx,cy,z1];
      const face=pts3=>faces.push({pts3,n:computeFaceNormal(pts3),subtle:true,curved:true});
      let previous=null;
      for(let i=1;i<16;i++){
        const angle=(i-8)*Math.PI/16,r=Math.cos(angle),z=z0+(1+Math.sin(angle))*(z1-z0)/2;
        const band=ring.map(([x,y])=>[cx+(x-cx)*r,cy+(y-cy)*r,z]);
        for(let j=0;j<n;j++){
          const k=(j+1)%n;
          face(previous?[previous[j],previous[k],band[k],band[j]]:[bottom,band[k],band[j]]);
          if(i===15)face([band[j],band[k],top]);
        }
        previous=band;
      }
      return {walls:faces,roofs:[]};
    }
    function buildExtrudedFaces(p, zLayer, hScale, useRoofs, zSkirtBottom = null) {
      if(p.buildingShape==="sphere"&&!p.holes?.length&&p.points.length>=8)return globeMesh(p,zLayer,hScale);
      if(p.schematicWheel&&p.points.length===4)return wheelMesh(p,zLayer,hScale);
      const totalH = Math.max(0.03/getMetersPerSlab(), (p.h || 0) * hScale);
      const minH = Math.max(0, Math.min(totalH - 0.02/getMetersPerSlab(), (p.minH || 0) * hScale));
      const rawRoofH = (useRoofs && p.roofShape && p.roofShape !== "flat") ? Math.max(0, (p.roofH || 0) * hScale) : 0;
      const roofH = Math.min(rawRoofH, (totalH - minH) * (p.estimatedRoof ? .78 : 1));
      const z0 = (zSkirtBottom !== null && minH <= 1e-8) ? zSkirtBottom : (zLayer + minH);
      const zPeak = zLayer + totalH, zEave = zPeak - roofH;
      const shape = (useRoofs && roofH > 0.10/getMetersPerSlab() && p.roofShape) ? p.roofShape : "flat";
      const ccw = ensureCCW(p.points);
      let cx = 0, cy = 0; ccw.forEach(pt => { cx += pt[0]; cy += pt[1]; }); cx /= ccw.length; cy /= ccw.length;

      const obb = getOrientedBox(ccw, p.roofOrient || "along", p.roofDir ?? null);
      const isCleanRect = ccw.length >= 4 && ccw.length <= 6 && (!p.holes || !p.holes.length) && (obb.obbArea > 1e-4 ? Math.abs(signedPolyArea(ccw)) / obb.obbArea : 0) > .999999;
      // Roof fans must see every edge. A centroid may lie in a courtyard
      // or outside a concave footprint. Keep the original perimeter there.
      const canFan=!p.holes?.length&&ccw.every(([x,y],i)=>{
        const [a,b]=ccw[(i+1)%ccw.length];
        return (a-x)*(cy-y)-(b-y)*(cx-x)>1e-10;
      });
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
      } else if (shape==="round" && isCleanRect) {
        const arch=u=>Array.from({length:13},(_,i)=>[...uv(u,midV-hv*Math.cos(Math.PI*i/12)),zEave+Math.sin(Math.PI*i/12)*roofH]);
        const a=arch(minU),b=arch(maxU);
        const foot=p=>[p[0],p[1],z0];
        pushWall([foot(a[0]),foot(b[0]),b[0],a[0]],-obb.vx,-obb.vy);
        pushWall([foot(b[0]),foot(b[12]),...b.slice().reverse()],obb.ux,obb.uy);
        pushWall([foot(b[12]),foot(a[12]),a[12],b[12]],obb.vx,obb.vy);
        pushWall([foot(a[12]),foot(a[0]),...a],-obb.ux,-obb.uy);
        for(let i=1;i<a.length;i++)pushRoof([a[i-1],b[i-1],b[i],a[i]],true);
      } else if (shape === "pyramidal" && canFan) {
        addStandardWalls(ccw, zEave);
        for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([[ccw[i][0], ccw[i][1], zEave], [ccw[j][0], ccw[j][1], zEave], [cx, cy, zPeak]]); }
      } else if (canFan && (shape === "dome" || shape === "onion")) {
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
      } else if (shape === "mansard" && canFan) {
        addStandardWalls(ccw, zEave);
        const inset = ccw.map(pt => [cx + (pt[0] - cx) * 0.72, cy + (pt[1] - cy) * 0.72]);
        for (let i = 0; i < ccw.length; i++) { const j = (i + 1) % ccw.length; pushRoof([[ccw[i][0], ccw[i][1], zEave], [ccw[j][0], ccw[j][1], zEave], [inset[j][0], inset[j][1], zPeak], [inset[i][0], inset[i][1], zPeak]]); }
        pushRoof(inset.map(pt => [pt[0], pt[1], zPeak]));
      } else {
        addStandardWalls(ccw, zPeak);
        if (p.holes && p.holes.length) {
          // Rings stay independent. A bridge across the roof is a
          // triangulation device, never an architectural edge.
          p.holes.forEach(h => addStandardWalls(ensureCCW(h).slice().reverse(), zPeak));
          pushRoof(ccw.map(pt => [pt[0], pt[1], zPeak]));
          roofs[0].holes=p.holes.map(r=>r.map(([x,y])=>[x,y,zPeak]));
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
      const paper=drawingPaper();
      if (isSvg) {
        svgCollector.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
        svgCollector.push(`<title>${escapeXml((state.diagramTitle || state.docName || "AxoCAD Site Drawing").trim())}</title>`);
        svgCollector.push(`<desc>${escapeXml((state.diagramSub || "Axonometric site analysis drawing").trim())}</desc>`);
        if(paper)svgCollector.push(`<rect width="${W}" height="${H}" fill="${paper}"/>`);
      } else if(paper) {
        targetCtx.fillStyle = paper;
        targetCtx.fillRect(0, 0, W, H);
      } else {
        targetCtx.clearRect(0,0,W,H);
      }

      const visibleLayers = presentationLayers().filter(l => l.visible).map(displaySurface);
      // Assemble land cover below water while preserving the editable exploded stack.
      if (!state.explosion || isTerrainDraped()) {
        const priority={green:0,beach:1,water:2,hardscape:3,plaza:3,parking:4,road:5,footpath:6,rail:7,building:8};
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
      // Defer triangle intersections until a fold actually requires them.
      const drapedBuckets=draped?getDrapedGroundBuckets(visibleLayers,false):null;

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
      const occlusion=draped&&state.terrain.showMesh?viewOcclusion(toScreen,W,H,cx,cy,unitScale,exporting?0:dpr):null;
      let maskId=0;
      function paintFace(points,paint,pen=targetCtx){
        const visible=occlusion?.mask(points);
        if(!visible)return paint();
        if(!isSvg&&visible instanceof Path2D){
          pen.save();pen.clip(visible,"evenodd");paint();pen.restore();return;
        }
        if(!visible.length)return;
        const rings=visible.flat();
        if(isSvg){
          const id="ridge"+(++maskId),d=rings.map(r=>"M"+r.map(p=>p.join(",")).join("L")+"Z").join("");
          svgCollector.push(`<defs><clipPath id="${id}"><path clip-rule="evenodd" d="${d}"/></clipPath></defs><g clip-path="url(#${id})">`);
          paint();svgCollector.push("</g>");
        }else{
          pen.save();pen.beginPath();
          for(const r of rings){
            r.forEach(([x,y],i)=>i?pen.lineTo(x,y):pen.moveTo(x,y));
            pen.closePath();
          }
          pen.clip("evenodd");paint();pen.restore();
        }
      }
      function groundLine(a,b,...style){
        if(!occlusion)return drawLine(a,b,...style);
        for(const [p,q] of occlusion.line(a,b))drawLine(p,q,...style);
      }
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

      // Distances are planar stationing in metres. Only the symbol weight
      // and tick length are in drawing pixels. Never re-phase on camera motion.
      const marks=new Set(),railEnds=new Map();
      const drawRails=(layer,items,zAt,onDeck=false)=>{
        const stroke=layer.customColor?layer.color:theme.railSurface;
        const weight=clamp(state.railLineWidth,.4,3)*clamp(lw,.7,1.5);
        const metres=clamp(state.railSpacing,6,32),step=metres/getMetersPerSlab();
        const half=clamp(state.railTickLength,0,12)/2;
        // All scales share the same station list and pen style. Butt caps
        // prevent a weight-dependent extension of every sleeper.
        const detailed=half>0;
        const lines=[],ticks=[];
        for(const p of items){
          if(p.referenceOnly||p.buried||p.type==="poly")continue;
          const source=p.points||[[p.x1,p.y1],[p.x2,p.y2]];
          if(source.length<2)continue;
          const points=[source[0]];
          for(let i=1;i<source.length;i++){
            if(draped){
              const a=source[i-1],b=source[i],sections=terrainSegmentPoints(a,b,state.terrain.gridSize);
              if(onDeck){
                const m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
                sections.push(m);sections.sort((p,q)=>(p[0]-q[0])*(b[0]-a[0])+(p[1]-q[1])*(b[1]-a[1]));
              }
              points.push(...sections.slice(1));
            }
            else points.push(source[i]);
          }
          const path=points.map(([x,y],i)=>{
            const joint=!onDeck&&(i===0||i===points.length-1)?railEnds.get(cadKey([x,y])):undefined;
            const z=joint??zAt(x,y);
            return {...toScreen(x,y,z),z};
          });
          if(occlusion){
            for(let j=1;j<path.length;j++)lines.push(...occlusion.line(path[j-1],path[j]));
          }else lines.push(path);
          if(!detailed)continue;
          let travelled=0;
          const gap=step/2;
          for(let i=1;i<path.length;i++){
            const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
            const [x0,y0]=points[i-1],[x1,y1]=points[i],d=Math.hypot(x1-x0,y1-y0);
            const start=travelled;travelled+=d;
            if(!Number.isFinite(d)||d<1e-9||len<1e-8)continue;
            if(Math.max(a.x,b.x)<-half||Math.min(a.x,b.x)>W+half||Math.max(a.y,b.y)<-half||Math.min(a.y,b.y)>H+half)continue;
            for(let k=Math.max(0,Math.ceil((start-gap)/step-1e-10));gap+k*step<travelled-step*1e-10;k++){
              const t=(gap+k*step-start)/d,X=x0+(x1-x0)*t,Y=y0+(y1-y0)*t;
              const pos=cadKey([X,Y,a.z+(b.z-a.z)*t,Math.abs((x1-x0)/d),(x1-x0)*(y1-y0)/(d*d)]);
              if(marks.has(pos))continue;
              marks.add(pos);
              // Project the station itself. Perspective is not affine in XY.
              const station=toScreen(X,Y,a.z+(b.z-a.z)*t);
              if(occlusion&&!occlusion.line(station,station).length)continue;
              const {x,y}=station,u=half*dy/len,v=half*dx/len;
              ticks.push([{x:x+u,y:y-v},{x:x-u,y:y+v}]);
            }
          }
        }
        for(const [key,paths,width] of [["centrelines",lines,weight],["sleepers",ticks,weight*clamp(Number(state.railTickWeight??68),30,130)/100]]){
          if(!paths.length)continue;
          const cap=key==="sleepers"?"butt":"round";
          if(isSvg){
            const d=paths.map(r=>r.map((q,i)=>(i?"L":"M")+q.x.toFixed(4)+","+q.y.toFixed(4)).join(" ")).join(" ");
            svgCollector.push(`<path data-rail="${key}" d="${d}" opacity="1" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${width.toFixed(3)}" stroke-linejoin="round" stroke-linecap="${cap}"/>`);
          }else{
            targetCtx.save();targetCtx.beginPath();targetCtx.setLineDash([]);
            for(const r of paths)r.forEach((q,i)=>i?targetCtx.lineTo(q.x,q.y):targetCtx.moveTo(q.x,q.y));
            targetCtx.strokeStyle=stroke;targetCtx.lineWidth=width;targetCtx.lineCap=cap;targetCtx.lineJoin="round";
            targetCtx.stroke();targetCtx.restore();
          }
        }
      };

      let planFaces;
      const drawTransportNetwork = (layer, zAt) => {
        const isFoot = layer.kind === "footpath";
        const edgeCol = isFoot ? (theme.footpathEdge || theme.roadEdge) : theme.roadEdge;
        const fillCol = isFoot ? (theme.footpathSurface || theme.roadSurface) : theme.roadSurface;
        const customFill = layer.customColor ? (layer.fill || layer.color) : null;
        const finalFill = customFill || fillCol;
        const pxPerM = unitScale / getMetersPerSlab();
        const ws=state.roadWidthScale||1,items=layer.primitives;
        const single=items.length===1&&items[0].type!=="poly"&&!items[0].bridge;
        // Preserve the editable one-stroke SVG convention for isolated lines.
        // Even at distance, never round widths or decimate in screen cells.
        if(state.showUnifiedRoads&&!(isSvg&&single&&!visibleLayers.some(l=>l.kind===layer.kind&&l.primitives.some(p=>p.bridge)))){
          const project=ring=>ring.map(([x,y])=>toScreen(x,y,zAt(x,y)));
          const edgeWidth=Math.min((isFoot?.27:.47)*lw,pxPerM*(isFoot?.22:.5));
          if(visibleLayers.filter(l=>l.kind===layer.kind).length===1){
            planFaces??=getUnifiedRoadSurfaces(ws,separateDecks);
            for(const face of isFoot?planFaces.footPolys:planFaces.carriagePolys)
              drawCompoundPoly(project(face.outer),face.holes.map(project),finalFill,edgeCol,edgeWidth);
          }else{
            for(const [outer,...holes] of cadTransport([layer],cadSitePlate(),ws,separateDecks)[layer.kind])
              drawCompoundPoly(project(outer),holes.map(project),finalFill,edgeCol,edgeWidth);
          }
          return;
        }
        const groups=new Map(),project=r=>r.map(([x,y])=>toScreen(x,y,zAt(x,y)));
        for(const p of items){
          if(p.type==="poly"){
            drawCompoundPoly(project(p.points),(p.holes||[]).map(project),finalFill,null,0);
            continue;
          }
          const width=(p.widthM||(isFoot?1.8:4.8))*ws*pxPerM;
          if(!groups.has(width))groups.set(width,[]);
          groups.get(width).push(project(p.points||[[p.x1,p.y1],[p.x2,p.y2]]));
        }
        for(const [width,paths] of groups){
          if(isSvg){
            const d=paths.map(r=>r.map((pt,i)=>(i?"L":"M")+pt.x.toFixed(4)+","+pt.y.toFixed(4)).join(" ")).join(" ");
            svgCollector.push(`<path d="${d}" fill="none" stroke="${escapeXml(finalFill)}" stroke-width="${width.toFixed(5)}" stroke-linecap="round" stroke-linejoin="round"/>`);
          }else{
            targetCtx.beginPath();
            for(const r of paths)r.forEach((pt,i)=>i?targetCtx.lineTo(pt.x,pt.y):targetCtx.moveTo(pt.x,pt.y));
            targetCtx.strokeStyle=finalFill;targetCtx.lineWidth=width;targetCtx.lineCap=cap;targetCtx.lineJoin="round";targetCtx.stroke();
          }
        }
      };
      // Use the actual clip polygon for plate fills, guides and leaders.
      // Four cardinal guides are enough for round drawings.
      const corners=cadSitePlate();
      const edgeInk=/^#[0-9a-f]{6}$/i.test(state.rimColor)?state.rimColor:paperDefaults.rimColor;
      const edgeWidth=clamp(state.rimWeight,.15,2);
      const lw = state.lineweight, layerAnchors = [];

      // Prepare analysis data lazily when needed
      const needSolar = state.analysisOverlay === "solar" || (state.showShadows && (state.shadowMode === "cumulative" || state.shadowMode === "irradiance"));
      const solarData = needSolar ? getSolarAnalysis() : null;
      const windGrid = state.analysisOverlay === "wind" ? getWindShelterGrid() : null;
      if (state.analysisOverlay === "flood" || state.showFlowPaths) recomputeFloodRisk();

      const analysisVisible = state.analysisOverlay!=="none" || (state.showShadows && state.shadowMode!=="instant");
      const raised=!!(state.terrain.enabled && state.terrain.showMesh && state.terrain.heightsM);
      const flatPlate=!state.explosion && visibleLayers.length && state.showPlates && state.plateOpacity>0 && !analysisVisible && !draped && !raised;
      const rim=(raised||flatPlate)&&(state.solidRim||state.rimOutline)?projectRim(raised,toScreen):[];
      if(raised && state.solidRim && rim.length)drawPolyPath(cadSitePlate().map(q=>toScreen(...q,-2.4)),theme.skirtColor,null,0);
      // 1. Render Terrain Plinth & Heatmap Surface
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

        if (showMesh || draped) {
          const wireCol=t.showWireframe?(theme.isDark?"rgba(148,163,184,0.28)":"rgba(15,23,42,0.16)"):null;
          const baseTexture=!isSvg&&showMesh?getOrBuildTerrainTexture(theme,sunVec,solarData,windGrid):null;
          const paintPlan=routesOnly=>{
            const projectGround=([x,y])=>toScreen(x,y,sampleTerrainSlabZ(x,y));
            for(const item of drapedBuckets.plan){
              if(routesOnly&&!["road","footpath","building"].includes(item.layer.kind))continue;
              const {layer,p}=item,style=terrainAreaStyle(layer,p,theme,analysisVisible);
              if(!style.fill&&!style.stroke)continue;
              if(!item.boundaries)item.boundaries=[p.points||p.outer,...(p.holes||[])].map(r=>
                r.flatMap((a,i)=>terrainSegmentPoints(a,r[(i+1)%r.length],N).slice(0,-1)));
              const [outer,...holes]=item.boundaries.map(r=>r.map(projectGround));
              const alpha=clamp(Number(layer.opacity??1),0,1);
              if(isSvg)svgCollector.push(`<g opacity="${alpha}">`);
              else{targetCtx.save();targetCtx.globalAlpha=alpha;}
              drawCompoundPoly(outer,holes,style.fill,style.stroke,.08*unitScale);
              if(isSvg)svgCollector.push("</g>");else targetCtx.restore();
            }
          };
          // On a surface without folds, render thin paths as exact projected
          // polygons after the cached background. Resampling a crossing in
          // a small texture and then in a triangle loses sub-pixel alignment.
          const routesOnly=!occlusion&&!wireCol&&!exporting&&!vectorDrape&&!!drapedBuckets&&showMesh;
          let texture=baseTexture;
          if(!vectorDrape&&drapedBuckets){
            texture=getDrapedTexture(baseTexture,drapedBuckets,theme,analysisVisible,printSize,routesOnly);
            if(!texture){
              // A memory-constrained browser can reject a large plan canvas.
              // Retain all mapped ground by taking the exact vector path.
              prepareGroundFaces(drapedBuckets,N,true);
              vectorDrape=true;
              texture=baseTexture;
            }
          }
          if(!exporting&&!wireCol&&texture&&!(draped&&vectorDrape)){
            paintTerrainPreview(targetCtx,texture,toScreen,{W,H,dpr,cx,cy,unitScale,analysisVisible,folded:!!occlusion});
            if(routesOnly)paintPlan(true);
          }else{
            if(vectorDrape&&drapedBuckets&&(occlusion||wireCol))prepareGroundFaces(drapedBuckets,N,true);
            const layout=terrainLayout(N),order=terrainPaintOrder(N);
            if(!exporting){setTerrainBackend("Canvas");renderStats.terrainFaces=layout.triangles.length;renderStats.terrainStride=1;}
            const projectGround=([x,y])=>toScreen(x,y,sampleTerrainSlabZ(x,y));
            const projected=layout.xy.map(projectGround);
            const faces=layout.triangles.map(({r,c,k,faceId,id})=>({
              faceId,id,pts:id.map(i=>projected[i]),depth:order(r,c,k),r,c
            }));
            faces.sort((a,b)=>a.depth-b.depth);
            // A half CSS pixel leaves uncovered antialiased edges in 1× PNG.
            // Allow enough source texels for the expanded clip at print scale.
            const overlap=exportOpts?Math.max(.5,1.2/dpr):.5;
            const padding=exportOpts&&texture?Math.max(2,Math.ceil(3*texture.size/(100*unitScale))):2;
            // Without folds the projected, grid-split boundary is exact.
            // Fill each compound surface once to remove interior AA seams.
            const intact=vectorDrape&&drapedBuckets&&!occlusion&&!wireCol;
            const uv=texture?layout.xy.map(q=>q.map(v=>(v+50)*(texture.size-1)/100)):null;
            for(const [index,f] of faces.entries()){
              if(showMesh&&!frontTerrainFace(...f.pts))continue;
              if(showMesh||texture){
                if(texture){
                  drawTexturedTri(targetCtx,texture.tex,texture.size,...f.pts,...f.id.map(i=>uv[i]),overlap,padding);
                }else{
                  const [r,g,b]=evaluateTerrainPixelRgb((f.c+.5)*cell-50,(f.r+.5)*cell-50,theme,sunVec,solarData,windGrid);
                  const fill=rgbToHex(r,g,b);
                  drawPolyPath(f.pts,fill,fill,0.35);
                }
                if(wireCol)drawPolyPath(f.pts,null,wireCol,0.35*lw);
              }
              if(intact||faces[index+1]?.faceId===f.faceId)continue;
              const pieces=vectorDrape?drapedBuckets?.get(f.faceId):null;
              if(pieces)for(const item of pieces){
                const {layer,p,poly}=item;
                const style=terrainAreaStyle(layer,p,theme,analysisVisible),fill=style.fill;
                if(!fill)continue;
                const pts=poly.map(([x,y])=>toScreen(x,y,sampleTerrainSlabZ(x,y)));
                const opacity=clamp(Number(layer.opacity??1),0,1);
                if(isSvg)svgCollector.push(`<g opacity="${opacity}">`);
                else{targetCtx.save();targetCtx.globalAlpha=opacity;}
                drawPolyPath(pts,fill,opacity>=0.99&&!fill.startsWith("rgba")?fill:null,opacity>=0.99&&!fill.startsWith("rgba")?0.20:0);
                if(isSvg)svgCollector.push("</g>");else targetCtx.restore();
              }
            }
            if(intact)paintPlan(false);
          }
        }

        if (t.enabled && t.showContours && cachedContours.length) {
          cachedContours.forEach(seg => {
            const clipped=clipSegment(seg.x1,seg.y1,seg.x2,seg.y2,48,state.siteClipShape);
            if(!clipped)return;
            const [x,y,u,v]=clipped;
            groundLine(
              toScreen(x,y,sampleTerrainSlabZ(x,y)),
              toScreen(u,v,sampleTerrainSlabZ(u,v)),
              seg.major ? theme.contourMajor : theme.contourMinor,
              (seg.major ? 0.95 : 0.45) * lw
            );
          });
        }

        // Real D8 Hydrology Drainage Flow Paths
        if (state.showFlowPaths && cachedHydro && cachedHydro.streams.length) {
          const flowCol = theme.isDark ? "#38bdf8" : "#0284c7";
          cachedHydro.streams.forEach(st => {
            groundLine(
              toScreen(st.x1, st.y1, sampleTerrainSlabZ(st.x1, st.y1)),
              toScreen(st.x2, st.y2, sampleTerrainSlabZ(st.x2, st.y2)),
              flowCol, st.weight * 0.72 * lw
            );
          });
        }
        if(analysisVisible){if(isSvg)svgCollector.push("</g>");else targetCtx.restore();}

      }

      // Use a neutral paper base for unclassified ground. This belongs to the
      // presentation only and adds no area to exports of GIS or analysis data.
      if(flatPlate){
        const outline=buildClipPolygon(48,state.siteClipShape).map(([x,y])=>toScreen(x,y,0));
        drawPolyPath(outline,hexToRgba(theme.terrainBase,Math.min(1,state.plateOpacity/22)),null,0);
      }

      // 2. Corner Explode Guides
      if (!draped && state.showGuides && state.explosion > 0 && visibleLayers.length > 1) {
        const zMax = stackBase+(visibleLayers.length - 1) * state.explosion * 0.8;
        corners.filter((_,i)=>i%(corners.length/4)===0).forEach(([x, y]) => drawLine(toScreen(x, y, stackBase), toScreen(x, y, zMax), theme.guideColor, 0.8, [3, 3]));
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
              for(let j=0;j<count;j++)points[j]=toScreen(data[i++],data[i++],zBase+data[i++]);
              if(draped&&state.terrain.showMesh){
                let area=0;
                for(let i=1;i+1<points.length;i++){
                  const a=points[0],b=points[i],c=points[i+1];
                  area+=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
                }
                if(area<=0)continue;
              }
              paintFace(points,()=>drawPolyPath(points,theme.shadowColor,null,0,target),target||targetCtx);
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
      // Paint each deck once, after the at-grade crossings. Bridge ends
      // still participate in approach joins in cadTransport(groundOnly).
      const separateDecks=decks.length>0;
      const deckZ=d=>(draped?0:stackBase)+d.z;
      for(const deck of decks)if(deck.layer.kind==="rail")for(const p of deck.members)if(p.points?.length){
        for(const q of [p.points[0],p.points.at(-1)])railEnds.set(cadKey(q),deck.heightAt?.(...q)??deckZ(deck));
      }
      // 3. Draw Layers Bottom-to-Top
      visibleLayers.forEach((layer, idx) => {
        const z = draped ? 0 : stackBase+idx * state.explosion * 0.8;

        const isDense = layer.primitives.length > 150;
        const zAt = (x, y) => z + (draped ? sampleTerrainSlabZ(x, y) : 0);

        let strokeCol = layer.color || (theme.isDark ? "#e2e8f0" : "#0f172a");
        let fillCol = layer.fill || null;
        if (!layer.customColor) {
          if (layer.kind === "green") { strokeCol = theme.defaultGreen; fillCol = theme.defaultGreen; }
          else if (layer.kind === "hardscape" || layer.kind === "plaza") { strokeCol = theme.defaultPlaza; fillCol = theme.defaultPlaza; }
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
            drawPolyPath(platePts, null, state.rimOutline?edgeInk:theme.plateStroke,state.rimOutline?edgeWidth:.75*lw);
          } else {
            if (plateAlpha > 0) {
              targetCtx.save(); targetCtx.globalAlpha *= plateAlpha;
              drawPolyPath(platePts, theme.plateFill, null, 0);
              targetCtx.restore();
            }
            drawPolyPath(platePts, null, state.rimOutline?edgeInk:theme.plateStroke,state.rimOutline?edgeWidth:.75*lw);
          }
        }

        if (state.explosion > 0 || state.calloutSide !== "none") {
          // Bind to a real plate corner or the projected rim of a round site.
          // This avoids feature-centroid anchors and arbitrary points along an edge.
          layerAnchors.push({
            layer, idx: state.layers.indexOf(sourceLayer.get(layer)||layer)+1,
            edgePoints: platePts.map(pt => ({ x: pt.x, y: pt.y })),
            key: getCalloutPositionKey(layer, idx + 1),
            swatch: (["green", "hardscape", "plaza", "parking", "beach"].includes(layer.kind)) ? (fillCol || strokeCol) : ((layer.kind === "road" || layer.kind === "footpath") ? (layer.kind === "road" ? theme.roadEdge : (theme.footpathEdge || theme.roadEdge)) : strokeCol)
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
            for(const deck of decks){
              const {layer:l,poly,members,abutments}=deck,top=deckZ(deck);
              const project=r=>r.map(([x,y])=>toScreen(x,y,top));
              if(isSvg)svgCollector.push(`<g opacity="${clamp(Number(l.opacity??1),0,1)}">`);
              else{targetCtx.save();targetCtx.globalAlpha=l.opacity??1;}
              if(l.kind==="rail"){
                const tracks=members.filter(p=>!seen.has(p));
                drawRails(l,tracks,deck.heightAt||(()=>top),true);
                tracks.forEach(p=>seen.add(p));
              }else{
                const fill=terrainFeatureFill(l,{},theme);
                const paint=(pts,holes=[],solid=false)=>paintFace(pts,()=>drawCompoundPoly(pts,holes,fill,solid?fill:null,solid ? .28 : 0));
                const screen=face=>face.map(([x,y,h])=>toScreen(x,y,(draped?0:stackBase)+h));
                if(deck.faces)for(const face of deck.faces)paint(screen(face),[],l.opacity===1);
                else{
                  if(separateDecks)for(const face of abutments)paint(screen(face));
                  paint(project(poly[0]),poly.slice(1).map(project));
                }
              }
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

        const architecture=[];
        layer.primitives.forEach(p => {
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
                zLayerBase=datum.max; zSkirtBottom=datum.min;
              }
              const mesh=buildingMesh(p,zLayerBase,zSkirtBottom,!!draped);
              const {walls,roofs}=projectBuilding(mesh,toScreen,sunVec);
              const hMeters = p.h * (state.heightScale || 1) * getMetersPerSlab();
              const isFloodFlagged = state.analysisOverlay === "flood" && state.floodFlagBldgs && cachedFloodRiskBldgs.has(p);
              const heatHex = isFloodFlagged ? "#ef4444" : (state.bldgHeatmap ? colorForBuildingHeightM(hMeters) : null);
              const baseWallHex = heatHex || (state.useOsmColors && p.wallColor ? p.wallColor : (theme.isDark ? "#334155" : "#e6ecf3"));
              const baseRoofHex = heatHex ? shadeHex(heatHex, 1.12) : (state.useOsmColors && p.roofColor ? p.roofColor : (p.fill || fillCol || (theme.isDark ? "#64748b" : "#ffffff")));

              const curved=p.buildingShape==="sphere"||p.schematicWheel;
              // Smooth runs share the colour of their adjacent facets. Only
              // mark changes of direction, never every meridian of a tower.
              const smooth=!p.holes?.length&&p.points.length>=10&&p.points.every((q,i,r)=>{
                const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length];
                return (q[0]-a[0])*(b[0]-q[0])+(q[1]-a[1])*(b[1]-q[1])>
                  .72*Math.hypot(q[0]-a[0],q[1]-a[1])*Math.hypot(b[0]-q[0],b[1]-q[1]);
              });
              const ink=isFloodFlagged?"#991b1b":bldgEdgeCol;
              for(const f of walls){
                const fac=theme.isDark?.58+.25*(f.dot+1):.78+.14*(f.dot+1);
                f.fill=shadeHex(baseWallHex,f.foundation?fac*.84:fac);
                f.soft=curved||smooth;
                f.ink=f.soft?f.fill:ink;f.weight=f.soft?.55:f.subtle?bldgWallLw*.6:bldgWallLw;
                architecture.push(f);
              }
              for(const f of roofs){
                const fac=roofs.length===1?(theme.isDark?.96:1):(theme.isDark?.68+.22*(f.dot+1):.84+.09*(f.dot+1));
                f.fill=shadeHex(baseRoofHex,fac);
                f.ink=f.subtle?f.fill:ink;f.weight=f.subtle?.5:bldgRoofLw;
                architecture.push(f);
              }
            } else {
              const dimForAnalysis = (draped || !state.explosion) && analysisVisible && ["green","hardscape","parking","plaza","beach"].includes(layer.kind);
              const outerS = p.points.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1])));
              const holesS = (p.holes || []).map(h => h.map(pt => toScreen(pt[0], pt[1], zAt(pt[0], pt[1]))));
              let polyFill = p.fill || fillCol || null, polyStroke = null, polyWidth = 0;
              if (dimForAnalysis) { polyFill = null; polyStroke = theme.isDark ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.20)"; polyWidth = 0.55 * lw; }
              else if (layer.kind === "green") {
                if (layer.solidOnly) { polyFill = layer.customColor ? (layer.fill || layer.color) : (p.fill || fillCol || theme.defaultGreen); polyStroke = state.greenOutlines && !p.canopy && !p.estimatedCover ? shadeHex(polyFill, theme.isDark ? 1.25 : 0.72) : null; polyWidth = polyStroke ? 0.68 * lw : 0; }
                else { polyFill = polyFill ? hexToRgba(polyFill, 0.24) : null; polyStroke = strokeCol; polyWidth = 0.85 * lw; }
              } else if (["hardscape", "plaza", "water", "parking", "beach", "roadArea", "footpathArea"].includes(layer.kind)) {
                if (layer.solidOnly) {
                  polyFill = layer.customColor ? (layer.fill || layer.color) : (fillCol || strokeCol);
                  polyStroke = null;
                } else { polyFill = polyFill ? hexToRgba(polyFill, 0.24) : null; polyStroke = strokeCol; polyWidth = 0.8 * lw; }
              } else { polyStroke = strokeCol; polyWidth = 0.85 * lw; }
              drawCompoundPoly(outerS, holesS, polyFill, polyStroke, polyWidth);
            }
          }
        });
        if(architecture.length){
          const faces=(layer.opacity??1)<1?architecture.sort((a,b)=>a.avgD-b.avgD):
            visibleArchitecture(architecture,W,H,state.projection,state.perspFov);
          for(const f of faces){
            const paint=()=>f.holes?drawCompoundPoly(f.pts,f.holes,f.fill,f.ink,f.weight):
              drawPolyPath(f.pts,f.fill,f.ink,f.weight);
            if(!f.cuts){paintFace(f.pts,paint);continue;}
            // Each mask is a complement of one nearer face, including real
            // apertures. Intersect masks instead of XOR-ing overlapping cuts.
            if(!isSvg)targetCtx.save();
            for(const cut of f.cuts){
              if(isSvg){
                const id="volume"+(++maskId);
                const path=cut.map(r=>"M"+r.map(q=>q.x.toFixed(4)+","+q.y.toFixed(4)).join("L")+"Z").join("");
                svgCollector.push(`<defs><clipPath id="${id}"><path clip-rule="evenodd" d="M-4,-4H${W+4}V${H+4}H-4Z${path}"/></clipPath></defs><g clip-path="url(#${id})">`);
              }else{
                targetCtx.beginPath();targetCtx.rect(-4,-4,W+8,H+8);
                for(const ring of cut){
                  targetCtx.moveTo(ring[0].x,ring[0].y);
                  for(let j=1;j<ring.length;j++)targetCtx.lineTo(ring[j].x,ring[j].y);
                  targetCtx.closePath();
                }
                targetCtx.clip("evenodd");
              }
            }
            paintFace(f.pts,paint);
            if(isSvg)svgCollector.push("</g>".repeat(f.cuts.length));else targetCtx.restore();
          }
        }
        if (!isSvg) targetCtx.restore(); else svgCollector.push("</g>");
      });

      // Draw after *all* physical passes (including foundation strokes,
      // rail symbols and shadows), before annotations. Never outline the
      // internal wall divisions or let far edges show through a ridge.
      for(const {top,bottom,corners} of rim){
        const face=top.concat(bottom.reverse());
        if(state.solidRim)drawPolyPath(face,theme.skirtColor,null,0);
        if(state.rimOutline){
          drawPolyPath(face,null,edgeInk,edgeWidth);
          for(const [a,b] of corners)drawLine(a,b,edgeInk,edgeWidth);
        }
      }
      if(state.rimOutline && raised && state.pitch===90 && state.projection!=="persp")drawPolyPath(cadSitePlate().map(q=>toScreen(...q,0)),null,edgeInk,edgeWidth);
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
        // Only an explicit page pin freezes the unshifted layout.
        const locked=state.preserveCallouts;
        const bounds=drawingEnvelope(visibleLayers,project);
        const model={left:cx+bounds.left*unitScale,right:cx+bounds.right*unitScale,
          top:cy+bounds.top*unitScale,bottom:cy+bounds.bottom*unitScale};
        const middle=(model.top+model.bottom)/2;
        const signature=JSON.stringify([state.layers.map(getCalloutPositionKey),state.calloutSide,state.calloutArrange,
          state.calloutX,state.calloutY,state.calloutAlign,state.calloutScale,state.calloutGap,state.calloutInset,
          state.fontFamily,state.showCalloutSub]);
        const layout=locked && state.labelLayout?.signature===signature &&
          layerAnchors.every(a=>Number.isFinite(state.labelLayout.rows?.[a.key]?.x)&&Number.isFinite(state.labelLayout.rows[a.key].y))
          ?state.labelLayout:null;
        const count = layerAnchors.length;
        const calloutScale = clamp(Number(state.calloutScale ?? 100), 75, 130) / 100;
        const titleSize = 10.5 * calloutScale, subSize = 9.5 * calloutScale;
        const baseBoxH = (state.showCalloutSub ? 38 : 26) * calloutScale;
        const availH = Math.max(60, H - 112);
        const requestedGap = clamp(Number(state.calloutGap ?? 10) * calloutScale, 0, 52);
        const gap = count > 1 ? Math.min(requestedGap, Math.max(0, (availH - count * 22) / (count - 1))) : 0;
        let boxH = Math.min(baseBoxH, Math.max(22, Math.floor((availH - (count - 1) * gap) / count)));
        const follow = state.calloutSide!=="float" && ["auto","individual"].includes(state.calloutArrange);
        boxH=Math.min(boxH,Math.max(12,(availH-gap*(count-1))/count));
        const showSubLine = state.showCalloutSub && boxH >= 32*calloutScale;
        const edgeInset=Math.max(16,frameInset+5);
        const clearance=clamp(Number(state.calloutInset??56),6,120);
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

        const metrics=labelPen??=document.createElement("canvas").getContext("2d");
        if (!isSvg) targetCtx.save();
        const sortSideRight = state.calloutSide === "right" || (state.calloutSide === "float" && Number(state.calloutX ?? 80) >= 50);
        const assembledOrder=draped||state.explosion===0;
        const sortable = layerAnchors.map(item => ({
          ...item,
          sortEdge: chooseEdgePoint(item, sortSideRight)
        }));
        const orderedCallouts = locked || assembledOrder || state.calloutSort === "layer"
          ? [...sortable].sort((a,b)=>b.idx-a.idx)
          : [...sortable].sort((a, b) => a.sortEdge.y - b.sortEdge.y || b.idx - a.idx);
        const rows = orderedCallouts.map(item => {
          const titleRaw = String(item.layer.name || "Layer").replace(/^\d+\s+/, "");
          const subRaw = showSubLine ? (item.layer.desc ?? "").trim() : "";
          const fit=(text,font)=>{
            metrics.font=font;
            return truncateText(metrics,text,labelWidth(W)-21*calloutScale);
          };
          return {...item,titleRaw:fit(titleRaw,"700 "+titleSize+"px "+state.fontFamily),
            subRaw:fit(subRaw,subSize+"px "+state.fontFamily)};
        });
        const boxW=Number.isFinite(layout?.width)?clamp(layout.width,60,Math.max(88,W*.31)):labelWidth(W);
        const totalH = count * boxH + (count - 1) * gap;
        // Never derive clearance from the page margin. The leader starts
        // at the projected tile, even after a change in camera or spacing.
        const reach=clearance;
        let marginX, topStart;
        if (state.calloutSide === "right") marginX = model.right+reach;
        else if (state.calloutSide === "left") marginX = model.left-boxW-reach;
        else marginX = edgeInset + (W - boxW - 2 * edgeInset) * (clamp(Number(state.calloutX ?? 80), 0, 100) / 100);
        marginX=clamp(marginX,edgeInset,Math.max(edgeInset,W-boxW-edgeInset));
        if (state.calloutSide === "float") topStart = clamp(56 + (H - totalH - 112) * (clamp(Number(state.calloutY ?? 45), 0, 100) / 100), 56, Math.max(56, H - totalH - 56));
        else if (state.calloutAlign === "top") topStart = Math.max(56, edgeInset + 40);
        else if (state.calloutAlign === "bottom") topStart = Math.max(56, H - totalH - edgeInset - 40);
        else topStart = Math.max(60, Math.min(H - totalH - 64, middle-totalH/2));

        const positionMap = state.calloutPositions && typeof state.calloutPositions === "object" ? state.calloutPositions : {};
        const assembled=draped||state.explosion===0;
        const centers=labelCenters(rows.map(row=>row.sortEdge.y),56+boxH/2,Math.max(56+boxH/2,H-56-boxH/2),
          boxH+gap,middle,assembled);
        const initial={signature,width:boxW,rows:{}};
        const placedRows = rows.map((row, i) => {
          const saved = individualMode ? positionMap[row.key] : null;
          let bx = marginX, by = follow ? centers[i]-boxH/2 : topStart + i * (boxH + gap);
          const slot=layout?.rows[row.key];
          if(slot){bx=slot.x*W;by=slot.y*H;}
          initial.rows[row.key]={x:bx/W,y:by/H};
          if(!saved){
            const offset=state.calloutOffsets?.[row.key];
            bx+=(Number(offset?.x)||0)*W;
            by+=(Number(offset?.y)||0)*H;
          }
          if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) {
            bx = edgeInset + (W - boxW - 2 * edgeInset) * (clamp(Number(saved.x), 0, 100) / 100);
            by = 56 + (H - boxH - 112) * (clamp(Number(saved.y), 0, 100) / 100);
          }
          return { ...row, bx: clamp(bx, edgeInset, Math.max(edgeInset, W - boxW - edgeInset)), by: clamp(by, 56, Math.max(56, H - boxH - 56)), boxW, boxH };
        });

        if(!exporting && locked && !layout)state.labelLayout=initial;
        const minX=Math.min(...placedRows.map(r=>r.bx)),maxX=Math.max(...placedRows.map(r=>r.bx+r.boxW));
        const minY=Math.min(...placedRows.map(r=>r.by)),maxY=Math.max(...placedRows.map(r=>r.by+r.boxH));
        const gx=clamp((Number(state.calloutGroupOffset?.x)||0)*W,Math.min(0,edgeInset-minX),Math.max(0,W-edgeInset-maxX));
        const gy=clamp((Number(state.calloutGroupOffset?.y)||0)*H,Math.min(0,56-minY),Math.max(0,H-56-maxY));
        for(const r of placedRows){r.bx+=gx;r.by+=gy;}
        const reportRows=placedRows.map(r=>({key:r.key,x:r.bx,y:r.by,w:boxW,h:boxH,anchorX:r.sortEdge.x,anchorY:r.sortEdge.y}));
        if(exportOpts?.layoutReport)Object.assign(exportOpts.layoutReport,{model,rows:reportRows});
        if (!isSvg && !exportOpts && placedRows.length) {
          const xs = placedRows.map(r => r.bx), ys = placedRows.map(r => r.by);
          lastCalloutLayout = {
            x: Math.min(...xs), y: Math.min(...ys),
            w: Math.max(...placedRows.map(r => r.bx + boxW)) - Math.min(...xs),
            h: Math.max(...placedRows.map(r => r.by + boxH)) - Math.min(...ys),
            model,boxW, boxH, edgeInset, appliedGX:gx, appliedGY:gy
          };
          lastCalloutHitAreas=reportRows;
        }

        // Shared leader segments must be painted once, especially on SVG.
        const first=placedRows[0],anchor=first.sortEdge;
        const spine=state.calloutSide!=="float"&&state.calloutLeaderStyle==="elbow"&&count>1&&
          placedRows.every(r=>Math.abs(r.bx-first.bx)<.01&&Math.hypot(r.sortEdge.x-anchor.x,r.sortEdge.y-anchor.y)<.01);
        placedRows.forEach(row => {
          const bx = row.bx, by = row.by, midY = by + boxH / 2;
          const labelOnRight = state.calloutSide==="right" || (state.calloutSide==="float" && bx + boxW * 0.5 >= cx);
          const leadX = labelOnRight ? bx : bx + boxW;
          const edgeAnchor = chooseEdgePoint(row, labelOnRight);
          const elbowX = leadX + (edgeAnchor.x - leadX) * 0.48;
          const padX = boxW/2, stripeW = 3.5 * calloutScale;
          const titleY = row.subRaw ? midY-2*calloutScale : midY+titleSize*.34;
          const subY = midY+subSize*1.1;
          const leaderWidth = clamp(Number(state.calloutLeaderWidth ?? 1), 0.5, 2.5) * Math.max(0.85, calloutScale);
          const leaderStyle = String(state.calloutLeaderStyle || "elbow");
          const leaderStraight = leaderStyle.includes("straight") || Math.abs(midY-edgeAnchor.y)<0.05;
          const leaderArrow = leaderStyle.startsWith("arrow");
          const leaderDash = leaderStyle === "dashed" ? [6, 4] : leaderStyle === "dotted" ? [1.2, 3.2] : [];
          const labelEdgePoint = { x: leadX, y: midY };
          const leaderPoints = spine ? [labelEdgePoint,{x:elbowX,y:midY}] : leaderStraight
            ? [labelEdgePoint, edgeAnchor]
            : [labelEdgePoint, { x: elbowX, y: midY }, { x: elbowX, y: edgeAnchor.y }, edgeAnchor];
          const drawCalloutLeader = () => {
            if(spine && row===first){
              const ys=placedRows.map(r=>r.by+boxH/2);
              drawLine({x:elbowX,y:Math.min(anchor.y,...ys)},{x:elbowX,y:Math.max(anchor.y,...ys)},theme.leader,leaderWidth);
              drawLine(anchor,{x:elbowX,y:anchor.y},theme.leader,leaderWidth);
            }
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
            if(spine&&row!==first)return;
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
            svgCollector.push(`<text text-anchor="middle" x="${bx + padX}" y="${titleY}" font-family="${escapeXml(state.fontFamily)}" font-size="${titleSize.toFixed(2)}" font-weight="700" fill="${theme.calloutText}">${escapeXml(row.titleRaw)}</text>`);
            if (row.subRaw) svgCollector.push(`<text text-anchor="middle" x="${bx + padX}" y="${subY}" font-family="${escapeXml(state.fontFamily)}" font-size="${subSize.toFixed(2)}" fill="${theme.calloutSub}">${escapeXml(row.subRaw)}</text>`);
          } else {
            targetCtx.fillStyle = theme.calloutBg; targetCtx.strokeStyle = theme.calloutBorder; targetCtx.lineWidth = 1;
            targetCtx.beginPath(); if (targetCtx.roundRect) targetCtx.roundRect(bx, by, boxW, boxH, 5 * calloutScale); else targetCtx.rect(bx, by, boxW, boxH);
            targetCtx.save(); targetCtx.globalAlpha *= calloutOpacity; targetCtx.fill(); targetCtx.restore(); targetCtx.stroke();
            targetCtx.save(); targetCtx.globalAlpha *= calloutOpacity; targetCtx.fillStyle = row.swatch || "#334155"; targetCtx.fillRect(bx + 1, by + 1, stripeW, boxH - 2); targetCtx.restore();
            targetCtx.textAlign = "center";
            targetCtx.fillStyle = theme.calloutText; targetCtx.font = `700 ${titleSize}px ${state.fontFamily}`;
            targetCtx.fillText(row.titleRaw, bx + padX, titleY);
            if (row.subRaw) { targetCtx.fillStyle = theme.calloutSub; targetCtx.font = `${subSize}px ${state.fontFamily}`; targetCtx.fillText(row.subRaw, bx + padX, subY); }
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

