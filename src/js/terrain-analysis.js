    // =========================================================================
    // 3. TOPOGRAPHY, HORN 3x3 SLOPE/ASPECT, D8 HYDROLOGY, FLOOD, SOLAR & WIND
    // =========================================================================
    function hashAnalysisValues(values) {
      let h = 2166136261;
      const mix = value => {
        const str = String(value ?? "");
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      };
      values.forEach(v=>{mix(v);mix("|");});
      return (h >>> 0).toString(36);
    }

    function getTerrainAnalysisSignature() {
      const t = state.terrain;
      const values = [state.siteRadiusM, state.siteClipShape, state.geoLat, state.geoLon, t.gridSize, t.minM, t.maxM, t.enabled ? 1 : 0, t.heightsM?.length || 0];
      if (t.heightsM) for (let i = 0; i < t.heightsM.length; i++) values.push(Math.round(Number(t.heightsM[i]) * 100));
      return hashAnalysisValues(values);
    }

    function getLayerAnalysisSignature(includeWater = true, includeBuildings = true) {
      const values = [];
      state.layers.forEach(layer => {
        const isBuilding = Boolean(layer.extrude || layer.kind === "building");
        const isWater = layer.kind === "water";
        if (!layer.visible || (isBuilding && !includeBuildings) || (isWater && !includeWater) || (!isBuilding && !isWater)) return;
        values.push(layer.kind, layer.visible ? 1 : 0, layer.extrude?1:0, layer.primitives.length);
        layer.primitives.forEach(p => {
          values.push(p.type, p.h || 0, p.minH || 0, p.widthM || 0,p.estimatedCover?1:0,p.isCoastline?1:0,p.points?.length||0,p.holes?.length||0);
          if (p.points) p.points.forEach(q => values.push(Math.round(q[0] * 1000), Math.round(q[1] * 1000)));
          if (p.holes) p.holes.forEach(h => h.forEach(q => values.push(Math.round(q[0] * 1000), Math.round(q[1] * 1000))));
          if (p.type === "line") values.push(p.x1, p.y1, p.x2, p.y2);
        });
      });
      return hashAnalysisValues(values);
    }

    function isInsideSiteAnalysisArea(sx, sy) {
      const limit = 48.0;
      if (state.siteClipShape === "circle") return sx * sx + sy * sy <= limit * limit;
      return Math.abs(sx) <= limit && Math.abs(sy) <= limit;
    }

    let contourDEM=null,contourInterval;
    function invalidateTerrainCaches() {
      terrainFrame=null;drapedTextureCache=null;
      if(terrainGPU)terrainGPU.source=null;
      // Visibility, shadows and presentation styles leave contour paths
      // intact. Clearing them here used to silently drop them from CAD.
      if(contourDEM!==state.terrain.heightsM||contourInterval!==state.terrain.contourIntervalM)
        recomputeContours();
      cachedSlopeData = null;
      cachedHydro = null;
      cachedFloodGrid = null;
      cachedFloodKey = "";
      cachedFloodRiskBldgs = new Set();
      cachedSolar = null;
      cachedSolarKey = "";
      cachedWindGrid = null;
      cachedWindKey = "";
      cachedTerrainTexKey = "";
    }

    function invalidateRoadCache() {
      cachedRoadUnion = null;
      groundBucketCache=null;drapedTextureCache=null;
    }

    // A DEM is not bathymetry. Use one robust surface estimate only for
    // nodes whose entire triangle fan is inside a mapped still-water body.
    // Keep the original observations, all shore/island nodes and conflicts.
    function stillWaterLevels(grid,n,layers){
      const step=100/(n-1),limit2=2*step*step,original=[],estimates=[];
      const assigned=new Set();
      for(const l of layers)if(l.kind==="water")for(const p of l.primitives){
        if(p.type!=="poly"||!p.sourceIds?.includes("osm")||p.estimatedCover||p.generalized||
           !/^(lake|pond|fishpond|reservoir|retention_pond|artificial_lake|quarry_lake|boating_lake)$/.test(p.waterType))continue;
        const rings=[p.points,...(p.holes||[])];
        let x0=50,x1=-50,y0=50,y1=-50;
        for(const [x,y] of p.points){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
        if(Math.min(x1-x0,y1-y0)<3*step)continue;
        const farFromEdge=(x,y)=>rings.every(r=>r.every(([u,v],i)=>{
          const q=r[(i+1)%r.length],dx=q[0]-u,dy=q[1]-v;
          const t=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1),0,1);
          return (x-u-t*dx)**2+(y-v-t*dy)**2>limit2;
        }));
        const nodes=[];
        for(let j=1;j<n-1;j++){
          const y=j*step-50;if(y<=y0+step||y>=y1-step)continue;
          for(let i=1;i<n-1;i++){
            const x=i*step-50;if(x<=x0+step||x>=x1-step)continue;
            if(pointInPoly(x,y,p.points)&&!(p.holes||[]).some(h=>pointInPoly(x,y,h))&&farFromEdge(x,y))nodes.push(j*n+i);
          }
        }
        if(nodes.length<5||nodes.some(k=>assigned.has(k)))continue;
        const zs=nodes.map(k=>grid[k]).sort((a,b)=>a-b);
        const level=zs[Math.floor(zs.length/2)];
        // Large internal relief may be a misclassification or a vertical
        // datum problem. Do not level conflicting evidence.
        if(zs.at(-1)-zs[0]>2){
          estimates.push({source:p.sourceRef,status:"conflicting",nodes:nodes.length});continue;
        }
        for(const k of nodes){
          assigned.add(k);
          if(grid[k]!==level){original.push([k,grid[k]]);grid[k]=level;}
        }
        estimates.push({source:p.sourceRef,status:"estimated",levelM:level,nodes:nodes.length});
      }
      return {original,estimates};
    }

    function finalizeTerrainGrid(heightsM, N, sourceLabel, mode = "custom") {
      if (!Number.isInteger(N) || N < 3 || !heightsM || heightsM.length !== N * N) throw new Error("Terrain grid dimensions are invalid.");
      let validCount = 0, minM = Infinity, maxM = -Infinity;
      for (let i = 0; i < heightsM.length; i++) {
        const v = heightsM[i];
        if (Number.isFinite(v)) { validCount++; if (v < minM) minM = v; if (v > maxM) maxM = v; }
      }
      if (validCount < Math.max(9, Math.floor(heightsM.length * 0.75))) throw new Error("Terrain grid contains too many missing elevation samples.");
      if (validCount !== heightsM.length) {
        // Restore isolated holes from bracketing observations only. Never
        // flatten an edge or large void to the median of the entire site.
        const source=heightsM;
        heightsM=Array.from(source,(v,i)=>{
          if(Number.isFinite(v))return v;
          const x=i%N,y=Math.floor(i/N),samples=[];
          for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
            if(x<Math.abs(dx)||x+Math.abs(dx)>=N||y<Math.abs(dy)||y+Math.abs(dy)>=N)continue;
            const d=dy*N+dx,a=source[i-d],b=source[i+d];
            if(Number.isFinite(a)&&Number.isFinite(b))samples.push((a+b)/2);
          }
          if(!samples.length)throw Error("Elevation gap lacks local support. Use another elevation source.");
          return samples.reduce((a,b)=>a+b,0)/samples.length;
        });
      }
      if (!Number.isFinite(minM)) { minM = 0; maxM = 0; }
      state.terrain.interpolatedNodes=N*N-validCount;
      state.terrain.gridSize = N;
      document.getElementById("sel-topo-res").value=String(N);
      state.terrain.heightsM = Array.from(heightsM, v => Math.round(v * 100) / 100);
      document.getElementById("chk-topo-enable").checked = state.terrain.enabled;
      state.terrain.stillWater=mode==="real"?stillWaterLevels(state.terrain.heightsM,N,state.layers):null;
      minM=Infinity;maxM=-Infinity;
      for(const h of state.terrain.heightsM){minM=Math.min(minM,h);maxM=Math.max(maxM,h);}
      state.terrain.minM = minM;
      state.terrain.maxM = maxM;
      state.terrain.sourceLabel = sourceLabel;
      state.terrain.mode = mode;

      document.getElementById("analysis-quality-note").textContent=mode==="real"?"Site elevation loaded. Screening estimates only.":"Synthetic elevation for presentation tests.";
      if(state.terrain.stillWater?.original.length)
        document.getElementById("analysis-quality-note").textContent+=" Still-water interior levels are DEM estimates.";
      const relief = Math.max(5, maxM - minM);
      const slFlood = document.getElementById("sl-flood-lvl");
      slFlood.max = Math.max(10, Math.ceil(relief * 1.15));
      if (state.floodLevelM > Number(slFlood.max)) state.floodLevelM = Number(slFlood.max) * 0.35;
      slFlood.value = state.floodLevelM;
      document.getElementById("val-flood-lvl").textContent = `+${Number(state.floodLevelM).toFixed(2)}m`;

      invalidateTerrainCaches();
      recomputeSlopeAspect();
      recomputeHydrology();
      recomputeFloodRisk();
      updateTerrainReadouts();
      updateExportStats();
    }

    function updateTerrainReadouts() {
      const t = state.terrain;
      document.getElementById("topo-source-tag").textContent = t.sourceLabel;
      document.getElementById("st-elev-min").textContent = `${t.minM.toFixed(1)}m`;
      document.getElementById("st-elev-max").textContent = `${t.maxM.toFixed(1)}m`;
      document.getElementById("st-elev-rel").textContent = `${(t.maxM - t.minM).toFixed(1)}m`;

      if (cachedSlopeData) {
        document.getElementById("st-slope-ok").textContent = `${cachedSlopeData.buildablePct.toFixed(0)}%`;
        document.getElementById("st-slope-avg").textContent = `${cachedSlopeData.avgSlope.toFixed(1)}°`;
        document.getElementById("st-aspect-opt").textContent = cachedSlopeData.slopedCount < 4 ? "Mostly flat" : `${cachedSlopeData.optimalAspectPct.toFixed(0)}%`;
      } else {
        document.getElementById("st-slope-ok").textContent = "—";
        document.getElementById("st-slope-avg").textContent = "—";
        document.getElementById("st-aspect-opt").textContent = "—";
      }
    }

    function generateProceduralTerrain(mode = "coastal", gridSize = null) {
      activeDemRequestId++;
      const N = gridSize || state.terrain.gridSize || 25;
      const arr = new Float32Array(N * N);
      const scaleM = Math.max(10, (state.siteRadiusM || 120) * 0.11);

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const u = c / (N - 1), v = r / (N - 1);
          const x = u * 2 - 1, y = v * 2 - 1;
          let h = 0;
          if (mode === "flat") {
            h = 0;
          } else if (mode === "coastal") {
            const slope = Math.max(0, (0.76 - v) * 0.92);
            const ridge = 0.24 * Math.sin(u * Math.PI * 2.1 + 0.4) * Math.cos(v * Math.PI * 1.6);
            const swell = 0.16 * Math.exp(-((x + 0.42) ** 2 + (y + 0.4) ** 2) * 3.0);
            // Natural slight inland pocket behind subtle berm to showcase connected flood vs pluvial!
            const berm = 0.14 * Math.exp(-((y - 0.18) ** 2) * 28);
            const pocket = -0.10 * Math.exp(-((x - 0.35) ** 2 * 10 + (y + 0.05) ** 2 * 14));
            h = Math.max(0, (slope + ridge + swell + berm + pocket) * scaleM);
          } else if (mode === "valley") {
            const channel = Math.abs(y - 0.12 * Math.sin(x * Math.PI * 1.4));
            h = (Math.pow(channel, 1.35) * 0.95 + 0.16 * Math.sin(x * 3.8) * Math.cos(y * 3.2)) * scaleM;
          } else if (mode === "ridge") {
            h = (
              0.75 * Math.exp(-((x - 0.15) ** 2 * 1.8 + (y + 0.15) ** 2 * 3.5))
              + 0.45 * Math.exp(-((x + 0.6) ** 2 * 2.8 + (y - 0.45) ** 2 * 2.8))
              + 0.18 * Math.sin(x * 4.5 + y * 2.5)
            ) * scaleM * 1.35;
          } else {
            h = ((u * 0.45 + (1 - v) * 0.72) + 0.08 * Math.sin(u * 5) * Math.sin(v * 5)) * scaleM;
          }
          arr[r * N + c] = h;
        }
      }
      const labels = { coastal: "Coastal Valley", valley: "River Basin", ridge: "Hill & Ridge", slope: "Gentle Slope", flat: "Flat Datum" };
      finalizeTerrainGrid(arr, N, labels[mode] || "Procedural", mode);
      document.getElementById("analysis-quality-note").textContent = "Procedural terrain is synthetic and useful for testing map presentation. Use a real DEM for site-specific slope, flood, solar and wind screening.";
    }

    // Precision terrain. Only accept a north-up, georeferenced Float32 grid.
    // Reject unsupported encodings and partial sites before changing the scene.
    const regionalDEMCache=new Map();
    function demRegion(lat,lon){
      if(lat>=49.943&&lat<=55.816&&lon>=-6.236&&lon<=2.072)return "ea";
      if(lat>=24.4&&lat<=49.4&&lon>=-125&&lon<=-66.9)return "usgs";
      return "";
    }
    function adaptiveDEMSize(radius,region){
      return region?(radius<=75?41:65):(radius<=150?25:radius<=450?33:radius<=1000?41:65);
    }
    function decodeElevationTIFF(bytes,n,bounds){
      const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      const le=d.getUint16(0)===0x4949;
      const u16=i=>d.getUint16(i,le),u32=i=>d.getUint32(i,le);
      if((!le&&u16(0)!==0x4d4d)||u16(2)!==42)throw Error("Expected TIFF");
      const start=u32(4),count=u16(start),tags=new Map();
      if(count>256)throw Error("Invalid TIFF directory");
      for(let i=0;i<count;i++){
        const p=start+2+12*i,id=u16(p),type=u16(p+2),len=u32(p+4);
        if(![256,257,258,259,273,274,277,278,279,317,339,33550,33922,34735].includes(id))continue;
        const stride=({3:2,4:4,12:8})[type];
        if(!stride||len>1024)throw Error("Invalid TIFF tag");
        const off=len*stride<=4?p+8:u32(p+8);
        tags.set(id,Array.from({length:len},(_,j)=>type===3?u16(off+j*2):type===4?u32(off+j*4):d.getFloat64(off+j*8,le)));
      }
      const val=k=>tags.get(k)?.[0];
      if(val(256)!==n||val(257)!==n||val(258)!==32||val(339)!==3||
         [259,274,277,317].some(k=>(val(k)??1)!==1))throw Error("Unsupported DEM encoding");
      const scale=tags.get(33550),tie=tags.get(33922),keys=tags.get(34735)||[];
      const key=id=>{for(let i=4;i+3<keys.length;i+=4)if(keys[i]===id&&keys[i+1]===0)return keys[i+3];};
      const [w,s,e,north]=bounds,dx=(e-w)/n,dy=(north-s)/n;
      if(!scale||!tie||key(2048)!==4326||key(3072)||key(1025)===2||
         !(Math.abs(scale[0]-dx)<dx*.001&&Math.abs(scale[1]-dy)<dy*.001&&
           Math.abs(tie[3]-tie[0]*scale[0]-w)<dx*.1&&Math.abs(tie[4]+tie[1]*scale[1]-north)<dy*.1))
        throw Error("Grid alignment mismatch");
      const out=new Float32Array(n*n),rows=val(278)??n;
      if(!rows)throw Error("Invalid strip");
      for(let r=0;r<n;r++){
        const strip=Math.floor(r/rows),offset=tags.get(273)?.[strip],length=tags.get(279)?.[strip];
        if(!offset||!(length>=(r%rows+1)*n*4))throw Error("Incomplete DEM");
        for(let c=0;c<n;c++){
          const z=d.getFloat32(offset+((r%rows)*n+c)*4,le);
          if(!(z>=-200&&z<=6500))throw Error("Missing elevation");
          out[r*n+c]=z;
        }
      }
      return out;
    }
    async function regionalDEM(region,lat,lon,dLat,dLon,n){
      // Sample at mesh nodes, including the outer rim. Pixel bounds extend half a cell.
      const dx=dLon*n/(n-1),dy=dLat*n/(n-1),bounds=[lon-dx,lat-dy,lon+dx,lat+dy];
      const key=JSON.stringify([region,bounds,n]),cached=regionalDEMCache.get(key);
      if(cached&&Date.now()-cached.time<300000)return cached.grid;
      const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),6500);
      try{
        let url;
        if(region==="usgs"){
          url="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?"+new URLSearchParams({
            bbox:bounds.join(","),bboxSR:"4326",imageSR:"4326",size:n+","+n,adjustAspectRatio:"false",
            renderingRule:JSON.stringify({rasterFunction:"None"}),interpolation:"RSP_BilinearInterpolation",pixelType:"F32",format:"tiff",compression:"NONE",f:"image"
          });
        }else{
          const base="https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs?";
          const xml=await boundedPayload(base+"service=WCS&version=1.0.0&request=GetCapabilities",ctrl.signal,3500,"arrayBuffer",512000);
          const doc=new DOMParser().parseFromString(new TextDecoder().decode(xml),"application/xml");
          const offers=Array.from(doc.getElementsByTagNameNS("*","CoverageOfferingBrief"));
          const name=offers.map(o=>o.getElementsByTagNameNS("*","name")[0]?.textContent.trim()).find(v=>/dtm/i.test(v)&&/1m/i.test(v)&&! /(?:10|2)m/i.test(v));
          if(!name)throw Error("No matching DTM");
          url=base+new URLSearchParams({service:"WCS",version:"1.0.0",request:"GetCoverage",coverage:name,
            crs:"EPSG:4326",response_crs:"EPSG:4326",bbox:bounds.join(","),width:n,height:n,format:"GeoTIFF"});
        }
        const grid=decodeElevationTIFF(await boundedPayload(url,ctrl.signal,6000,"arrayBuffer",1048576),n,bounds);
        if(regionalDEMCache.size>=4)regionalDEMCache.delete(regionalDEMCache.keys().next().value);
        regionalDEMCache.set(key,{time:Date.now(),grid});
        return grid;
      }finally{clearTimeout(timeout);}
    }
    function sampleTerrarium(data,width,height,x,y){
      x=clamp(x-.5,0,width-1);y=clamp(y-.5,0,height-1);
      const a=Math.floor(x),b=Math.floor(y),tx=x-a,ty=y-b;
      function z(i,j){
        const k=(Math.min(j,height-1)*width+Math.min(i,width-1))*4;
        if(data[k+3]!==255)throw Error("Missing elevation pixel");
        return data[k]*256+data[k+1]+data[k+2]/256-32768;
      }
      return (1-ty)*((1-tx)*z(a,b)+tx*z(a+1,b))+ty*((1-tx)*z(a,b+1)+tx*z(a+1,b+1));
    }
    async function fetchRealDEM(lat = state.geoLat, lon = state.geoLon, radiusM = state.siteRadiusM || 500, gridSize = null) {
      const region=demRegion(lat,lon);
      const N=gridSize||(document.getElementById("auto-dem-grid").checked?adaptiveDEMSize(radiusM,region):state.terrain.gridSize||25);
      const detail=N+"×"+N+" mesh · "+(radiusM*100/48/(N-1)).toFixed(1)+" m node spacing";
      let fallback="";
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        setDemStatus("Invalid coordinates for DEM fetch.", "err"); return false;
      }
      const requestId = ++activeDemRequestId;
      const isCurrent = () => requestId === activeDemRequestId && Math.abs(state.geoLat - lat) < 1e-6 && Math.abs(state.geoLon - lon) < 1e-6 && Math.abs(state.siteRadiusM - radiusM) < 0.5;
      setDemStatus(`Fetching real DEM (${N}×${N})...`);
      const dLat = (radiusM * 50 / 48) / 111320;
      const dLon = (radiusM * 50 / 48) / (111320 * Math.cos((lat * Math.PI) / 180));
      const north = lat + dLat, south = lat - dLat, west = lon - dLon, east = lon + dLon;

      if(region){
        const label=region==="ea"?"EA LiDAR DTM 2022":"USGS 3DEP";
        try{
          const grid=await regionalDEM(region,lat,lon,dLat,dLon,N);
          if(!isCurrent())return false;
          finalizeTerrainGrid(grid,N,label,"real");
          setDemStatus(label+" · "+detail+" · "+state.terrain.minM.toFixed(1)+"–"+state.terrain.maxM.toFixed(1)+" m","ok");
          renderScene();return true;
        }catch{
          if(!isCurrent())return false;
          fallback=label+" unavailable or incompatible. ";
        }
      }
      try {
        const latToY = (la, z) => ((1 - Math.log(Math.tan((la * Math.PI) / 180) + 1 / Math.cos((la * Math.PI) / 180)) / Math.PI) / 2) * (2 ** z);
        const lonToX = (lo, z) => ((lo + 180) / 360) * (2 ** z);
        if(north>85.0511 || south< -85.0511)throw new Error("Outside Mercator elevation coverage");
        // Include neighbours when a sample straddles a tile edge.
        const low=u=>Math.floor(u-.5/256),high=u=>Math.floor(u+.5/256);
        let zoom = 14;
        while(zoom>5 && (high(lonToX(east,zoom))-low(lonToX(west,zoom))+1)*(high(latToY(south,zoom))-low(latToY(north,zoom))+1)>9)zoom--;
        const txMin = low(lonToX(west, zoom)), txMax = high(lonToX(east, zoom));
        const tyMin = low(latToY(north, zoom)), tyMax = high(latToY(south, zoom));
        const cols = txMax - txMin + 1, rows = tyMax - tyMin + 1;
        if (cols * rows > 9) throw new Error("Too many tiles");

        const off = document.createElement("canvas");
        off.width = cols * 256; off.height = rows * 256;
        const octx = off.getContext("2d");
        const loadTile = (tx, ty) => new Promise((resolve, reject) => {
          const img = new Image(); img.crossOrigin = "anonymous";
          const timer = setTimeout(() => reject(new Error("Tile timeout")), 8000);
          img.onload = () => { clearTimeout(timer); resolve({ img, tx, ty }); };
          img.onerror = () => { clearTimeout(timer); reject(new Error("Tile error")); };
          img.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${((tx%(2**zoom))+(2**zoom))%(2**zoom)}/${ty}.png`;
        });
        const tiles = await Promise.all(Array.from({ length: rows }, (_, ry) => Array.from({ length: cols }, (_, cx) => loadTile(txMin + cx, tyMin + ry))).flat());
        if (!isCurrent()) return false;
        tiles.forEach(t => octx.drawImage(t.img, (t.tx - txMin) * 256, (t.ty - tyMin) * 256));
        const imgData = octx.getImageData(0, 0, off.width, off.height).data;

        const out = new Float32Array(N * N);
        for (let r = 0; r < N; r++) {
          const la = north - (r / (N - 1)) * (north - south);
          const py=(latToY(la,zoom)-tyMin)*256;
          for(let c=0;c<N;c++){
            const lo=west+c/(N-1)*(east-west);
            out[r*N+c]=sampleTerrarium(imgData,off.width,off.height,(lonToX(lo,zoom)-txMin)*256,py);
          }
        }
        if (!isCurrent()) return false;
        finalizeTerrainGrid(out, N, `Terrarium z${zoom}`, "real");
        setDemStatus(`${fallback}Terrarium z${zoom} · ${detail} (${state.terrain.minM.toFixed(1)}–${state.terrain.maxM.toFixed(1)}m ASL, Δ${(state.terrain.maxM - state.terrain.minM).toFixed(1)}m)`, "ok");
        renderScene(); showToast("Loaded real 3D topography DEM");
        return true;
      } catch (err) {
        if (!isCurrent()) return false;
      }

      try {
        const G = 10, lats = [], lons = [];
        for (let r = 0; r < G; r++) {
          const la = north - (r / (G - 1)) * (north - south);
          for (let c = 0; c < G; c++) { lats.push(la.toFixed(5)); lons.push(wrapLon(west + (c / (G - 1)) * (east - west)).toFixed(5)); }
        }
        const res = await fetchWithTimeout(`https://api.open-meteo.com/v1/elevation?latitude=${lats.join(",")}&longitude=${lons.join(",")}`, {}, 9000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!Array.isArray(json.elevation) || json.elevation.length < G * G || json.elevation.slice(0,G*G).some(v=>!Number.isFinite(v))) throw new Error("Empty DEM");
        if (!isCurrent()) return false;
        const out = new Float32Array(N * N);
        for (let r = 0; r < N; r++) {
          const fy = (r / (N - 1)) * (G - 1), y0 = Math.min(G - 2, Math.floor(fy)), ty = fy - y0;
          for (let c = 0; c < N; c++) {
            const fx = (c / (N - 1)) * (G - 1), x0 = Math.min(G - 2, Math.floor(fx)), tx = fx - x0;
            out[r * N + c] = (json.elevation[y0 * G + x0] * (1 - tx) + json.elevation[y0 * G + x0 + 1] * tx) * (1 - ty)
              + (json.elevation[(y0 + 1) * G + x0] * (1 - tx) + json.elevation[(y0 + 1) * G + x0 + 1] * tx) * ty;
          }
        }
        finalizeTerrainGrid(out, N, "Open-Meteo DEM", "real");
        setDemStatus(`${fallback}Open-Meteo · 10×10 source · ${detail} (${state.terrain.minM.toFixed(1)}–${state.terrain.maxM.toFixed(1)}m)`, "ok");
        renderScene(); showToast("Loaded real 3D topography (Open-Meteo)");
        return true;
      } catch (err) {
        if (!isCurrent()) return false;
        setDemStatus(`DEM fetch unavailable offline (${err.message}).`, "err");
        return false;
      }
    }

    function sampleTerrainM(sx, sy) {
      const t = state.terrain;
      if (!t.heightsM || !t.heightsM.length) return 0;
      const N = t.gridSize;
      const u = clamp((sx + 50) / 100, 0, 1) * (N - 1);
      const v = clamp((sy + 50) / 100, 0, 1) * (N - 1);
      const c0 = Math.min(N - 2, Math.floor(u)), tc = u - c0;
      const r0 = Math.min(N - 2, Math.floor(v)), tr = v - r0;
      const h = t.heightsM;
      const a=h[r0*N+c0], b=h[r0*N+c0+1], c=h[(r0+1)*N+c0+1], d=h[(r0+1)*N+c0];
      // Match the actual NW–SE mesh diagonal exactly. Bilinear interpolation
      // diverges substantially on saddle-shaped cells and exaggerated relief.
      return tc>=tr ? a+(b-a)*tc+(c-b)*tr : a+(d-a)*tr+(c-d)*tc;
    }

    function sampleTerrainSlabZ(sx, sy) {
      const t = state.terrain;
      if (!t.enabled || !t.heightsM) return 0;
      return ((sampleTerrainM(sx, sy) - t.minM) * (t.reliefScale ?? 1.0)) / getMetersPerSlab();
    }

    function gridNodeSlabZ(r, c) {
      const t = state.terrain;
      if (!t.enabled || !t.heightsM) return 0;
      return ((t.heightsM[r * t.gridSize + c] - t.minM) * (t.reliefScale ?? 1.0)) / getMetersPerSlab();
    }

    // Physical terrain coordinate for solar and wind analysis. Vertical
    // exaggeration is a drafting aid only and must not alter analytical results.
    function sampleTerrainPhysicalSlabZ(sx, sy) {
      const t = state.terrain;
      if (!t.heightsM) return 0;
      return (sampleTerrainM(sx, sy) - t.minM) / getMetersPerSlab();
    }

    function gridNodePhysicalSlabZ(r, c) {
      const t = state.terrain;
      if (!t.heightsM) return 0;
      return (t.heightsM[r * t.gridSize + c] - t.minM) / getMetersPerSlab();
    }

    function recomputeContours() {
      cachedContours = [];
      const t = state.terrain;
      contourDEM=t.heightsM;contourInterval=t.contourIntervalM;
      if (!t.heightsM || !t.heightsM.length) return;
      const N = t.gridSize, iv = Math.max(0.5, Number(t.contourIntervalM) || 2), rel = t.maxM - t.minM;
      if (rel < iv * 0.25) return;
      const effIv = rel / iv > 40 ? Math.ceil(rel / 30) : iv;
      const startLv = Math.ceil(t.minM / effIv) * effIv, endLv = Math.floor(t.maxM / effIv) * effIv;
      const h = t.heightsM, cell = 100 / (N - 1);
      const interp = (xA, yA, vA, xB, yB, vB, lv) => {
        const d = vB - vA, frac = Math.abs(d) < 1e-8 ? 0.5 : clamp((lv - vA) / d, 0, 1);
        return [xA + (xB - xA) * frac, yA + (yB - yA) * frac];
      };
      for (let lv = startLv; lv <= endLv + 1e-6; lv += effIv) {
        const major = Math.abs(Math.round(lv / effIv) % 5) === 0;
        for (let r = 0; r < N - 1; r++) {
          const y0 = -50 + r * cell, y1 = y0 + cell;
          for (let c = 0; c < N - 1; c++) {
            const x0 = -50 + c * cell, x1 = x0 + cell;
            const v0 = h[r * N + c], v1 = h[r * N + c + 1], v2 = h[(r + 1) * N + c + 1], v3 = h[(r + 1) * N + c];
            const pts = [];
            if ((v0 < lv) !== (v1 < lv)) pts.push(interp(x0, y0, v0, x1, y0, v1, lv));
            if ((v1 < lv) !== (v2 < lv)) pts.push(interp(x1, y0, v1, x1, y1, v2, lv));
            if ((v2 < lv) !== (v3 < lv)) pts.push(interp(x1, y1, v2, x0, y1, v3, lv));
            if ((v3 < lv) !== (v0 < lv)) pts.push(interp(x0, y1, v3, x0, y0, v0, lv));
            if (pts.length === 2) cachedContours.push({ x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1], elev: lv, major });
            else if (pts.length === 4) {
              cachedContours.push({ x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1], elev: lv, major });
              cachedContours.push({ x1: pts[2][0], y1: pts[2][1], x2: pts[3][0], y2: pts[3][1], elev: lv, major });
            }
          }
        }
      }
    }

    /** GIS-standard Horn 3x3 slope, downslope aspect and physical surface normals. */
    function recomputeSlopeAspect() {
      const t = state.terrain;
      if (!t.heightsM || !Number.isInteger(t.gridSize) || t.heightsM.length !== t.gridSize * t.gridSize) { cachedSlopeData = null; return; }
      const N = t.gridSize, h = t.heightsM;
      const cellM = (100 / (N - 1)) * getMetersPerSlab();
      const at = (r, c) => h[clamp(r, 0, N - 1) * N + clamp(c, 0, N - 1)];
      const nodeSlopes = new Float32Array(N * N), nodeAspects = new Float32Array(N * N), nodeNormals = new Array(N * N);
      let sumS = 0, maxS = 0, buildable = 0, optAspect = 0, validCount = 0, slopedCount = 0;
      const northHemi = (state.geoLat ?? 50) >= 0;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const nw = at(r - 1, c - 1), n = at(r - 1, c), ne = at(r - 1, c + 1);
        const w = at(r, c - 1), e = at(r, c + 1), sw = at(r + 1, c - 1), south = at(r + 1, c), se = at(r + 1, c + 1);
        const dzdx = ((ne + 2 * e + se) - (nw + 2 * w + sw)) / (8 * cellM);
        const dzdSouth = ((sw + 2 * south + se) - (nw + 2 * n + ne)) / (8 * cellM);
        const dzdNorth = -dzdSouth;
        const grad = Math.hypot(dzdx, dzdNorth);
        const slopeDeg = Math.atan(grad) * 180 / Math.PI;
        const aspectDeg = (Math.atan2(-dzdx, -dzdNorth) * 180 / Math.PI + 360) % 360;
        const i = r * N + c;
        nodeSlopes[i] = slopeDeg; nodeAspects[i] = aspectDeg;
        // Physical normals are deliberately not multiplied by the visual relief slider.
        const nx = -dzdx, ny = -dzdSouth, nz = 1, nl = Math.hypot(nx, ny, nz) || 1;
        nodeNormals[i] = [nx / nl, ny / nl, nz / nl];
        // Ignore the outer DEM ring in summary statistics: its duplicated edge
        // samples make Horn gradients artificially gentle.
        const sx = -50 + c * (100 / (N - 1)), sy = -50 + r * (100 / (N - 1));
        if (r === 0 || c === 0 || r === N - 1 || c === N - 1 || !isInsideSiteAnalysisArea(sx, sy)) continue;
        validCount++; sumS += slopeDeg; maxS = Math.max(maxS, slopeDeg);
        if (slopeDeg < 10) buildable++;
        if (slopeDeg >= 2) {
          slopedCount++;
          const isSunFacing = northHemi ? (aspectDeg >= 135 && aspectDeg <= 225) : (aspectDeg >= 315 || aspectDeg <= 45);
          if (isSunFacing) optAspect++;
        }
      }
      cachedSlopeData = {
        nodeSlopes, nodeAspects, nodeNormals,
        avgSlope: validCount ? sumS / validCount : 0,
        maxSlope: maxS,
        buildablePct: validCount ? (buildable / validCount) * 100 : 100,
        optimalAspectPct: slopedCount ? (optAspect / slopedCount) * 100 : 0,
        slopedCount, validCount
      };
    }

    /** Lightweight Binary Min-Heap for Barnes Priority-Flood depression filling. */
    class MinHeap {
      constructor() { this.a = []; }
      push(item) {
        const a = this.a; a.push(item);
        let i = a.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (a[p].val <= a[i].val) break;
          [a[p], a[i]] = [a[i], a[p]]; i = p;
        }
      }
      pop() {
        const a = this.a; if (!a.length) return null;
        const top = a[0], last = a.pop();
        if (a.length) {
          a[0] = last; let i = 0;
          while (true) {
            let l = i * 2 + 1, r = l + 1, sm = i;
            if (l < a.length && a[l].val < a[sm].val) sm = l;
            if (r < a.length && a[r].val < a[sm].val) sm = r;
            if (sm === i) break;
            [a[i], a[sm]] = [a[sm], a[i]]; i = sm;
          }
        }
        return top;
      }
      get size() { return this.a.length; }
    }

    const D8_DR = [-1, -1, 0, 1, 1, 1, 0, -1];
    const D8_DC = [0, 1, 1, 1, 0, -1, -1, -1];
    const D8_DIST = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];

    /**
     * Real Hydrological Analysis Engine:
     * 1. Barnes Priority-Flood depression filling -> true topological sinkDepth (m)
     * 2. D8 steepest-descent flow direction
     * 3. Upstream flow accumulation (drainage area in m²)
     * 4. Topographic Wetness Index: TWI = ln(a / tan β)
     * 5. Natural drainage channel segment extraction
     */
    function recomputeHydrology() {
      const t = state.terrain;
      if (!t.heightsM || !t.heightsM.length || t.heightsM.length !== t.gridSize * t.gridSize) { cachedHydro = null; return; }
      if (!cachedSlopeData) recomputeSlopeAspect();
      const N = t.gridSize, total = N * N, raw = t.heightsM;
      const cell = 100 / (N - 1), cellM = cell * getMetersPerSlab(), cellAreaM2 = cellM * cellM;
      const filled = new Float32Array(total), parent = new Int32Array(total).fill(-1), visitOrder = new Int32Array(total).fill(-1);
      const inside = new Uint8Array(total), boundary = new Uint8Array(total), closed = new Uint8Array(total), heap = new MinHeap();
      const insideIndices = [];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const i = r * N + c, x = -50 + c * cell, y = -50 + r * cell;
        if (isInsideSiteAnalysisArea(x, y)) { inside[i] = 1; insideIndices.push(i); }
      }
      if (!insideIndices.length) { cachedHydro = null; return; }

      // A cell is an outlet if any D8 neighbour lies outside the selected site
      // footprint. This handles square and circular catchments consistently.
      for (const i of insideIndices) {
        const r = Math.floor(i / N), c = i % N;
        for (let k = 0; k < 8; k++) {
          const nr = r + D8_DR[k], nc = c + D8_DC[k];
          if (nr < 0 || nr >= N || nc < 0 || nc >= N || !inside[nr * N + nc]) { boundary[i] = 1; break; }
        }
      }

      let orderCounter = 0;
      const pushSeed = idx => {
        if (closed[idx]) return;
        filled[idx] = raw[idx]; closed[idx] = 1;
        visitOrder[idx] = orderCounter++;
        heap.push({ idx, val: filled[idx] });
      };
      insideIndices.forEach(i => { if (boundary[i]) pushSeed(i); });
      // Defensive fallback for a tiny/degenerate mask with no detected boundary.
      if (!heap.size) pushSeed(insideIndices[0]);

      // Barnes Priority-Flood, restricted to the selected site mask.
      while (heap.size > 0) {
        const cur = heap.pop(), r = Math.floor(cur.idx / N), c = cur.idx % N;
        for (let k = 0; k < 8; k++) {
          const nr = r + D8_DR[k], nc = c + D8_DC[k];
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
          const ni = nr * N + nc;
          if (!inside[ni] || closed[ni]) continue;
          closed[ni] = 1;
          filled[ni] = Math.max(raw[ni], cur.val);
          parent[ni] = cur.idx;
          visitOrder[ni] = orderCounter++;
          heap.push({ idx: ni, val: filled[ni] });
        }
      }

      const sinkDepth = new Float32Array(total);
      for (const i of insideIndices) sinkDepth[i] = Math.max(0, filled[i] - raw[i]);

      const flowDir = new Int32Array(total).fill(-1);
      for (const idx of insideIndices) {
        if (boundary[idx]) continue; // outflow leaves the catchment here
        const r = Math.floor(idx / N), c = idx % N, z = filled[idx];
        let bestDrop = 0, bestTo = -1;
        for (let k = 0; k < 8; k++) {
          const nr = r + D8_DR[k], nc = c + D8_DC[k];
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
          const ni = nr * N + nc;
          if (!inside[ni]) continue;
          const drop = (z - filled[ni]) / (D8_DIST[k] * cellM);
          if (drop > bestDrop + 1e-9) { bestDrop = drop; bestTo = ni; }
        }
        // Flat cells follow their flood-parent pointer. Priority-Flood visit order
        // guarantees that this fallback is acyclic and remains inside the site.
        const p = parent[idx];
        flowDir[idx] = bestTo >= 0 ? bestTo : (p >= 0 && inside[p] ? p : -1);
      }

      // Route accumulated area from upstream to downstream. Equal-height cells
      // are processed in reverse flood order so parent cells receive flow later.
      const order = [...insideIndices].sort((a, b) => (filled[b] - filled[a]) || (visitOrder[b] - visitOrder[a]));
      const accumM2 = new Float32Array(total);
      insideIndices.forEach(i => { accumM2[i] = cellAreaM2; });
      for (const i of order) {
        const to = flowDir[i];
        if (to >= 0 && inside[to]) accumM2[to] += accumM2[i];
      }

      const twi = new Float32Array(total);
      let maxAccum = cellAreaM2, twiMin = Infinity, twiMax = -Infinity;
      for (const i of insideIndices) {
        maxAccum = Math.max(maxAccum, accumM2[i]);
        const specificArea = accumM2[i] / cellM;
        const slopeRad = (cachedSlopeData ? cachedSlopeData.nodeSlopes[i] : 2) * Math.PI / 180;
        const tanB = Math.max(0.008, Math.tan(slopeRad));
        const val = Math.log(Math.max(1, specificArea / tanB));
        twi[i] = val; twiMin = Math.min(twiMin, val); twiMax = Math.max(twiMax, val);
      }
      if (!Number.isFinite(twiMin)) twiMin = twiMax = 0;

      const threshold = Math.max(cellAreaM2 * 6, maxAccum * 0.06), streams = [];
      for (const i of insideIndices) {
        const to = flowDir[i];
        if (to < 0 || !inside[to] || accumM2[i] < threshold) continue;
        const r1 = Math.floor(i / N), c1 = i % N, r2 = Math.floor(to / N), c2 = to % N;
        streams.push({
          x1: -50 + c1 * cell, y1: -50 + r1 * cell,
          x2: -50 + c2 * cell, y2: -50 + r2 * cell,
          weight: clamp(Math.log(accumM2[i] / threshold + 1) * 0.9 + 0.8, 0.8, 3.0)
        });
      }
      cachedHydro = { filled, sinkDepth, flowDir, parent, visitOrder, accumM2, twi, twiMin, twiMax, streams, cellAreaM2, inside, boundary, validCells: insideIndices.length };
    }

    /** Rasterizes which DEM cells intersect the OSM/sample water layer (real seed cells!). */
    function getWaterSeedMask(N) {
      const mask = new Uint8Array(N * N);
      const cell = 100 / (N - 1);
      const waterLayers = state.layers.filter(l => l.visible && l.kind === "water");
      if (!waterLayers.length) return { mask, hasWater: false };
      let count = 0;
      for (let r = 0; r < N; r++) {
        const sy = -50 + r * cell;
        for (let c = 0; c < N; c++) {
          const sx = -50 + c * cell;
          if(!isInsideSiteAnalysisArea(sx,sy))continue;
          for (const wl of waterLayers) {
            for (const p of wl.primitives) {
              if(p.isCoastline || p.estimatedCover)continue;
              if (p.type === "poly" && p.points && pointInPoly(sx, sy, p.points) && !(p.holes || []).some(h => pointInPoly(sx, sy, h))) {
                mask[r * N + c] = 1; count++; break;
              } else if (p.type === "line") {
                if (distPtToSeg(sx, sy, p.x1, p.y1, p.x2, p.y2) < cell * 0.75) {
                  mask[r * N + c] = 1; count++; break;
                }
              } else if (p.type === "polyline" && Array.isArray(p.points)) {
                const halfWidth = Math.max(cell * 0.75, (Number(p.widthM) || 1.5) / getMetersPerSlab() * 0.5);
                let nearLine = false;
                for (let k = 0; k < p.points.length - 1; k++) if (distPtToSeg(sx, sy, p.points[k][0], p.points[k][1], p.points[k + 1][0], p.points[k + 1][1]) <= halfWidth) { nearLine = true; break; }
                if (nearLine) { mask[r * N + c] = 1; count++; break; }
              }
            }
            if (mask[r * N + c]) break;
          }
        }
      }
      return { mask, hasWater: count > 0 };
    }

    /**
     * Real Flood Risk Computation:
     * - Surge Mode: Hydrologically connected BFS from actual water/coastal seeds ONLY.
     *   Isolated inland basins behind higher berms stay DRY!
     * - Pluvial Mode: Depression ponding depth (Priority-Flood) + TWI runoff scaled by design storm intensity (mm/h).
     */
    function recomputeFloodRisk() {
      const t = state.terrain;
      if (!t.heightsM || !t.heightsM.length || t.heightsM.length !== t.gridSize * t.gridSize) {
        cachedFloodGrid = null; cachedFloodKey = "";
        document.getElementById("st-flood-pct").textContent = "—";
        document.getElementById("st-flood-depth").textContent = "—";
        document.getElementById("st-flood-bldgs").textContent = "—";
        document.getElementById("flood-analysis-note").textContent = "Load a real DEM or generate a terrain model before running flood screening.";
        document.getElementById("flood-risk-badge").textContent = "Terrain needed";
        return;
      }
      if (!cachedHydro) recomputeHydrology();
      const N = t.gridSize, total = N * N, raw = t.heightsM;
      const key = [state.floodMode, Number(state.floodLevelM).toFixed(2), state.rainEventMmH, N,
        getTerrainAnalysisSignature(), getLayerAnalysisSignature(true, true)].join("|");
      if (cachedFloodGrid && cachedFloodKey === key) return;

      const depth = new Float32Array(total), flooded = new Uint8Array(total), isolatedDry = new Uint8Array(total), riskScore = new Float32Array(total);
      const inSite = new Uint8Array(total);
      let validSiteCells = 0, validLandCells = 0;
      const cell = 100 / (N - 1);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const i = r * N + c, x = -50 + c * cell, y = -50 + r * cell;
        if (isInsideSiteAnalysisArea(x, y)) { inSite[i] = 1; validSiteCells++; }
      }
      const { mask: waterSeeds, hasWater } = getWaterSeedMask(N);
      for (let i = 0; i < total; i++) if (inSite[i] && !waterSeeds[i]) validLandCells++;
      let floodedCells = 0, maxDepth = 0, surgeSourceCells = 0;
      let hasMappedWater = hasWater;

      if (state.floodMode === "surge") {
        const waterLevelM = t.minM + Number(state.floodLevelM || 0);
        const queue = [];
        if (hasWater) {
          for (let i = 0; i < total; i++) {
            if (inSite[i] && waterSeeds[i] && raw[i] <= waterLevelM + 0.05) {
              flooded[i] = 1; depth[i] = Math.max(0, waterLevelM - raw[i]); queue.push(i); surgeSourceCells++;
            }
          }
        }
        // Do not seed every low site-edge cell: that previously created a false
        // coastal flood along all four edges even for inland sites with no water.
        let head = 0;
        while (head < queue.length) {
          const cur = queue[head++], r = Math.floor(cur / N), c = cur % N;
          for (let k = 0; k < 8; k++) {
            const nr = r + D8_DR[k], nc = c + D8_DC[k];
            if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
            const ni = nr * N + nc;
            if (!inSite[ni] || flooded[ni] || raw[ni] > waterLevelM) continue;
            // Prevent water leaking diagonally through the corner of two high
            // cells or across a narrow ridge that blocks both orthogonal routes.
            if (D8_DR[k] !== 0 && D8_DC[k] !== 0) {
              const o1 = r * N + nc, o2 = nr * N + c;
              const pass1 = inSite[o1] && raw[o1] <= waterLevelM;
              const pass2 = inSite[o2] && raw[o2] <= waterLevelM;
              if (!pass1 && !pass2) continue;
            }
            flooded[ni] = 1; depth[ni] = Math.max(0, waterLevelM - raw[ni]); queue.push(ni);
          }
        }
        for (let i = 0; i < total; i++) if (inSite[i] && !waterSeeds[i]) {
          if (flooded[i]) { floodedCells++; maxDepth = Math.max(maxDepth, depth[i]); }
          else if (hasWater && raw[i] <= waterLevelM) isolatedDry[i] = 1;
        }
      } else {
        // Pluvial: separate actual DEM depression storage from TWI runoff
        // susceptibility. TWI no longer invents a 0.4–1.0 m water depth by itself.
        const { sinkDepth, twi, twiMin, twiMax } = cachedHydro;
        const stormScale = clamp(state.rainEventMmH / 50, 0.5, 2.5);
        const twiSpan = Math.max(0.5, twiMax - twiMin);
        for (let i = 0; i < total; i++) {
          if (!inSite[i] || waterSeeds[i]) continue; // Existing lakes/rivers are not new pluvial flood area.
          const twiNorm = clamp((twi[i] - twiMin) / twiSpan, 0, 1);
          const pondM = sinkDepth[i] * clamp(stormScale * 0.75, 0.25, 1.25);
          depth[i] = pondM;
          riskScore[i] = clamp(twiNorm * 0.72 + clamp(pondM / 1.2, 0, 1) * 0.28, 0, 1);
          if (pondM >= 0.15) { flooded[i] = 1; floodedCells++; maxDepth = Math.max(maxDepth, pondM); }
        }
      }

      // Check building footprints against every DEM node they cover. Vertex-only
      // tests miss large buildings whose interior intersects a flooded cell.
      const affected = new Set();
      let totalBldgs = 0;
      const isInsideBuilding = (p, x, y) => pointInPoly(x, y, p.points) && !(p.holes || []).some(h => pointInPoly(x, y, h));
      state.layers.forEach(layer => {
        if (!layer.visible || !layer.extrude) return;
        layer.primitives.forEach(p => {
          if (p.type !== "poly" || !p.h || !p.points || p.points.length < 3) return;
          totalBldgs++;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          p.points.forEach(q => { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); });
          const c0 = clamp(Math.floor((minX + 50) / cell), 0, N - 1), c1 = clamp(Math.ceil((maxX + 50) / cell), 0, N - 1);
          const r0 = clamp(Math.floor((minY + 50) / cell), 0, N - 1), r1 = clamp(Math.ceil((maxY + 50) / cell), 0, N - 1);
          let hit = false;
          for (let r = r0; r <= r1 && !hit; r++) for (let c = c0; c <= c1; c++) {
            const i = r * N + c, x = -50 + c * cell, y = -50 + r * cell;
            if (inSite[i] && flooded[i] && depth[i] >= 0.15 && isInsideBuilding(p, x, y)) { hit = true; break; }
          }
          if (!hit) {
            for (const q of p.points) {
              const c = clamp(Math.round((q[0] + 50) / cell), 0, N - 1), r = clamp(Math.round((q[1] + 50) / cell), 0, N - 1), i = r * N + c;
              if (inSite[i] && flooded[i] && depth[i] >= 0.15) { hit = true; break; }
            }
          }
          if (hit) affected.add(p);
        });
      });

      const pct = validLandCells ? (floodedCells / validLandCells) * 100 : 0;
      cachedFloodRiskBldgs = affected;
      cachedFloodGrid = { depth, flooded, isolatedDry, riskScore, pct, maxDepth, affectedCount: affected.size, totalBldgs, hasMappedWater, surgeSourceCells, validSiteCells, validLandCells };
      cachedFloodKey = key;
      document.getElementById("st-flood-pct").textContent = `${pct.toFixed(1)}%`;
      document.getElementById("st-flood-depth").textContent = `${maxDepth.toFixed(2)}m`;
      document.getElementById("st-flood-bldgs").textContent = `${affected.size}/${totalBldgs}`;
      document.getElementById("st-flood-bldg-box").className = "stat-box" + (affected.size > 0 ? " warn-box" : "");
      if (state.floodMode === "surge") {
        document.getElementById("flood-risk-badge").textContent = surgeSourceCells ? "Water-connected" : "No water source";
        document.getElementById("flood-analysis-note").textContent = surgeSourceCells
          ? `Connected surge screening from ${surgeSourceCells} mapped water cells. Flood percentage is measured against land area (existing water is excluded); only terrain-connected low ground is flooded.`
          : "No mapped water cells are below the selected water level inside this site. Add or enable a Water layer, raise the test water level, or switch to Pluvial Runoff to inspect terrain susceptibility.";
      } else {
        document.getElementById("flood-risk-badge").textContent = "TWI + Depressions";
        document.getElementById("flood-analysis-note").textContent = "Indicative pluvial screening: depression storage estimates potential ponding, while TWI highlights runoff concentration. It is not a calibrated rainfall-runoff or drainage model.";
      }
    }

    function getBuildingPrimitivesForShadow() {
      const out = [];
      const hScale = state.heightScale || 1;
      const draped = Boolean(state.terrain.heightsM);
      state.layers.forEach(l => {
        if (!l.visible || !l.extrude) return;
        l.primitives.forEach(p => {
          if (p.type !== "poly" || !p.h || !p.points || p.points.length < 3) return;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          p.points.forEach(pt => {
            if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
            if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
          });
          out.push({
            pts: p.points, holes:p.holes||[], minX, maxX, minY, maxY,
            baseZ: draped ? terrainBuildingDatum(p,true).max : 0,
            h: p.h * hScale, minH: (p.minH || 0) * hScale
          });
        });
      });
      out.index=makeSiteIndex(out);
      return out;
    }

    /** Tests direct sun occlusion against BOTH extruded buildings AND surrounding DEM terrain relief! */
    function isPointOccluded(px, py, baseZ, sunVec, bldgs) {
      if (sunVec[2] <= 0.04) return true;
      const invZ = 1 / sunVec[2];

      // 1. Building ray intersection (respecting each building's real terrain baseZ)
      const maxDistance=bldgs.index?clamp((bldgs.index.maxTop-baseZ)*invZ,0,120):120;
      const candidates=bldgs.index?.query(px,py,px+sunVec[0]*maxDistance,py+sunVec[1]*maxDistance)??bldgs;
      for(const b of candidates){
        const bTop = b.baseZ + b.h;
        const bBot = b.baseZ + b.minH;
        if (bTop <= baseZ + 0.15) continue;
        const maxT = Math.min(120, (bTop - baseZ) * invZ);
        const minT = Math.max(0.25, (bBot - baseZ) * invZ);
        if (maxT <= minT) continue;
        const xMinR = px + Math.min(sunVec[0] * minT, sunVec[0] * maxT);
        const xMaxR = px + Math.max(sunVec[0] * minT, sunVec[0] * maxT);
        if (xMinR > b.maxX || xMaxR < b.minX) continue;
        const yMinR = py + Math.min(sunVec[1] * minT, sunVec[1] * maxT);
        const yMaxR = py + Math.max(sunVec[1] * minT, sunVec[1] * maxT);
        if (yMinR > b.maxY || yMaxR < b.minY) continue;

        const dx=sunVec[0],dy=sunVec[1];
        const cuts=[minT,maxT];
        for(const ring of [b.pts,...(b.holes||[])])for(let j=0;j<ring.length;j++){
          const a=ring[j],z=ring[(j+1)%ring.length],ex=z[0]-a[0],ey=z[1]-a[1];
          const det=dx*ey-dy*ex;
          if(Math.abs(det)<1e-10)continue;
          const ax=a[0]-px,ay=a[1]-py,t=(ax*ey-ay*ex)/det,u=(ax*dy-ay*dx)/det;
          if(t>minT&&t<maxT&&u>=0&&u<=1)cuts.push(t);
        }
        cuts.sort((a,b)=>a-b);
        for(let j=1;j<cuts.length;j++){
          const t=(cuts[j-1]+cuts[j])/2,qx=px+dx*t,qy=py+dy*t;
          if(pointInPoly(qx,qy,b.pts)&&!(b.holes||[]).some(h=>pointInPoly(qx,qy,h)))return true;
        }
      }

      // 2. Terrain self-shadowing raymarch
      if (state.terrain.heightsM) {
        for (let dist = 4; dist <= 92; dist += 5.5) {
          const qx = px + sunVec[0] * dist, qy = py + sunVec[1] * dist;
          if (qx < -50 || qx > 50 || qy < -50 || qy > 50) break;
          const rayZ = baseZ + sunVec[2] * dist;
          if (sampleTerrainPhysicalSlabZ(qx, qy) > rayZ + 0.15) return true;
        }
      }
      return false;
    }

    /** Computes BOTH cumulative direct Sun-Hours (hrs/day) AND Clear-Sky Daily Insolation (kWh/m²/day). */
    function getSolarAnalysis() {
      const t = state.terrain, N = t.gridSize;
      const key = [state.geoLat.toFixed(5), state.geoLon.toFixed(5), state.sunDate, state.sunTz, state.heightScale, state.sunReal ? 1 : 0, N, getTerrainAnalysisSignature(), getLayerAnalysisSignature(false, true)].join("|");
      if (cachedSolar && cachedSolarKey === key) return cachedSolar;
      if (!cachedSlopeData) recomputeSlopeAspect();

      const sRef = computeSolarPosition(state.geoLat, state.geoLon, state.sunDate, 12, state.sunTz);
      const bldgs = getBuildingPrimitivesForShadow();
      const samples = [];
      if (sRef.dayHours > 0.1) {
        const steps = 12;
        const t0 = Math.max(0, sRef.sunrise + 0.25);
        const t1 = Math.min(24, sRef.sunset - 0.25);
        const dt = Math.max(0.1, (t1 - t0) / steps);
        for (let k = 0; k < steps; k++) {
          const hr = t0 + (k + 0.5) * dt;
          const sp = computeSolarPosition(state.geoLat, state.geoLon, state.sunDate, hr, state.sunTz);
          if (sp.altDeg > 2) samples.push({ vec: sp.vecSlab, dt, dni: clearSkyDNI(sp.altDeg), sinAlt: Math.max(0, sp.up) });
        }
      }

      const hoursGrid = new Float32Array(N * N);
      const kwhGrid = new Float32Array(N * N);
      const cell = 100 / (N - 1);
      let sumHrs = 0, sumKwh = 0, peakKwh = 0, validSiteSamples = 0;

      for (let r = 0; r < N; r++) {
        const py = -50 + r * cell;
        for (let c = 0; c < N; c++) {
          const px = -50 + c * cell;
          const idx = r * N + c;
          const insideSite = isInsideSiteAnalysisArea(px, py);
          const baseZ = t.heightsM ? gridNodePhysicalSlabZ(r, c) : 0;
          const n = (t.heightsM && cachedSlopeData) ? cachedSlopeData.nodeNormals[idx] : [0, 0, 1];
          let hrs = 0, whM2 = 0, svfHits = 0;

          // Estimate sky view factor (hemisphere openness) in 8 directions
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const dx = Math.cos(ang), dy = Math.sin(ang);
            let maxSin = 0;
            for (const d of [6, 14, 26]) {
              const qx = px + dx * d, qy = py + dy * d;
              if (qx < -50 || qx > 50 || qy < -50 || qy > 50) break;
              const dz = (t.heightsM ? sampleTerrainPhysicalSlabZ(qx, qy) : 0) - baseZ;
              maxSin = Math.max(maxSin, dz / Math.hypot(d, dz));
            }
            const qx = px + dx * 6, qy = py + dy * 6;
            for(const bl of bldgs.index?.query(qx,qy,qx,qy)??bldgs){
              if (qx >= bl.minX && qx <= bl.maxX && qy >= bl.minY && qy <= bl.maxY && pointInPoly(qx, qy, bl.pts)) {
                const dz = bl.baseZ + bl.h - baseZ;
                if (dz > 0) maxSin = Math.max(maxSin, dz / Math.hypot(6, dz));
              }
            }
            svfHits += clamp(1 - maxSin, 0, 1);
          }
          const svf = svfHits / 8;

          for (let s = 0; s < samples.length; s++) {
            const sm = samples[s];
            const dhi = 0.13 * sm.dni * sm.sinAlt * svf;
            if (!isPointOccluded(px, py, baseZ, sm.vec, bldgs)) {
              hrs += sm.dt;
              const cosInc = Math.max(0, n[0] * sm.vec[0] + n[1] * sm.vec[1] + n[2] * sm.vec[2]);
              whM2 += (sm.dni * cosInc + dhi) * sm.dt;
            } else {
              whM2 += dhi * sm.dt;
            }
          }
          const kwh = whM2 / 1000;
          hoursGrid[idx] = hrs;
          kwhGrid[idx] = kwh;
          if (insideSite) { sumHrs += hrs; sumKwh += kwh; validSiteSamples++; if (kwh > peakKwh) peakKwh = kwh; }
        }
      }

      const count = Math.max(1, validSiteSamples);
      cachedSolar = { hoursGrid, kwhGrid, meanHrs: sumHrs / count, meanKwh: sumKwh / count, peakKwh, dayHours: sRef.dayHours, validSiteSamples };
      cachedSolarKey = key;

      document.getElementById("st-solar-hrs").textContent = `${cachedSolar.meanHrs.toFixed(1)}h`;
      document.getElementById("st-solar-kwh").textContent = `${cachedSolar.meanKwh.toFixed(2)}`;
      document.getElementById("st-solar-peak").textContent = `${cachedSolar.peakKwh.toFixed(2)}`;
      return cachedSolar;
    }

    /** Computes leeward building wake shelter + terrain topographic exposure multiplier (0.25 .. 1.35). */
    function getWindShelterGrid() {
      const t = state.terrain, N = t.gridSize;
      const key = [state.windDirDeg, state.heightScale, N, getTerrainAnalysisSignature(), getLayerAnalysisSignature(false, true)].join("|");
      if (cachedWindGrid && cachedWindKey === key) return cachedWindGrid;

      const wd = ((state.windDirDeg ?? 235) * Math.PI) / 180;
      const upwindX = Math.sin(wd), upwindY = -Math.cos(wd); // direction pointing toward wind source
      const bldgs = getBuildingPrimitivesForShadow();
      const grid = new Float32Array(N * N);
      const cell = 100 / (N - 1);

      for (let r = 0; r < N; r++) {
        const py = -50 + r * cell;
        for (let c = 0; c < N; c++) {
          const px = -50 + c * cell;
          let factor = 1.0;

          // 1. Building leeward wake cavity (~4.5x H downwind shelter)
          const nearby=bldgs.index?.query(px,py,px+upwindX*38,py+upwindY*38)??bldgs;
          for(const b of nearby){
            const reach = clamp(b.h * 4.2, 5, 38);
            for (let dist = 1.5; dist <= reach; dist += Math.max(2.5, reach / 6)) {
              const qx = px + upwindX * dist, qy = py + upwindY * dist;
              if (qx >= b.minX && qx <= b.maxX && qy >= b.minY && qy <= b.maxY && pointInPoly(qx, qy, b.pts)) {
                const frac = dist / reach;
                const wake = 0.28 + 0.72 * Math.pow(frac, 0.7);
                if (wake < factor) factor = wake;
                break;
              }
            }
          }

          // 2. Topographic ridge exposure / valley sheltering
          if (t.heightsM) {
            const upwindElevation = sampleTerrainM(px + upwindX * 14, py + upwindY * 14);
            const currentElevation = t.heightsM[r * N + c];
            const deltaM = currentElevation - upwindElevation;
            factor *= clamp(1 + deltaM * 0.022, 0.72, 1.32);
          }
          grid[r * N + c] = clamp(factor, 0.25, 1.35);
        }
      }
      cachedWindGrid = grid;
      cachedWindKey = key;
      return grid;
    }

    /** Fetches actual 1-year observed wind data from Open-Meteo Archive API (free, CORS-enabled). */
    async function fetchRealWindRose() {
      const requestId = ++activeWindRequestId, reqLat = state.geoLat, reqLon = state.geoLon;
      const btn = document.getElementById("btn-fetch-wind");
      btn.disabled = true; btn.textContent = "Fetching...";
      const end = new Date(); end.setDate(end.getDate() - 5);
      const start = new Date(end); start.setFullYear(end.getFullYear() - 1);
      const fmt = d => d.toISOString().slice(0, 10);
      try {
        const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${state.geoLat.toFixed(4)}&longitude=${state.geoLon.toFixed(4)}&start_date=${fmt(start)}&end_date=${fmt(end)}&daily=wind_speed_10m_mean,wind_direction_10m_dominant&wind_speed_unit=ms&timezone=auto`;
        const res = await fetchWithTimeout(url, {}, 10000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const dirs = json.daily?.wind_direction_10m_dominant || [];
        const spds = json.daily?.wind_speed_10m_mean || [];
        if (requestId !== activeWindRequestId || Math.abs(state.geoLat - reqLat) > 1e-6 || Math.abs(state.geoLon - reqLon) > 1e-6) return;
        const bins = new Array(16).fill(0);
        let sumSpd = 0, valid = 0, validSpeed = 0;
        for (let i = 0; i < dirs.length; i++) {
          if (!Number.isFinite(dirs[i])) continue;
          const b = Math.floor((((dirs[i] + 11.25) % 360) + 360) % 360 / 22.5) % 16;
          bins[b]++; valid++;
          if (Number.isFinite(spds[i])) { sumSpd += spds[i]; validSpeed++; }
        }
        if (!valid || !validSpeed) throw new Error("No valid wind observations");
        let domIdx = 0;
        for (let i = 1; i < 16; i++) if (bins[i] > bins[domIdx]) domIdx = i;
        state.windRoseBins = bins.map(v => v / valid);
        state.windDirDeg = Math.round(domIdx * 22.5);
        state.windSpeedMs = clamp(Math.round(sumSpd / validSpeed), 1, 20);
        state.showWind = true;
        cachedWindKey = ""; cachedTerrainTexKey = "";
        syncControlsFromState();
        renderWindRose();
        renderScene();
        document.getElementById("wind-rose-caption").textContent = `1-yr Open-Meteo archive: Dominant ${state.windDirDeg}° ${compassLabel(state.windDirDeg)} (${(state.windRoseBins[domIdx] * 100).toFixed(0)}%), avg ${state.windSpeedMs} m/s.`;
        showToast(`Loaded real wind rose (${state.windDirDeg}° ${compassLabel(state.windDirDeg)})`);
      } catch (err) {
        if (requestId === activeWindRequestId) {
          document.getElementById("wind-rose-caption").textContent = `Offline / unavailable (${err.message}). Using manual direction.`;
          showToast(`Wind fetch failed: ${err.message}`, true);
        }
      } finally {
        if (requestId === activeWindRequestId) { btn.disabled = false; btn.textContent = "Fetch Real Wind Rose"; }
      }
    }

    function renderWindRose() {
      const svg = document.getElementById("wind-rose-svg");
      if (!svg) return;
      const bins = state.windRoseBins;
      const parts = [
        `<circle r="38" fill="none" stroke="var(--border-strong)" stroke-width="1"/>`,
        `<circle r="25" fill="none" stroke="var(--border)" stroke-width="0.8" stroke-dasharray="2 2"/>`,
        `<circle r="12" fill="none" stroke="var(--border)" stroke-width="0.8"/>`,
        `<text x="0" y="-40" text-anchor="middle" font-size="7" font-weight="800" fill="var(--muted)">N</text>`,
        `<text x="41" y="2.5" text-anchor="middle" font-size="7" font-weight="700" fill="var(--muted)">E</text>`,
        `<text x="0" y="45" text-anchor="middle" font-size="7" font-weight="700" fill="var(--muted)">S</text>`,
        `<text x="-41" y="2.5" text-anchor="middle" font-size="7" font-weight="700" fill="var(--muted)">W</text>`
      ];
      if (bins && bins.length === 16) {
        const maxF = Math.max(0.05, ...bins);
        bins.forEach((f, i) => {
          const r = (f / maxF) * 35;
          const a0 = ((i * 22.5 - 9.5) - 90) * (Math.PI / 180);
          const a1 = ((i * 22.5 + 9.5) - 90) * (Math.PI / 180);
          const x0 = Math.cos(a0) * r, y0 = Math.sin(a0) * r;
          const x1 = Math.cos(a1) * r, y1 = Math.sin(a1) * r;
          parts.push(`<path d="M0,0 L${x0.toFixed(1)},${y0.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0,1 ${x1.toFixed(1)},${y1.toFixed(1)} Z" fill="var(--accent)" opacity="0.65"/>`);
        });
      }
      const domA = (state.windDirDeg - 90) * (Math.PI / 180);
      parts.push(`<line x1="${(Math.cos(domA) * 36).toFixed(1)}" y1="${(Math.sin(domA) * 36).toFixed(1)}" x2="0" y2="0" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/>`);
      parts.push(`<circle cx="0" cy="0" r="2.5" fill="var(--text)"/>`);
      svg.innerHTML = parts.join("");
      document.getElementById("wind-beaufort-tag").textContent = `BF ${windSpeedToBeaufort(state.windSpeedMs)}`;
    }

    // Color Ramps
    const ELEV_STOPS = [[0.0, [34, 86, 168]], [0.18, [45, 148, 168]], [0.36, [88, 184, 134]], [0.54, [196, 218, 112]], [0.72, [242, 198, 86]], [0.86, [232, 128, 68]], [1.0, [182, 58, 56]]];
    const SLOPE_STOPS = [[0.0, [34, 197, 94]], [0.15, [132, 204, 22]], [0.32, [250, 204, 21]], [0.56, [249, 115, 22]], [0.82, [220, 38, 38]], [1.0, [127, 29, 29]]];
    const SOLAR_STOPS = [[0.0, [49, 46, 129]], [0.24, [37, 99, 235]], [0.48, [16, 185, 129]], [0.74, [250, 204, 21]], [1.0, [234, 88, 12]]];
    const WIND_STOPS = [[0.0, [16, 185, 129]], [0.45, [56, 189, 248]], [0.72, [245, 158, 11]], [1.0, [220, 38, 38]]];
    const ASPECT_STOPS = [[0, [30, 64, 175]], [45, [37, 99, 235]], [90, [6, 182, 212]], [135, [245, 158, 11]], [180, [239, 68, 68]], [225, [249, 115, 22]], [270, [139, 92, 246]], [315, [59, 130, 246]], [360, [30, 64, 175]]];

    function lerpRgb(a, b, t) { const u = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }
    function sampleRgbRamp(stops, val) {
      const v = clamp(val, stops[0][0], stops[stops.length - 1][0]);
      for (let i = 0; i < stops.length - 1; i++) {
        if (v <= stops[i + 1][0]) {
          const span = stops[i + 1][0] - stops[i][0];
          return lerpRgb(stops[i][1], stops[i + 1][1], span > 1e-6 ? (v - stops[i][0]) / span : 0);
        }
      }
      return stops[stops.length - 1][1];
    }
    function softQuantize(val, bands = 10) {
      const scaled = clamp(val, 0, 1) * bands, base = Math.floor(scaled), frac = scaled - base;
      const edge = frac < 0.08 ? (frac / 0.08) * 0.5 : (frac > 0.92 ? 0.5 + ((frac - 0.92) / 0.08) * 0.5 : 0.5);
      return clamp((base + edge - 0.5) / (bands - 1), 0, 1);
    }
    function sampleBilinearNodeGrid(grid, N, sx, sy) {
      if (!grid || !grid.length) return 0;
      const u = clamp((sx + 50) / 100, 0, 1) * (N - 1);
      const v = clamp((sy + 50) / 100, 0, 1) * (N - 1);
      const c0 = Math.min(N - 2, Math.floor(u)), tc = u - c0;
      const r0 = Math.min(N - 2, Math.floor(v)), tr = v - r0;
      return (grid[r0 * N + c0] * (1 - tc) + grid[r0 * N + c0 + 1] * tc) * (1 - tr)
        + (grid[(r0 + 1) * N + c0] * (1 - tc) + grid[(r0 + 1) * N + c0 + 1] * tc) * tr;
    }

    function evaluateTerrainPixelRgb(sx, sy, theme, sunVec, solarData, windGrid) {
      const t = state.terrain, N = t.gridSize;
      const relM = Math.max(0.01, t.maxM - t.minM);
      const mps = getMetersPerSlab(), ex = t.reliefScale ?? 1.0, eps = 1.15;

      const elevM = sampleTerrainM(sx, sy);
      const hW = sampleTerrainM(sx - eps, sy), hE = sampleTerrainM(sx + eps, sy);
      const hN = sampleTerrainM(sx, sy - eps), hS = sampleTerrainM(sx, sy + eps);
      const dzdx = (hE - hW) / (2 * eps * mps);
      const dzdSouth = (hS - hN) / (2 * eps * mps);
      const dzdNorth = -dzdSouth;
      const slopeDeg = (Math.atan(Math.hypot(dzdx, dzdNorth)) * 180) / Math.PI;
      const aspectDeg = ((Math.atan2(-dzdx, -dzdNorth) * 180) / Math.PI + 360) % 360;

      const nx0 = -dzdx * ex, ny0 = -dzdSouth * ex, nz0 = 1;
      const nl = Math.hypot(nx0, ny0, nz0) || 1;
      const dot = (nx0 * sunVec[0] + ny0 * sunVec[1] + nz0 * sunVec[2]) / nl;
      let hill = 0.84 + 0.24 * clamp((dot + 0.35) * 0.72, 0, 1);

      const isBanded = state.heatmapStyle === "banded";
      let rgb = hexToRgb(theme.terrainBase);
      const activeMode = state.analysisOverlay!=="none" ? state.analysisOverlay : (state.showShadows && state.shadowMode === "cumulative") ? "shadow_hrs"
        : (state.showShadows && state.shadowMode === "irradiance") ? "shadow_kwh" : state.analysisOverlay;

      if (activeMode === "elevation") {
        let f = clamp((elevM - t.minM) / relM, 0, 1);
        if (isBanded) f = softQuantize(f, 10);
        rgb = sampleRgbRamp(ELEV_STOPS, f);
      } else if (activeMode === "flood" && cachedFloodGrid) {
        const dryRgb = theme.isDark ? [30, 41, 59] : [229, 235, 242];
        const isoDryRgb = theme.isDark ? [40, 62, 54] : [206, 228, 212];
        const c = clamp(Math.round(((sx + 50) / 100) * (N - 1)), 0, N - 1);
        const r = clamp(Math.round(((sy + 50) / 100) * (N - 1)), 0, N - 1);
        const idx = r * N + c;
        if (state.floodMode === "surge") {
          if (cachedFloodGrid.flooded[idx]) {
            const d = sampleBilinearNodeGrid(cachedFloodGrid.depth, N, sx, sy);
            rgb = d < 0.3 ? [125, 211, 252] : (d < 1.0 ? [14, 165, 233] : (d < 2.5 ? [3, 105, 161] : [30, 58, 138]));
            hill = 0.96 + 0.06 * clamp((dot + 0.3) * 0.7, 0, 1);
          } else if (cachedFloodGrid.isolatedDry[idx]) {
            rgb = isoDryRgb; // Low basin protected behind higher ridge/berm!
          } else {
            rgb = dryRgb;
          }
        } else {
          const d = sampleBilinearNodeGrid(cachedFloodGrid.depth, N, sx, sy);
          const rs = sampleBilinearNodeGrid(cachedFloodGrid.riskScore, N, sx, sy);
          if (d >= 0.45) rgb = [30, 58, 138];
          else if (d >= 0.15) rgb = [2, 132, 199];
          else if (rs >= 0.58) rgb = [125, 211, 252];
          else if (rs >= 0.42) rgb = [253, 224, 71];
          else rgb = dryRgb;
        }
      } else if (activeMode === "slope") {
        let sf = clamp(slopeDeg / 30, 0, 1);
        if (isBanded) sf = softQuantize(sf, 6);
        rgb = sampleRgbRamp(SLOPE_STOPS, sf);
      } else if (activeMode === "aspect") {
        const aspRgb = sampleRgbRamp(ASPECT_STOPS, aspectDeg);
        const flatRgb = theme.isDark ? [48, 59, 76] : [228, 233, 240];
        rgb = lerpRgb(flatRgb, aspRgb, clamp((slopeDeg - 0.5) / 3.0, 0, 1));
      } else if ((activeMode === "solar" || activeMode === "shadow_kwh") && solarData) {
        let f = clamp(sampleBilinearNodeGrid(solarData.kwhGrid, N, sx, sy) / Math.max(0.5, solarData.peakKwh), 0, 1);
        if (isBanded) f = softQuantize(f, 8);
        rgb = sampleRgbRamp(SOLAR_STOPS, f);
        hill = 0.90 + 0.12 * clamp((dot + 0.4) * 0.7, 0, 1);
      } else if (activeMode === "shadow_hrs" && solarData) {
        let f = clamp(sampleBilinearNodeGrid(solarData.hoursGrid, N, sx, sy) / Math.max(1, solarData.dayHours), 0, 1);
        if (isBanded) f = softQuantize(f, 8);
        rgb = sampleRgbRamp(SOLAR_STOPS, f);
        hill = 0.90 + 0.12 * clamp((dot + 0.4) * 0.7, 0, 1);
      } else if (activeMode === "wind" && windGrid) {
        let wf = clamp((sampleBilinearNodeGrid(windGrid, N, sx, sy) - 0.25) / 1.05, 0, 1);
        if (isBanded) wf = softQuantize(wf, 6);
        rgb = sampleRgbRamp(WIND_STOPS, wf);
      }

      return [clamp(Math.round(rgb[0] * hill), 0, 255), clamp(Math.round(rgb[1] * hill), 0, 255), clamp(Math.round(rgb[2] * hill), 0, 255)];
    }

    function getOrBuildTerrainTexture(theme, sunVec, solarData, windGrid) {
      const TEX_SIZE = 220, t = state.terrain;
      const key = [
        state.theme, state.analysisOverlay, state.heatmapStyle, state.shadowMode,
        state.showShadows ? 1 : 0, state.floodMode, state.floodLevelM.toFixed(2), state.rainEventMmH,
        state.windDirDeg, t.reliefScale.toFixed(2), t.gridSize, t.minM.toFixed(2), t.maxM.toFixed(2),
        t.sourceLabel, sunVec[0].toFixed(2), sunVec[1].toFixed(2), sunVec[2].toFixed(2),
        state.geoLat.toFixed(5), state.geoLon.toFixed(5), state.sunDate, state.sunTz,
        state.heightScale.toFixed(2), state.layers.length,
        cachedFloodKey, cachedSolarKey, cachedWindKey
      ].join("|");
      if (cachedTerrainTexKey === key && terrainTexCanvas.width === TEX_SIZE) return { tex: terrainTexCanvas, size: TEX_SIZE };

      terrainTexCanvas.width = TEX_SIZE; terrainTexCanvas.height = TEX_SIZE;
      const img = terrainTexCtx.createImageData(TEX_SIZE, TEX_SIZE), data = img.data, inv = 100 / (TEX_SIZE - 1);
      for (let py = 0; py < TEX_SIZE; py++) {
        const sy = -50 + py * inv;
        for (let px = 0; px < TEX_SIZE; px++) {
          const [r, g, b] = evaluateTerrainPixelRgb(-50 + px * inv, sy, theme, sunVec, solarData, windGrid);
          const off = (py * TEX_SIZE + px) * 4;
          data[off] = r; data[off + 1] = g; data[off + 2] = b; data[off + 3] = 255;
        }
      }
      terrainTexCtx.putImageData(img, 0, 0);
      cachedTerrainTexKey = key;
      return { tex: terrainTexCanvas, size: TEX_SIZE };
    }

    function drawTexturedTri(targetCtx, tex, texSize, p0, p1, p2, uv0, uv1, uv2, overlap=0.5, padding=2) {
      const [u0, v0] = uv0, [u1, v1] = uv1, [u2, v2] = uv2;
      const x0 = p0.x, y0 = p0.y, x1 = p1.x, y1 = p1.y, x2 = p2.x, y2 = p2.y;
      const det = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
      if (Math.abs(det) < 1e-6) return;
      const a = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / det;
      const b = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / det;
      const c = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / det;
      const d = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / det;
      const e = (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / det;
      const f = (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / det;
      const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3;
      const expand = (x, y) => { const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy); return len > 0.01 ? [x + (dx / len) * overlap, y + (dy / len) * overlap] : [x, y]; };
      const [ex0, ey0] = expand(x0, y0), [ex1, ey1] = expand(x1, y1), [ex2, ey2] = expand(x2, y2);
      const sx = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - padding), sy = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - padding);
      const sw = Math.min(texSize, Math.ceil(Math.max(u0, u1, u2)) + padding) - sx;
      const sh = Math.min(texSize, Math.ceil(Math.max(v0, v1, v2)) + padding) - sy;
      if (sw <= 0 || sh <= 0) return;

      targetCtx.save();
      targetCtx.beginPath(); targetCtx.moveTo(ex0, ey0); targetCtx.lineTo(ex1, ey1); targetCtx.lineTo(ex2, ey2); targetCtx.closePath(); targetCtx.clip();
      targetCtx.transform(a, b, c, d, e, f);
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.drawImage(tex, sx, sy, sw, sh, sx, sy, sw, sh);
      targetCtx.restore();
    }

