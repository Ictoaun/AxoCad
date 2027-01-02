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
        "1:1mm": {factor:1000,unitName:"millimeter",meterVal:.001,label:"1:1 mm"},
        "1:1m": { factor: 1, unitName: "meter", meterVal: 1, label: "1:1 m" },
        "1:500mm": { factor: 2, unitName: "millimeter", meterVal: 0.001, label: "1:500 mm" },
        "1:1000mm": { factor: 1, unitName: "millimeter", meterVal: 0.001, label: "1:1000 mm" },
        "1:2000mm": { factor: 0.5, unitName: "millimeter", meterVal: 0.001, label: "1:2000 mm" },
        "1:5000mm": { factor: 0.2, unitName: "millimeter", meterVal: 0.001, label: "1:5000 mm" }
      };
      return map[val] || map["1:1m"];
    }

    // A coordinate nearly on a straight line can make Earcut emit a
    // zero-area cap triangle whose normal reverses an edge on rounding.
    // Use the same simplified ring for BOTH wall and cap in the 3D copy.
    function solidRing(points){
      if(points.length<=3)return points;
      const clean=points.filter((p,i)=>{
        const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
        const x=p[0]-a[0],y=p[1]-a[1],u=b[0]-p[0],v=b[1]-p[1];
        return x*u+y*v<=0||Math.abs(x*v-y*u)>1e-11*Math.hypot(x+u,y+v);
      });
      return clean.length>=3?clean:points;
    }

    function buildUnified3DExportData(cfg=getExportScaleConfig(),master=masterSite(),buildingOnly=false,solidTerrain=false) {
      const s = cfg.factor;
      const incTopo = document.getElementById("ex-topo").checked;
      const incSkirt = document.getElementById("ex-skirt").checked;
      const incBldg = document.getElementById("ex-bldg").checked;
      const incContours = document.getElementById("ex-contours").checked;
      const incSite = !solidTerrain && document.getElementById("ex-site").checked;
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
      const hasTerrain = incTopo && t.enabled && !!t.heightsM?.length;
      const hasRelief = hasTerrain && t.maxM>t.minM;
      const useDraping = hasTerrain;
      const slabElevAt = (x,y) => hasTerrain ? sampleTerrainPhysicalSlabZ(x,y) : 0;
      const skin=incSite&&!buildingOnly?surfacePartition(master):null;
      const renderSkin=(group,region)=>terrainProfiles(region,hasRelief?t.gridSize:0,tri=>
        pushTri(group,...tri.map(([x,y])=>slabToCadM(x,y,slabElevAt(x,y),s)),[0,0,1]));
      if(incTopo&&!buildingOnly){
        const mesh=hasTerrain?siteTerrainMesh(master.plate):{
          triangles:capTriangles({points:master.plate}),rim:master.plate.map((a,i)=>[a,master.plate[(i+1)%master.plate.length]])};
        const ground=addGroup("Topography","#e2e8f0","C-TOPO",!!skin?.groups.length);
        const bottom=addGroup("Terrain_Base","#cbd5e1","C-BASE");
        const vertex=([x,y])=>slabToCadM(x,y,slabElevAt(x,y),s);
        const foot=([x,y])=>slabToCadM(x,y,-6/mps,s);
        if(skin?.groups.length)renderSkin(ground,skin.available);
        for(const tri of mesh.triangles){
          if(!skin?.groups.length)pushTri(ground,...tri.map(vertex),[0,0,1]);
          if(incSkirt)pushTri(bottom,...tri.map(foot),[0,0,-1]);
        }
        if(incSkirt)for(const [a,b] of mesh.rim){
          const normal=[b[1]-a[1],b[0]-a[0],0];
          const u=vertex(a),v=vertex(b),w=foot(b),x=foot(a);
          pushTri(bottom,u,v,w,normal);pushTri(bottom,w,x,u,normal);
        }
      }

      if(incContours&&t.heightsM&&!buildingOnly)for(const seg of cachedContours){
        const l=clipSegment(seg.x1,seg.y1,seg.x2,seg.y2,48,state.siteClipShape);
        if(!l||Math.hypot(l[0]-l[2],l[1]-l[3])<1e-7)continue;
        const z=(seg.elev-t.minM)/mps;
        linesOut.push({a:slabToCadM(l[0],l[1],z,s),b:slabToCadM(l[2],l[3],z,s),layer:seg.major?"C-TOPO-CONT-MAJ":"C-TOPO-CONT-MIN"});
      }

      // Closed masses with level roofs. Extend foundations to the lowest
      // terrain contact so the underside remains planar on steep sites.
      const hScale=1;
      if(incBldg){
        const gWall=addGroup("Buildings_Walls","#f1f5f9","A-MASS-WALL");
        const gRoof=addGroup("Buildings_Roofs","#64748b","A-MASS-ROOF");
        const gFloor=addGroup("Buildings_Base","#f1f5f9","A-MASS-BASE");
        const flat=[],seen=new Set();
        const cap=(g,poly,z,sign)=>{
          for(const pts of capTriangles(poly))pushDirectFace(g,pts.map(([x,y])=>slabToCadM(x,y,z,s)),[0,0,sign]);
        };
        const face=(g,f)=>pushDirectFace(g,f.pts3.map(q=>slabToCadM(...q,s)),[f.n[0],-f.n[1],f.n[2]]);
        for(const layer of master.layers){
          if(!layer.visible||!layer.extrude)continue;
          for(const p of layer.primitives){
            if(p.type!=="poly"||!p.h||!isSimpleRing(p.points))continue;
            const datum=useDraping?terrainBuildingDatum(p,true):{min:0,max:0};
            const min=useDraping?datum.min:0;
            const height=Math.max(.03/mps,p.h*hScale);
            const rise=clamp((p.minH||0)*hScale,0,height-.02/mps);
            const bottom=rise<=1e-8?min:datum.max+rise,top=datum.max+height;
            const holes=(p.holes||[]).map(h=>ensureCCW(solidRing(h)).slice().reverse());
            const points=ensureCCW(solidRing(p.points));
            const key=JSON.stringify([points,holes,bottom,top,p.roofShape,p.roofH,p.buildingShape,p.schematicWheel]);
            if(seen.has(key))continue;seen.add(key);
            if(p.buildingShape==="sphere"&&!holes.length&&points.length>=8){
              for(const f of globeMesh(p,datum.max,hScale).walls)face(gWall,f);
              continue;
            }
            if(p.schematicWheel&&p.points.length===4){
              for(const f of wheelMesh(p,datum.max,hScale).walls)face(gWall,f);
              continue;
            }
            if(p.roofH&&p.roofShape!=="flat"&&!holes.length){
              const {walls,roofs}=buildExtrudedFaces({...p,points},datum.max,hScale,true,bottom);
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

      if(skin)for(const {layer,region,fill} of skin.groups){
        const kind=layer.kind,theme=THEMES[state.theme]||THEMES.vellum;
        const colour=layer.customColor?layer.fill||layer.color:fill||({
          rail:theme.railSurface,road:theme.roadSurface,footpath:theme.footpathSurface||theme.roadSurface,
          water:theme.defaultWater,green:theme.defaultGreen,hardscape:theme.defaultPlaza,plaza:theme.defaultPlaza,
          beach:theme.defaultBeach||"#e7d3a4",parking:"#e6d7b9"
        })[kind];
        const suffix=kind==="green"&&fill&&fill!==theme.defaultGreen?"_"+fill.slice(1).toLowerCase():"";
        const name=({road:"Roads",footpath:"Footpaths",parking:"Car_Parks",green:"Green_Space"})[kind]||cadKinds[kind];
        renderSkin(addGroup(name+suffix,/^#[0-9a-f]{6}$/i.test(colour)?colour:"#94a3b8",cadKinds[kind],true),region);
      }

      if(skin)for(const {layer,poly,z,abutments,faces} of deckSurfaces(master.bridgeLayers,master.plate,slabElevAt,hasRelief,1,1,master.approaches)){
        const theme=THEMES[state.theme]||THEMES.vellum,kind=layer.kind;
        const colour=layer.customColor?layer.color:({rail:theme.railSurface,road:theme.roadSurface,footpath:theme.footpathSurface})[kind];
        const g=addGroup(cadKinds[kind]+"_Deck",colour||"#94a3b8",cadKinds[kind],true);
        if(faces){
          for(const face of faces)pushTri(g,...face.map(([x,y,h])=>slabToCadM(x,y,h,s)),[0,0,1]);
          continue;
        }
        for(const face of abutments){
          const [a,b,c,d]=face.map(([x,y,h])=>slabToCadM(x,y,h,s));
          pushTri(g,a,b,c);pushTri(g,a,c,d);
        }
        for(const tri of capTriangles({points:poly[0],holes:poly.slice(1)}))
          pushTri(g,...tri.map(([x,y])=>slabToCadM(x,y,z,s)),[0,0,1]);
      }

      // 5. Optional Cast Shadow Lines
      if (!buildingOnly && incShadows && state.showShadows) {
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
                linesOut.push({ a: slabToCadM(sPts[i][0], sPts[i][1], slabElevAt(sPts[i][0], sPts[i][1]), s), b: slabToCadM(sPts[j][0], sPts[j][1], slabElevAt(sPts[j][0], sPts[j][1]), s), layer: "A-SHADOW" });
              }
            });
          });
        }
      }

      // Post-process groups: apply Hertel-Mehlhorn convex merging for clean N-gon SketchUp faces!
      const mappedFaces=new Set();
      for(const group of Object.values(groups))if(group.allowMerge){
        group.tris=group.tris.filter(tri=>{
          const key=group.cadLayer+":"+tri.v.map(cadKey).sort().join("/");
          if(mappedFaces.has(key))return false;
          mappedFaces.add(key);return true;
        });
      }
      const groupList = Object.values(groups).filter(g => g.tris.length > 0).map(g => {
        if (!g.faces.length) {
          g.faces = (mergeFaces && g.allowMerge) ? mergeCoplanarTrisToPolys(g.tris, 24) : g.tris;
        } else if (mergeFaces && g.allowMerge && g.name !== "Buildings_Walls" && g.name !== "Buildings_Roofs") {
          g.faces = mergeCoplanarTrisToPolys(g.tris, 24);
        }
        return g;
      });
      // A cap can span several shorter wall edges. Split the long triangle
      // edge at its existing contacts, including in triangle-only formats.
      const buildings=groupList.filter(g=>g.name.startsWith("Buildings_"));
      const topology=shellTopology(buildings.map(g=>({faces:g.tris})));
      for(const g of buildings){
        g.tris=g.tris.flatMap(tri=>{
          const {ring,component}=topology.get(tri);
          if(ring.length===3)return [{...tri,component}];
          const centre=tri.v[0].map((_,i)=>tri.v.reduce((a,p)=>a+p[i],0)/3);
          return ring.map((q,i)=>({v:[q,ring[(i+1)%ring.length],centre],n:tri.n,component}));
        });
      }
      return { groups: groupList, lines: linesOut, cfg, master };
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
      const { groups, cfg, master } = buildUnified3DExportData();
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
    <contributor><authoring_tool>AxoCad v__AXO_VERSION__</authoring_tool><comments>${escapeXml(master.credits.join(" | "))}</comments></contributor>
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

    function exportDXF(is3D=true){return exportCadFile(is3D?"3d":"2d","dxf");}

    function exportOBJandMTL(){
      const master=masterSite(),separate=document.getElementById("obj-individual").checked&&document.getElementById("ex-bldg").checked;
      const {groups,cfg}=buildUnified3DExportData(getExportScaleConfig(),separate?{...master,layers:master.layers.filter(l=>!l.extrude)}:master);
      if(separate){
        let i=0;
        for(const l of master.layers.filter(l=>l.extrude))for(const p of l.primitives){
          const local=buildUnified3DExportData(cfg,{...master,layers:[{...l,primitives:[p]}]},true);
          for(const g of local.groups)groups.push({...g,object:"Building_"+(i+1)});
          i++;
        }
      }
      if(!groups.length){showToast("Nothing to export",true);return;}
      const base=sanitizeFilenameBase(),objects=new Map(),mtl=[],obj=["# AxoCad v__AXO_VERSION__ "+cfg.label,...master.credits.map(c=>"# "+c),"mtllib "+base+".mtl"];
      const shells=shellTopology(groups.filter(g=>!g.object&&g.name.startsWith("Buildings_")));
      const emitted=new Set();
      for(const g of groups){
        const mat="Mat_"+g.name;
        if(!emitted.has(mat))mtl.push("newmtl "+mat,"Kd "+hexToRgb(g.colorHex).map(v=>(v/255).toFixed(4)).join(" "),"d 1.0","");
        emitted.add(mat);
        for(const f of g.faces){
          const shell=shells.get(f),id=g.object||(shell?"Building_"+shell.component:g.name);
          if(!objects.has(id))objects.set(id,[]);
          objects.get(id).push({ring:shell?.ring||f.v,mat});
        }
      }
      let next=1;
      for(const [id,faces] of objects){
        obj.push("o "+id);const vertices=new Map();let current;
        for(const {ring,mat} of faces){
          if(current!==mat){obj.push("usemtl "+mat);current=mat;}
          const ids=ring.map(p=>{
            const k=cadKey(p);
            if(!vertices.has(k)){obj.push("v "+p.map(cadRound).join(" "));vertices.set(k,next++);}
            return vertices.get(k);
          });
          if(new Set(ids).size!==ids.length)throw Error("Repeated vertex in OBJ face");
          obj.push("f "+ids.join(" "));
        }
      }
      downloadBlob(obj.join("\n")+"\n",base+".obj","text/plain");
      setTimeout(()=>downloadBlob(mtl.join("\n"),base+".mtl","text/plain"),250);
      showToast("Exported OBJ + MTL · "+cfg.label);
    }

    function exportBinarySTL() {
      // STL carries no material groups. With a base, retain the unbroken
      // triangulated DEM cap and its matching rim instead of material seams.
      const closed=document.getElementById("ex-topo").checked&&document.getElementById("ex-skirt").checked;
      const {groups,cfg}=buildUnified3DExportData(getExportScaleConfig(),masterSite(),false,closed);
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
      const { groups,cfg,master } = buildUnified3DExportData();
      if (!groups.length) { showToast("Nothing to export", true); return; }
      const chunks = []; let totalBytes = 0;
      const accessors = [], bufferViews = [], materials = [], meshes = [], nodes = [];
      groups.forEach((g, idx) => {
        const vCount = g.tris.length * 3, pos = new Float32Array(vCount * 3), norm = new Float32Array(vCount * 3);
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        g.tris.forEach((tri, t) => {
          const ny = tri.n[2], nz = -tri.n[1], nx = tri.n[0];
          tri.v.forEach((v, k) => {
            const p = (t * 3 + k) * 3, gx = Math.fround(v[0]*cfg.meterVal), gy = Math.fround(v[2]*cfg.meterVal), gz = Math.fround(-v[1]*cfg.meterVal);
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
      downloadBlob(JSON.stringify({ asset: { version: "2.0", generator: "AxoCad v__AXO_VERSION__",copyright:master.credits.join(" | ") }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength: totalBytes, uri: `data:application/octet-stream;base64,${btoa(binStr)}` }] }), fn, "model/gltf+json");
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
            features.push({ type: "Feature", properties: { layer: l.name, kind: l.kind, structure:p.structure,building_shape:p.buildingShape,structural_parent:p.structuralParent,schematic_wheel:p.schematicWheel,surface_class:p.surfaceClass,surface_type:p.surfaceType,surface:p.surfaceMaterial, ...(p.waterType ? { water_type: p.waterType } : {}), ...(p.treeCrown?{tree_crown:true}:{}), ...(p.canopy||p.isBufferedWaterway||p.estimatedWidth ? { width_estimated: !!p.estimatedWidth } : {}), ...(p.sourceRef?{source_ref:p.sourceRef}:{}),...(p.bridge?{bridge:true}:{}),...(p.source?{source:p.source}:{}), ...(p.sourceIds?{source_ids:p.sourceIds}:{}), ...(p.generalized?{generalized:true}:{}), ...(p.estimatedHeight?{height_estimated:true}:{}), ...(p.estimatedCover?{estimated_cover:true}:{}), ...(p.coverageEvidence?{coverage_evidence:p.coverageEvidence,coverage_resolution_m:p.coverageResolutionM}:{}), ...(p.h ? { height_m: Number((p.h * mps).toFixed(2)), roof_shape: p.roofShape || "flat",roof_direction:p.roofDir,roof_orientation:p.roofOrient,roof_height_m:(p.roofH||0)*mps,min_height_m:(p.minH||0)*mps,building_part:p.buildingPart,roof_estimated:p.estimatedRoof,height_basis:p.heightBasis } : {}) }, geometry: { type: "Polygon", coordinates: [ring, ...holes] } });
          } else if (p.type === "polyline" && p.points?.length >= 2) {
            features.push({ type: "Feature", properties: { layer: l.name, kind: l.kind, width_m: p.widthM || 4, highway:p.highway,service:p.service,access:p.access,grade:p.grade,deck_min_m:p.deckMinM,deck_elevation_m:p.deckElevationM,embankment:p.embankment,
              ...(l.kind==="rail"?{railway:p.railway,rail_status:p.railStatus,reference_only:p.referenceOnly,buried:p.buried,gauge:p.gauge,service:p.service,usage:p.usage}:{}), source_ref:p.sourceRef,bridge:p.bridge,source:p.source,source_ids:p.sourceIds,generalized:!!p.generalized,width_estimated:!!p.estimatedWidth }, geometry: { type: "LineString", coordinates: p.points.map(pt => toCoord(pt[0], pt[1])) } });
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
        if(p.isCoastline||p.referenceOnly||p.bridge&&layer.kind==="rail")continue;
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
      bgt:{name:"Kadaster · BGT via PDOK",license:"CC0 1.0",url:"https://api.pdok.nl/kadaster/bgt/ogc/v1",credit:"BGT · PDOK · CC0 1.0"},
      nyc:{name:"NYC OTI Planimetric Parking Lot",license:"NYC Open Data terms",url:"https://data.cityofnewyork.us/d/7cgt-uhhz",credit:"NYC OTI · NYC Open Data · Parking Lot"},
      osgb:{name:"OS OpenMap Local",license:"Open Government Licence v3.0",url:"https://www.ordnancesurvey.co.uk/products/os-open-map-local",credit:"Contains OS data © Crown copyright and database right 2026"},
      ea:{name:"EA LiDAR DTM 2022",license:"Open Government Licence",url:"https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc",credit:"© Environment Agency copyright and/or database right 2022. All rights reserved."},
      usgs:{name:"USGS 3DEP",license:"Public domain",url:"https://www.usgs.gov/3d-elevation-program",credit:"Elevation derived from USGS 3DEP, The National Map"},
      osm:{name:"OpenStreetMap contributors",license:"ODbL 1.0",url:"https://www.openstreetmap.org/copyright",credit:"© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright"},
      tiles:{name:"OpenFreeMap / OpenMapTiles / OpenStreetMap",license:"OSM data: ODbL 1.0",url:"https://openfreemap.org/",credit:"OpenFreeMap · © OpenMapTiles · OSM data"},
      io:{name:"Sentinel-2 10 m Land Cover 2024",license:"CC BY 4.0",url:"https://registry.opendata.aws/io-lulc/",credit:"2024 land cover: Impact Observatory, Microsoft & Esri · CC BY 4.0"},
      esa:{name:"ESA WorldCover 2021 v200",license:"CC BY 4.0",url:"https://doi.org/10.5281/zenodo.7254221",credit:"© ESA WorldCover project 2021 · CC BY 4.0",credit2:"Contains modified Copernicus Sentinel data (2021), processed by ESA WorldCover consortium"}
    };
    const FILTER_FOR_KIND={rail:"rails",building:"buildings",road:"roads",footpath:"footpaths",parking:"parking",plaza:"plazas",green:"green",beach:"beaches",water:"water"};
    const ALL_SITE_FILTERS={rails:true,buildings:true,bldgParts:true,roads:true,footpaths:true,parking:true,plazas:true,green:true,beaches:true,water:true};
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
        // of our eight layers without mapped evidence.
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
        if(!["building","water","waterway","landcover","landuse","transportation","park"].includes(name)||extent<1||extent>65536)return;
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
    async function readVectorTiles(lat,lon,radius,signal,status={}){
      const plan=vectorTilePlan(lat,lon,radius);
      Object.assign(status,{requested:plan.length,failed:[],retries:0,zoom:plan[0]?.z});
      if(!plan.length){status.error="Outside vector coverage or request exceeds 16 tiles";return null;}
      if(signal.aborted)return null;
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
              for(let attempt=0;attempt<2;attempt++){
                try{
                  const bytes=await boundedPayload(url,signal,11000);
                  if(!bytes.length)throw Error("Empty tile");
                  data=readMVT(bytes);
                  if(!data.length||!data.some(l=>l.features?.length))throw Error("No supported tile features");
                  break;
                }catch(e){
                  if(signal.aborted)return null;
                  if(attempt||/HTTP 4/.test(e.message)){status.failed.push([tile.z,tile.x,tile.y,e.message]);return null;}
                  status.retries++;
                }
              }
              if(vectorCache.size>=12)vectorCache.delete(vectorCache.keys().next().value);
              vectorCache.set(url,data);
            }
            return {...tile,layers:data};
          }));
          output.push(...pages.filter(Boolean));if(signal.aborted)return null;
        }
        status.received=output.length;return output.length?output:null;
      }catch(e){status.error=e.message;return null;}
    }
    function vectorFeatureTags(layer,feature){
      const p=feature.properties||{},c=String(p.class||"").toLowerCase(),sub=String(p.subclass||"").toLowerCase();
      if(p.brunnel==="tunnel"||p.indoor===1||p.tunnel==="yes"||p.tunnel===1||/^(underground|indoor|rooftop)$/.test(p.location)||p.indoor==="yes")return null;
      if(layer==="building"&&feature.type===3){
        // The footprint is generalized by the vector service. Height may also be a renderer estimate.
        return {building:"yes",...(Number(p.render_height)>0?{height:String(p.render_height)}:{}),...(Number(p.render_min_height)>0?{min_height:String(p.render_min_height)}:{})};
      }
      if(layer==="water"&&feature.type===3)return {natural:"water",water:c||"water",area:"yes"};
      if(layer==="waterway"&&feature.type===2&&!p.intermittent&&channelTest.test(c))return {waterway:c};
      if(feature.type===3&&["landcover","landuse","transportation","park"].includes(layer)){
        const matches=re=>re.test(c)||re.test(sub);
        if(matches(/^(parking|parking_space|parking_lot|car_park|surface_parking|parking_bay|bicycle_parking|motorcycle_parking|parking_area|loading_bay)$/)){
          if([p.parking,p.location,sub].some(s=>/^(underground|multi-storey|rooftop|indoor)$/.test(s)))return null;
          return {amenity:"parking",area:"yes"};
        }
        if(matches(/^(paved_yard|paved_courtyard|paved_plaza|service_yard|loading_area|square|plaza|hardstanding|paved|forecourt|courtyard|paving_stones|paved_area|asphalt|concrete|hardscape|hard_standing|pedestrian_area|public_square|pavement|concrete:plates|cobblestone)$/)||
          (layer!=="transportation"&&/^(asphalt|paved|concrete|paving_stones|sett|cobblestone)$/.test(p.surface)))
          return {landuse:"plaza",area:"yes"};
        if(layer==="transportation"&&sub==="platform")return {railway:"platform",area:"yes"};
        if(layer==="park")return matches(/^(park|garden|recreation_ground)$/)?{leisure:sub==="garden"?"garden":"park",area:"yes"}:null;
      }
      if((layer==="landcover"||layer==="landuse")&&feature.type===3){
        const v=sub||c;
        if(/^(sand|beach|shingle)$/.test(v))return {natural:"beach",area:"yes"};
        if(/^(park|garden|recreation_ground|common|dog_park)$/.test(v))return {leisure:v,area:"yes"};
        if(/^(cemetery|allotments|plant_nursery|village_green|pasture|grass_verge|field|paddock)$/.test(v))return {landuse:v,area:"yes"};
        if(/^(grass_strip|garden_grass|tree_group|tree_rows|wildflowers|grass_and_shrubs|grassland_with_trees|shrubbery|tree_cover|grass_and_trees|tree_canopy|hedgerow|coppice|plantation)$/.test(v))return {landcover:v,area:"yes"};
        if(/^(wood|forest|woodland|grass|grassland|meadow|farmland|farm|orchard|vineyard|scrub|heath|wetland|marsh|allotments|plant_nursery|recreation_ground|village_green|garden|park|cemetery|crop|cropland|shrub|tree|trees|moss|herbaceous)$/.test(v)||/^(wood|grass|farmland|wetland)$/.test(c))return {landcover:/^(wood|grass|farmland|wetland)$/.test(c)?c:v,area:"yes"};
      }
      if(layer==="transportation"){
        if(feature.type===2&&(c==="rail"||c==="transit"&&/^(tram|light_rail)$/.test(sub))){
          if(/^(abandoned|disused|construction|proposed|subway)$/.test(sub))return null;
          return {...(p.layer!=null?{layer:p.layer}:{}),railway:/^(tram|light_rail|narrow_gauge|monorail|funicular)$/.test(sub)?sub:"rail",...(p.brunnel==="bridge"?{bridge:"yes"}:{})};
        }
        const road=/^(residential|living_street|unclassified|service|road|raceway|(?:tertiary|secondary|primary|trunk|motorway)(?:_link)?)$/;
        const minor=/^(access|alley|driveway|parking_aisle|drive-through|emergency_access)$/;
        if(/^(construction|proposed|disused|abandoned)$/.test(c))return null;
        const kind=pathTest.test(sub)||road.test(sub)?sub:pathTest.test(c)||road.test(c)?c:
          c==="minor"?"residential":minor.test(c)||minor.test(sub)?"service":null;
        if(!kind)return null;
        return {highway:kind,...(minor.test(sub)?{service:sub}:{}),...(p.layer!=null?{layer:p.layer}:{}),...(p.oneway?{oneway:p.oneway}:{}),...(feature.type===3?{area:"yes"}:{}),...(p.brunnel==="bridge"?{bridge:"yes"}:{})};
      }
      return null;
    }
    // Convert a vector tile into the same geometry pipeline as OSM. Coordinates
    // are clipped to nominal tile ownership before conversion (prevents buffered duplicates).
    function tilesToElements(tiles){
      const out=[],seams=new Map();
      // Tiles round the two sides independently. Match only on the SAME edge
      // of adjacent owners, within one quantisation step and with compatible
      // direction, transport class, level and structure. Skip ambiguous pairs.
      const record=(tile,extent,chain,geometry,tags,i,j)=>{
        const a=chain[i],b=chain[j],x=tile.x,y=tile.y;
        if(!tags.highway&&!tags.railway)return;
        const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
        if(length<1e-6)return;
        for(const axis of [0,1]){
          const side=a[axis]===0?0:a[axis]===extent?1:-1;
          if(side<0||Math.abs(b[axis]-a[axis])<1e-8)continue;
          const key=[tile.z,extent,axis,axis?x:y,(axis?y:x)+side,tags.highway,tags.railway,tags.layer??0,tags.bridge].join("/");
          if(!seams.has(key))seams.set(key,[]);
          seams.get(key).push({side,along:a[1-axis],dx:dx/length,dy:dy/length,point:geometry[i],matches:[]});
        }
      };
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
                const flush=()=>{
                  if(chain.length>=2){
                    const geometry=chain.map(ll);
                    record(tile,extent,chain,geometry,tags,0,1);
                    record(tile,extent,chain,geometry,tags,chain.length-1,chain.length-2);
                    out.push({type:"way",tags,geometry});
                  }
                  chain=[];
                };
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
                if(!isSimpleRing(outer)||holes.some(h=>!isSimpleRing(h)||touchesEdge(h))){
                  if(!isSimpleRing(group.outer))continue;
                  const validHoles=group.holes.filter(h=>isSimpleRing(h)&&pointInPoly(...h[0],group.outer));
                  for(const face of clipFaces(group.outer,validHoles,clip,true))emit(face.points,face.holes);
                }else emit(outer,holes);
              }
            }
          }
        }
      }
      for(const entries of seams.values()){
        entries.sort((a,b)=>a.along-b.along);
        for(let i=0;i<entries.length;i++){
          const a=entries[i];
          for(let j=i+1;j<entries.length&&entries[j].along-a.along<=1;j++){
            const b=entries[j];
            if(a.side===b.side||a.dx*b.dx+a.dy*b.dy>-.965)continue;
            a.matches.push(b);b.matches.push(a);
          }
        }
        for(const a of entries)if(a.side&&a.matches.length===1&&a.matches[0].matches.length===1){
          const b=a.matches[0];
          for(const k of ["lat","lon"])a.point[k]=b.point[k]=(a.point[k]+b.point[k])/2;
        }
      }
      // Synthetic feature IDs are local only; undefined member references must not suppress unrelated building ways.
      let next=1;for(const e of out){e.id=next++;for(const m of e.members||[])m.ref=next++;}
      return out;
    }
    // Tile feeds may supply both a generalised block and the smaller
    // footprints that cover it. Work in ascending area order within that
    // source only. A roof or an elevated volume can legitimately overlap.
    function reconcileTileBuildings(layer,radius){
      const report={covered:0,trimmed:0,unresolved:0};
      if(!layer?.primitives.length)return report;
      const rows=layer.primitives.filter(p=>p.type==="poly"&&!p.minH).map(p=>{
        const bounds=faceBounds(p),[minX,minY,maxX,maxY]=bounds;
        return {p,bounds,minX,minY,maxX,maxY,area:waterFaceArea(p)};
      }).sort((a,b)=>a.area-b.area||b.p.h-a.p.h);
      const index=makeSiteIndex(rows),changes=new Map();
      for(const row of rows){
        const {p,bounds,area}=row;
        const cuts=(index?.query(...bounds)||rows).filter(q=>q.kept&&q.minX<row.maxX&&q.maxX>row.minX&&q.minY<row.maxY&&q.maxY>row.minY).map(q=>cadFace(q.kept));
        row.kept=p;
        if(!cuts.length)continue;
        try{
          const rest=polygonEngine.difference([cadFace(p)],cuts);
          if(!rest.length){row.kept=null;changes.set(p,null);report.covered++;continue;}
          // Quantised parent and child boundaries can leave tiny strips.
          // Suppress the coarse outline only with multiple finer footprints,
          // ≥99% coverage and no residual wide enough to be a distinct wing.
          const remainder=rest.reduce((s,[points,...holes])=>s+waterFaceArea({points,holes}),0);
          if(cuts.length>=2&&!p.holes?.length&&remainder<=.01*area&&
             !rest.some(([points,...holes])=>meaningfulSupplement({points,holes},radius,.05,.4))){
            row.kept=null;changes.set(p,null);report.covered++;continue;
          }
          const pieces=polygonParts(rest);
          if(pieces.length!==rest.length){report.unresolved++;continue;}
          const lost=area-pieces.reduce((a,q)=>a+waterFaceArea(q),0),m2=lost*(radius/48)**2;
          if(m2<=1e-6)continue;
          // Small quantisation conflicts only. Do not split a disputed
          // block, cut into a courtyard or infer where a party wall lies.
          if(pieces.length!==1||lost>area*(m2<2 ? .05 : .03)||m2>4||p.holes?.length||pieces[0].holes.length){
            report.unresolved++;continue;
          }
          row.kept={...p,...pieces[0],tileTrimM2:m2};
          changes.set(p,row.kept);report.trimmed++;
        }catch{report.unresolved++;}
      }
      if(changes.size)layer.primitives=layer.primitives.map(p=>changes.has(p)?changes.get(p):p).filter(Boolean);
      return report;
    }
    function makeVectorResult(tiles,lat,lon,radius,shape){
      if(!tiles?.length)return null;
      const result=parseOSMElements(tilesToElements(tiles),lat,lon,radius,shape,ALL_SITE_FILTERS);
      for(const l of result.layers)for(const p of l.primitives){
        p.sourceRef="OpenFreeMap/z"+tiles[0].z+"/local/"+p.sourceRef;p.source="OpenFreeMap / OpenMapTiles (OSM)";p.sourceIds=["osm","tiles"];p.generalized=true;
        if(["road","footpath","rail"].includes(l.kind)&&p.type!=="poly")p.estimatedWidth=true;
        if(l.kind==="building")p.estimatedHeight=true;
      }
      result.tileBuildings=reconcileTileBuildings(result.layers.find(l=>l.kind==="building"),radius);
      updateFusedCounts(result);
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
        const supplement=l.primitives.filter(p=>p.estimatedCover||p.generalized||p.regionalSurface).length;
        l.desc=l.primitives.length+" "+({rail:"Railway tracks",building:"Buildings",road:"Road Network",footpath:"Paths / Cycleways",parking:"Car Parks",plaza:"Paved Areas",green:"Green Spaces",beach:"Beach / Sand Areas",water:"Water Features"}[l.kind])+(supplement?" · "+supplement+" supplementary":"");
      }
    }
    // Shared edges are legal. Compare interiors in site coordinates, never
    // inflated mask pixels. Never move a preferred footprint. A small edge
    // conflict may be trimmed from a secondary outline, never split into plots.
    function supplementMissingBuildings(primary,vector,radius,audit={}){
      const layer=primary.layers.find(l=>l.kind==="building"),back=vector.layers.find(l=>l.kind==="building");
      Object.assign(audit,{candidates:back?.primitives.length||0,accepted:0,overlaps:0,obstacles:0,courtyards:0,invalid:0,trimmed:0,trimmedM2:0});
      if(!layer||!back?.primitives.length)return 0;
      const grid=new Map(),bin=x=>Math.floor((x+48)/3);
      function bounds(p){
        let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
        for(const [x,y] of p.points){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
        return {x0,y0,x1,y1};
      }
      function cells(b,callback){
        for(let i=bin(b.x0);i<=bin(b.x1);i++)for(let j=bin(b.y0);j<=bin(b.y1);j++)callback(i+","+j);
      }
      function register(p,kind){
        const item={p,kind,...bounds(p)};
        cells(item,k=>{if(!grid.has(k))grid.set(k,[]);grid.get(k).push(item);});
      }
      for(const l of primary.layers)if(["building","water","road","footpath","rail"].includes(l.kind))
        for(const p of l.primitives)if(!p.bridge&&!p.referenceOnly&&p.points?.length)register(p,l.kind);
      function obstacle(candidate,cuts){
        const b=bounds(candidate),near=new Set(),face=cadFace(candidate);
        cells(b,k=>{for(const entry of grid.get(k)||[])near.add(entry);});
        for(const {p,kind,x0,y0,x1,y1} of near){
          if(x0>=b.x1||x1<=b.x0||y0>=b.y1||y1<=b.y0)continue;
          if(p.type==="poly"){
            // A coarse outline can exactly plug a mapped courtyard without
            // overlapping the parent at all. Require near-equivalence in BOTH
            // directions. A distinct small building in a court still survives.
            if(kind==="building"&&candidate.generalized&&p.holes?.length){
              const area=waterFaceArea(candidate);
              for(const ring of p.holes){
                const opening=Math.abs(signedPolyArea(ring)),limit=.98*Math.max(area,opening);
                if(Math.min(area,opening)<limit||!limit)continue;
                const same=polygonEngine.intersection([face],[[ring]]);
                if(polygonParts(same).reduce((n,q)=>n+waterFaceArea(q),0)>=limit)return "courtyards";
              }
            }
            const parts=polygonEngine.intersection([face],[cadFace(p)]);
            if(parts.some(r=>Math.abs(signedPolyArea(r[0]))*(radius/48)**2>1e-6)){
              if(kind!=="building")return "obstacles";
              if(!candidate.generalized||candidate.buildingPart||p.buildingPart)return "overlaps";
              cuts.push(cadFace(p));
            }
          }else{
            // Reject a centreline through a candidate even if both endpoints
            // lie outside it. A path beside a house is not an exclusion area.
            for(let i=1;i<p.points.length;i++){
              const [x,y]=p.points[i-1],dx=p.points[i][0]-x,dy=p.points[i][1]-y;
              const t=[0,1];
              for(const ring of face)for(let j=0;j<ring.length;j++){
                const a=ring[j],end=ring[(j+1)%ring.length],u=end[0]-a[0],v=end[1]-a[1],den=dx*v-dy*u;
                if(Math.abs(den)<1e-12)continue;
                const r=((a[0]-x)*v-(a[1]-y)*u)/den,s=((a[0]-x)*dy-(a[1]-y)*dx)/den;
                if(s>=0&&s<=1&&r>0&&r<1)t.push(r);
              }
              t.sort((a,b)=>a-b);
              for(let j=1;j<t.length;j++)if(t[j]-t[j-1]>1e-8){
                const k=(t[j]+t[j-1])/2,q=[x+dx*k,y+dy*k];
                if(pointInPoly(...q,face[0])&&!face.slice(1).some(h=>pointInPoly(...q,h)))return "obstacles";
              }
            }
          }
        }
      }
      const added=[];
      for(const p of back.primitives){
        if(p.type!=="poly"||!cadFace(p).every(isSimpleRing)){audit.invalid++;continue;}
        const cuts=[],next={...p,generalized:true,estimatedHeight:true};
        try{
          const reason=obstacle(p,cuts);
          if(reason){audit[reason]++;continue;}
          if(cuts.length){
            const remaining=polygonEngine.difference([cadFace(p)],cuts);
            if(remaining.length!==1){audit.overlaps++;continue;}
            const [q]=polygonParts(remaining);
            if(!q||q.holes.length!==(p.holes||[]).length){audit.overlaps++;continue;}
            const original=waterFaceArea(p),loss=original-waterFaceArea(q),m2=loss*(radius/48)**2;
            // Require one almost-intact polygon. Preserve all original holes
            // and reject substantial conflicts even on a large terrace block.
            if(!(loss>0&&loss<=original*.03&&m2<=3)||!meaningfulSupplement(q,radius,2,.45)){
              audit.overlaps++;continue;
            }
            if((p.holes||[]).some(h=>!q.holes.some(r=>h.length===r.length&&h.every(a=>r.some(b=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7))))){
              audit.overlaps++;continue;
            }
            Object.assign(next,q,{boundaryTrimM2:m2});audit.trimmed++;audit.trimmedM2+=m2;
          }
        }catch{audit.invalid++;continue;}
        register(next,"building");added.push(next);
      }
      audit.accepted=added.length;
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
        if(["road","footpath","rail"].includes(l.kind)&&(p.bridge||p.referenceOnly))continue;
        if(p.type==="poly"){faces.push(p);continue;}
        const pts=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.points;
        if(!pts?.length||!["road","footpath","rail"].includes(l.kind))continue;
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
    function fuseVectorSurfaces(primary,vector,radius,shape,filters,audit={},deferAreas=false){
      if(!vector)return 0;
      const routes=["road","footpath","rail"];
      const before=Object.fromEntries(primary.layers.map(l=>[l.kind,l.primitives.length]));
      let added=0;
      // Recover missing categories directly, then cross-check partially
      // populated categories with conservative overlap tests.
      for(const kind of routes){
        if(kind==="rail"&&primary.counts?.excludedRails)continue;
        const l=primary.layers.find(l=>l.kind===kind);
        if(l&&filters[FILTER_FOR_KIND[kind]]&&!l.primitives.length){
          l.primitives=vector.layers.find(v=>v.kind===kind).primitives.slice();added+=l.primitives.length;
        }
      }
      if(filters.buildings)added+=supplementMissingBuildings(primary,vector,radius,audit);
      added+=supplementMissingTransport(primary,vector,radius,filters);
      audit.transport=Object.fromEntries(routes.map(kind=>{
        const n=primary.layers.find(l=>l.kind===kind)?.primitives.length||0;
        const candidates=vector.layers.find(l=>l.kind===kind)?.primitives.length||0;
        return [kind,{detailed:before[kind]||0,candidates,added:n-(before[kind]||0),
          excludedByFilter:!filters[FILTER_FOR_KIND[kind]],referenceGuard:kind==="rail"&&!!primary.counts?.excludedRails}];
      }));
      if(!deferAreas)added+=supplementVectorAreas(primary,vector,radius,shape,filters,audit);
      updateFusedCounts(primary);return added;
    }
    // Keep vector boundaries and holes. A 640-cell mask formerly quantised an
    // entire 5 km site to 7.8 m pixels, losing small gardens and parking bays.
    function supplementVectorAreas(primary,vector,radius,shape,filters,audit={},provider="tiles"){
      let count=0;
      audit.surfaces={};
      const source=kind=>vector.layers.find(l=>l.kind===kind)?.primitives||[];
      const target=kind=>primary.layers.find(l=>l.kind===kind);
      if(filters.water&&source("water").length&&target("water")){
        const q=supplementVectorWater({primitives:source("water")},primary.layers,radius);
        target("water").primitives=target("water").primitives.concat(q);count+=q.length;
      }
      const kinds=["parking","plaza","beach","green"].filter(k=>filters[FILTER_FOR_KIND[k]]&&source(k).length&&target(k));
      if(!kinds.length)return count;
      try{
        const plate=buildClipPolygon(48,shape);
        const indexFace=rings=>{
          const bounds=faceBounds({points:rings[0]}),[minX,minY,maxX,maxY]=bounds;
          return {rings,bounds,minX,minY,maxX,maxY};
        };
        const blockers=[];
        for(const l of primary.layers)for(const p of l.primitives)
          if(p.type==="poly"&&!p.bridge&&!p.referenceOnly&&!p.treeCrown)blockers.push(indexFace(cadFace(p)));
        let routes;
        for(const kind of kinds){
          const evidence=source(kind).filter(p=>p.type==="poly"&&!p.bridge).map(cadFace);
          const index=makeSiteIndex(blockers),additions=[];
          let rejected=0;
          for(const rings of joinProfiles(evidence)){
            const bounds=faceBounds({points:rings[0]});
            const cuts=(index?.query(...bounds)||blockers).filter(b=>boundsMeet(b.bounds,bounds)).map(b=>b.rings);
            let parts=subtractProfiles([rings],cuts);
            if(!parts.some(([points,...holes])=>meaningfulSupplement({points,holes},radius,2,.4))){rejected++;continue;}
            // A network polygon can contain thousands of vertices. Clip it
            // only for surviving candidates after removing detailed areas.
            routes??=Object.values(cadTransport(primary.layers,plate,1,true,radius/48)).flat().map(indexFace);
            parts=subtractProfiles(parts,routes.filter(b=>boundsMeet(b.bounds,bounds)).map(b=>b.rings));
            for(const [points,...holes] of parts){
              const p={points,holes};
              if(!meaningfulSupplement(p,radius,provider==="osgb"?25:kind==="parking"?2:5,provider==="osgb"?1.5:kind==="green" ? .45 : .6)||
                 ![points,...holes].every(isSimpleRing)){rejected++;continue;}
              additions.push({type:"poly",closed:true,...p,...(provider==="osgb"
                ?{source:"OS OpenMap Local · Woodland",sourceIds:["osgb"],surfaceType:"woodland"}
                :{source:"OpenFreeMap / OpenMapTiles (OSM)",sourceIds:["osm","tiles"]}),
                generalized:true,estimatedCover:true,...(kind==="green"?{fill:"#9ab88e"}:{})});
            }
          }
          audit.surfaces[kind]={candidates:evidence.length,added:additions.length,rejected};
          if(additions.length){
            for(const p of additions)blockers.push(indexFace(cadFace(p)));
            const l=target(kind);l.primitives=l.primitives.concat(additions);count+=additions.length;
          }
        }
      }catch(e){audit.surfaceError=String(e.message).slice(0,150);}
      updateFusedCounts(primary);
      return count;
    }
    // Recover only long, clearly distinct vector routes, never a parallel
    // duplicate or a line through a mapped building or water polygon.
    function supplementMissingTransport(primary,vector,radius,filters,independentRoads=false){
      const size=640,scale=size/96,mps=radius/48,clearance=2.5/mps;
      const relevant=primary.layers.filter(l=>["building","water","road","footpath","rail"].includes(l.kind));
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
      for(const kind of ["road","footpath","rail"]){
        if(!filters[FILTER_FOR_KIND[kind]]||kind==="rail"&&primary.counts?.excludedRails)continue;
        const layer=primary.layers.find(l=>l.kind===kind),back=vector.layers.find(l=>l.kind===kind);
        if(!layer||!back||!layer.primitives.length&&!independentRoads)continue;
        const additions=[];
        for(const p of back.primitives){
          if(p.type!=="polyline"||p.points.length<2)continue;
          let len=0,clear=0,obstructed=false,firstClear=Infinity,lastClear=0;
          for(let i=1;i<p.points.length;i++){
            const a=p.points[i-1],b=p.points[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!d)continue;
            const n=Math.max(1,Math.ceil(d*mps/1.5));
            for(let k=0;k<n;k++){
              const t=(k+.5)/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;
              if(!p.bridge&&blocked(x,y)){obstructed=true;break;}
              if(!near(x,y)){
                firstClear=Math.min(firstClear,len+k*d/n);
                lastClear=len+(k+1)*d/n;
                clear+=d/n;
              }
            }
            if(obstructed)break;
            len+=d;
          }
          // A side street meeting an existing road is necessarily close at its end.
          // Permit short end contacts only, never a second parallel run, mid-block
          // crossing or a speculative snap. Keep the original source coordinates.
          const stub=kind!=="rail"&&!p.bridge&&clear*mps>=8&&clear>=len*.60&&
            (lastClear-firstClear-clear)*mps<.01&&Math.max(firstClear,len-lastClear)*mps<=6;
          if(independentRoads){
            // No speculative parallel lanes or unsupported grade crossings.
            if(!p.sourceIds?.includes("osgb")||p.bridge||!stub)continue;
            if(additions.some(other=>p.points.every(([x,y])=>other.points.some((q,i,a)=>i&&distPtToSeg(x,y,...a[i-1],...q)<clearance))))continue;
          }
          if(!obstructed&&(len*mps>=12&&clear/len>=.90||stub))
            additions.push({...p,estimatedWidth:true,generalized:true});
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
    // Keep a raster boundary only where it is the sole land-cover evidence.
    // Removing antialiased occupied pixels used to erode a full pixel along
    // roads. Intersect positive observations with the actual vector free area.
    function clipGreenEvidence(classes,n,layers,radius,shape){
      const plate=buildClipPolygon(48,shape),boxes=[],unit=96/n;
      for(let y=0;y<n;y++)for(let x=0;x<n;){
        if(classes[y*n+x]!==1){x++;continue;}
        const start=x;
        while(x<n&&classes[y*n+x]===1)x++;
        boxes.push(...rectProfile(start*unit-48,y*unit-48,x*unit-48,(y+1)*unit-48));
      }
      if(!boxes.length)return [];
      if(boxes.length>18000)throw Error("Fragmented satellite observations");
      const barriers=Object.values(cadTransport(layers,plate,1,true,radius/48)).flat();
      for(const l of layers)if(!["road","rail","footpath"].includes(l.kind))for(const p of l.primitives)
        if(p.type==="poly"&&!p.bridge&&!p.referenceOnly&&!p.treeCrown)barriers.push(cadFace(p));
      const open=subtractProfiles(meetProfiles(boxes,[[plate]]),barriers);
      return open.map(([points,...holes])=>({points,holes})).filter(p=>isSimpleRing(p.points)&&p.holes.every(isSimpleRing));
    }

    // The complete road union can take longer than parsing a dense district.
    // Send only geometry, never the project, settings or untrusted source code.
    function prepareGreenEvidence(raster,layers,radius,shape,signal){
      if(!raster?.classes?.includes(1)||typeof Worker==="undefined")return;
      if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
      return new Promise((resolve,reject)=>{
        let worker,timer,url;
        const finish=(value,error)=>{
          clearTimeout(timer);
          signal?.removeEventListener("abort",cancel);
          worker?.terminate();
          if(url)URL.revokeObjectURL(url);
          if(error)reject(error);else resolve(value);
        };
        const cancel=()=>finish(null,new DOMException("Cancelled","AbortError"));
        try{
          const core=workshopSource.split("/*clip-start*/")[1].split("/*clip-end*/")[0];
          const code=[core,"const profileGrid="+profileGrid+";",
            ...Object.entries({rectProfile,meetProfiles,subtractProfiles,cadFace,cadKey,cadRound}).map(([k,f])=>"const "+k+"="+f+";"),
            ...[signedPolyArea,clipPaths,profileOp,fromTree,buildClipPolygon,cadTransport,isSimpleRing,clipGreenEvidence].map(f=>f.toString()),
            "self.onmessage=e=>self.postMessage(clipGreenEvidence(...e.data));"].join("\n");
          url=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));
          worker=new Worker(url);
          signal?.addEventListener("abort",cancel,{once:true});
          timer=setTimeout(()=>finish(null),20000);
          worker.onerror=e=>{e.preventDefault();finish(undefined);};
          worker.onmessage=e=>finish(e.data);
          worker.postMessage([raster.classes,raster.size,layers.map(({kind,primitives})=>({kind,
            primitives:primitives.map(({type,points,holes,widthM,treeCrown,x1,y1,x2,y2,bridge,referenceOnly,buried})=>
              ({type,points,holes,widthM,treeCrown,x1,y1,x2,y2,bridge,referenceOnly,buried}))})),radius,shape]);
        }catch{finish(undefined);}
      });
    }

    function addEstimatedCover(result,raster,radius,shape,filters,prepared){
      if(!raster)return "Satellite land cover unavailable. Using mapped features only.";
      const {size:n}=raster,{layers}=result;
      const classes=raster.classes||classifyRaster(raster,ESA_PALETTE);
      if(!classes||!Number.isInteger(n)||classes.length!==n*n)throw Error("Invalid land-cover grid");
      const factor=clamp(Math.floor(672/n),2,8),size=n*factor;
      // A removable tree symbol cannot erase the ground evidence beneath it.
      const occupied=footprintPixels(layers.map(l=>l.kind==="green"?{...l,primitives:l.primitives.filter(p=>!p.treeCrown)}:l),radius,size);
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
        let faces;
        if(k===1&&sources.size){
          try{
            if(prepared===null)result.counts.rasterFallback=true;
            else faces=prepared??clipGreenEvidence(classes,n,layers,radius,shape);
          }
          catch{result.counts.rasterFallback=true;}
        }
        const estimates=(faces??maskToAreas(mask,size,shape)).filter(p=>meaningfulSupplement(p,radius,k===2?resolution*resolution/2:8,k===2?resolution/4:0.8)).map(p=>({type:"poly",closed:true,...p,estimatedCover:true,source,sourceIds,coverageEvidence,coverageResolutionM:Math.max(10,2*radius/n),...(k===2?{waterType:"satellite-classified water"}:{fill:"#acc69e"})}));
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

    function fitFrame(w,h,lockedUnit=0){
      const dock=calloutGutter(w),layers=state.layers.filter(l=>l.visible);
      const box=drawingEnvelope(layers,cameraProjector());
      const unit=Math.min(w,h)/205;
      const scale=Math.min(Math.max(60,w-dock-80)/(box.right-box.left),Math.max(60,h-160)/(box.bottom-box.top));
      if(lockedUnit>scale+1e-6)throw Error("Locked plan scale exceeds the drawing frame. Choose larger paper or a smaller scale.");
      state.zoom=lockedUnit>0?lockedUnit/unit:clamp(scale/unit,.05,24);
      state.panX=-(box.right+box.left)*unit*state.zoom/2;
      state.panY=(box.mid-(box.bottom+box.top)/2)*unit*state.zoom;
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
          } else if ((["road","rail","footpath"].includes(l.kind)) && p.type === "line") {
            roadLenM += Math.hypot(p.x2 - p.x1, p.y2 - p.y1) * mps;
          } else if ((["road","rail","footpath"].includes(l.kind)) && p.type === "polyline" && p.points?.length >= 2) {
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

