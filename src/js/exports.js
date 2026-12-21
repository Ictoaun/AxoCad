    // =========================================================================
    // 7. UNIFIED 3D EXPORT ENGINE (SEAMLESS ROADS + COPLANAR N-GON DAE/OBJ!)
    // =========================================================================
    function slabToCadM(sx, sy, sz, unitScaleFactor = 1.0) {
      const mps = getMetersPerSlab();
      return [sx * mps * unitScaleFactor, -sy * mps * unitScaleFactor, sz * mps * unitScaleFactor];
    }

    function getExportScaleConfig() {
      const val = document.getElementById("sel-export-scale").value || "1:1m";
      const map = {
        "1:1m": { factor: 1, unitName: "meter", meterVal: 1, label: "1:1 m" },
        "1:500mm": { factor: 2, unitName: "millimeter", meterVal: 0.001, label: "1:500 mm" },
        "1:1000mm": { factor: 1, unitName: "millimeter", meterVal: 0.001, label: "1:1000 mm" },
        "1:2000mm": { factor: 0.5, unitName: "millimeter", meterVal: 0.001, label: "1:2000 mm" },
        "1:5000mm": { factor: 0.2, unitName: "millimeter", meterVal: 0.001, label: "1:5000 mm" }
      };
      return map[val] || map["1:1m"];
    }

    function buildUnified3DExportData() {
      const cfg = getExportScaleConfig(), s = cfg.factor;
      const incTopo = document.getElementById("ex-topo").checked;
      const incSkirt = document.getElementById("ex-skirt").checked;
      const incBldg = document.getElementById("ex-bldg").checked;
      const incContours = document.getElementById("ex-contours").checked;
      const incSite = document.getElementById("ex-site").checked;
      const incShadows = document.getElementById("ex-shadows").checked;
      const mergeFaces = document.getElementById("ex-merge-faces").checked;

      const groups = {};
      const addGroup = (name, colorHex, cadLayer, allowMerge = false) => {
        if (!groups[name]) groups[name] = { name, colorHex, cadLayer, allowMerge, tris: [], faces: [] };
        return groups[name];
      };
      const linesOut = [];

      const pushTri = (grp, a, b, c, desiredNormal = null) => {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        if (!Number.isFinite(nl) || nl < 1e-8) return;
        nx /= nl; ny /= nl; nz /= nl;
        if (desiredNormal && (nx * desiredNormal[0] + ny * desiredNormal[1] + nz * desiredNormal[2]) < 0) {
          [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz;
        }
        grp.tris.push({ v: [a, b, c], n: [nx, ny, nz] });
      };

      const pushDirectFace = (grp, pts3, desiredNormal = null) => {
        if (pts3.length < 3) return;
        let n = computeFaceNormal(pts3);
        let ring = pts3;
        if (desiredNormal && (n[0] * desiredNormal[0] + n[1] * desiredNormal[1] + n[2] * desiredNormal[2]) < 0) {
          ring = [...pts3].reverse(); n = [-n[0], -n[1], -n[2]];
        }
        grp.faces.push({ v: ring, n });
        // Always populate tris too so STL / glTF / DXF 3DFACE stay identical
        if (ring.length === 3) pushTri(grp, ring[0], ring[1], ring[2], n);
        else {
          const axis=Math.abs(n[0])>=Math.abs(n[1])&&Math.abs(n[0])>=Math.abs(n[2])?0:Math.abs(n[1])>=Math.abs(n[2])?1:2;
          const idx=earTriangles(ring.flatMap(q=>q.filter((_,i)=>i!==axis)));
          for(let j=0;j<idx.length;j+=3)pushTri(grp,ring[idx[j]],ring[idx[j+1]],ring[idx[j+2]],n);
        }
      };

      const mps = getMetersPerSlab(), t = state.terrain;
      const hasTerrain = incTopo && t.enabled && t.heightsM && t.heightsM.length;
      const hasRelief = hasTerrain && (t.reliefScale ?? 1.0) > 0.05 && (t.maxM - t.minM) > 0.08;
      const useDraping = hasTerrain && state.terrain.drape;
      const slabElevAt = (sx, sy) => useDraping ? sampleTerrainSlabZ(sx, sy) : 0;

      // 1. Topography Mesh & Solid Base Plinth
      if (hasTerrain) {
        const gTopo = addGroup("Topography", "#dfe5ec", "C-TOPO-MESH", false);
        const N = t.gridSize, cell = 100 / (N - 1);
        const relZ = val => ((val - t.minM) * (t.reliefScale ?? 1.0)) / mps;
        const zBotSlab = -Math.max(2.2, 6 / mps);
        for (let r = 0; r < N - 1; r++) {
          const sy0 = -50 + r * cell, sy1 = sy0 + cell;
          for (let c = 0; c < N - 1; c++) {
            const sx0 = -50 + c * cell, sx1 = sx0 + cell;
            const p00 = slabToCadM(sx0, sy0, relZ(t.heightsM[r * N + c]), s);
            const p10 = slabToCadM(sx1, sy0, relZ(t.heightsM[r * N + c + 1]), s);
            const p11 = slabToCadM(sx1, sy1, relZ(t.heightsM[(r + 1) * N + c + 1]), s);
            const p01 = slabToCadM(sx0, sy1, relZ(t.heightsM[(r + 1) * N + c]), s);
            pushTri(gTopo, p00, p01, p11, [0, 0, 1]);
            pushTri(gTopo, p00, p11, p10, [0, 0, 1]);
          }
        }
        if (incSkirt) {
          const gBase = addGroup("Terrain_Base", "#94a3b8", "C-TOPO-BASE", true);
          for (let c = 0; c < N - 1; c++) {
            const sx0 = -50 + c * cell, sx1 = sx0 + cell;
            pushDirectFace(gBase, [slabToCadM(sx0, -50, zBotSlab, s), slabToCadM(sx1, -50, zBotSlab, s), slabToCadM(sx1, -50, relZ(t.heightsM[c + 1]), s), slabToCadM(sx0, -50, relZ(t.heightsM[c]), s)], [0, 1, 0]);
            const ri = (N - 1) * N;
            pushDirectFace(gBase, [slabToCadM(sx1, 50, zBotSlab, s), slabToCadM(sx0, 50, zBotSlab, s), slabToCadM(sx0, 50, relZ(t.heightsM[ri + c]), s), slabToCadM(sx1, 50, relZ(t.heightsM[ri + c + 1]), s)], [0, -1, 0]);
          }
          for (let r = 0; r < N - 1; r++) {
            const sy0 = -50 + r * cell, sy1 = sy0 + cell;
            pushDirectFace(gBase, [slabToCadM(-50, sy1, zBotSlab, s), slabToCadM(-50, sy0, zBotSlab, s), slabToCadM(-50, sy0, relZ(t.heightsM[r * N]), s), slabToCadM(-50, sy1, relZ(t.heightsM[(r + 1) * N]), s)], [-1, 0, 0]);
            pushDirectFace(gBase, [slabToCadM(50, sy0, zBotSlab, s), slabToCadM(50, sy1, zBotSlab, s), slabToCadM(50, sy1, relZ(t.heightsM[(r + 1) * N + N - 1]), s), slabToCadM(50, sy0, relZ(t.heightsM[r * N + N - 1]), s)], [1, 0, 0]);
          }
          pushDirectFace(gBase, [slabToCadM(-50, -50, zBotSlab, s), slabToCadM(50, -50, zBotSlab, s), slabToCadM(50, 50, zBotSlab, s), slabToCadM(-50, 50, zBotSlab, s)], [0, 0, -1]);
        }
      } else if (incSkirt) {
        const gBase = addGroup("Site_Baseplate", "#cbd5e1", "C-TOPO-BASE", false);
        const zB = -1.2;
        const p = [slabToCadM(-50, -50, 0, s), slabToCadM(50, -50, 0, s), slabToCadM(50, 50, 0, s), slabToCadM(-50, 50, 0, s)];
        const q = [slabToCadM(-50, -50, zB, s), slabToCadM(50, -50, zB, s), slabToCadM(50, 50, zB, s), slabToCadM(-50, 50, zB, s)];
        pushDirectFace(gBase, [p[0], p[3], p[2], p[1]], [0, 0, 1]);
        pushDirectFace(gBase, [q[0], q[1], q[2], q[3]], [0, 0, -1]);
        pushDirectFace(gBase, [q[0], q[1], p[1], p[0]], [0, 1, 0]);
        pushDirectFace(gBase, [q[2], q[3], p[3], p[2]], [0, -1, 0]);
        pushDirectFace(gBase, [q[3], q[0], p[0], p[3]], [-1, 0, 0]);
        pushDirectFace(gBase, [q[1], q[2], p[2], p[1]], [1, 0, 0]);
      }

      // 2. Contours
      if (incContours && t.heightsM && cachedContours.length) {
        cachedContours.forEach(seg => {
          const z1 = useDraping ? sampleTerrainSlabZ(seg.x1, seg.y1) : ((seg.elev - t.minM) * t.reliefScale) / mps;
          const z2 = useDraping ? sampleTerrainSlabZ(seg.x2, seg.y2) : ((seg.elev - t.minM) * t.reliefScale) / mps;
          linesOut.push({ a: slabToCadM(seg.x1, seg.y1, z1 + 0.04, s), b: slabToCadM(seg.x2, seg.y2, z2 + 0.04, s), layer: seg.major ? "C-TOPO-CONT-MAJ" : "C-TOPO-CONT-MIN" });
        });
      }

      // Closed masses with level roofs. Extend foundations to the lowest
      // terrain contact so the underside remains planar on steep sites.
      const hScale=state.heightScale||1;
      if(incBldg){
        const gWall=addGroup("Buildings_Walls","#f1f5f9","A-MASS-WALL");
        const gRoof=addGroup("Buildings_Roofs","#64748b","A-MASS-ROOF");
        const gFloor=addGroup("Buildings_Base","#f1f5f9","A-MASS-BASE");
        const flat=[],seen=new Set();
        const cap=(g,poly,z,sign)=>{
          for(const pts of capTriangles(poly))pushDirectFace(g,pts.map(([x,y])=>slabToCadM(x,y,z,s)),[0,0,sign]);
        };
        const face=(g,f)=>pushDirectFace(g,f.pts3.map(q=>slabToCadM(...q,s)),[f.n[0],-f.n[1],f.n[2]]);
        for(const layer of presentationLayers()){
          if(!layer.visible||!layer.extrude)continue;
          for(const p of layer.primitives){
            if(p.type!=="poly"||!p.h||!isSimpleRing(p.points))continue;
            const datum=useDraping?terrainBuildingDatum(p):{min:0,max:0};
            const min=useDraping?datum.min-.02:0;
            const height=Math.max(.03/mps,p.h*hScale);
            const rise=clamp((p.minH||0)*hScale,0,height-.02/mps);
            const bottom=rise<=.05?min:datum.max+rise,top=datum.max+height;
            const holes=(p.holes||[]).map(h=>ensureCCW(h).slice().reverse());
            const points=ensureCCW(p.points);
            const key=JSON.stringify([points,holes,bottom,top,p.roofShape,p.roofH]);
            if(seen.has(key))continue;seen.add(key);
            if(state.showRoofs&&p.roofH&&p.roofShape!=="flat"&&!holes.length){
              const {walls,roofs}=buildExtrudedFaces(p,datum.max,hScale,true,min);
              if(roofs.length&&walls.length){
                for(const f of walls)face(gWall,f);
                for(const f of roofs)face(gRoof,f);
                // Oriented rectangular roofs may use a slightly adjusted box.
                // Obtain its actual footprint from the wall edges, in order.
                const byStart=new Map(walls.map(w=>[w.pts3[0].slice(0,2).join(),w]));
                let wall=walls[0];const footprint=[];
                while(wall&&footprint.length<walls.length){
                  footprint.push(wall.pts3[0].slice(0,2));
                  wall=byStart.get(wall.pts3[1].slice(0,2).join());
                }
                cap(gFloor,{points:footprint},bottom,-1);
                continue;
              }
            }
            const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
            flat.push({points,holes,bottom,top,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)});
          }
        }
        for(const {bottom,top,body,roof,base} of massSections(flat)){
          for(const poly of body)for(const ring of [poly.points,...poly.holes]){
            for(let i=0;i<ring.length;i++){
              const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length];
              pushDirectFace(gWall,[slabToCadM(x,y,bottom,s),slabToCadM(u,v,bottom,s),
                slabToCadM(u,v,top,s),slabToCadM(x,y,top,s)],[v-y,u-x,0]);
            }
          }
          for(const p of roof)cap(gRoof,p,top,1);
          for(const p of base)cap(gFloor,p,bottom,-1);
        }
        // Drop coincident paired party walls between matching pitched roofs.
        const walls=new Map(),duplicates=new Set();
        for(const f of gWall.faces){
          const key=f.v.map(v=>v.map(q=>q.toFixed(7)).join()).sort().join("|"),other=walls.get(key);
          if(other){duplicates.add(f);if(other.n.reduce((sum,v,i)=>sum+v*f.n[i],0)<0)duplicates.add(other);}
          else walls.set(key,f);
        }
        if(duplicates.size){
          const outer=gWall.faces.filter(f=>!duplicates.has(f));gWall.faces=[];gWall.tris=[];
          for(const f of outer)pushDirectFace(gWall,f.v,f.n);
        }
      }

      // 4. Site Features: Water, Parks, Plazas + BOOLEAN-UNIFIED SEAMLESS ROADS & FOOTPATHS!
      if (incSite) {
        const pushAreaPolyWithHoles = (grp, outer2D, holes2D, zLiftSlab, conformToTerrain) => {
          if (!Array.isArray(outer2D) || outer2D.length < 3) return;
          const fillTris = capTriangles({points:outer2D,holes:holes2D||[]});
          if (!fillTris.length) return;
          const emitFlatTri = (a2, b2, c2) => {
            if (conformToTerrain) {
              const subPieces = clipPolyToTerrainGrid(ensureCCW([a2, b2, c2]), t.gridSize);
              subPieces.forEach(cp => {
                const p3 = cp.map(pt => slabToCadM(pt[0], pt[1], slabElevAt(pt[0], pt[1]) + zLiftSlab, s));
                for (let k = 1; k < p3.length - 1; k++) pushTri(grp, p3[0], p3[k], p3[k + 1], [0, 0, 1]);
              });
            } else {
              pushTri(grp,
                slabToCadM(a2[0], a2[1], slabElevAt(a2[0], a2[1]) + zLiftSlab, s),
                slabToCadM(b2[0], b2[1], slabElevAt(b2[0], b2[1]) + zLiftSlab, s),
                slabToCadM(c2[0], c2[1], slabElevAt(c2[0], c2[1]) + zLiftSlab, s), [0, 0, 1]);
            }
          };
          fillTris.forEach(tri => emitFlatTri(tri[0], tri[1], tri[2]));
        };

        // Parks, Water, Plazas (with strictly separated z-levels to prevent Z-fighting!)
        presentationLayers().forEach(layer => {
          if (!layer.visible || layer.extrude) return;
          const isArea = ["water", "green", "plaza", "parking", "beach", "road", "footpath", "roadArea", "footpathArea"].includes(layer.kind);
          const grpName = ({ water: "Water", green: "Green_Space", parking: "Car_Parks", plaza: "Plaza", beach: "Beach", road: "Road_Areas", footpath: "Path_Areas", roadArea: "Road_Areas", footpathArea: "Path_Areas" })[layer.kind] || "Site_Lines";
          const themeForExport = THEMES[state.theme] || THEMES.vellum;
          const colHex = layer.customColor ? (layer.fill || layer.color || "#94a3b8") : (layer.kind === "road" ? themeForExport.roadSurface : layer.kind === "footpath" ? (themeForExport.footpathSurface || themeForExport.roadSurface) : layer.kind === "water" ? themeForExport.defaultWater : layer.kind === "green" ? themeForExport.defaultGreen : layer.kind === "plaza" ? themeForExport.defaultPlaza : layer.kind === "beach" ? (themeForExport.defaultBeach || "#e7d3a4") : layer.kind === "parking" ? "#e6d7b9" : (layer.fill || layer.color || "#dfe4ec"));
          const zLift = layer.kind === "water" ? 0.115 : layer.kind === "parking" ? 0.12 : ((layer.kind === "road" || layer.kind === "footpath" || layer.kind === "roadArea" || layer.kind === "footpathArea") ? 0.16 : (layer.kind === "green" ? 0.08 : 0.11));

          const features=layer.kind==="water"
            ? mergedFootprints(layer.primitives.filter(p=>p.type==="poly")).map(p=>({...p,type:"poly"}))
            : layer.primitives;
          features.forEach(p => {
            if (p.type === "poly" && isArea && p.points?.length >= 3) {
              // Preserve the controlled Green Space surface palette in 3D exports.
              // These remain sub-materials of the same single Green Space layer.
              const featureHex = (!layer.customColor && p.fill && /^#[0-9a-f]{6}$/i.test(p.fill)) ? p.fill : colHex;
              const suffix = layer.kind === "green" && !layer.customColor && featureHex !== colHex ? `_${featureHex.slice(1).toLowerCase()}` : "";
              const g = addGroup(`${grpName}${suffix}`, featureHex.startsWith("#") ? featureHex : "#94a3b8", layer.name, true);
              pushAreaPolyWithHoles(g, p.points, p.holes || [], p.canopy?0.095:zLift, useDraping && hasRelief);
            } else if (p.type === "line" && layer.kind === "rail") {
              linesOut.push({ a: slabToCadM(p.x1, p.y1, slabElevAt(p.x1, p.y1) + 0.19, s), b: slabToCadM(p.x2, p.y2, slabElevAt(p.x2, p.y2) + 0.19, s), layer: "C-RAIL" });
            } else if (p.type === "polyline" && layer.kind === "rail") {
              for (let i = 0; i < p.points.length - 1; i++) {
                linesOut.push({ a: slabToCadM(p.points[i][0], p.points[i][1], slabElevAt(p.points[i][0], p.points[i][1]) + 0.19, s), b: slabToCadM(p.points[i + 1][0], p.points[i + 1][1], slabElevAt(p.points[i + 1][0], p.points[i + 1][1]) + 0.19, s), layer: "C-RAIL" });
              }
            }
          });
        });

        // Seamless SDF-Unioned Carriageways & Footpaths (ZERO stepping stones, ZERO overlapping X-lines!)
        const roadUnion = getUnifiedRoadSurfaces();
        const transportColor=kind=>{
          const l=state.layers.find(l=>l.visible&&l.kind===kind&&l.customColor);
          const theme=THEMES[state.theme]||THEMES.vellum;
          return l?(l.fill||l.color):kind==="road"?theme.roadSurface:(theme.footpathSurface||theme.roadSurface);
        };
        if (roadUnion.carriagePolys.length) {
          const gRoad = addGroup("Roads", transportColor("road"), "C-ROAD", !hasRelief);
          roadUnion.carriagePolys.forEach(poly => {
            pushAreaPolyWithHoles(gRoad, poly.outer, poly.holes, 0.16, useDraping && hasRelief);
          });
        }
        if (roadUnion.footPolys.length) {
          const gFoot = addGroup("Footpaths", transportColor("footpath"), "C-PATH", !hasRelief);
          roadUnion.footPolys.forEach(poly => {
            pushAreaPolyWithHoles(gFoot, poly.outer, poly.holes, 0.13, useDraping && hasRelief);
          });
        }

        // Last-resort export surface: if a malformed/very sparse line set produces
        // no union contour, export metric-width segment quads instead of silently
        // dropping all roads or paths from SketchUp/Blender/CAD output.
        const addCentrelineFallback = (kind, groupName, colour, cadLayer, zLift) => {
          const layers = state.layers.filter(l => l.visible && l.kind === kind);
          const anyUnion = kind === "road" ? roadUnion.carriagePolys.length > 0 : roadUnion.footPolys.length > 0;
          if (anyUnion) return;
          let grp = null;
          const mps = getMetersPerSlab(), wScale = state.roadWidthScale || 1;
          const addSeg = (a, b, widthM) => {
            const dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy);
            if (len < 1e-5) return;
            const half=Math.max(0.015,(Number(widthM)|| (kind === "footpath" ? 1.8 : 4.8))*wScale*0.5/mps);
            const nx=-dy/len*half, ny=dx/len*half;
            const quad=clipPolygonToConvex(ensureCCW([[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]]),buildClipPolygon(48,state.siteClipShape));
            if(quad.length<3)return;
            if (!grp) grp=addGroup(groupName,colour,cadLayer,!hasRelief);
            pushAreaPolyWithHoles(grp,quad,[],zLift,useDraping&&hasRelief);
          };
          layers.forEach(layer=>layer.primitives.forEach(p=>{
            if(p.type==="line") addSeg([p.x1,p.y1],[p.x2,p.y2],p.widthM);
            else if(p.type==="polyline"&&Array.isArray(p.points)) for(let i=0;i<p.points.length-1;i++) addSeg(p.points[i],p.points[i+1],p.widthM);
          }));
        };
        addCentrelineFallback("road","Roads",transportColor("road"),"C-ROAD",0.16);
        addCentrelineFallback("footpath","Footpaths",transportColor("footpath"),"C-PATH",0.13);
      }

      // 5. Optional Cast Shadow Lines
      if (incShadows && state.showShadows) {
        const sun = getActiveSun();
        if (sun.altDeg > 2.5 && sun.vecSlab[2] > 0.04) {
          const invZ = 1 / sun.vecSlab[2];
          state.layers.forEach(l => {
            if (!l.visible || !l.extrude) return;
            l.primitives.forEach(p => {
              if (p.type !== "poly" || !p.h || !p.points?.length) return;
              const dist = Math.min(125, p.h * hScale * invZ);
              const sPts = p.points.map(pt => [pt[0] - sun.vecSlab[0] * dist, pt[1] - sun.vecSlab[1] * dist]);
              for (let i = 0; i < sPts.length; i++) {
                const j = (i + 1) % sPts.length;
                linesOut.push({ a: slabToCadM(sPts[i][0], sPts[i][1], slabElevAt(sPts[i][0], sPts[i][1]) + 0.05, s), b: slabToCadM(sPts[j][0], sPts[j][1], slabElevAt(sPts[j][0], sPts[j][1]) + 0.05, s), layer: "A-SHADOW" });
              }
            });
          });
        }
      }

      // Post-process groups: apply Hertel-Mehlhorn convex merging for clean N-gon SketchUp faces!
      const groupList = Object.values(groups).filter(g => g.tris.length > 0).map(g => {
        if (!g.faces.length) {
          g.faces = (mergeFaces && g.allowMerge) ? mergeCoplanarTrisToPolys(g.tris, 24) : g.tris;
        } else if (mergeFaces && g.allowMerge && g.name !== "Buildings_Walls" && g.name !== "Buildings_Roofs") {
          g.faces = mergeCoplanarTrisToPolys(g.tris, 24);
        }
        return g;
      });
      return { groups: groupList, lines: linesOut, cfg };
    }

    function downloadBlob(content, filename, mime = "application/octet-stream") {
      const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    function sanitizeFilenameBase() {
      return (state.docName || "axocad-site").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").toLowerCase().replace(/_v__AXO_SUFFIX__$/,"")+"_v__AXO_SUFFIX__";
    }

    /** Clean Collada 1.4.1 .DAE Exporter with vertex welding & N-gon <polylist> for SketchUp / Blender / Rhino! */
    function exportColladaDAE() {
      const { groups, cfg } = buildUnified3DExportData();
      if (!groups.length) { showToast("Nothing to export", true); return; }

      const effects = [], materials = [], geometries = [], nodes = [];
      let totalFaces = 0;

      groups.forEach(g => {
        const safeId = g.name.replace(/[^a-zA-Z0-9_]/g, "_");
        const [r, gr, b] = hexToRgb(g.colorHex).map(v => (v / 255).toFixed(3));
        effects.push(`<effect id="eff_${safeId}"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${r} ${gr} ${b} 1</color></diffuse></lambert></technique></profile_COMMON></effect>`);
        materials.push(`<material id="mat_${safeId}" name="Mat_${safeId}"><instance_effect url="#eff_${safeId}"/></material>`);

      });

      // Roofs, walls and undersides share one position index space, even
      // though each material keeps its own polylist.
      const assemblies=new Map();
      for(const g of groups){
        const id=g.name.startsWith("Buildings_")?"Buildings":g.name.replace(/[^a-zA-Z0-9_]/g,"_");
        if(!assemblies.has(id))assemblies.set(id,[]);
        assemblies.get(id).push(g);
      }
      assemblies.forEach((parts,safeId)=>{
        const vMap=new Map(),posArr=[],normArr=[],lists=[],bindings=[];
        const nMap = new Map();
        const topology=safeId==="Buildings"?shellTopology(parts):null;
        const getV = (pt,component=0) => {
          const [kx,ky,kz] = pt.map(x=>Number(x.toFixed(7)));
          const k = `${component}:${kx},${ky},${kz}`;
          if (vMap.has(k)) return vMap.get(k);
          const idx = posArr.length / 3;
          vMap.set(k, idx);
          posArr.push(kx, ky, kz);
          return idx;
        };
        const getN = n => {
          const nx = n[0].toFixed(3), ny = n[1].toFixed(3), nz = n[2].toFixed(3);
          const k = `${nx},${ny},${nz}`;
          if (nMap.has(k)) return nMap.get(k);
          const idx = normArr.length / 3;
          nMap.set(k, idx);
          normArr.push(nx, ny, nz);
          return idx;
        };

        for(const g of parts){
          const materialId=g.name.replace(/[^a-zA-Z0-9_]/g,"_"),vcount=[],pArr=[];
          const faceList = g.faces && g.faces.length ? g.faces : g.tris;
          let fCount = 0;
          faceList.forEach(face => {
            const nIdx = getN(face.n);
            const ring = [];
            const shell=topology?.get(face);
            (shell?.ring||face.v).forEach(pt => {
              const vi = getV(pt,shell?.component);
              if (!ring.length || ring[ring.length - 1] !== vi) ring.push(vi);
            });
            if (ring.length >= 2 && ring[0] === ring[ring.length - 1]) ring.pop();
            if (ring.length < 3||new Set(ring).size!==ring.length) return;
            vcount.push(ring.length);
            ring.forEach(vi => pArr.push(vi, nIdx));
            fCount++;
          });
          totalFaces += fCount;

          lists.push(`        <polylist count="${fCount}" material="sym_${materialId}">
          <input semantic="VERTEX" source="#vtx_${safeId}" offset="0"/>
          <input semantic="NORMAL" source="#norm_${safeId}" offset="1"/>
          <vcount>${vcount.join(" ")}</vcount>
          <p>${pArr.join(" ")}</p>
        </polylist>
`);
          bindings.push(`<instance_material symbol="sym_${materialId}" target="#mat_${materialId}"/>`);
        }

        geometries.push(`
    <geometry id="geo_${safeId}" name="${safeId}">
      <mesh>
        <source id="pos_${safeId}">
          <float_array id="pos_arr_${safeId}" count="${posArr.length}">${posArr.join(" ")}</float_array>
          <technique_common><accessor source="#pos_arr_${safeId}" count="${posArr.length / 3}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common>
        </source>
        <source id="norm_${safeId}">
          <float_array id="norm_arr_${safeId}" count="${normArr.length}">${normArr.join(" ")}</float_array>
          <technique_common><accessor source="#norm_arr_${safeId}" count="${normArr.length / 3}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common>
        </source>
        <vertices id="vtx_${safeId}"><input semantic="POSITION" source="#pos_${safeId}"/></vertices>
        ${lists.join("\n")}
      </mesh>
    </geometry>`);

        nodes.push(`
      <node id="node_${safeId}" name="${safeId}" type="NODE">
        <instance_geometry url="#geo_${safeId}">
          <bind_material><technique_common>${bindings.join("")}</technique_common></bind_material>
        </instance_geometry>
      </node>`);
      });

      const dae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <contributor><authoring_tool>AxoCad v__AXO_VERSION__</authoring_tool><comments>${escapeXml(sourceCredits(state.dataSources).join(" | "))}</comments></contributor>
    <created>${new Date().toISOString()}</created>
    <modified>${new Date().toISOString()}</modified>
    <unit name="${cfg.unitName}" meter="${cfg.meterVal}"/>
    <up_axis>Z_UP</up_axis>
  </asset>
  <library_effects>${effects.join("\n")}</library_effects>
  <library_materials>${materials.join("\n")}</library_materials>
  <library_geometries>${geometries.join("\n")}</library_geometries>
  <library_visual_scenes>
    <visual_scene id="Scene" name="AxoCAD_Site">${nodes.join("\n")}
    </visual_scene>
  </library_visual_scenes>
  <scene><instance_visual_scene url="#Scene"/></scene>
</COLLADA>`;

      const fn = `${sanitizeFilenameBase()}_site.dae`;
      downloadBlob(dae, fn, "model/vnd.collada+xml");
      showToast(`Exported ${fn} (${totalFaces.toLocaleString()} clean welded faces)`);
    }

    function exportDXF(is3D = true) {
      if(!is3D)return exportCadFile("2d","dxf");
      const data = buildUnified3DExportData();
      const layerColors = { "A-MASS-WALL": 7, "A-MASS-ROOF": 8, "C-TOPO-MESH": 9, "C-TOPO-BASE": 252, "C-TOPO-CONT-MAJ": 42, "C-TOPO-CONT-MIN": 253, "C-WATR": 5, "L-PARK": 3, "L-PLAZ": 8, "C-ROAD": 251, "C-PATH": 252, "C-RAIL": 6, "A-SHADOW": 250 };
      const usedLayers = new Set(["0"]);
      data.groups.forEach(g => usedLayers.add(g.cadLayer)); data.lines.forEach(ln => usedLayers.add(ln.layer));
      const out = [], w = (c, v) => out.push(`${c}\n${v}`);
      for(const line of sourceCredits(state.dataSources))w(999,line);
      w(0, "SECTION"); w(2, "HEADER"); w(9, "$ACADVER"); w(1, "AC1009"); w(9, "$INSUNITS"); w(70, data.cfg.unitName === "meter" ? 6 : 4); w(0, "ENDSEC");
      w(0, "SECTION"); w(2, "TABLES"); w(0, "TABLE"); w(2, "LAYER"); w(70, usedLayers.size);
      usedLayers.forEach(ln => { w(0, "LAYER"); w(2, ln); w(70, 0); w(62, layerColors[ln] || 7); w(6, "CONTINUOUS"); });
      w(0, "ENDTAB"); w(0, "ENDSEC"); w(0, "SECTION"); w(2, "ENTITIES");
      if (is3D) {
        data.groups.forEach(g => g.tris.forEach(tri => {
          const [a, b, c] = tri.v;
          w(0, "3DFACE"); w(8, g.cadLayer);
          w(10, a[0].toFixed(6)); w(20, a[1].toFixed(6)); w(30, a[2].toFixed(6));
          w(11, b[0].toFixed(6)); w(21, b[1].toFixed(6)); w(31, b[2].toFixed(6));
          w(12, c[0].toFixed(6)); w(22, c[1].toFixed(6)); w(32, c[2].toFixed(6));
          w(13, c[0].toFixed(6)); w(23, c[1].toFixed(6)); w(33, c[2].toFixed(6));
        }));
        data.lines.forEach(ln => {
          w(0, "LINE"); w(8, ln.layer);
          w(10, ln.a[0].toFixed(6)); w(20, ln.a[1].toFixed(6)); w(30, ln.a[2].toFixed(6));
          w(11, ln.b[0].toFixed(6)); w(21, ln.b[1].toFixed(6)); w(31, ln.b[2].toFixed(6));
        });
      }
      w(0, "ENDSEC"); w(0, "EOF");
      const fn = `${sanitizeFilenameBase()}_${is3D ? "3d" : "2d"}.dxf`;
      downloadBlob(out.join("\n"), fn, "application/dxf");
      showToast(`Exported ${fn}`);
    }

    function exportOBJandMTL() {
      const { groups } = buildUnified3DExportData();
      if (!groups.length) { showToast("Nothing to export", true); return; }
      const base = sanitizeFilenameBase();
      const obj = [`# Exported by AxoCad v__AXO_VERSION__`,...sourceCredits(state.dataSources).map(t=>"# "+t), `mtllib ${base}.mtl`];
      const mtl = [`# Materials for ${base}.obj`];
      let vOff = 1, nOff = 1;
      groups.forEach(g => {
        const matName = `Mat_${g.name}`;
        const [r, gr, b] = hexToRgb(g.colorHex).map(v => (v / 255).toFixed(3));
        mtl.push(`\nnewmtl ${matName}`, `Kd ${r} ${gr} ${b}`, `Ka 0.200 0.200 0.200`, `Ks 0.050 0.050 0.050`, `d 1.0`);
        obj.push(`\no ${g.name}`, `usemtl ${matName}`);
        const faceList = g.faces && g.faces.length ? g.faces : g.tris;
        faceList.forEach(face => {
          const idxs = [];
          face.v.forEach(v => { obj.push(`v ${v[0].toFixed(3)} ${v[1].toFixed(3)} ${v[2].toFixed(3)}`); idxs.push(vOff++); });
          obj.push(`vn ${face.n[0].toFixed(4)} ${face.n[1].toFixed(4)} ${face.n[2].toFixed(4)}`);
          obj.push(`f ${idxs.map(i => `${i}//${nOff}`).join(" ")}`);
          nOff++;
        });
      });
      downloadBlob(obj.join("\n"), `${base}.obj`, "text/plain");
      setTimeout(() => downloadBlob(mtl.join("\n"), `${base}.mtl`, "text/plain"), 250);
      showToast(`Exported ${base}.obj + .mtl (clean N-gon faces)`);
    }

    function exportBinarySTL() {
      const { groups, cfg } = buildUnified3DExportData();
      const allTris = groups.flatMap(g => g.tris);
      if (!allTris.length) { showToast("Nothing to export", true); return; }
      const buf = new ArrayBuffer(84 + allTris.length * 50), view = new DataView(buf);
      const hdr = `AxoCad v__AXO_VERSION__ STL (${cfg.label})`+(state.dataSources?.length?" | "+state.dataSources.map(id=>({osm:"OSM ODbL",tiles:"OpenFreeMap",io:"IO MS Esri CC-BY",esa:"ESA CC-BY"}[id]||"")).filter(Boolean).join(";"):"");
      for (let i = 0; i < Math.min(80, hdr.length); i++) view.setUint8(i, hdr.charCodeAt(i));
      view.setUint32(80, allTris.length, true);
      let off = 84;
      allTris.forEach(tri => {
        view.setFloat32(off, tri.n[0], true); view.setFloat32(off + 4, tri.n[1], true); view.setFloat32(off + 8, tri.n[2], true); off += 12;
        tri.v.forEach(v => { view.setFloat32(off, v[0], true); view.setFloat32(off + 4, v[1], true); view.setFloat32(off + 8, v[2], true); off += 12; });
        view.setUint16(off, 0, true); off += 2;
      });
      const fn = `${sanitizeFilenameBase()}_solid.stl`;
      downloadBlob(new Blob([buf], { type: "model/stl" }), fn);
      showToast(`Exported ${fn} (${allTris.length.toLocaleString()} tris)`);
    }

    function exportGLTF() {
      const { groups } = buildUnified3DExportData();
      if (!groups.length) { showToast("Nothing to export", true); return; }
      const chunks = []; let totalBytes = 0;
      const accessors = [], bufferViews = [], materials = [], meshes = [], nodes = [];
      groups.forEach((g, idx) => {
        const vCount = g.tris.length * 3, pos = new Float32Array(vCount * 3), norm = new Float32Array(vCount * 3);
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        g.tris.forEach((tri, t) => {
          const ny = tri.n[2], nz = -tri.n[1], nx = tri.n[0];
          tri.v.forEach((v, k) => {
            const p = (t * 3 + k) * 3, gx = v[0], gy = v[2], gz = -v[1];
            pos[p] = gx; pos[p + 1] = gy; pos[p + 2] = gz;
            norm[p] = nx; norm[p + 1] = ny; norm[p + 2] = nz;
            if (gx < minX) minX = gx; if (gx > maxX) maxX = gx; if (gy < minY) minY = gy; if (gy > maxY) maxY = gy; if (gz < minZ) minZ = gz; if (gz > maxZ) maxZ = gz;
          });
        });
        const posBytes = new Uint8Array(pos.buffer), normBytes = new Uint8Array(norm.buffer);
        const posBv = bufferViews.length; bufferViews.push({ buffer: 0, byteOffset: totalBytes, byteLength: posBytes.byteLength, target: 34962 }); chunks.push(posBytes); totalBytes += posBytes.byteLength;
        const normBv = bufferViews.length; bufferViews.push({ buffer: 0, byteOffset: totalBytes, byteLength: normBytes.byteLength, target: 34962 }); chunks.push(normBytes); totalBytes += normBytes.byteLength;
        const posAcc = accessors.length; accessors.push({ bufferView: posBv, componentType: 5126, count: vCount, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] });
        const normAcc = accessors.length; accessors.push({ bufferView: normBv, componentType: 5126, count: vCount, type: "VEC3" });
        const [r, gr, b] = hexToRgb(g.colorHex).map(v => Number((v / 255).toFixed(3)));
        materials.push({ name: g.name, pbrMetallicRoughness: { baseColorFactor: [r, gr, b, 1], metallicFactor: g.name === "Water" ? 0.12 : 0.02, roughnessFactor: g.name === "Water" ? 0.25 : 0.85 } });
        meshes.push({ name: g.name, primitives: [{ attributes: { POSITION: posAcc, NORMAL: normAcc }, material: idx }] });
        nodes.push({ name: g.name, mesh: idx });
      });
      const merged = new Uint8Array(totalBytes); let cursor = 0; chunks.forEach(c => { merged.set(c, cursor); cursor += c.byteLength; });
      let binStr = ""; for (let i = 0; i < merged.length; i += 0x8000) binStr += String.fromCharCode.apply(null, merged.subarray(i, i + 0x8000));
      const fn = `${sanitizeFilenameBase()}.gltf`;
      downloadBlob(JSON.stringify({ asset: { version: "2.0", generator: "AxoCad v__AXO_VERSION__",copyright:sourceCredits(state.dataSources).join(" | ") }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength: totalBytes, uri: `data:application/octet-stream;base64,${btoa(binStr)}` }] }), fn, "model/gltf+json");
      showToast(`Exported ${fn}`);
    }

    function exportGeoJSON() {
      const mps = getMetersPerSlab(), cosLat = Math.cos((state.geoLat * Math.PI) / 180);
      const toCoord = (sx, sy) => [wrapLon(state.geoLon + (sx * mps) / (111320 * cosLat)), state.geoLat - (sy * mps) / 111320];
      const features = [];
      presentationLayers().forEach(l => {
        if (!l.visible) return;
        l.primitives.forEach(p => {
          if (p.type === "poly" && p.points?.length >= 3) {
            const ring = ensureCCW(p.points).slice().reverse().map(pt=>toCoord(...pt)); ring.push(ring[0]);
            const holes = (p.holes || []).map(h => { const hr = ensureCCW(h).map(pt=>toCoord(...pt)); hr.push(hr[0]); return hr; });
            features.push({ type: "Feature", properties: { layer: l.name, kind: l.kind, ...(p.waterType ? { water_type: p.waterType } : {}), ...(p.treeCrown?{tree_crown:true}:{}), ...(p.canopy||p.isBufferedWaterway||p.estimatedWidth ? { width_estimated: !!p.estimatedWidth } : {}), ...(p.source?{source:p.source}:{}), ...(p.sourceIds?{source_ids:p.sourceIds}:{}), ...(p.generalized?{generalized:true}:{}), ...(p.estimatedHeight?{height_estimated:true}:{}), ...(p.estimatedCover?{estimated_cover:true}:{}), ...(p.coverageEvidence?{coverage_evidence:p.coverageEvidence,coverage_resolution_m:p.coverageResolutionM}:{}), ...(p.h ? { height_m: Number((p.h * (state.heightScale || 1) * mps).toFixed(2)), roof_shape: p.roofShape || "flat" } : {}) }, geometry: { type: "Polygon", coordinates: [ring, ...holes] } });
          } else if (p.type === "polyline" && p.points?.length >= 2) {
            features.push({ type: "Feature", properties: { layer: l.name, kind: l.kind, width_m: p.widthM || 4, source:p.source,source_ids:p.sourceIds,generalized:!!p.generalized,width_estimated:!!p.estimatedWidth }, geometry: { type: "LineString", coordinates: p.points.map(pt => toCoord(pt[0], pt[1])) } });
          } else if (p.type === "line") {
            features.push({ type: "Feature", properties: { layer: l.name, kind: l.kind,source:p.source,source_ids:p.sourceIds,generalized:!!p.generalized }, geometry: { type: "LineString", coordinates: [toCoord(p.x1, p.y1), toCoord(p.x2, p.y2)] } });
          }
        });
      });
      const fn = `${sanitizeFilenameBase()}.geojson`;
      downloadBlob(JSON.stringify({ type: "FeatureCollection", axocad_site:{lat:state.geoLat,lon:state.geoLon,radius_m:state.siteRadiusM,shape:state.siteClipShape,data_sources:terrainSources(state.dataSources).filter(id=>SOURCE_CATALOG[id]).map(id=>({id,...SOURCE_CATALOG[id]}))}, features }, null, 2), fn, "application/geo+json");
      showToast(`Exported ${fn} (${features.length} features)`);
    }

    // Measure the union of the requested footprints once per import, including holes.
    function footprintPixels(layers,radius,size){
      const surface=typeof document==="undefined"?new OffscreenCanvas(size,size):document.createElement("canvas");
      surface.width=surface.height=size;
      const pen=surface.getContext("2d");
      if(!pen)throw new Error("Cannot allocate surface mask");
      pen.translate(size/2,size/2);pen.scale(size/96,size/96);
      pen.lineCap=pen.lineJoin="round";
      const trace=points=>{
        pen.moveTo(...points[0]);
        for(let i=1;i<points.length;i++)pen.lineTo(...points[i]);
      };
      for(const layer of layers)for(const p of layer.primitives){
        if(p.isCoastline)continue;
        const pts=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.points;
        if(!pts?.length)continue;
        pen.beginPath();trace(pts);
        if(p.type==="poly"){
          pen.closePath();
          for(const h of p.holes||[]){if(h.length){trace(h);pen.closePath();}}
          pen.fill("evenodd");
        }else if(p.widthM || ["road","footpath"].includes(layer.kind)){pen.lineWidth=(p.widthM||(layer.kind==="footpath"?1.8:4.8))*48/radius;pen.stroke();}
      }
      return pen.getImageData(0,0,size,size).data;
    }
    function coverageNote(layers,radius,shape){
      const size=384,pixels=footprintPixels(layers,radius,size);
      const direct=layers.map(l=>({...l,primitives:l.primitives.filter(p=>!p.estimatedCover&&!p.estimatedWidth&&!p.generalized)}));
      const mapped=direct.every((l,i)=>l.primitives.length===layers[i].primitives.length)?pixels:footprintPixels(direct,radius,size);
      let total=0,covered=0,mappedCount=0;
      for(let i=0;i<size*size;i++){
        if(shape==="circle" && (i%size+0.5-size/2)**2+(Math.floor(i/size)+0.5-size/2)**2>(size/2)**2)continue;
        total++;if(pixels[i*4+3]>=128)covered++;if(mapped[i*4+3]>=128)mappedCount++;
      }
      const gap=Math.round(100*(total-covered)/total);
      const estimates=[];
      const sources=getSceneSourceIds(layers).map(id=>SOURCE_CATALOG[id].name||id);
      const approximate=layers.reduce((n,l)=>n+l.primitives.filter(p=>p.estimatedCover||p.estimatedWidth||p.generalized).length,0);
      if(layers.some(l=>l.kind==="water" && l.primitives.some(p=>p.estimatedWidth)))estimates.push("channel widths");
      if(layers.some(l=>l.kind==="green" && l.primitives.some(p=>p.estimatedWidth)))estimates.push("canopy or hedge widths");
      return "Selected features cover about "+(100-gap)+"% of the tile ("+Math.round(100*mappedCount/total)+"% detailed mapped, "+Math.round(100*(covered-mappedCount)/total)+"% supplementary / estimated cover)."+
        (gap?" Unclassified ground remains neutral.":"")+
        (estimates.length?" Some "+estimates.join(" and ")+" are estimated.":"")+
        " Quality: "+approximate+" approximate features. Sources: "+(sources.join(", ")||"not recorded")+". Coverage is not an accuracy score.";
    }

    // Terrascope WMS uses a colour map. Only accept known, opaque class colours.
    // Never infer paving, parking or a beach from a generic built-up or bare pixel.
    async function readCover(lat,lon,radius,signal){
      if(typeof createImageBitmap!=="function")return null;
      const dy=radius/111320,dx=dy/Math.cos(lat*Math.PI/180);
      if(Math.abs(lat)+dy>=90||!Number.isFinite(dx)||dx>=180)return null;
      const size=clamp(Math.round(radius/5),32,300);
      const intervals=longitudeIntervals(lon-dx,lon+dx);
      const ctrl=new AbortController(),stop=()=>ctrl.abort(),timer=setTimeout(stop,8500);
      if(signal.aborted)stop();else signal.addEventListener("abort",stop,{once:true});
      try{
        const c=document.createElement("canvas");c.width=c.height=size;
        const pen=c.getContext("2d");pen.imageSmoothingEnabled=false;
        let x=0;
        for(let i=0;i<intervals.length;i++){
          const [west,east]=intervals[i];
          const width=i===intervals.length-1?size-x:clamp(Math.round(size*(east-west)/(2*dx)),1,size-1);
          const params=new URLSearchParams({SERVICE:"WMS",VERSION:"1.1.1",REQUEST:"GetMap",
            LAYERS:"WORLDCOVER_2021_MAP",STYLES:"",SRS:"EPSG:4326",FORMAT:"image/png",
            TRANSPARENT:"TRUE",WIDTH:width,HEIGHT:size,BBOX:[west,lat-dy,east,lat+dy].join(",")});
          const res=await fetch("https://services.terrascope.be/wms/v2?"+params,{signal:ctrl.signal,credentials:"omit",referrerPolicy:"no-referrer"});
          if(!res.ok || !res.headers.get("content-type")?.includes("image/png"))return null;
          const bitmap=await createImageBitmap(await res.blob());
          try{if(bitmap.width!==width||bitmap.height!==size)return null;pen.drawImage(bitmap,x,0);}
          finally{bitmap.close();}
          x+=width;
        }
        return {size,pixels:pen.getImageData(0,0,size,size).data};
      }catch{return null;}
      finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
    }

    // Data adapters. Each request is bounded, abortable and never modifies the current scene.
    const SOURCE_CATALOG={
      ea:{name:"EA LiDAR DTM 2022",license:"Open Government Licence",url:"https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc",credit:"© Environment Agency copyright and/or database right 2022. All rights reserved."},
      usgs:{name:"USGS 3DEP",license:"Public domain",url:"https://www.usgs.gov/3d-elevation-program",credit:"Elevation derived from USGS 3DEP, The National Map"},
      osm:{name:"OpenStreetMap contributors",license:"ODbL 1.0",url:"https://www.openstreetmap.org/copyright",credit:"© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright"},
      tiles:{name:"OpenFreeMap / OpenMapTiles / OpenStreetMap",license:"OSM data: ODbL 1.0",url:"https://openfreemap.org/",credit:"OpenFreeMap · © OpenMapTiles · OSM data"},
      io:{name:"Sentinel-2 10 m Land Cover 2024",license:"CC BY 4.0",url:"https://registry.opendata.aws/io-lulc/",credit:"2024 land cover: Impact Observatory, Microsoft & Esri · CC BY 4.0"},
      esa:{name:"ESA WorldCover 2021 v200",license:"CC BY 4.0",url:"https://doi.org/10.5281/zenodo.7254221",credit:"© ESA WorldCover project 2021 · CC BY 4.0",credit2:"Contains modified Copernicus Sentinel data (2021), processed by ESA WorldCover consortium"}
    };
    const FILTER_FOR_KIND={building:"buildings",road:"roads",footpath:"footpaths",parking:"parking",plaza:"plazas",green:"green",beach:"beaches",water:"water"};
    const ALL_SITE_FILTERS={buildings:true,bldgParts:true,roads:true,footpaths:true,parking:true,plazas:true,green:true,beaches:true,water:true};
    const IO_ENDPOINT="https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage";
    const IO_COLORS=[[1,0,100,200],[2,0,100,0],[4,0,150,160],[5,255,255,76],[7,255,0,0],[8,128,128,128],[9,255,255,255],[10,200,200,200],[11,255,187,34]];
    const ESA_PALETTE=[[0,100,0,1],[255,187,34,1],[255,255,76,1],[240,150,255,1],[0,150,160,1],[0,207,117,1],[250,230,160,1],[0,100,200,2],[250,0,0,3],[180,180,180,4],[240,240,240,3]];
    const IO_PALETTE=IO_COLORS.filter(c=>c[0]!==10).map(([v,r,g,b])=>[r,g,b,v===1?2:[2,4,5,11].includes(v)?1:v===8?4:3]);
    const coverSize=radius=>clamp(Math.ceil(2*radius/10),24,320);
    function classifyRaster(raster,palette){
      const {size,pixels}=raster;
      if(!Number.isInteger(size)||size<1||size>640||pixels?.length!==size*size*4)return null;
      const classes=new Uint8Array(size*size);
      for(let i=0;i<classes.length;i++){
        if(pixels[4*i+3]<250)continue;
        let best=7,code=0;
        for(const [r,g,b,k] of palette){
          const d=Math.abs(pixels[4*i]-r)+Math.abs(pixels[4*i+1]-g)+Math.abs(pixels[4*i+2]-b);
          if(d<best){best=d;code=k;}
        }
        classes[i]=code;
      }
      return classes;
    }
    async function boundedPayload(url,signal,timeout=10000,mode="arrayBuffer",maxBytes=8*1024*1024){
      const ctrl=new AbortController(),stop=()=>ctrl.abort(),timer=setTimeout(stop,timeout);
      if(signal?.aborted)stop();else signal?.addEventListener("abort",stop,{once:true});
      try{
        const res=await fetch(url,{signal:ctrl.signal,credentials:"omit",referrerPolicy:"no-referrer"});
        if(!res.ok)throw Error("HTTP "+res.status);
        const rawSize=Number(res.headers?.get("content-length")||0);
        if(rawSize>maxBytes)throw Error("Response exceeds local size limit");
        if(mode==="blob"){
          if(!res.headers.get("content-type")?.includes("image/png"))throw Error("Expected PNG classification");
          const b=await res.blob();if(b.size>maxBytes)throw Error("Image exceeds local size limit");return b;
        }
        if(mode==="json"){
          const t=await res.text();if(t.length>maxBytes)throw Error("Metadata exceeds local size limit");return JSON.parse(t);
        }
        const b=await res.arrayBuffer();if(b.byteLength>maxBytes)throw Error("Tile exceeds local size limit");return new Uint8Array(b);
      }finally{clearTimeout(timer);signal?.removeEventListener("abort",stop);}
    }
    // All rasters are sampled onto the same WGS84 site grid. Split longitude bounds at ±180.
    function rasterRequests(lat,lon,radius,size){
      const dy=radius/111320,dx=dy/Math.cos(lat*Math.PI/180);
      if(!Number.isFinite(dx)||dx>=180||Math.abs(lat)+dy>=90)return [];
      const intervals=longitudeIntervals(lon-dx,lon+dx);
      if(intervals.length===1)return [{west:intervals[0][0],east:intervals[0][1],south:lat-dy,north:lat+dy,width:size,x:0}];
      const width=clamp(Math.round(size*(intervals[0][1]-intervals[0][0])/(2*dx)),1,size-1);
      return intervals.map(([west,east],i)=>({west,east,south:lat-dy,north:lat+dy,width:i?size-width:width,x:i?width:0}));
    }
    async function readClassificationRaster(lat,lon,radius,signal,service){
      if(typeof createImageBitmap!=="function")return null;
      const size=coverSize(radius),parts=rasterRequests(lat,lon,radius,size);
      if(!parts.length)return null;
      const c=document.createElement("canvas");c.width=c.height=size;
      const ctx=c.getContext("2d");ctx.imageSmoothingEnabled=false;
      const urls=parts.map(p=>{
        const bbox=[p.west,p.south,p.east,p.north].join(",");
        if(service==="io"){
          const q=new URLSearchParams({bbox,adjustAspectRatio:"false",bboxSR:"4326",imageSR:"4326",size:p.width+","+size,format:"png32",f:"image",interpolation:"RSP_NearestNeighbor",mosaicRule:JSON.stringify({mosaicMethod:"esriMosaicAttribute",sortField:"Year",sortValue:"2024",where:"Year = 2024"}),renderingRule:JSON.stringify({rasterFunction:"Colormap",rasterFunctionArguments:{Colormap:IO_COLORS}})});
          return IO_ENDPOINT+"?"+q;
        }
        const q=new URLSearchParams({SERVICE:"WMS",VERSION:"1.1.1",REQUEST:"GetMap",LAYERS:service==="esa-alt"?"esa-worldcover-map-10m-2021-v2_map":"WORLDCOVER_2021_MAP",STYLES:"",SRS:"EPSG:4326",FORMAT:"image/png",TRANSPARENT:"TRUE",WIDTH:p.width,HEIGHT:size,BBOX:bbox});
        return (service==="esa-alt"?"https://mapproxy.terrascope.be/mapproxy/service":"https://services.terrascope.be/wms/v2")+"?"+q;
      });
      try{
        await Promise.all(parts.map(async(p,i)=>{
          const bmp=await createImageBitmap(await boundedPayload(urls[i],signal,9000,"blob",2*1024*1024));
          try{if(bmp.width!==p.width||bmp.height!==size)throw Error("Unexpected classification dimensions");ctx.drawImage(bmp,p.x,0);}
          finally{bmp.close?.();}
        }));
        const pixels=ctx.getImageData(0,0,size,size).data;
        const classes=classifyRaster({size,pixels},service==="io"?IO_PALETTE:ESA_PALETTE);
        if(!classes||!classes.some(Boolean))return null;
        return {size,classes,source:service==="io"?"io":"esa",provider:service};
      }catch{return null;}
    }
    // Combine semantic classes, not satellite RGB colours. Both products use
    // Sentinel-2, so agreement is supporting evidence, not independent accuracy.
    function fuseClassifications(recent,older){
      const valid=r=>r&&Number.isInteger(r.size)&&r.size>=1&&r.size<=640&&r.classes?.length===r.size*r.size;
      recent=valid(recent)?recent:null;older=valid(older)?older:null;
      if(!recent&&!older)return null;
      const size=(recent||older).size;
      if(recent&&older&&recent.size!==older.size)throw Error("Incompatible land-cover grids");
      const classes=new Uint8Array(size*size),origin=new Uint8Array(size*size);
      const summary={agree:0,single:0,conflict:0,waterConflict:0,unknown:0,ambiguous:0};
      for(let i=0;i<classes.length;i++){
        const a=recent?.classes[i]||0,b=older?.classes[i]||0;
        // No guessed grass over built-up land, no guessed sea over dry land.
        // Bare/sparse terrain, snow and generic built-up cannot identify one
        // of our eight classes without mapped evidence.
        if(a&&b&&a!==b){summary.conflict++;if(a===2||b===2)summary.waterConflict++;continue;}
        const k=a||b;
        if(!k){summary.unknown++;continue;}
        if(k!==1&&k!==2){summary.ambiguous++;continue;}
        classes[i]=k;origin[i]=a&&b?3:a?1:2;
        if(origin[i]===3)summary.agree++;else summary.single++;
      }
      return {size,classes,origin,...summary,sources:[recent?.source,older?.source].filter(Boolean),provider:[recent?.provider,older?.provider].filter(Boolean).join(" + ")};
    }
    async function readFusedCover(lat,lon,radius,signal){
      const io=readClassificationRaster(lat,lon,radius,signal,"io");
      // Alternate WorldCover endpoint is documented by ESA. Avoid repeated requests after a cancellation.
      const esa=(async()=>await readClassificationRaster(lat,lon,radius,signal,"esa-alt")||(!signal.aborted?await readClassificationRaster(lat,lon,radius,signal,"esa-wms"):null))();
      const [a,b]=await Promise.all([io,esa]);
      return signal.aborted?null:fuseClassifications(a,b);
    }

    // Small, bounded decoder for the Mapbox Vector Tile protobuf format. No remote JS dependency.
    function readMVT(bytes){
      const view=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
      const textDecoder=new TextDecoder();
      const parse=(start,end,visit)=>{
        let p=start;
        const uint=()=>{let n=0,m=1;for(let k=0;k<10;k++){if(p>=end)throw Error("Truncated vector tile");const b=view[p++];n+=(b&127)*m;if(b<128)return n;m*=128;}throw Error("Invalid protobuf integer");};
        while(p<end){
          const tag=uint(),field=Math.floor(tag/8),wire=tag%8;
          if(!field)throw Error("Invalid protobuf tag");
          if(wire===0)visit(field,wire,uint());
          else if(wire===2){const len=uint(),a=p,b=p+len;if(!Number.isSafeInteger(len)||b>end)throw Error("Invalid protobuf length");p=b;visit(field,wire,[a,b]);}
          else if(wire===1||wire===5){const n=wire===1?8:4;if(p+n>end)throw Error("Truncated protobuf value");visit(field,wire,p);p+=n;}
          else throw Error("Unsupported protobuf wire type");
        }
      };
      const str=r=>textDecoder.decode(view.subarray(...r));
      const packed=r=>{let p=r[0],out=[];while(p<r[1]){let n=0,m=1,k=0,b;do{if(p>=r[1]||k++>9)throw Error("Bad packed field");b=view[p++];n+=(b&127)*m;m*=128;}while(b>=128);out.push(n);}return out;};
      const zig=n=>n%2?-(n+1)/2:n/2;
      const val=r=>{let v=null;parse(...r,(f,w,x)=>{if(f===1&&w===2)v=str(x);else if(f===2&&w===5)v=new DataView(view.buffer,view.byteOffset+x,4).getFloat32(0,true);else if(f===3&&w===1)v=new DataView(view.buffer,view.byteOffset+x,8).getFloat64(0,true);else if(w===0)v=f===6?zig(x):f===7?Boolean(x):x;});return v;};
      const geometry=(commands,type)=>{
        let p=0,x=0,y=0,cur=[],parts=[];
        while(p<commands.length){
          const cmd=commands[p++],id=cmd%8,count=Math.floor(cmd/8);
          if(count<1||count>1000000)throw Error("Invalid vector geometry command");
          if(id===1||id===2){
            if(p+2*count>commands.length)throw Error("Truncated vector geometry");
            for(let k=0;k<count;k++){
              x+=zig(commands[p++]);y+=zig(commands[p++]);
              if(id===1&&cur.length){parts.push(cur);cur=[];}
              cur.push([x,y]);
            }
          }else if(id===7&&type===3){if(cur.length)cur.push(cur[0]);}
          else throw Error("Unsupported vector geometry command");
        }
        if(cur.length)parts.push(cur);return parts;
      };
      const layers=[];
      parse(0,view.length,(f,w,r)=>{
        if(f!==3||w!==2)return;
        let name="",extent=4096,features=[],keys=[],vals=[];
        parse(...r,(f,w,x)=>{if(f===1&&w===2)name=str(x);else if(f===2&&w===2)features.push(x);else if(f===3&&w===2)keys.push(str(x));else if(f===4&&w===2)vals.push(val(x));else if(f===5&&w===0)extent=x;});
        if(!["building","water","waterway","landcover","landuse","transportation"].includes(name)||extent<1||extent>65536)return;
        const decoded=[];
        for(const f of features){
          let id=null,type=0,tags=[],g=[];
          parse(...f,(n,w,v)=>{if(n===1&&w===0)id=v;else if(n===2&&w===2)tags=tags.concat(packed(v));else if(n===3&&w===0)type=v;else if(n===4&&w===2)g=g.concat(packed(v));});
          if(type!==2&&type!==3)continue;
          const properties=Object.create(null);
          for(let i=0;i+1<tags.length;i+=2)if(keys[tags[i]]!==undefined)properties[keys[tags[i]]]=vals[tags[i+1]];
          decoded.push({id,type,properties,parts:geometry(g,type)});
        }
        layers.push({name,extent,features:decoded});
      });
      return layers;
    }
    function vectorTilePlan(lat,lon,radius){
      if(Math.abs(lat)>84.9)return [];
      const dy=(radius+40)/111320,dx=dy/Math.cos(lat*Math.PI/180);
      for(let z=14;z>=13;z--){
        const n=2**z, tx=l=>(l+180)/360*n,ty=l=>(1-Math.asinh(Math.tan(clamp(l,-85.051,85.051)*Math.PI/180))/Math.PI)/2*n;
        const x0=Math.floor(tx(lon-dx)),x1=Math.floor(tx(lon+dx)),y0=clamp(Math.floor(ty(lat+dy)),0,n-1),y1=clamp(Math.floor(ty(lat-dy)),0,n-1);
        if((x1-x0+1)*(y1-y0+1)>16)continue;
        const plans=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)plans.push({z,x:((x%n)+n)%n,y});
        return plans;
      }
      return [];
    }
    const vectorCache=new Map();
    let vectorTileJSON=null;
    async function readVectorTiles(lat,lon,radius,signal){
      const plan=vectorTilePlan(lat,lon,radius);if(!plan.length)return null;
      try{
        if(!vectorTileJSON||Date.now()-vectorTileJSON.time>600000){
          const json=await boundedPayload("https://tiles.openfreemap.org/planet",signal,6500,"json",2*1024*1024);
          const template=json.tiles?.[0];
          if(typeof template!=="string"||!/^https:\/\/tiles\.openfreemap\.org\/planet\//.test(template)||!["{z}","{x}","{y}"].every(v=>template.includes(v)))throw Error("Unknown vector tile endpoint");
          vectorTileJSON={template,time:Date.now()};
        }
        const output=[];
        // Fetch only tiles touching the chosen site, in small batches.
        for(let i=0;i<plan.length;i+=4){
          const pages=await Promise.all(plan.slice(i,i+4).map(async tile=>{
            const url=vectorTileJSON.template.replace("{z}",tile.z).replace("{x}",tile.x).replace("{y}",tile.y);
            let data=vectorCache.get(url);
            if(!data){
              const bytes=await boundedPayload(url,signal,11000);
              if(bytes.length===0)throw Error("Empty vector tile");
              data=readMVT(bytes);
              if(vectorCache.size>=12)vectorCache.delete(vectorCache.keys().next().value);
              vectorCache.set(url,data);
            }
            return {...tile,layers:data};
          }));
          output.push(...pages);if(signal.aborted)return null;
        }
        return output;
      }catch{return null;}
    }
    function vectorFeatureTags(layer,feature){
      const p=feature.properties||{},c=String(p.class||"").toLowerCase(),sub=String(p.subclass||"").toLowerCase();
      if(p.brunnel==="tunnel"||p.indoor===1)return null;
      if(layer==="building"&&feature.type===3){
        // The footprint is generalized by the vector service. Height may also be a renderer estimate.
        return {building:"yes",...(Number(p.render_height)>0?{height:String(p.render_height)}:{}),...(Number(p.render_min_height)>0?{min_height:String(p.render_min_height)}:{})};
      }
      if(layer==="water"&&feature.type===3)return {natural:"water",water:c||"water",area:"yes"};
      if(layer==="waterway"&&feature.type===2&&!p.intermittent&&channelTest.test(c))return {waterway:c};
      if((layer==="landcover"||layer==="landuse")&&feature.type===3){
        const v=sub||c;
        if(/^(sand|beach|shingle)$/.test(v))return {natural:"beach",area:"yes"};
        if(/^(parking|car_park)$/.test(c))return {amenity:"parking",area:"yes"};
        if(/^(square|plaza|hardstanding|paved|courtyard)$/.test(c))return {landuse:"plaza",area:"yes"};
        if(/^(wood|forest|woodland|grass|grassland|meadow|farmland|farm|orchard|vineyard|scrub|heath|wetland|marsh|allotments|plant_nursery|recreation_ground|village_green|garden|park|cemetery|crop|cropland|shrub|tree|trees|moss|herbaceous)$/.test(v)||/^(wood|grass|farmland|wetland)$/.test(c))return {landcover:/^(wood|grass|farmland|wetland)$/.test(c)?c:v,area:"yes"};
      }
      if(layer==="transportation"){
        const kind=pathTest.test(sub)?sub:pathTest.test(c)?c:c==="minor"?"residential":c==="service"?"service":c==="tertiary"?"tertiary":c==="secondary"?"secondary":c==="primary"?"primary":c==="trunk"?"trunk":c==="motorway"?"motorway":c==="raceway"?"raceway":null;
        if(!kind)return null;
        return {highway:kind,...(feature.type===3?{area:"yes"}:{}),...(p.brunnel==="bridge"?{bridge:"yes"}:{})};
      }
      return null;
    }
    // Convert a vector tile into the same geometry pipeline as OSM. Coordinates
    // are clipped to nominal tile ownership before conversion (prevents buffered duplicates).
    function tilesToElements(tiles){
      const out=[];
      for(const tile of tiles||[]){
        const n=2**tile.z;
        for(const layer of tile.layers){
          const extent=layer.extent,clip=[[0,0],[extent,0],[extent,extent],[0,extent]];
          const ll=([x,y])=>({lon:wrapLon((tile.x+x/extent)/n*360-180),lat:Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+y/extent)/n)))*180/Math.PI});
          const ringGeometry=ring=>[...ring,ring[0]].map(ll);
          for(const f of layer.features){
            const tags=vectorFeatureTags(layer.name,f);if(!tags)continue;
            if(f.type===2){
              for(const part of f.parts){
                let chain=[];
                const flush=()=>{if(chain.length>=2)out.push({type:"way",tags,geometry:chain.map(ll)});chain=[];};
                for(let i=1;i<part.length;i++){
                  const a=part[i-1].map(v=>v-extent/2),b=part[i].map(v=>v-extent/2);
                  const s=clipSegment(...a,...b,extent/2,"square");
                  if(!s){flush();continue;}
                  const p=[s[0]+extent/2,s[1]+extent/2],q=[s[2]+extent/2,s[3]+extent/2];
                  if(!chain.length||Math.hypot(p[0]-chain.at(-1)[0],p[1]-chain.at(-1)[1])>0.01){flush();chain=[p,q];}else chain.push(q);
                }
                flush();
              }
            }else if(f.type===3){
              const groups=[];
              for(const raw of f.parts){
                const ring=raw.slice(0,-1);
                if(ring.length<3||Math.abs(signedPolyArea(ring))<1)continue;
                if(signedPolyArea(ring)>0||!groups.length)groups.push({outer:ring,holes:[]});
                else groups.at(-1).holes.push(ring);
              }
              for(const group of groups){
                const outer=clipPolygonToConvex(ensureCCW(group.outer),clip);
                if(outer.length<3)continue;
                const holes=group.holes.map(h=>clipPolygonToConvex(ensureCCW(h),clip)).filter(h=>h.length>=3);
                const emit=(outer,holes)=>{
                  if(!holes.length)out.push({type:"way",tags,geometry:ringGeometry(outer)});
                  else out.push({type:"relation",tags:{...tags,type:"multipolygon"},members:[{type:"way",role:"outer",geometry:ringGeometry(outer)},...holes.map(h=>({type:"way",role:"inner",geometry:ringGeometry(h)}))]});
                };
                // Convex clipping can return one self-touching ring when
                // buffered tile water enters/leaves the nominal tile several
                // times. Clipped islands can also become open indentations.
                // Recover the actual source footprint as separate faces before
                // converting to WGS84, rather than closing a false chord.
                const touchesEdge=h=>h.some(([x,y])=>Math.min(x,y,extent-x,extent-y)<1e-5);
                if(layer.name==="water"&&(!isSimpleRing(outer)||holes.some(h=>!isSimpleRing(h)||touchesEdge(h)))){
                  if(!isSimpleRing(group.outer))continue;
                  const validHoles=group.holes.filter(h=>isSimpleRing(h)&&pointInPoly(...h[0],group.outer));
                  for(const face of clipFaces(group.outer,validHoles,clip,true))emit(face.points,face.holes);
                }else emit(outer,holes);
              }
            }
          }
        }
      }
      // Synthetic feature IDs are local only; undefined member references must not suppress unrelated building ways.
      let next=1;for(const e of out){e.id=next++;for(const m of e.members||[])m.ref=next++;}
      return out;
    }
    function makeVectorResult(tiles,lat,lon,radius,shape){
      if(!tiles?.length)return null;
      const result=parseOSMElements(tilesToElements(tiles),lat,lon,radius,shape,ALL_SITE_FILTERS);
      for(const l of result.layers)for(const p of l.primitives){
        p.source="OpenFreeMap / OpenMapTiles (OSM)";p.sourceIds=["osm","tiles"];p.generalized=true;
        if(["road","footpath"].includes(l.kind)&&p.type!=="poly")p.estimatedWidth=true;
        if(l.kind==="building")p.estimatedHeight=true;
      }
      return result;
    }
    function maskToAreas(mask,size,shape){
      const G=size+2,cell=96/size,field=new Float32Array(G*G).fill(1);
      let n=0;
      for(let r=0;r<size;r++)for(let c=0;c<size;c++){
        if(!mask[r*size+c])continue;
        if(shape==="circle"&&Math.hypot(c+.5-size/2,r+.5-size/2)>size/2)continue;
        field[(r+1)*G+c+1]=-1;n++;
      }
      if(!n)return [];
      const plate=buildClipPolygon(48,shape);
      return buildPolygonsWithHoles(extractSDFContours(field,G,-48-cell/2,96+cell)).flatMap(a=>clipFaces(a.outer,a.holes,plate)).filter(p=>p.points.length>=3&&isSimpleRing(p.points)&&p.holes.every(h=>isSimpleRing(h)&&h.every(q=>pointInPoly(...q,p.points)))&&Math.abs(signedPolyArea(p.points))>cell*cell*1.5);
    }
    function meaningfulSupplement(p,radius,minArea=5,minWidth=0.65){
      const m=radius/48;
      const a=(Math.abs(signedPolyArea(p.points))-(p.holes||[]).reduce((sum,h)=>sum+Math.abs(signedPolyArea(h)),0))*m*m;
      const perimeter=p.points.reduce((s,q,i)=>s+Math.hypot(q[0]-p.points[(i+1)%p.points.length][0],q[1]-p.points[(i+1)%p.points.length][1]),0)*m;
      return a>=minArea&&perimeter>0&&2*a/perimeter>=minWidth;
    }
    function updateFusedCounts(result){
      for(const l of result.layers){
        const key=FILTER_FOR_KIND[l.kind];if(!key)continue;
        result.counts[key]=l.primitives.length;l.visible=l.primitives.length>0;
        const supplement=l.primitives.filter(p=>p.estimatedCover||p.generalized).length;
        l.desc=l.primitives.length+" "+({building:"Buildings",road:"Road Network",footpath:"Paths / Cycleways",parking:"Car Parks",plaza:"Paved Areas",green:"Green Spaces",beach:"Beach / Sand Areas",water:"Water Features"}[l.kind])+(supplement?" · "+supplement+" supplementary":"");
      }
    }
    // Recover whole missing footprints from mapped vector backup, not from
    // satellite built-up pixels. Reject ambiguous overlaps and tiny fragments.
    function supplementMissingBuildings(primary,vector,radius){
      const layer=primary.layers.find(l=>l.kind==="building"),back=vector.layers.find(l=>l.kind==="building");
      if(!layer?.primitives.length||!back?.primitives.length)return 0;
      const size=768,scale=size/96;
      const occupied=footprintPixels(primary.layers.filter(l=>["building","water","road","footpath"].includes(l.kind)),radius,size);
      const surface=document.createElement("canvas"),ctx=surface.getContext("2d",{willReadFrequently:true});
      if(!ctx)return 0;
      const added=[];
      for(const p of back.primitives){
        if(p.type!=="poly"||!p.points?.length||!meaningfulSupplement(p,radius,12,1.5))continue;
        let minX=size,minY=size,maxX=0,maxY=0;
        for(const [x,y] of p.points){const u=(x+48)*scale,v=(y+48)*scale;minX=Math.min(minX,u);minY=Math.min(minY,v);maxX=Math.max(maxX,u);maxY=Math.max(maxY,v);}
        const x0=clamp(Math.floor(minX),0,size),y0=clamp(Math.floor(minY),0,size),x1=clamp(Math.ceil(maxX),0,size),y1=clamp(Math.ceil(maxY),0,size);
        const w=x1-x0,h=y1-y0;if(w<=0||h<=0)continue;
        // Bound runtime and reject poor-resolution fragments at large site scales.
        surface.width=w;surface.height=h;ctx.setTransform(scale,0,0,scale,size/2-x0,size/2-y0);
        ctx.beginPath();
        for(const ring of [p.points,...(p.holes||[])]){ctx.moveTo(...ring[0]);for(let j=1;j<ring.length;j++)ctx.lineTo(...ring[j]);ctx.closePath();}
        ctx.fill("evenodd");
        const pixels=ctx.getImageData(0,0,w,h).data,indices=[];let blocked=false;
        for(let y=0;y<h&&!blocked;y++)for(let x=0;x<w;x++){
          if(pixels[(y*w+x)*4+3]<128)continue;
          const u=x+x0,v=y+y0,idx=v*size+u;
          indices.push(idx);
          // One-pixel separation from existing mapped obstacles and other
          // accepted buildings avoids near-duplicate/generalized footprints.
          for(let dy=-1;dy<=1&&!blocked;dy++)for(let dx=-1;dx<=1;dx++){
            const a=u+dx,b=v+dy;
            if(a>=0&&a<size&&b>=0&&b<size&&occupied[(b*size+a)*4+3]>=64){blocked=true;break;}
          }
          if(blocked)break;
        }
        if(blocked||indices.length<4)continue;
        added.push({...p,generalized:true,estimatedHeight:true});
        for(const idx of indices)occupied[idx*4+3]=255;
      }
      if(added.length)layer.primitives=layer.primitives.concat(added);
      return added.length;
    }
    // A secondary source describes a water body, not permission to repaint
    // its mapped shoreline. Compare whole source faces before subtraction.
    const waterFaceArea=p=>Math.abs(signedPolyArea(p.points))-(p.holes||[]).reduce((a,h)=>a+Math.abs(signedPolyArea(h)),0);
    const faceBounds=p=>p.points.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity]);
    const boundsMeet=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
    const faceRings=p=>[p.points,...(p.holes||[])];
    function waterBlockerFaces(layers,radius){
      const faces=[];
      for(const l of layers)for(const p of l.primitives){
        if(l.kind==="water"){
          for(const h of p.holes||[])faces.push({points:h});
          continue;
        }
        if((l.kind==="road"||l.kind==="footpath")&&p.bridge===true)continue;
        if(p.type==="poly"){faces.push(p);continue;}
        const pts=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.points;
        if(!pts?.length||!["road","footpath"].includes(l.kind))continue;
        const w=(p.widthM||(l.kind==="footpath"?1.8:4.8))*24/radius;
        for(let i=1;i<pts.length;i++){
          const a=pts[i-1],b=pts[i],d=Math.atan2(b[1]-a[1],b[0]-a[0]),points=[];
          for(let j=0;j<=8;j++){const t=d-Math.PI/2+j*Math.PI/8;points.push([b[0]+Math.cos(t)*w,b[1]+Math.sin(t)*w]);}
          for(let j=0;j<=8;j++){const t=d+Math.PI/2+j*Math.PI/8;points.push([a[0]+Math.cos(t)*w,a[1]+Math.sin(t)*w]);}
          faces.push({points});
        }
      }
      return faces.filter(p=>p.points?.length>=3).map(p=>({rings:faceRings(p),bounds:faceBounds(p)}));
    }
    function supplementVectorWater(source,layers,radius){
      const mapped=layers.find(l=>l.kind==="water").primitives.filter(p=>p.type==="poly");
      const indexed=mapped.map(p=>({rings:faceRings(p),bounds:faceBounds(p)}));
      const blockers=waterBlockerFaces(layers,radius),added=[];
      for(const p of source.primitives){
        if(p.type!=="poly")continue;
        const bounds=faceBounds(p),rings=faceRings(p);
        try{
          const nearby=indexed.filter(q=>boundsMeet(bounds,q.bounds)).map(q=>q.rings);
          if(nearby.length){
            const overlap=polygonParts(polygonEngine.intersection(rings,nearby)).reduce((a,q)=>a+waterFaceArea(q),0);
            // Generalised copies of the same bank are not new water.
            if(overlap>=waterFaceArea(p)*0.5)continue;
          }
          const obstacles=blockers.filter(q=>boundsMeet(bounds,q.bounds)).map(q=>q.rings);
          const cuts=nearby.concat(obstacles);
          const pieces=cuts.length?polygonParts(polygonEngine.difference(rings,cuts)):[p];
          for(const q of pieces)if(meaningfulSupplement(q,radius))added.push({...p,...q,source:"OpenFreeMap / OpenMapTiles (OSM)",sourceIds:["osm","tiles"],generalized:true,estimatedCover:true,waterType:"mapped tile water"});
        }catch(err){console.warn("Skipped ambiguous supplementary water face",err);}
      }
      return added;
    }
    // Use native classification cells to identify independent observations.
    // Eight-connected wet components within one native cell of mapped water
    // cannot resolve which side of its bank is wet. Withhold the whole
    // conflicting component rather than tracing a stepped strip along it.
    function independentWaterCells(classes,n,layers,radius){
      const mapped=footprintPixels(layers.filter(l=>l.kind==="water"),radius,n);
      const seen=new Uint8Array(n*n),accepted=new Uint8Array(n*n),queue=new Int32Array(n*n);
      for(let i=0;i<classes.length;i++){
        if(classes[i]!==2||seen[i])continue;
        let head=0,tail=1,conflict=false;queue[0]=i;seen[i]=1;
        while(head<tail){
          const index=queue[head++],r=Math.floor(index/n),c=index%n;
          for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
            const y=r+dy,x=c+dx;if(y<0||x<0||y>=n||x>=n)continue;
            const j=y*n+x;
            if(mapped[j*4+3]>0)conflict=true;
            if(classes[j]===2&&!seen[j]){seen[j]=1;queue[tail++]=j;}
          }
        }
        if(!conflict&&tail>=2)for(let j=0;j<tail;j++)accepted[queue[j]]=1;
      }
      return accepted;
    }
    function fuseVectorSurfaces(primary,vector,radius,shape,filters){
      if(!vector)return 0;
      const hadBuildings=primary.layers.some(l=>l.kind==="building"&&l.primitives.length);
      const size=640;
      let added=0;
      // Recover missing categories directly, then cross-check partially
      // populated categories with conservative overlap tests.
      for(const kind of ["building","road","footpath"]){
        const l=primary.layers.find(l=>l.kind===kind);
        if(filters[FILTER_FOR_KIND[kind]]&&!l.primitives.length){
          l.primitives=vector.layers.find(v=>v.kind===kind).primitives.slice();added+=l.primitives.length;
        }
      }
      if(hadBuildings&&filters.buildings)added+=supplementMissingBuildings(primary,vector,radius);
      added+=supplementMissingTransport(primary,vector,radius,filters);
      let occupied=footprintPixels(primary.layers,radius,size);
      for(const kind of ["parking","plaza","water","beach","green"]){
        if(!filters[FILTER_FOR_KIND[kind]])continue;
        const l=primary.layers.find(l=>l.kind===kind),source=vector.layers.find(v=>v.kind===kind);
        if(!source.primitives.length)continue;
        if(kind==="water"){
          const additions=supplementVectorWater(source,primary.layers,radius);
          if(additions.length){l.primitives=l.primitives.concat(additions);added+=additions.length;occupied=footprintPixels(primary.layers,radius,size);}
          continue;
        }
        const pixels=footprintPixels([source],radius,size);
        let mask=new Uint8Array(size*size);
        for(let i=0;i<mask.length;i++){
          const a=4*i+3;
          if(pixels[a]>=128&&occupied[a]<128)mask[i]=1;
        }
        const additions=maskToAreas(mask,size,shape).filter(p=>meaningfulSupplement(p,radius)).map(p=>({type:"poly",closed:true,...p,source:"OpenFreeMap / OpenMapTiles (OSM)",sourceIds:["osm","tiles"],generalized:true,estimatedCover:true,...(kind==="water"?{waterType:"mapped tile water"}:kind==="green"?{fill:"#9ab88e"}:{})}));
        if(additions.length){l.primitives=l.primitives.concat(additions);added+=additions.length;occupied=footprintPixels(primary.layers,radius,size);}
      }
      updateFusedCounts(primary);return added;
    }
    // Recover only long, clearly distinct vector routes, never a parallel
    // duplicate or a line through a mapped building or water polygon.
    function supplementMissingTransport(primary,vector,radius,filters){
      const size=640,scale=size/96,mps=radius/48,clearance=2.5/mps;
      const relevant=primary.layers.filter(l=>["building","water","road","footpath"].includes(l.kind));
      let occupancy=footprintPixels(relevant,radius,size);
      const obstacle=footprintPixels(primary.layers.filter(l=>["building","water"].includes(l.kind)),radius,size);
      const blocked=(x,y)=>{const c=Math.floor((x+48)*scale),r=Math.floor((y+48)*scale);return c>=0&&c<size&&r>=0&&r<size&&obstacle[4*(r*size+c)+3]>=128;};
      const near=(x,y)=>{
        const px=Math.round((x+48)*scale),py=Math.round((y+48)*scale),range=Math.max(1,Math.ceil(clearance*scale));
        for(let dy=-range;dy<=range;dy++)for(let dx=-range;dx<=range;dx++){
          if(dx*dx+dy*dy>range*range)continue;
          const c=px+dx,r=py+dy;
          if(c>=0&&c<size&&r>=0&&r<size&&occupancy[4*(r*size+c)+3]>=128)return true;
        }return false;
      };
      let added=0;
      for(const kind of ["road","footpath"]){
        if(!filters[FILTER_FOR_KIND[kind]])continue;
        const layer=primary.layers.find(l=>l.kind===kind),back=vector.layers.find(l=>l.kind===kind);
        if(!layer.primitives.length)continue;
        const additions=[];
        for(const p of back.primitives){
          if(p.type!=="polyline"||p.points.length<2)continue;
          let len=0,clear=0,obstructed=false;
          for(let i=1;i<p.points.length;i++){
            const a=p.points[i-1],b=p.points[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!d)continue;
            const n=Math.max(1,Math.ceil(d*mps/2));len+=d;
            for(let k=0;k<n;k++){const t=(k+0.5)/n;const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;if(blocked(x,y))obstructed=true;if(!near(x,y))clear+=d/n;}
          }
          if(!obstructed&&len*mps>=12&&clear/len>=0.90)additions.push({...p,estimatedWidth:true,generalized:true});
        }
        if(additions.length){layer.primitives=layer.primitives.concat(additions);added+=additions.length;occupancy=footprintPixels(relevant,radius,size);}
      }
      return added;
    }

    function retainSelectedLayers(result,filters){
      for(const l of result.layers)if(!filters[FILTER_FOR_KIND[l.kind]]){l.primitives=[];l.visible=false;}
      updateFusedCounts(result);return result;
    }
    function getSceneSourceIds(layers){
      const ids=new Set();
      for(const l of layers)for(const p of l.primitives)for(const id of Array.isArray(p.sourceIds)?p.sourceIds:[])if(Object.hasOwn(SOURCE_CATALOG,id))ids.add(id);
      return [...ids];
    }
    function terrainSources(ids){
      const result=new Set(Array.isArray(ids)?ids:[]);
      if(state.terrain?.mode==="real")for(const id of ["ea","usgs"])if(state.terrain.sourceLabel===SOURCE_CATALOG[id].name)result.add(id);
      return [...result];
    }
    function sourceCredits(ids){
      ids=terrainSources(ids);
      return [...new Set(Array.isArray(ids)?ids:[])].filter(id=>Object.hasOwn(SOURCE_CATALOG,id)).flatMap(id=>[SOURCE_CATALOG[id].credit,...(SOURCE_CATALOG[id].credit2?[SOURCE_CATALOG[id].credit2]:[])]);
    }

    // Refine only the cut-outs, never the source classification. A single
    // land-cover cell can contain a wall, a driveway and a strip of garden.
    function addEstimatedCover(result,raster,radius,shape,filters){
      if(!raster)return "Satellite land cover unavailable. Using mapped features only.";
      const {size:n}=raster,{layers}=result;
      const classes=raster.classes||classifyRaster(raster,ESA_PALETTE);
      if(!classes||!Number.isInteger(n)||classes.length!==n*n)throw Error("Invalid land-cover grid");
      const factor=clamp(Math.floor(672/n),2,8),size=n*factor;
      const occupied=footprintPixels(layers,radius,size);
      const islands=layers.find(l=>l.kind==="water").primitives.flatMap(p=>(p.holes||[]).map(points=>({type:"poly",points})));
      const land=islands.length?footprintPixels([{primitives:islands}],radius,size):null;
      const independent=filters.water&&classes.includes(2)?independentWaterCells(classes,n,layers,radius):null;
      const waterBlocked=independent?footprintPixels(layers.filter(l=>l.kind!=="water").map(l=>({...l,primitives:l.primitives.filter(p=>!((l.kind==="road"||l.kind==="footpath")&&p.bridge===true))})),radius,size):null;
      let added=0;const providers=new Set();
      // Union each semantic class before tracing contours. Splitting by
      // source created seams, tiny slivers and holes wherever provenance changed.
      // Credits describe the contributing datasets for the class as a whole.
      for(const [key,k] of [["green",1],["water",2]]){
        if(!filters[key]||!classes.includes(k))continue;
        const layer=layers.find(l=>l.kind===key);let mask=new Uint8Array(size*size);
        const sources=new Set();let agreed=0,single=0;
        for(let r=0;r<size;r++)for(let c=0;c<size;c++){
          const index=r*size+c,alpha=4*index+3,src=Math.floor(r/factor)*n+Math.floor(c/factor);
          // Retain an antialias margin at mapped boundaries, including island holes.
          if(classes[src]!==k || (k===2?(!independent[src]||waterBlocked[alpha]>0||(land&&land[alpha]>0)):occupied[alpha]>0))continue;
          mask[index]=1;
        }
        for(let r=0;r<size;r++)for(let c=0;c<size;c++){
          if(!mask[r*size+c])continue;
          const src=Math.floor(r/factor)*n+Math.floor(c/factor);
          const origin=raster.origin?.[src];
          if(origin===1||origin===3)sources.add("io");
          if(origin===2||origin===3)sources.add("esa");
          if(!origin)sources.add(raster.source||"esa");
          if(origin===3)agreed++;else single++;
        }
        const sourceIds=[...sources].filter(id=>Object.hasOwn(SOURCE_CATALOG,id));
        const source=sourceIds.map(id=>SOURCE_CATALOG[id].name).join(" + ")||"Satellite land cover";
        const coverageEvidence=agreed&&single?"mixed":agreed?"agreement":"single-source";
        // A tiny remainder after obstructed cells are cut out is not a
        // resolved water body at the classifier's native resolution.
        const resolution=Math.max(10,2*radius/n);
        const estimates=maskToAreas(mask,size,shape).filter(p=>meaningfulSupplement(p,radius,k===2?resolution*resolution/2:8,k===2?resolution/4:0.8)).map(p=>({type:"poly",closed:true,...p,estimatedCover:true,source,sourceIds,coverageEvidence,coverageResolutionM:Math.max(10,2*radius/n),...(k===2?{waterType:"satellite-classified water"}:{fill:"#acc69e"})}));
        if(!estimates.length)continue;
        providers.add(source);layer.primitives=estimates.concat(layer.primitives);added+=estimates.length;
      }
      updateFusedCounts(result);
      let withheld=0;if(independent)for(let i=0;i<classes.length;i++)if(classes[i]===2&&!independent[i])withheld++;
      const withheldNote=withheld?" "+withheld+" water classification cells withheld because they touch mapped water or lack a connected observation.":"";
      const conflict=raster.conflict?" "+raster.conflict+" source cells with contradictory class evidence were kept neutral unless mapped.":"";
      return (added?added+" estimated areas from "+[...providers].join(" and ")+". Estimated water is excluded from flood sources.":"No additional confident satellite land cover found.")+conflict+withheldNote;
    }

    // Count overlapping gardens, trees and grass once. Cache by immutable
    // geometry array so that changing the camera does not rebuild the mask.
    const greenCoverageCache=new WeakMap();
    function greenUnionArea(layer){
      const list=layer.primitives;
      if(!list.length)return 0;
      const previous=greenCoverageCache.get(list);
      if(previous && previous.count===list.length)return previous.area;
      const size=768, pixels=footprintPixels([layer],state.siteRadiusM,size);
      let sum=0;
      for(let i=3;i<pixels.length;i+=4)sum+=pixels[i];
      const area=sum/255*(96/size)**2;
      greenCoverageCache.set(list,{count:list.length,area});
      return area;
    }

    function fitFrame(w,h){
      const dock=["left","right"].includes(state.calloutSide)?calloutGutter(w):0;
      const layers=state.layers.filter(l=>l.visible), drape=isTerrainDraped();
      const base=explodedTerrainBase(),top=drape?0:base+Math.max(0,layers.length-1)*state.explosion*0.8;
      const relief=drape?(state.terrain.maxM-state.terrain.minM)*state.terrain.reliefScale/getMetersPerSlab():0;
      let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
      const project=cameraProjector();
      const include=(x,y,z)=>{
        const p=project(x,y,z);
        x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
      };
      for(const x of [-50,50])for(const y of [-50,50])for(const z of [0,top+relief])include(x,y,z);
      if(state.extrude) layers.forEach((layer,i)=>{
        if(layer.extrude)for(const p of layer.primitives)if(p.h)for(const [x,y] of p.points||[])
          include(x,y,(drape?terrainBuildingDatum(p).max:base+i*state.explosion*0.8)+p.h*state.heightScale);
      });
      const unit=Math.min(w,h)/205;
      state.zoom=clamp(Math.min(Math.max(60,w-dock-74)/(x1-x0),Math.max(60,h-160)/(y1-y0))/unit,0.05,24);
      state.panX=-(x1+x0)*unit*state.zoom/2;
      state.panY=(project3D(0,0,top/2+relief*0.35).y-(y1+y0)/2)*unit*state.zoom;
    }
    function fitDrawing(){
      const {width,height}=viewport.getBoundingClientRect();
      fitFrame(width,height);
      syncControlsFromState();renderScene();
    }

    function updateSiteKPIs() {
      const mps = getMetersPerSlab();
      const spanM = 96 * mps;
      const siteAreaM2 = spanM * spanM * (state.siteClipShape==="circle"?Math.PI/4:1);
      const siteAreaHa = siteAreaM2 / 10000;
      const hScale = state.heightScale || 1;
      let bldgCount = 0, footprintM2 = 0, gfaM2 = 0, maxH = 0, greenM2 = 0, roadLenM = 0;

      state.layers.forEach(l => {
        if (!l.visible) return;
        if(l.kind==="green"){ greenM2+=greenUnionArea(l)*mps*mps; return; }
        l.primitives.forEach(p => {
          if (l.extrude && p.type === "poly" && p.h && p.points?.length >= 3) {
            bldgCount++;
            let areaM2 = Math.abs(signedPolyArea(p.points)) * mps * mps;
            if (p.holes) p.holes.forEach(h => { areaM2 -= Math.abs(signedPolyArea(h)) * mps * mps; });
            areaM2 = Math.max(0, areaM2);
            const hM = p.h * hScale * mps;
            const floors = Math.max(1, Math.round(hM / 3.2));
            footprintM2 += areaM2; gfaM2 += areaM2 * floors;
            if (hM > maxH) maxH = hM;
          } else if ((l.kind === "road" || l.kind === "footpath") && p.type === "line") {
            roadLenM += Math.hypot(p.x2 - p.x1, p.y2 - p.y1) * mps;
          } else if ((l.kind === "road" || l.kind === "footpath") && p.type === "polyline" && p.points?.length >= 2) {
            for (let i = 0; i < p.points.length - 1; i++) roadLenM += Math.hypot(p.points[i + 1][0] - p.points[i][0], p.points[i + 1][1] - p.points[i][1]) * mps;
          }
        });
      });

      document.getElementById("kpi-area-tag").textContent = `${siteAreaHa.toFixed(1)} ha`;
      document.getElementById("kpi-gcr").textContent = `${((footprintM2 / siteAreaM2) * 100).toFixed(1)}%`;
      document.getElementById("kpi-far").textContent = `${(gfaM2 / siteAreaM2).toFixed(2)}`;
      document.getElementById("kpi-green").textContent = `${Math.min(100, (greenM2 / siteAreaM2) * 100).toFixed(0)}%`;
      document.getElementById("kpi-bldgs").textContent = `${bldgCount}`;
      document.getElementById("kpi-maxh").textContent = `${maxH.toFixed(1)}m`;
      document.getElementById("kpi-roads").textContent = `${(roadLenM / 1000).toFixed(2)}km`;
    }

    function updateExportStats() {
      const mps = getMetersPerSlab(), spanM = Math.round(96 * mps);
      const bCount = state.layers.reduce((acc, l) => acc + (l.visible && l.extrude ? l.primitives.length : 0), 0);
      const N = state.terrain.enabled ? state.terrain.gridSize : 1;
      const estTris = (state.terrain.enabled ? (N - 1) * (N - 1) * 2 + (N - 1) * 8 + 2 : 12) + bCount * 14;
      document.getElementById("st-exp-size").textContent = `${spanM}×${spanM}m`;
      document.getElementById("st-exp-bldg").textContent = `${bCount}`;
      document.getElementById("st-exp-tris").textContent = estTris >= 1000 ? `${(estTris / 1000).toFixed(1)}k` : `${estTris}`;
      document.getElementById("exp-site-scale-tag").textContent = getExportScaleConfig().label;
      updateSiteKPIs();
    }

