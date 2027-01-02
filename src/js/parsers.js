    // =========================================================================
    // 9. MULTIPOLYGON HOLES, ACCURATE OSM WIDTHS & FILE PARSERS
    // =========================================================================
    function buildClipPolygon(radiusM, shape) {
      if (shape === "square") return [[-radiusM, -radiusM], [radiusM, -radiusM], [radiusM, radiusM], [-radiusM, radiusM]];
      const pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push([Math.cos(a) * radiusM, Math.sin(a) * radiusM]); }
      return pts;
    }

    function clipPolygonToConvex(subject, clipPoly, mergeDistance=1e-3) {
      if (!subject || subject.length < 3) return [];
      let output = subject;
      for (let i = 0; i < clipPoly.length; i++) {
        const a = clipPoly[i], b = clipPoly[(i + 1) % clipPoly.length], input = output; output = [];
        if (!input.length) break;
        const dx1 = b[0] - a[0], dy1 = b[1] - a[1];
        const inside = p => dx1 * (p[1] - a[1]) - dy1 * (p[0] - a[0]) >= -1e-7;
        const intersect = (p1, p2) => {
          const dx2 = p2[0] - p1[0], dy2 = p2[1] - p1[1], denom = dx1 * dy2 - dy1 * dx2;
          if (Math.abs(denom) < 1e-9) return p2;
          const t = clamp(((p1[0] - a[0]) * dy1 - (p1[1] - a[1]) * dx1) / denom, 0, 1);
          return [p1[0] + t * dx2, p1[1] + t * dy2];
        };
        let s = input[input.length - 1];
        for (let j = 0; j < input.length; j++) {
          const e = input[j], eIn = inside(e), sIn = inside(s);
          if (eIn) { if (!sIn) output.push(intersect(s, e)); output.push(e); } else if (sIn) output.push(intersect(s, e));
          s = e;
        }
      }
      const cleaned = [];
      for (let i = 0; i < output.length; i++) {
        const cur = output[i]; if (!Number.isFinite(cur[0]) || !Number.isFinite(cur[1])) continue;
        const prev = cleaned[cleaned.length - 1];
        if (!prev || Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) > mergeDistance) cleaned.push(cur);
      }
      if (cleaned.length >= 2 && Math.hypot(cleaned[0][0] - cleaned[cleaned.length - 1][0], cleaned[0][1] - cleaned[cleaned.length - 1][1]) <= mergeDistance) cleaned.pop();
      return cleaned.length >= 3 ? cleaned : [];
    }

    function clipSegment(x1, y1, x2, y2, radiusM, shape) {
      const dx = x2 - x1, dy = y2 - y1;
      if (shape === "square") {
        let t0 = 0, t1 = 1;
        for (const [p, q] of [[-dx, x1 + radiusM], [dx, radiusM - x1], [-dy, y1 + radiusM], [dy, radiusM - y1]]) {
          if (Math.abs(p) < 1e-9) { if (q < 0) return null; }
          else { const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
        }
        return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
      }
      const a = dx * dx + dy * dy;
      if (a < 1e-9) return Math.hypot(x1, y1) <= radiusM ? [x1, y1, x2, y2] : null;
      const b = 2 * (x1 * dx + y1 * dy), c = x1 * x1 + y1 * y1 - radiusM * radiusM, disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const sq = Math.sqrt(disc), t0 = Math.max(0, (-b - sq) / (2 * a)), t1 = Math.min(1, (-b + sq) / (2 * a));
      return t0 < t1 ? [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy] : null;
    }

    /** Stitches BOTH outer AND inner (courtyard/island) rings from OSM multipolygon relations! */
    function stitchRelationRings(members, roleFilter) {
      const segs = [];
      members.forEach(m => {
        if (!m || m.type !== "way" || !Array.isArray(m.geometry) || m.geometry.length < 2) return;
        const isInner = m.role === "inner";
        if ((roleFilter === "inner") !== isInner) return;
        if(m.geometry.some(g=>!Number.isFinite(g?.lon)||!Number.isFinite(g?.lat))) return;
        segs.push(m.geometry.map(g => [g.lon, g.lat]));
      });
      const rings = [], used = new Array(segs.length).fill(false);
      const near = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue; used[i] = true; let chain = [...segs[i]], ext = true;
        while (ext && !near(chain[0], chain[chain.length - 1])) {
          ext = false;
          for (let j = 0; j < segs.length; j++) {
            if (used[j]) continue; const s = segs[j];
            if (near(chain[chain.length - 1], s[0])) { chain = chain.concat(s.slice(1)); used[j] = true; ext = true; break; }
            if (near(chain[chain.length - 1], s[s.length - 1])) { chain = chain.concat([...s].reverse().slice(1)); used[j] = true; ext = true; break; }
            if (near(chain[0], s[s.length - 1])) { chain = s.slice(0, -1).concat(chain); used[j] = true; ext = true; break; }
            if (near(chain[0], s[0])) { chain = [...s].reverse().slice(0, -1).concat(chain); used[j] = true; ext = true; break; }
          }
        }
        const closed = chain.length >= 4 && near(chain[0], chain[chain.length - 1]);
        rings.push({ pts: closed ? chain.slice(0, -1) : chain, closed });
      }
      return rings;
    }

    function parseOsmLengthMeters(raw) {
      if (raw == null) return null;
      const s = String(raw).trim().toLowerCase().replace(/,/g, ".");
      const ftIn=s.match(/^(\d+(?:\.\d+)?)\s*(?:['′]|ft|feet|foot)\s*(?:(\d+(?:\.\d+)?)\s*(?:["″]|in|inches)?)?$/);
      if(ftIn){
        const length=Number(ftIn[1])*.3048+Number(ftIn[2]||0)*.0254;
        return length>0&&Number.isFinite(length)?length:null;
      }
      const m=s.match(/^(\d*\.?\d+)\s*(m|meters?|metres?|mm|cm|in|inches|["″]|yd)?$/);
      if(!m||!Number.isFinite(+m[1])||+m[1]<=0)return null;
      return +m[1]*({mm:.001,cm:.01,in:.0254,inches:.0254,'"':.0254,'″':.0254,yd:.9144}[m[2]]||1);
    }

    function mappedRoadWidth(tags){
      for(const key of ["width:carriageway","width"]){
        const n=parseOsmLengthMeters(tags[key]);
        if(n>=.3&&n<=45)return n;
      }
      return null;
    }

    function getOsmRoadWidthM(tags) {
      const expW = mappedRoadWidth(tags)??parseOsmLengthMeters(tags.est_width??tags["width:estimated"]);
      if (expW && expW >= 0.3 && expW <= 45) return expW;
      const hw = String(tags.highway || "").toLowerCase();
      const isFoot = pathTest.test(hw);
      const explicit=Number(tags.lanes),forward=Number(tags["lanes:forward"]),back=Number(tags["lanes:backward"]);
      const lanes=Number.isInteger(explicit)&&explicit>0?explicit:
        Number.isInteger(forward)&&forward>0&&Number.isInteger(back)&&back>0?forward+back:0;
      // Lane sums exclude shoulders. Use only complete lane lists and keep
      // the estimated-width flag until a mapped carriageway width is known.
      if(!isFoot&&tags["width:lanes"]){
        const widths=String(tags["width:lanes"]).split("|").map(parseOsmLengthMeters);
        if(widths.length===lanes&&lanes<=12&&widths.every(n=>n>=1&&n<=6)){
          const sum=widths.reduce((a,b)=>a+b,0);
          if(sum<=45)return sum;
        }
      }
      if(!isFoot&&lanes>0&&lanes<=12&&forward>0&&back>0&&forward+back===lanes){
        const a=String(tags["width:lanes:forward"]||"").split("|").map(parseOsmLengthMeters);
        const b=String(tags["width:lanes:backward"]||"").split("|").map(parseOsmLengthMeters);
        if(a.length===forward&&b.length===back&&a.concat(b).every(w=>w>=1&&w<=6)){
          const total=a.concat(b).reduce((sum,w)=>sum+w,0);
          if(total<=45)return total;
        }
      }
      if (!isFoot && Number.isFinite(lanes) && lanes >= 1 && lanes <= 12) {
        return lanes * (/motorway|trunk|primary/.test(hw) ? 3.4 : 2.9) + 0.8;
      }
      const defs = {
        motorway: 11, trunk: 9.5, primary: 8.2, secondary: 7.0, tertiary: 6.0,
        motorway_link: 5.5, trunk_link: 5.2, primary_link: 4.8, secondary_link: 4.4, tertiary_link: 4.0,
        unclassified: 5.0, residential: 4.8, living_street: 4.0, road: 4.8,
        pedestrian: 4.2, service: 3.2, track: 2.6, cycleway: 2.2, footway: 1.6, path: 1.4, steps: 1.8, bridleway: 2.0
      };
      if(/^(yes|1|true|-1)$/.test(tags.oneway)&&/^(residential|unclassified|tertiary|living_street)$/.test(hw))return 3.7;
      return defs[hw] || (isFoot?1.4:4.5);
    }

    function pointInPoly(px, py, ring) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
        if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi)) inside = !inside;
      }
      return inside;
    }

    function getBuildingMetrics(tags, widthM) {
      const bType = String(tags["building:part"] || tags.building || "").toLowerCase();
      const expTotal = parseOsmLengthMeters(tags.height)??parseOsmLengthMeters(tags["building:height"]), expMin = parseOsmLengthMeters(tags.min_height);
      const levels = parseFloat(tags["building:levels"]), minLevels = parseFloat(tags["building:min_level"]);
      const expRoofH = parseOsmLengthMeters(tags["roof:height"]), roofLevels = parseFloat(tags["roof:levels"]);
      const roofTag=String(tags["roof:shape"]||tags["building:roof:shape"]||"flat").trim().toLowerCase();
      const roofShapeRaw=({gable:"gabled",hip:"hipped",pyramid:"pyramidal",shed:"skillion"})[roofTag]||roofTag;
      const roofOrient = String(tags["roof:orientation"] || "along").trim().toLowerCase();
      const bearing=String(tags["roof:direction"]??"").trim().toUpperCase();
      const compass="N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ").indexOf(bearing);
      const roofDir=compass>=0?compass*22.5:bearing&&Number.isFinite(+bearing)?((+bearing%360)+360)%360:null;
      const defaults = { tower: 22, spire: 26, cathedral: 20, church: 16, chapel: 10, apartments: 14, office: 14, hotel: 14, hospital: 14, university: 13, college: 12, commercial: 9.5, retail: 8, civic: 11, public: 10, school: 9, warehouse: 9, industrial: 9, house: 7, detached: 7, semidetached_house: 7, terrace: 7.5, residential: 7.5, bungalow: 4.5, shed: 2.8, garage: 3.0, garages: 3.0 };
      const validSloped = ["gabled", "hipped", "half-hipped", "pyramidal", "skillion", "gambrel", "mansard", "dome", "onion", "round"];
      const isSloped = validSloped.includes(roofShapeRaw);
      const roofOnly=bType==="roof";
      const eave=roofOnly&&expTotal&&expRoofH&&expTotal>expRoofH?expTotal-expRoofH:0;
      const minH = expMin !== null ? expMin : (Number.isFinite(minLevels) && minLevels > 0 ? minLevels * 3.2 : eave);
      const estRoofH = () => {
        if (!isSloped) return 0;
        const pitch=Number(tags["roof:angle"]);
        if(pitch>0&&pitch<85&&widthM>0&&["gabled","skillion"].includes(roofShapeRaw))
          return Math.tan(pitch*Math.PI/180)*widthM*(roofShapeRaw==="gabled"?.5:1);
        const w = clamp(widthM || 10, 4, 28);
        if (roofShapeRaw === "dome" || roofShapeRaw === "onion") return w * 0.45;
        if (roofShapeRaw === "pyramidal") return w * 0.42;
        if (roofShapeRaw === "skillion") return w * 0.16;
        if (roofShapeRaw === "mansard") return Math.min(4.2, w * 0.22);
        return clamp(w * 0.26, 1.8, 7.0);
      };
      let roofH = expRoofH !== null ? expRoofH : (Number.isFinite(roofLevels) && roofLevels > 0 ? roofLevels * 2.6 : estRoofH());
      let totalH = expTotal !== null ? expTotal : (Number.isFinite(levels) && levels > 0 ? levels * 3.2 + roofH : (defaults[bType] || 8.0) + (isSloped ? roofH * 0.4 : 0));
      const conflict=expTotal!==null&&(expTotal<=minH||expRoofH!==null&&expRoofH>expTotal-minH+1e-7);
      // Respect small, explicitly mapped overhangs. The plausibility clamp
      // applies to estimated roof rises, never a consistent measured rise.
      if (expTotal!==null&&(expRoofH===null||conflict)&&roofH>(totalH-minH)*.65)roofH=Math.max(0,(totalH-minH)*.45);
      if(roofOnly&&expTotal>minH&&minH>0&&expRoofH===null&&isSloped)roofH=expTotal-minH;
      if(expTotal===null||expTotal<=minH)totalH=Math.max(minH+1.2,totalH);
      return {
        heightBasis:expTotal===null?(levels>0?"levels":"typology"):conflict?"conflict":"tag", estimatedRoof:isSloped&&expRoofH===null, estimatedHeight:expTotal===null||expTotal<=minH, totalH, minH, roofH, roofShape: isSloped ? roofShapeRaw : "flat", roofOrient, roofDir,
        wallColor: normalizeOsmColor(tags["building:colour"]), roofColor: normalizeOsmColor(tags["roof:colour"])
      };
    }

    function inferBoundsFromOSM(elements) {
      let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity, firstLon=null;
      const visit = g => { if (g && Number.isFinite(g.lat) && Number.isFinite(g.lon)) { minLat = Math.min(minLat, g.lat); maxLat = Math.max(maxLat, g.lat); if(firstLon===null)firstLon=g.lon;const lon=firstLon+wrapLon(g.lon-firstLon);minLon = Math.min(minLon,lon); maxLon = Math.max(maxLon,lon); } };
      elements.forEach(el => { if(el.type==="node")visit(el); if (Array.isArray(el.geometry)) el.geometry.forEach(visit); if (Array.isArray(el.members)) el.members.forEach(m => Array.isArray(m.geometry) && m.geometry.forEach(visit)); });
      if (!Number.isFinite(minLat)) return null;
      const centerLat = (minLat + maxLat) / 2, centerLon = (minLon + maxLon) / 2;
      return { centerLat, centerLon:wrapLon(centerLon), radiusM: clamp(Math.max((maxLat - minLat) * 111320, (maxLon - minLon) * 111320 * Math.cos((centerLat * Math.PI) / 180)) * 0.52, 120, 2500) };
    }

    function channelWidth(tags){
      for(const key of ["width","width:waterway","waterway:width","width:river","est_width","width:estimated"]){
        const n=parseOsmLengthMeters(tags[key]);
        if(n>=0.2 && n<=5000)return {widthM:n,estimatedWidth:key.includes("est")};
      }
      const widths={river:14,canal:8,tidal_channel:8,stream:2.5,brook:1.8,creek:2.4,ditch:1.2,drain:1.1};
      return {widthM:widths[tags.waterway]||1.5,estimatedWidth:true};
    }
    function getOsmWaterWidthM(tags={}){return channelWidth(tags).widthM;}

    // Mapped banks override centre lines. Mask the whole outer shell so a
    // centre line running through an island cannot paint over the island.
    function buildBufferedWaterwayAreas(lines,radiusM,shape="square",banks=[],vegetation=false){
      if(!lines.length)return [];
      const mps=radiusM/48, span=100, min=-50;
      const G=clamp(Math.ceil(radiusM/(vegetation?0.65:0.95)),400,1050)+1;
      const cell=span/(G-1);
      const mask=banks.length?footprintPixels([{primitives:banks.filter(p=>p.type==="poly").map(p=>({...p,holes:[]}))}],radiusM,G):null;
      const mapped=(x,y)=>{
        const col=Math.floor((x+48)*G/96),row=Math.floor((y+48)*G/96);
        return mask && col>=0&&col<G&&row>=0&&row<G&&mask[4*(row*G+col)+3]>96;
      };
      const segs=[];
      let estimatedWidth=false;
      for(const line of lines){
        const width=clamp(line.widthM||1.5,0.2,radiusM*2);
        const hw=width/(2*mps);
        for(let i=1;i<line.points.length;i++){
          const [x,y]=line.points[i-1],[u,v]=line.points[i],dx=u-x,dy=v-y;
          const len=Math.hypot(dx,dy);
          if(len<1e-6)continue;
          const steps=mask?Math.max(1,Math.ceil(len/cell)):1;
          let start=null;
          for(let j=0;j<=steps;j++){
            const t=(j+0.5)/steps;
            if(j<steps && !mapped(x+t*dx,y+t*dy)){
              if(start===null)start=j/steps;
            }else if(start!==null){
              segs.push({x1:x+dx*start,y1:y+dy*start,x2:x+dx*j/steps,y2:y+dy*j/steps,hw});
              if(line.estimatedWidth)estimatedWidth=true;
              start=null;
            }
          }
        }
      }
      if(!segs.length)return [];
      // A subcell stream must not grow to the raster minimum width.
      // Use metric outlines for these channels, respecting the mapped mask.
      if(segs.some(s=>s.hw<cell*.8)&&segs.length<=3000){
        try{
          const plate=buildClipPolygon(48,shape);
          const shapes=segs.map(({x1,y1,x2,y2,hw})=>{
            const a=Math.atan2(y2-y1,x2-x1),ring=[];
            for(const [i,[x,y]] of [[x2,y2],[x1,y1]].entries())for(let j=0;j<=8;j++){
              const u=a+(i-.5+j/8)*Math.PI;ring.push([x+hw*Math.cos(u),y+hw*Math.sin(u)]);
            }
            return [ring];
          });
          const clipped=polygonEngine.intersection(shapes,[plate]);
          const exclusions=banks.filter(p=>p.type==="poly").map(p=>[p.points]);
          const multi=exclusions.length?polygonEngine.difference(clipped,exclusions):clipped;
          const valid=polygonParts(multi);
          if(valid.length===multi.length)return valid.map(face=>({type:"poly",closed:true,estimatedWidth,...face,
            ...(vegetation?{canopy:true,fill:"#81a77c",source:"Mapped tree row or hedge"}:{waterType:"channel",isBufferedWaterway:true})}));
        }catch{/* Keep the bounded raster fallback for complex networks. */}
      }
      const generalized=segs.some(s=>s.hw<cell*.8);
      for(const s of segs)s.hw=Math.max(s.hw,cell*.8);
      const field=rasterizeRoadSDF(segs,G,min,span);
      // Leave a closed positive rim outside the tile even for a very wide river.
      for(let i=0;i<G;i++){
        field[i]=field[(G-1)*G+i]=field[i*G]=field[i*G+G-1]=1;
      }
      if(mask){
        const islands=banks.flatMap(p=>(p.holes||[]).map(points=>({type:"poly",points})));
        const land=islands.length?footprintPixels([{primitives:islands}],radiusM,G):null;
        for(let i=0;i<field.length;i++){
          if(field[i]>=0)continue;
          const x=min+(i%G)*cell,y=min+Math.floor(i/G)*cell;
          const col=Math.floor((x+48)*G/96),row=Math.floor((y+48)*G/96);
          if(land&&col>=0&&col<G&&row>=0&&row<G&&land[4*(row*G+col)+3]>0){
            field[i]=cell*0.08;continue;
          }
          // Keep an overlap of one lattice cell at bank transitions. This
          // avoids two separately traced contours meeting with a dry seam.
          if(mapped(x,y)&&mapped(x-cell,y)&&mapped(x+cell,y)&&mapped(x,y-cell)&&mapped(x,y+cell))
            field[i]=cell*0.08;
        }
      }
      const loops=extractSDFContours(field,G,min,span);
      const plate=buildClipPolygon(48,shape);
      const result=[];
      for(const poly of buildPolygonsWithHoles(loops)){
        const extra=vegetation?{canopy:true,fill:"#81a77c",source:"Mapped tree row or hedge"}:{waterType:"channel",isBufferedWaterway:true};
        for(const face of clipFaces(poly.outer,poly.holes,plate))result.push({type:"poly",closed:true,...extra,estimatedWidth,...(generalized?{estimatedWidth:true,gridLimited:true}:{}),...face});
      }
      return result;
    }

    function canopyDiameter(t){
      const measured=parseOsmLengthMeters(t.diameter_crown)||parseOsmLengthMeters(t["crown:diameter"])||parseOsmLengthMeters(t["diameter:crown"]);
      const height=parseOsmLengthMeters(t.height);
      const hedge=t.barrier==="hedge"||t.natural==="hedge";
      const width=measured||parseOsmLengthMeters(t.width);
      return {widthM:clamp(width||(hedge?1.25:height?height*0.52:t.natural==="shrub"?1.6:5),0.35,36),estimatedWidth:!width};
    }
    function canopyRing(x,y,r,n=14){
      return Array.from({length:n},(_,i)=>[x+r*Math.cos(2*Math.PI*i/n),y+r*Math.sin(2*Math.PI*i/n)]);
    }

    function projectToBoundary(point, ring) {
      let best = null, cumulative = 0, perimeter = 0;
      const lengths = ring.map((a, i) => Math.hypot(ring[(i + 1) % ring.length][0] - a[0], ring[(i + 1) % ring.length][1] - a[1]));
      perimeter = lengths.reduce((a, b) => a + b, 0);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
        const t = len2 > 1e-12 ? clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / len2, 0, 1) : 0;
        const q = [a[0] + dx * t, a[1] + dy * t], distance = Math.hypot(point[0] - q[0], point[1] - q[1]);
        if (!best || distance < best.distance) best = { point: q, distance, s: cumulative + lengths[i] * t, perimeter };
        cumulative += lengths[i];
      }
      return best;
    }

    function boundaryArc(from, to, ring, direction) {
      const lengths = ring.map((a, i) => Math.hypot(ring[(i + 1) % ring.length][0] - a[0], ring[(i + 1) % ring.length][1] - a[1]));
      const prefix = [0]; for (let i = 0; i < lengths.length; i++) prefix.push(prefix[i] + lengths[i]);
      const total = prefix[prefix.length - 1], mod = v => ((v % total) + total) % total;
      const distance = direction > 0 ? mod(to.s - from.s) : mod(from.s - to.s);
      const vertices = [];
      for (let i = 0; i < ring.length; i++) {
        const d = direction > 0 ? mod(prefix[i] - from.s) : mod(from.s - prefix[i]);
        if (d > 1e-5 && d < distance - 1e-5) vertices.push({ d, point: ring[i] });
      }
      vertices.sort((a, b) => a.d - b.d);
      return [from.point, ...vertices.map(v => v.point), to.point];
    }

    // Remove consecutive duplicates and zero-area out-and-back spikes.
    // Never reorder vertices or bridge a gap in a broken ring.
    function repairSiteRing(raw){
      const same=(a,b)=>a&&b&&Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7;
      const out=[];
      for(const p of raw){
        if(!Number.isFinite(p[0])||!Number.isFinite(p[1]))return [];
        if(same(p,out.at(-1)))continue;
        if(same(p,out.at(-2)))out.pop();
        else out.push(p);
      }
      while(out.length>2){
        if(same(out[0],out.at(-1)))out.pop();
        else if(same(out[0],out.at(-2)))out.splice(-2);
        else if(same(out[1],out.at(-1))){out.pop();out.shift();}
        else break;
      }
      return out;
    }
    function isSimpleRing(ring) {
      if (!Array.isArray(ring) || ring.length < 3) return false;
      const orient = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      // A strictly convex quadrilateral cannot self-intersect. Fall through
      // on small edges, collinearity or a reflex corner.
      if(ring.length===4){
        let sign=0;
        for(let i=0;i<4;i++){
          const a=ring[i],b=ring[(i+1)%4],o=orient(a,b,ring[(i+2)%4]);
          if(!(Math.abs(o)>1e-9)||sign*o<0||(a[0]-b[0])**2+(a[1]-b[1])**2<1e-16){sign=0;break;}
          sign=o;
        }
        if(sign)return Math.abs(signedPolyArea(ring))>1e-4;
      }
      const edges=ring.map((a,i)=>{const b=ring[(i+1)%ring.length];return {a,b,i,x0:Math.min(a[0],b[0]),x1:Math.max(a[0],b[0]),y0:Math.min(a[1],b[1]),y1:Math.max(a[1],b[1])};}).sort((a,b)=>a.x0-b.x0);
      let active=[];
      for(const e of edges){
        const {a,b,i}=e;
        if(Math.hypot(b[0]-a[0],b[1]-a[1])<1e-8)return false;
        active=active.filter(d=>d.x1>=e.x0-1e-7);
        for(const f of active){
          if(f.i===(i+1)%ring.length||i===(f.i+1)%ring.length||f.y1<e.y0-1e-7||e.y1<f.y0-1e-7)continue;
          const c=f.a,d=f.b;
          const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
          if(o1*o2<0&&o3*o4<0)return false;
          const on=(p,a,b,o)=>Math.abs(o)<1e-9&&p[0]>=Math.min(a[0],b[0])-1e-8&&p[0]<=Math.max(a[0],b[0])+1e-8&&p[1]>=Math.min(a[1],b[1])-1e-8&&p[1]<=Math.max(a[1],b[1])+1e-8;
          if(on(c,a,b,o1)||on(d,a,b,o2)||on(a,c,d,o3)||on(b,c,d,o4))return false;
        }
        active.push(e);
      }
      return Math.abs(signedPolyArea(ring))>1e-4;
    }

    /**
     * Build a sea polygon only when a complete, clipped coastline crosses the site.
     * OSM coastline ways are directional: land is on the left and sea is on the right.
     * Our slab projection mirrors north/south, so the sea side becomes the positive
     * (CCW) side of the directed line. Never choose the complementary boundary arc
     * by area heuristics: that can incorrectly turn the entire tile into water.
     */
    // OSM coastlines have land on the left. Slab Y increases southwards.
    // Traverse alternating shoreline and boundary edges to close each sea face.
    function coastalAreas(lines, plate, buildings) {
      const paths=[], islands=[], faces=[];
      for(const line of lines){
        const pts=line.points.filter((p,i,a)=>!i||Math.hypot(p[0]-a[i-1][0],p[1]-a[i-1][1])>1e-6);
        if(pts.length<2)continue;
        const a=pts[0], b=pts.at(-1);
        if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5){
          pts.pop();
          if(signedPolyArea(pts)<-0.001 && isSimpleRing(pts))islands.push(pts);
          continue;
        }
        const start=projectToBoundary(a,plate),end=projectToBoundary(b,plate);
        if(start.distance>0.13||end.distance>0.13)continue;
        pts[0]=start.point;pts[pts.length-1]=end.point;
        paths.push({pts,start,end});
      }
      if(paths.length){
        const events=paths.flatMap(path=>[{s:path.start.s,path,start:true},{s:path.end.s,path,start:false}]).sort((a,b)=>a.s-b.s);
        events.forEach((e,i)=>{
          const next=events[(i+1)%events.length];
          if(!e.start && next.start)e.path.next=next.path;
        });
        const visited=new Set();
        for(const first of paths){
          let path=first;
          const ring=[];
          while(path && !visited.has(path)){
            visited.add(path);
            for(const p of path.pts)ring.push(p);
            if(path.next)for(const p of boundaryArc(path.end,path.next.start,plate,1).slice(1,-1))ring.push(p);
            path=path.next;
          }
          if(path===first && signedPolyArea(ring)>0.001 && isSimpleRing(ring))faces.push(ring);
        }
      }else if(islands.length && lines.length===islands.length)faces.push(plate);
      const result=[];
      for(const points of faces){
        const holes=islands.filter(h=>pointInPoly(...h[0],points));
        if(coastlineFillConflictsWithLand(points,buildings,plate,holes))continue;
        result.push({type:"poly",closed:true,waterType:"sea",isCoastlineFill:true,points,holes});
      }
      return result;
    }

    /**
     * A coastline-derived sea polygon must not cover mapped land. This catches
     * bad/incomplete coastline ways that would otherwise flood the whole tile.
     */
    function coastlineFillConflictsWithLand(seaRing, landPoints, plateRing, holes = []) {
      if (!Array.isArray(seaRing) || seaRing.length < 3) return true;
      const seaArea = Math.abs(signedPolyArea(seaRing));
      const plateArea = Math.abs(signedPolyArea(plateRing || []));
      const areaRatio = plateArea > 1e-8 ? seaArea / plateArea : 0;
      const samples = (landPoints || []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (!samples.length) return false;
      const covered = samples.reduce((n, p) => {
        const inOuter = pointInPoly(p[0], p[1], seaRing);
        const inHole = (holes || []).some(h => h?.length >= 3 && pointInPoly(p[0], p[1], h));
        return n + (inOuter && !inHole ? 1 : 0);
      }, 0);
      // When a proposed fill covers almost the entire plate, even one mapped
      // building/land-use sample is enough to prove that the sea side is wrong.
      // Even a small water polygon should not cover a known building, field, park
      // or beach probe. Larger ambiguous fills use a proportionate evidence threshold.
      const threshold = areaRatio > 0.78 || areaRatio < 0.30 ? 1 : Math.max(2, Math.ceil(samples.length * 0.08));
      return covered >= threshold;
    }

    function parseOSMElements(elements, centerLat, centerLon, radiusM, shape = "square", filters = null) {
      const f = filters || { buildings: true, rails:true, roads: true, footpaths: true, green: true, water: true, plazas: true, parking: true, beaches: true, bldgParts: true };
      const cosLat = Math.cos((centerLat * Math.PI) / 180), scale = 48 / radiusM;
      const toMeters = (lon, lat) => [wrapLon(lon - centerLon) * 111320 * cosLat, (lat - centerLat) * 111320];
      const toSlab = pt => [pt[0] * scale, -pt[1] * scale];
      const clipPoly = buildClipPolygon(radiusM, shape);
      const vegetationLines=[], crowns=[], bankFragments=[],rails=[],trackKeys=new Map();
      let excludedRails=0;
      const hardscapeAudit={unverifiedParcels:0,examples:[],openBoundaries:0,invalid:0,
        clippedCandidates:0,trimmed:0,overlapped:0,unresolved:0,excludedLevels:0};
      const groundGreen=new Set(),parkingHints=[],aisleSamples=[],boundedAreas=[];
      const inside=(p,q)=>pointInPoly(...q,p.points)&&!(p.holes||[]).some(h=>pointInPoly(...q,h));
      function recordUnverified(t,ring){
        if(!/^(brownfield|industrial|commercial|retail|depot|yard)$/.test(t.landuse)||t.surface||t["surface:material"])return;
        const area=clipPolygonToConvex(ring.map(q=>toMeters(...q)),clipPoly);
        if(area.length<3||!isSimpleRing(area))return;
        const parcelM2=Math.round(Math.abs(signedPolyArea(area)));
        if(!parcelM2)return;
        hardscapeAudit.unverifiedParcels++;
        // Gross land-use area only. Nested features can still have evidence.
        hardscapeAudit.examples.push({sourceRef,landuse:t.landuse,parcelM2});
        hardscapeAudit.examples.sort((a,b)=>b.parcelM2-a.parcelM2);
        hardscapeAudit.examples.length=Math.min(10,hardscapeAudit.examples.length);
      }
      // OSM layer is an ordering hint, never a height. Gauge is the distance
      // between running rails, not the envelope occupied by a track.
      function transportInfo(t){
        const grade=Number(t.layer);
        const bridge=!!(t.bridge&&t.bridge!=="no")||t.location==="elevated"||t.man_made==="bridge";
        const floor=bridge?parseOsmLengthMeters(t.min_height):null;
        const elevation=bridge&&t.ele!=null&&String(t.ele).trim()!==""?Number(t.ele):NaN;
        return {...(t.service?{service:t.service}:{}),...(t.access?{access:t.access}:{}),...(bridge?{bridge:true}:{}),
          ...(floor>0&&floor<=250?{deckMinM:floor}:{}),
          ...(Number.isFinite(elevation)&&elevation>=-500&&elevation<9000?{deckElevationM:elevation}:{}),...(Number.isInteger(grade)?{grade}:{}),
          ...(t.embankment&&t.embankment!=="no"?{embankment:true}:{})};
      }
      function trackInfo(t){
        const states=["disused","abandoned","construction","proposed"];
        const type=t.railway||states.map(k=>t[k+":railway"]).find(Boolean);
        if(!/^(rail|light_rail|tram|narrow_gauge|funicular|monorail|preserved|subway|disused|abandoned|proposed|construction)$/.test(type))return null;
        const railStatus=states.find(k=>type===k||t[k]==="yes"||(!t.railway&&t[k+":railway"]))||"active";
        const extra=transportInfo(t);
        const buried=!!(t.tunnel&&t.tunnel!=="no")||t.location==="underground"||t.indoor==="yes"||
          (!extra.bridge&&t.location!=="surface"&&type==="subway");
        const mapped=mappedRoadWidth(t),estimate=parseOsmLengthMeters(t.est_width);
        return {...extra,railway:type,railStatus,buried,referenceOnly:buried||railStatus!=="active",
          service:t.service,usage:t.usage,gauge:t.gauge,widthM:mapped||(estimate>=.3&&estimate<=15?estimate:type==="tram"?2.5:type==="narrow_gauge"?2:3),
          estimatedWidth:!mapped};
      }
      let repairedAreas=0,rejectedAreas=0,duplicates=0,partRepairs=0,conflicts=0,sourceRef;
      let incompleteRings=0,invalidWays=0,subthreshold=0,hiddenTransport=0;
      let shapeFallbacks=0,heightDisputes=0,nonSolidEnvelopes=0,schematicWheels=0,unresolvedStructures=0;
      const buildingOutlines = [], buildingPartsRaw = [], roads = [], roadAreas = [], footpaths = [], footpathAreas = [], green = [], water = [], waterLines = [], coastlines = [], plazas = [], parking = [], beaches = [], seenIds = new Set();

      // A building relation supplies membership. Its outline is not another
      // extrudable multipolygon. Keep explicit part tags even without a relation.
      const parentRefs=new Map();
      for(const rel of elements)if(rel?.type==="relation"&&rel.tags?.type==="building"){
        const outlines=(rel.members||[]).filter(m=>m.role==="outline");
        if(outlines.length!==1)continue;
        for(const m of rel.members)if(m.role==="part")
          parentRefs.set(m.type+":"+m.ref,outlines[0].type+":"+outlines[0].ref);
      }
      const specialType=t=>/^(big_wheel|ferris_wheel)$/.test(t.attraction)?"observation_wheel":
        /^(tower|communications_tower|water_tower|chimney|cooling_tower)$/.test(t.man_made)?t.man_made:null;
      const buildCandidate = (llPts, innerRingsLL, tags, isPart) => {
        if (!f.buildings || llPts.length < 3 || (isPart && !f.bldgParts)) return null;
        const rawMeters = repairSiteRing(llPts.map(p => toMeters(p[0], p[1])));
        if(rawMeters.length>=3&&rawMeters.length<llPts.length)repairedAreas++;
        if(!isSimpleRing(rawMeters)){rejectedAreas++;return null;}
        const holes=(innerRingsLL||[]).map(r=>repairSiteRing(r.map(p=>toMeters(...p)))).filter(isSimpleRing);
        // Already validated and wholly inside the convex square.
        const inside=shape==="square"&&!holes.length&&rawMeters.every(q=>Math.abs(q[0])<=radiusM&&Math.abs(q[1])<=radiusM);
        const faces=inside?[{points:ensureCCW(rawMeters),holes:[]}]:clipFaces(rawMeters,holes,clipPoly);
        if(faces.length>1)repairedAreas++;
        if(!faces.length)return;
        const xs=rawMeters.map(p=>p[0]),ys=rawMeters.map(p=>p[1]);
        let span=Math.min(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
        if(rawMeters.length===4&&tags["roof:angle"]){
          const sides=rawMeters.map(([x,y],i)=>Math.hypot(x-rawMeters[(i+1)%4][0],y-rawMeters[(i+1)%4][1]));
          span=tags["roof:orientation"]==="across"?Math.max(...sides):Math.min(...sides);
        }
        const metrics=getBuildingMetrics(tags,span);
        // Overhead roof-only relations with no bearing height are outlines,
        // not evidence for ground-level slabs. Avoid inventing solid walls.
        if((tags["building:part"]==="roof"||tags.building==="roof")&&metrics.minH===0){conflicts++;return;}
        for(const {points:mPts,holes} of faces){
          if(Math.abs(signedPolyArea(mPts))<0.05){subthreshold++;continue;}
          let sx=0,sy=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
          for(const [x,y] of mPts){sx+=x;sy+=y;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
          (isPart?buildingPartsRaw:buildingOutlines).push({mPts,sourceRef,holesSlab:holes.map(h=>h.map(toSlab)),cx:sx/mPts.length,cy:sy/mPts.length,minX,maxX,minY,maxY,metrics,isPart,
            envelope:tags["building:part"]==="no",structure:specialType(tags),
            tower:tags.building==="tower"||/^(tower|communications_tower|water_tower)$/.test(tags.man_made),
            shape:String(tags["building:shape"]||"").trim().toLowerCase(),
            complete:faces.length===1&&Math.abs(Math.abs(signedPolyArea(rawMeters))-Math.abs(signedPolyArea(mPts)))<.001});
        }
      };
      const addArea = (llPts, innerRingsLL, tgt, opts = {}) => {
        if(llPts.length<3)return;
        const clean=raw=>{const ring=repairSiteRing(raw);if(ring.length>=3&&ring.length<raw.length)repairedAreas++;return ring;};
        const outer=ensureCCW(clean(llPts.map(p=>toMeters(p[0],p[1]))));
        if(!isSimpleRing(outer)){
          if(tgt===parking||tgt===plazas)hardscapeAudit.invalid++;
          rejectedAreas++;return;
        }
        const sourceHoles=(innerRingsLL||[]).map(r=>clean(r.map(p=>toMeters(p[0],p[1])))).filter(r=>isSimpleRing(r)&&pointInPoly(...r[0],outer));
        const clipped=clipPolygonToConvex(outer,clipPoly);
        if(clipped.length<3)return;
        const holes=sourceHoles.map(r=>clipPolygonToConvex(ensureCCW(r),clipPoly)).filter(r=>r.length>=3);
        // A cut hole which reaches an edge is an indentation, not a closed hole.
        const touchesEdge=holes.some(h=>h.some(([x,y])=>shape==="square"?Math.max(Math.abs(x),Math.abs(y))>=radiusM-0.001:clipPoly.some((a,i)=>distPtToSeg(x,y,...a,...clipPoly[(i+1)%clipPoly.length])<0.001)));
        if(!isSimpleRing(clipped)||holes.some(h=>!isSimpleRing(h))||touchesEdge){
          const fixed=clipFaces(outer,sourceHoles,clipPoly,true).map(p=>({points:ensureCCW(p.points.map(toSlab)),holes:p.holes.map(h=>ensureCCW(h.map(toSlab)).reverse())}));
          if(!fixed.length&&(tgt===parking||tgt===plazas))hardscapeAudit.invalid++;
          if(fixed.length){repairedAreas++;for(const p of fixed)tgt.push({type:"poly",closed:true,sourceRef,...opts,...p,geometryRepaired:true});}
          else rejectedAreas++;
          return;
        }
        if(Math.abs(signedPolyArea(clipped))<=0.05)return;
        tgt.push({type:"poly",closed:true,sourceRef,...opts,points:ensureCCW(clipped).map(toSlab),...(holes.length?{holes:holes.map(r=>[...ensureCCW(r.map(toSlab))].reverse())}:{})});
      };
      // A small controlled palette distinguishes fields, woodland and natural
      // exposed ground while keeping all of them inside the existing Green Space layer.
      const getGreenSpaceFill = tags => {
        const combined = `${String(tags.landuse || "").toLowerCase()} ${String(tags.natural || "").toLowerCase()} ${String(tags.landcover || "").toLowerCase()}`;
        if (/bare_ground|bare_rock|scree|rock|stone|gravel|earth|mud/.test(combined)) return "#c5b69f";
        if (/wetland|marsh|reedbed|bog|fen/.test(combined)) return "#91ad9b";
        if (/forest|wood|tree|plantation|shrub|scrub|heath|moor|fell/.test(combined)) return "#89a780";
        if (/farmland|farm|pasture|meadow|orchard|vineyard|crop|allotment/.test(combined)) return "#b5c493";
        return "#a5c391";
      };


      const addPolyline = (llPts, tgt, opts = {}) => {
        // Keep the bank or crown if its centre line lies just beyond the site.
        // Clip the expanded outline to the exact plate after buffering.
        const padding=(tgt===waterLines || tgt===vegetationLines) ? Math.min(radiusM,(opts.widthM||0)/2) : 0;
        let chain = [];
        const flush = () => { if (chain.length >= 2) tgt.push({ type: "polyline", points: chain, sourceRef,...opts }); chain = []; };
        for (let i = 0; i < llPts.length - 1; i++) {
          const seg = clipSegment(...toMeters(llPts[i][0], llPts[i][1]), ...toMeters(llPts[i + 1][0], llPts[i + 1][1]), radiusM+padding, shape);
          if (!seg) { flush(); continue; }
          const p1 = toSlab([seg[0], seg[1]]), p2 = toSlab([seg[2], seg[3]]);
          if(Math.hypot(p1[0]-p2[0],p1[1]-p2[1])<1e-8)continue;
          if (!chain.length || Math.hypot(p1[0] - chain[chain.length - 1][0], p1[1] - chain[chain.length - 1][1]) > 1e-7) {
            flush(); chain.push(p1, p2);
          } else {
            chain.push(p2);
          }
        }
        flush();
      };

      // Match only the same mapped surface. An unrelated line or feature
      // on a relation member still belongs in the drawing.
      function memberRole(t){
        if(t["building:part"]&&t["building:part"]!=="no"&&f.bldgParts)return "part";
        if((t.building||specialType(t))&&t.building!=="no"&&f.buildings)return "building";
        const c=classifySite(t);
        return f.water&&c.isWaterA?"water":f.beaches&&c.isBeach?"beach":f.green&&c.isGreen?"green":
          f.parking&&c.isParking?"parking":f.plazas&&c.isPlaza?"plaza":f.roads&&c.isRoadArea?"road":f.footpaths&&c.isFootpathArea?"path":null;
      }
      const relationMembers=new Map();
      for(const el of elements){
        if(el?.type!=="relation"||el.tags?.type!=="multipolygon")continue;
        const t=el.tags||{};
        const role=memberRole(t);
        if(!role)continue;
        const outer=stitchRelationRings(el.members||[],"outer");
        if(!outer.length||!outer.every(r=>r.closed&&isSimpleRing(repairSiteRing(r.pts.map(q=>toMeters(...q))))))continue;
        for(const m of el.members||[])if(m.role!=="inner"&&m.type==="way"&&m.ref!=null)relationMembers.set(m.ref,role);
      }
      elements.forEach(el => {
        if (!el || !el.type) return;
        if(el.type==="way"&&relationMembers.has(el.id)&&relationMembers.get(el.id)===memberRole(el.tags||{})){duplicates++;return;}
        const uid = el.type+":"+el.id;
        sourceRef=el.id==null?undefined:uid;
        if (el.id !== undefined) { if (seenIds.has(uid)){duplicates++;return;} seenIds.add(uid); }
        const t = el.tags || {};
        if (el.type === "relation" && ["route","route_master","waterway","boundary"].includes(t.type)) return;
        if (el.geometry?.some(g=>!Number.isFinite(g?.lon)||!Number.isFinite(g?.lat))){invalidWays++;return;}
        if(f.parking&&el.type==="node"&&/^(parking|parking_entrance|bicycle_parking|motorcycle_parking|loading_bay)$/.test(t.amenity)
            &&Number.isFinite(el.lon)&&Number.isFinite(el.lat)){
          const xy=toSlab(toMeters(el.lon,el.lat));
          if(pointInPoly(...xy,buildClipPolygon(48,shape))){
            const eligible=t.amenity==="parking"&&classifySite(t).isParking&&!t.building;
            parkingHints.push({xy,ref:sourceRef,kind:t.amenity,eligible});
          }
        }
        const track=el.type==="way"&&!t.building&&!t["building:part"]?trackInfo(t):null;
        if(track){
          // A former railway may now be a mapped trail. A street-running
          // tram may also have an explicit highway. Preserve those uses.
          const recordTrack=()=>{
            if(!f.rails||track.buried&&!f.buriedRails||track.railStatus!=="active"&&!f.inactiveRails){excludedRails++;return;}
            if(!el.geometry||el.geometry.length<2||el.geometry.some(g=>Math.abs(g.lat)>90||Math.abs(g.lon)>180)){rejectedAreas++;return;}
            // A tram sharing a highway has no independent track width
            // unless explicitly tagged. Never copy the whole street width.
            if(track.railway==="tram"&&t.highway){
              const own=parseOsmLengthMeters(t["railway:width"]);
              track.widthM=own>=.3&&own<=15?own:2.5;track.estimatedWidth=!(own>=.3&&own<=15);
            }
            const pts=el.geometry.map(g=>[g.lon,g.lat]);
            const key=[pts.join(),pts.slice().reverse().join()].sort()[0]+"|"+[track.grade||0,!!track.bridge,track.buried,track.railStatus];
            if(trackKeys.has(key)){
              duplicates++;
              const prev=trackKeys.get(key);
              if(!track.estimatedWidth)for(const p of prev){
                if(p.estimatedWidth){p.widthM=track.widthM;p.estimatedWidth=false;p.sourceRef=sourceRef;}
                else if(p.widthM!==track.widthM){p.widthConflict=true;conflicts++;}
              }
              return;
            }
            const start=rails.length;
            addPolyline(pts,rails,track);trackKeys.set(key,rails.slice(start));
            return;
          };
          recordTrack();
          if(!t.highway||track.railStatus==="active"&&track.railway!=="tram")return;
        }
        if((t.amenity||t.parking||t.landuse)&&matchesCover(t,"parking")&&
           (/^(underground|rooftop|indoor)$/.test(t.location)||t.indoor==="yes"||/^(multi-storey|underground|rooftop)$/.test(t.parking)))
          hardscapeAudit.excludedLevels++;
        // Underground pedestrian routes are not surface cutouts either.
        if((t.highway||t["area:highway"]||t.footway||t.cycleway)&&!t.building&&!t["building:part"]&&
          ((t.tunnel&&t.tunnel!=="no")||t.location==="underground"||t.indoor==="yes")){
          hiddenTransport++;return;
        }
        // An open cutting or a towpath under an overpass can have layer=-1.
        // Relative drawing order alone is not evidence of a tunnel.
        if(t.indoor==="yes"||t.location==="underground"&&t.building)return;

        if(el.type==="node" && f.green && /^(tree|shrub)$/.test(t.natural) && Number.isFinite(el.lon)&&Number.isFinite(el.lat)){
          const [x,y]=toMeters(el.lon,el.lat),{widthM,estimatedWidth}=canopyDiameter(t);
          if(Math.abs(x)>radiusM+widthM/2 || Math.abs(y)>radiusM+widthM/2)return;
          const ring=clipPolygonToConvex(canopyRing(x,y,widthM/2),clipPoly);
          if(ring.length>=3 && Math.abs(signedPolyArea(ring))>0.005)
            crowns.push({type:"poly",sourceRef,closed:true,canopy:true,treeCrown:true,points:ring.map(toSlab),fill:"#759e75",estimatedWidth,source:"Mapped "+t.natural});
          return;
        }
        if(el.type==="relation"&&t.type==="building")return;
        const isPart = t["building:part"]!=="no" && (!!t["building:part"]||parentRefs.has(uid));
        const isBldg = Boolean(t.building||specialType(t)) && t.building !== "no" && !isPart;
        const waterValue = String(t.water || "").toLowerCase();
        const {isCoastline,isWaterA,isWaterL,isGreen,isParking,highwayClass,isFootpath,isRoad,isPlaza,isRoadArea,isFootpathArea,isBeach} = classifySite(t);
        if(t.man_made==="bridge"&&!highwayClass&&!t.railway)hardscapeAudit.untypedDecks=(hardscapeAudit.untypedDecks||0)+1;
        const hardSurface={surfaceType:t.amenity||t.place||t.industrial||t.man_made||t.landuse||t.landcover||t["area:highway"]||t.highway||t.parking||t.surface,
          surfaceMaterial:t.surface||t["surface:material"]||(/^(asphalt|paved|paving_stones|concrete)$/.test(t.landcover)?t.landcover:undefined),
          ...(isParking&&/^(grass|grassland|sand|earth|dirt|mud|unpaved)$/.test(t.surface)?{surfaceConflict:true}:{}),
          ...(t.access?{access:t.access}:{}),...(t.bridge&&t.bridge!=="no"?{bridge:true}:{})};
        if(isGreen&&sourceRef&&(/^(grass|meadow|forest)$/.test(t.landuse)||t.landcover||t.natural||t.surface==="grass"))
          groundGreen.add(sourceRef);
        if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 2) {
          if(el.geometry.some(g=>!Number.isFinite(g?.lon)||!Number.isFinite(g?.lat)||Math.abs(g.lat)>90||Math.abs(g.lon)>180)){rejectedAreas++;return;}
          const pts = el.geometry.map(g => [g.lon, g.lat]);
          const closed = pts.length >= 4 && Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-6 && Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-6;
          const ring = closed ? pts.slice(0, -1) : pts;
          if(f.parking&&!isBldg&&!isPart){
            // A point, access line, fence or zoning boundary by itself cannot define an area.
            if(t.service==="parking_aisle"&&t.highway==="service"&&!transportInfo(t).bridge)
              aisleSamples.push({ref:sourceRef,xy:pts.map(q=>toSlab(toMeters(...q)))});
            if(closed&&t.area==="yes"&&!relationMembers.has(el.id)&&
               Object.keys(t).every(k=>/^(area|name|source|access|operator|level|capacity)$/.test(k))&&
               (!t.level||t.level==="0"))addArea(ring,null,boundedAreas);
          }
          if((f.parking||f.plazas)&&!isBldg&&!isPart&&!highwayClass){
            if(closed&&!isPlaza&&!isParking&&!isGreen&&!isWaterA)recordUnverified(t,ring);
            if(!closed&&(isPlaza||isParking))hardscapeAudit.openBoundaries++;
          }
          const row=t.natural==="tree_row" || t.barrier==="hedge" || t.natural==="hedge" || t.landcover==="tree_row" || t.landcover==="hedgerow";
          if(f.green && row && !highwayClass && !isBldg && !isPart && !isParking && !(closed && (isGreen || isPlaza) && (t.area==="yes"||!t.barrier&&t.landcover!=="hedgerow"))){
            addPolyline(pts,vegetationLines,canopyDiameter(t));return;
          }
          if(!closed && f.water && t.waterway==="riverbank"){bankFragments.push(el);return;}
          if (isPart && closed) buildCandidate(ring, null, t, true);
          else if (isBldg && closed) buildCandidate(ring, null, t, false);
          else if(t.railway==="platform"&&closed&&f.plazas)addArea(ring,null,plazas,{surfaceType:"platform"});
          else if(t.railway==="platform"&&!closed&&f.footpaths)addPolyline(pts,footpaths,{surfaceType:"platform",widthM:mappedRoadWidth(t)||1.8,estimatedWidth:!mappedRoadWidth(t)});
          else if (isWaterA && closed && f.water) addArea(ring, null, water, { waterType: waterValue || t.waterway || (t.landuse==="reservoir"?"reservoir":t.natural) || "water" });
          else if (isCoastline && f.water) addPolyline(closed && el.type==="relation" ? [...pts,pts[0]] : pts, coastlines, { isCoastline: true, waterType: "coastline" });
          else if (isWaterL && f.water) addPolyline(pts, waterLines, { waterway: t.waterway, ...channelWidth(t) });
          else if (isBeach && f.beaches && closed) addArea(ring, null, beaches, { surfaceType: t.natural || t.landuse || "beach" });
          else if (isFootpathArea && closed && f.footpaths) addArea(ring, null, footpathAreas, { areaKind: "footpath", ...transportInfo(t) });
          else if (isRoadArea && closed && f.roads) addArea(ring, null, roadAreas, { areaKind: "road", ...transportInfo(t) });
          else if (isParking && f.parking && closed) addArea(ring, null, parking, hardSurface);
          else if (isPlaza && closed && f.plazas) addArea(ring, null, plazas, hardSurface);
          else if (isGreen && closed && f.green) addArea(ring, null, green, { fill: getGreenSpaceFill(t) });

          else if (isFootpath && !isFootpathArea && !isPlaza && !isParking && f.footpaths) addPolyline(pts, footpaths, { estimatedWidth:!mappedRoadWidth(t), widthM: getOsmRoadWidthM({ ...t, highway: highwayClass || "path" }), highway: highwayClass || "path", isFootpath: true, ...transportInfo(t), w: 0.55 });
          else if (isRoad && !isRoadArea && !isParking && f.roads) addPolyline(pts, roads, { estimatedWidth:!mappedRoadWidth(t), widthM: getOsmRoadWidthM({ ...t, highway: highwayClass }), highway: highwayClass, isFootpath: false, ...transportInfo(t), w: /motorway|trunk|primary/.test(highwayClass) ? 1.4 : /secondary|tertiary/.test(highwayClass) ? 1.05 : 0.8 });
        } else if (el.type === "relation" && Array.isArray(el.members)) {
          const outers = stitchRelationRings(el.members, "outer");
          const innerChains=stitchRelationRings(el.members,"inner");
          if(t.type==="multipolygon"){
            incompleteRings+=outers.filter(r=>!r.closed).length+innerChains.filter(r=>!r.closed).length;
            if(!outers.length)incompleteRings++;
          }
          const inners=innerChains.filter(r=>r.closed).map(r=>r.pts);
          outers.forEach(({ pts, closed }) => {
            const projectedOuter=pts.map(p=>toMeters(...p));
            const myInners = inners.filter(ir => ir.length && pointInPoly(...toMeters(...ir[0]),projectedOuter));
            if (isPart && closed) buildCandidate(pts, myInners, t, true);
            else if (isBldg && closed) buildCandidate(pts, myInners, t, false);
            else if(t.railway==="platform"&&closed&&f.plazas)addArea(pts,myInners,plazas,{surfaceType:"platform"});
            else if (isWaterA && f.water && closed) addArea(pts, myInners, water, { waterType: waterValue || t.waterway || (t.landuse==="reservoir"?"reservoir":t.natural) || "water" });
            else if (isCoastline && f.water) addPolyline(closed && el.type==="relation" ? [...pts,pts[0]] : pts, coastlines, { isCoastline: true, waterType: "coastline" });
            else if (isWaterL && f.water) addPolyline(closed?[...pts,pts[0]]:pts, waterLines, { waterway: t.waterway, ...channelWidth(t) });
            else if (isBeach && f.beaches && closed) addArea(pts, myInners, beaches, { surfaceType: t.natural || t.landuse || "beach" });
            else if (isFootpathArea && f.footpaths && closed) addArea(pts, myInners, footpathAreas, { areaKind: "footpath", ...transportInfo(t) });
            else if (isRoadArea && f.roads && closed) addArea(pts, myInners, roadAreas, { areaKind: "road", ...transportInfo(t) });
            else if (isParking && f.parking && closed) addArea(pts, myInners, parking, hardSurface);
            else if (isPlaza && closed && f.plazas) addArea(pts, myInners, plazas, hardSurface);
            else if (isGreen && closed && f.green) addArea(pts, myInners, green, { fill: getGreenSpaceFill(t) });
          });
        }
      });

      sourceRef=undefined;
      // Never close an isolated bank by drawing a chord across the site.
      if(bankFragments.length)for(const ring of stitchRelationRings(bankFragments,"outer")){
        if(ring.closed)addArea(ring.pts,null,water,{waterType:"riverbank"});
      }
      if (f.water) {
        const clipSlab = buildClipPolygon(48, shape === "circle" ? "circle" : "square");
        const landEvidence = [];
        // Building centres are strong evidence of land and remain in metres until
        // this point in the import pipeline.
        [...buildingOutlines, ...buildingPartsRaw].forEach(b => landEvidence.push(toSlab([b.cx, b.cy])));
        // A park can legitimately contain a pond. Use building evidence for inland water.
        const buildingEvidence = landEvidence.slice();
        [green, plazas, parking, beaches, roadAreas, footpathAreas].forEach(arr => arr.forEach(poly => {
          const probe = getRingInteriorProbe(poly.points || []);
          if (probe && !(poly.holes||[]).some(h=>pointInPoly(...probe,h))) landEvidence.push(probe);
        }));
        // Guard mapped water polygons too: a malformed concave ring or a bad
        // multipolygon relation must not cover known buildings/land as one plate.
        const validWaterAreas = water.filter(poly => {
          if (poly.isBufferedWaterway || poly.type !== "poly" || !poly.points?.length) return true;
          // A single riverside building or bridge must not erase a long mapped river.
          const fraction=Math.abs(signedPolyArea(poly.points))/Math.abs(signedPolyArea(clipSlab));
          if(fraction<0.78 && /^(river|riverbank|canal|stream|tidal_channel)$/.test(poly.waterType))return true;
          return !coastlineFillConflictsWithLand(poly.points,fraction>0.78?landEvidence:buildingEvidence,clipSlab,poly.holes||[]);
        });
        conflicts+=water.length-validWaterAreas.length;
        water.splice(0, water.length, ...validWaterAreas);
        // Join directed shoreline fragments before deciding which side faces the sea.
        const key=p=>p.map(x=>x.toFixed(6)).join(",");
        const starts=new Map(coastlines.map(l=>[key(l.points[0]),l]));
        const ends=new Set(coastlines.map(l=>key(l.points.at(-1))));
        const joined=[], visited=new Set();
        const joinCoast=line=>{
          if(visited.has(line))return;
          visited.add(line);
          let next;
          while((next=starts.get(key(line.points.at(-1)))) && !visited.has(next)){
            visited.add(next);
            for(let i=1;i<next.points.length;i++)line.points.push(next.points[i]);
          }
          joined.push(line);
        };
        coastlines.filter(l=>!ends.has(key(l.points[0]))).forEach(joinCoast);
        coastlines.forEach(joinCoast);
        const seas=coastalAreas(joined,clipSlab,buildingEvidence);
        water.push(...seas);
        const buffers=buildBufferedWaterwayAreas(waterLines,radiusM,shape,water);
        for(const p of buffers)water.push(p);
        if(seas.length && waterLines.length){
          const protectedLand=[...green,...plazas,...beaches,...parking,...roadAreas,...footpathAreas,
            ...buildingOutlines.map(b=>({points:b.mPts.map(toSlab)})),...buildingPartsRaw.map(b=>({points:b.mPts.map(toSlab)}))];
          water.push(...riverJunctions(waterLines,seas,clipSlab,radiusM,protectedLand,water,roads.concat(footpaths)));
        }
        if(!seas.length)for(const line of joined)water.push({...line,w:0.75,color:"#0284c7"});
      }

      if(f.green){
        for(const p of buildBufferedWaterwayAreas(vegetationLines,radiusM,shape,[],true))green.push(p);
        for(const p of crowns)green.push(p);
      }
      const buildings = [], groundParts = buildingPartsRaw.filter(pt => pt.metrics.minH === 0);
      const pushB = cand => {
        const m = cand.metrics;
        const hNorm = m.totalH * scale;
        const minHNorm = clamp(m.minH * scale, 0, Math.max(0, hNorm - 0.05*scale));
        const roofHNorm = clamp(m.roofH * scale, 0, hNorm - minHNorm);
        let shaped=cand.shape;
        if(shaped==="sphere"){
          // Only a complete near-circular envelope supports reconstruction.
          // Avoid turning clipped arcs, courtyards or rectangles into globes.
          const radii=cand.mPts.map(([x,y])=>Math.hypot(x-cand.cx,y-cand.cy));
          const r=Math.sqrt(Math.abs(signedPolyArea(cand.mPts))/Math.PI);
          if(!cand.complete||cand.holesSlab.length||radii.length<8||
             radii.some(d=>d<.72*r||d>1.28*r)||m.estimatedHeight||cand.mPts.some(([x,y],i)=>{
               const [a,b]=cand.mPts[(i+1)%cand.mPts.length];
               return ((x-cand.cx)*(b-cand.cy)-(y-cand.cy)*(a-cand.cx))*signedPolyArea(cand.mPts)<=0;
             })){shapeFallbacks++;shaped="";}
        }
        buildings.push({ type: "poly", closed: true, h: hNorm, sourceRef:cand.sourceRef,
          ...(shaped?{buildingShape:shaped}:{}),
          ...(cand.structure?{structure:cand.structure}:{}),...(cand.parent?{structuralParent:cand.parent,structureBase:cand.structureBase}:{}),
          ...(cand.schematicWheel?{schematicWheel:true}:{}),buildingPart:cand.isPart,heightBasis:m.heightBasis,estimatedRoof:m.estimatedRoof, estimatedHeight:m.estimatedHeight, minH: minHNorm, roofH: roofHNorm, roofShape: m.roofShape, roofOrient: m.roofOrient, roofDir: m.roofDir, wallColor: m.wallColor, roofColor: m.roofColor, hPreScaled: true, points: cand.mPts.map(toSlab), ...(cand.holesSlab?.length ? { holes: cand.holesSlab } : {}) });
      };
      const partsIndex=makeSiteIndex(groundParts,radiusM);
      // A mapped outline can be a container for many elevated volumes. A
      // ground-only difference leaves a full-height slab across open structures.
      const allIndex=makeSiteIndex(buildingPartsRaw,radiusM);
      buildingOutlines.forEach(b => {
        const wheel=b.structure==="observation_wheel";
        if(b.envelope||wheel||b.tower||parentRefs.size){
          const nearby=allIndex?.query(b.minX,b.minY,b.maxX,b.maxY)??buildingPartsRaw;
          const linked=nearby.filter(p=>p.sourceRef&&parentRefs.get(p.sourceRef)===b.sourceRef&&parentRefs.has(p.sourceRef));
          const members=linked.length?linked:nearby.filter(p=>!parentRefs.has(p.sourceRef)&&pointInPoly(p.cx,p.cy,b.mPts)&&
            !b.holesSlab.some(r=>pointInPoly(...toSlab([p.cx,p.cy]),r)));
          // A tower outline can be the maximum plan envelope of its entire
          // stack. Require a base, a full matching elevated footprint, and
          // vertically contiguous mapped parts. Never infer missing stories.
          let stack=false;
          if(b.tower&&b.complete&&!b.holesSlab.length&&members.length>=2){
            let reached=0;
            for(const part of [...members].sort((a,c)=>a.metrics.minH-c.metrics.minH)){
              if(part.metrics.estimatedHeight||part.metrics.minH>reached+.001)continue;
              reached=Math.max(reached,part.metrics.totalH);
            }
            const area=Math.abs(signedPolyArea(b.mPts));
            stack=reached>=b.metrics.totalH-.001&&members.some(p=>{
              if(!(p.metrics.minH>0)||!p.complete||p.holesSlab.length||Math.abs(Math.abs(signedPolyArea(p.mPts))-area)>area*.001)return false;
              try{return !polygonEngine.difference([[b.mPts]],[[p.mPts]]).length;}catch{return false;}
            });
            if(stack&&!b.metrics.estimatedHeight&&reached>b.metrics.totalH+.01)heightDisputes++;
          }
          const levels=new Set(members.filter(p=>!p.metrics.estimatedHeight).map(p=>p.metrics.minH));
          if(stack||(b.envelope||wheel)&&members.length>=3&&levels.size>=2){
            nonSolidEnvelopes++;
            const structureBase={type:"poly",points:b.mPts.map(toSlab),holes:b.holesSlab};
            for(const p of members)if(!p.parent||wheel){
              p.parent=b.sourceRef;p.structureBase=structureBase;
              if(wheel||stack)p.structure=b.structure||"tower";
            }
            return;
          }
          if(wheel){
            // A vertical symbol requires a complete narrow, near-rectangular
            // footprint and compatible tagged heights. Never use a clipped span.
            const edges=b.mPts.map(([x,y],i)=>Math.hypot(x-b.mPts[(i+1)%b.mPts.length][0],y-b.mPts[(i+1)%b.mPts.length][1])).sort((a,b)=>b-a);
            const [span,,width]=edges,ratio=(b.metrics.totalH-b.metrics.minH)/span;
            if(!members.length&&b.complete&&!b.holesSlab.length&&edges.length===4&&
               b.metrics.heightBasis==="tag"&&ratio>.87&&ratio<1.13&&width<span*.25&&
               Math.abs(signedPolyArea(b.mPts))>span*width*.99){
              b.schematicWheel=true;schematicWheels++;pushB(b);
            }else unresolvedStructures++;
            return;
          }
        }
        if(!groundParts.length){pushB(b);return;}
        const parts=partsIndex?.query(b.minX,b.minY,b.maxX,b.maxY)??groundParts;
        // Remove only the occupied portion of a mapped parent. Subtract
        // in the same projected frame, including courtyards and part holes.
        const overlaps=parts.filter(pt=>(!parentRefs.has(pt.sourceRef)||parentRefs.get(pt.sourceRef)===b.sourceRef)&&pt.maxX>b.minX&&pt.minX<b.maxX&&pt.maxY>b.minY&&pt.minY<b.maxY);
        if(!overlaps.length){pushB(b);return;}
        const face=c=>[c.mPts.map(toSlab),...c.holesSlab];
        const region=face(b);
        try{
          const masks=overlaps.filter(pt=>pt.minX>=b.minX-1e-6&&pt.maxX<=b.maxX+1e-6&&pt.minY>=b.minY-1e-6&&pt.maxY<=b.maxY+1e-6).map(face);
          if(!masks.length){pushB(b);return;}
          const difference=polygonEngine.difference([region],masks);
          const remainder=polygonParts(difference);
          if(remainder.length!==difference.length)throw Error("Unresolved building contour");
          const area=poly=>poly.reduce((sum,r,i)=>sum+(i?-1:1)*Math.abs(signedPolyArea(r)),0);
          if(Math.abs(area(region)-difference.reduce((v,p)=>v+area(p),0))<1e-8){pushB(b);return;}
          partRepairs++;
          for(const p of remainder)pushB({...b,mPts:p.points.map(([x,y])=>[x/scale,-y/scale]),holesSlab:p.holes});
        }catch{conflicts++;pushB(b);}
      });
      buildingPartsRaw.forEach(pushB);

      // Resolve only physical ground conflicts. Broad park envelopes,
      // overhanging storeys and tree crowns are not ground exclusion masks.
      // Use a mapped, otherwise unclassified area only with a point AND
      // an interior aisle. Do not grow polygons from entrance locations.
      const unknown=parkingHints.filter(q=>!parking.some(p=>inside(p,q.xy)));
      for(const area of boundedAreas){
        const hit=unknown.filter(q=>q.eligible&&inside(area,q.xy));
        if(hit.length!==1||boundedAreas.some(a=>a!==area&&inside(a,hit[0].xy)))continue;
        const lane=aisleSamples.find(a=>a.xy.length>=2&&a.xy.every(q=>inside(area,q)));
        if(!lane||[...green,...buildings,...water,...plazas,...parking].some(p=>
          p.points&&inside(area,getRingInteriorProbe(p.points)||p.points[0])))continue;
        parking.push({...area,surfaceType:"parking",estimatedCover:true,estimatedBoundary:true,
          evidenceRefs:[hit[0].ref,lane.ref],source:"OpenStreetMap · area, parking point and aisle"});
      }
      hardscapeAudit.parkingPoints=parkingHints.length;
      hardscapeAudit.clippedCandidates=parking.length+plazas.length;
      if(hardscapeAudit.clippedCandidates){
        const masks=water.concat(beaches,roadAreas,footpathAreas,green.filter(p=>groundGreen.has(p.sourceRef)&&!p.canopy));
        reconcileGround([parking,plazas],masks,radiusM,hardscapeAudit,"paving");
        // Park boundaries include parking and footways. Keep the park's
        // actual outer extent but don't classify its mapped car park as grass.
        reconcileGround([green],parking.concat(plazas),radiusM,hardscapeAudit,"park");
      }

      const unmet=unknown.filter(q=>!parking.some(p=>inside(p,q.xy)));
      hardscapeAudit.unmatchedPoints=unmet.length;
      hardscapeAudit.pointExamples=unmet.slice(0,40);
      hardscapeAudit.inferredFromPoints=parking.filter(p=>p.evidenceRefs).length;
      const makeCategory = (name, kind, desc, color, fill, primitives, extra = {}) => ({
        name, kind, desc: `${primitives.length} ${desc}`, color, fill,
        visible: primitives.length > 0, opacity: 1, extrude: kind === "building", solidOnly: !["building", "rail", "road", "footpath"].includes(kind),
        customColor: false, primitives, ...extra
      });
      // Source order is bottom-to-top. Parking and plaza stay distinct until recovery finishes.
      // sitePresentationLayers then combines them into one Hardscape layer.
      const combinedRoads = [...roads, ...roadAreas];
      const combinedPaths = [...footpaths, ...footpathAreas];
      const layers = [
        makeCategory("Water", "water", "Water Features", "#0284c7", "#7bc6ec", water),
        makeCategory("Beach", "beach", "Beach / Sand Areas", "#b89a62", "#e7d3a4", beaches),
        makeCategory("Green Space", "green", "Green Spaces", "#6f9f79", "#9fd4ab", green),
        makeCategory("Plaza", "plaza", "Paved Areas", "#8a96a5", "#dfe4ec", plazas),
        makeCategory("Car parks", "parking", "Car Parks", "#a68d64", "#e6d7b9", parking),
        makeCategory("Paths", "footpath", "Paths / Cycleways", "#7d8794", null, combinedPaths),
        makeCategory("Roads", "road", "Road Network", "#637184", null, combinedRoads),
        makeCategory("Rails", "rail", "Railway tracks", "#776282", null, rails),
        makeCategory("Buildings", "building", "Buildings", "#0f172a", "#ffffff", buildings)
      ];
      for(const l of layers)for(const p of l.primitives){p.sourceIds=["osm"];if(!p.source)p.source="OpenStreetMap";}
      return { layers, counts: { retrieved:elements.length,hardscapeAudit,shapeFallbacks,heightDisputes,nonSolidEnvelopes,schematicWheels,unresolvedStructures,rails:rails.length,incompleteRings,invalidWays,subthreshold,hiddenTransport,excludedRails,repairedAreas,rejectedAreas,duplicates,partRepairs,conflicts,buildings: buildings.length, roads: roads.length + roadAreas.length, roadAreas: roadAreas.length, footpaths: footpaths.length + footpathAreas.length, footpathAreas: footpathAreas.length, green: green.length, beaches: beaches.length, water: water.length, bufferedWaterways: water.filter(p => p.isBufferedWaterway).length, seaAreas: water.filter(p => p.isCoastlineFill).length, parking: parking.length, plazas: plazas.length } };
    }

    function parseDXF(text, filename) {
      const lines = text.split(/\r?\n/), layersMap = Object.create(null);
      const getL = n => { const k = (n || "0").trim() || "0"; if (!layersMap[k]) { const m = classifyLayerName(k); layersMap[k] = { name: k, kind: m.kind, desc: "DXF Layer", color: m.color, fill: m.fill, visible: true, opacity: 1, extrude: m.extrude, solidOnly: m.solidOnly, primitives: [] }; } return layersMap[k]; };
      let i = 0;
      while (i < lines.length - 1) {
        const c = lines[i].trim(), v = lines[i + 1].trim();
        if (c === "0" && (v === "LINE" || v === "LWPOLYLINE")) {
          const type = v; let lyr = "0", x1 = 0, y1 = 0, x2 = 0, y2 = 0, flag = 0, curX = null; const pts = []; i += 2;
          while (i < lines.length - 1) {
            const cc = lines[i].trim(), vv = lines[i + 1].trim(); if (cc === "0") break;
            if (cc === "8") lyr = vv;
            else if (type === "LINE") { if (cc === "10") x1 = parseFloat(vv); else if (cc === "20") y1 = parseFloat(vv); else if (cc === "11") x2 = parseFloat(vv); else if (cc === "21") y2 = parseFloat(vv); }
            else { if (cc === "70") flag = parseInt(vv, 10) || 0; else if (cc === "10") curX = parseFloat(vv); else if (cc === "20" && curX !== null) { pts.push([curX, parseFloat(vv)]); curX = null; } }
            i += 2;
          }
          const layer = getL(lyr);
          if (type === "LINE") layer.primitives.push({ type: "line", x1, y1, x2, y2 });
          else if (pts.length >= 2) {
            const closed = (flag & 1) === 1 || (pts.length >= 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.01);
            if (closed) layer.primitives.push({ type: "poly", closed: true, h: layer.extrude ? 10 : 0, points: pts });
            else layer.primitives.push({ type: "polyline", points: pts });
          }
          continue;
        }
        i += 2;
      }
      const layers = Object.values(layersMap).filter(l => l.primitives.length > 0);
      if (!layers.length) throw new Error("No supported LINE/LWPOLYLINE entities found.");
      normalizeLayersBounds(layers);
      replaceSceneLayers(layers, filename.toUpperCase(), { diagramTitle: filename.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Imported DXF Drawing", resetTerrain:true, siteClipShape: "square" });
      showToast(`Loaded ${layers.length} DXF layers`);
    }

    function parseAnyJSON(text, filename = "IMPORT.JSON") {
      const data = JSON.parse(text);
      if (data && Array.isArray(data.layers) && !data.features && !data.elements) {
        const { layers: savedLayers, terrain: savedTerrain, ...rest } = data;
        if(savedTerrain?.heightsM && (!Number.isInteger(savedTerrain.gridSize)||savedTerrain.gridSize<3||savedTerrain.gridSize>201||!Array.isArray(savedTerrain.heightsM)||savedTerrain.heightsM.length!==savedTerrain.gridSize**2 || !savedTerrain.heightsM.every(Number.isFinite)))throw new Error("Invalid saved elevation grid.");
        for(const [key,value] of Object.entries(rest)){
          if(!Object.hasOwn(projectDefaults,key))continue;
          const def=projectDefaults[key];
          if(typeof def==="number" && !Number.isFinite(value))throw new Error("Invalid saved setting: "+key);
          if(["zoom","heightScale","roadWidthScale","siteRadiusM","pngScale"].includes(key)&&(!(value>0)||value>({zoom:100,heightScale:20,roadWidthScale:20,pngScale:8,siteRadiusM:1000000}[key])))throw new Error("Invalid saved setting: "+key);
          if(typeof def==="string" && typeof value!=="string")throw new Error("Invalid saved setting: "+key);
        }
        if(savedTerrain && (!Number.isInteger(savedTerrain.gridSize)||savedTerrain.gridSize<3||savedTerrain.gridSize>201))throw new Error("Invalid saved terrain size.");
        for(const [key,v] of Object.entries(savedTerrain||{}))if(typeof projectDefaults.terrain[key]==="number"&&!Number.isFinite(v))throw new Error("Invalid saved terrain setting: "+key);
        validateLayers(savedLayers);
        if(!savedLayers.every(l=>l && Array.isArray(l.primitives) && l.primitives.every(p=>p && typeof p==="object" && (!["poly","polyline"].includes(p.type)||Array.isArray(p.points)))))throw new Error("Invalid layer geometry. The current drawing is unchanged.");
        cancelActiveFetch(true);resetTerrainForNewSite();
        Object.assign(state,JSON.parse(JSON.stringify(projectDefaults)));
        for(const key of Object.keys(projectDefaults))if(key!=="layers"&&key!=="terrain"&&Object.hasOwn(rest,key))state[key]=rest[key];
        if(!THEMES[state.theme])state.theme="vellum";
        if(Math.abs(state.geoLat)>90||Math.abs(state.geoLon)>180){state.geoLat=projectDefaults.geoLat;state.geoLon=projectDefaults.geoLon;}
        if(!/^\d{4}-\d{2}-\d{2}$/.test(state.sunDate)||!Number.isFinite(Date.parse(state.sunDate)))state.sunDate=projectDefaults.sunDate;
        state.calloutX = clamp(Number(state.calloutX ?? 80), 0, 100);
        state.calloutY = clamp(Number(state.calloutY ?? 45), 0, 100);
        state.calloutScale = clamp(Number(state.calloutScale ?? 100), 75, 130);
        if (!["auto","stack", "individual"].includes(state.calloutArrange)) state.calloutArrange = "auto";
        state.calloutOffsets=rest.calloutOffsets && typeof rest.calloutOffsets==="object"?rest.calloutOffsets:{};
        state.calloutGroupOffset={x:clamp(Number(rest.calloutGroupOffset?.x)||0,-1,1),y:clamp(Number(rest.calloutGroupOffset?.y)||0,-1,1)};
        if (!state.calloutPositions || typeof state.calloutPositions !== "object" || Array.isArray(state.calloutPositions)) state.calloutPositions = {};
        else Object.entries(state.calloutPositions).forEach(([key, pos]) => {
          if (!pos || !Number.isFinite(Number(pos.x)) || !Number.isFinite(Number(pos.y))) delete state.calloutPositions[key];
          else state.calloutPositions[key] = { x: clamp(Number(pos.x), 0, 100), y: clamp(Number(pos.y), 0, 100) };
        });
        if(!Object.hasOwn(rest,"backgroundMode")&&state.theme!=="vellum"&&Object.hasOwn(THEMES,state.theme)){
          state.backgroundMode="custom";state.backgroundColor=THEMES[state.theme].bg;
        }
        if(!["transparent","white","custom"].includes(state.backgroundMode))state.backgroundMode="white";
        for(const k of ["rimColor","backgroundColor"])if(!/^#[0-9a-f]{6}$/i.test(state[k]))state[k]=paperDefaults[k];
        state.rimWeight=clamp(state.rimWeight,.15,2);
        if (!["anchor", "layer"].includes(state.calloutSort)) state.calloutSort = "anchor";
        if (typeof state.showCalloutLeaders !== "boolean") state.showCalloutLeaders = true;
        if (!["right", "left", "float", "none"].includes(state.calloutSide)) state.calloutSide = "right";
        state.terrain.stillWater=null;
        if (savedTerrain && typeof savedTerrain === "object") {
          for(const key of Object.keys(projectDefaults.terrain))if(Object.hasOwn(savedTerrain,key))state.terrain[key]=savedTerrain[key];
        }
        if(!state.terrain.heightsM){state.terrain.enabled=false;state.terrain.mode="none";state.terrain.sourceLabel="No DEM loaded";}
        else {state.terrain.minM=Math.min(...state.terrain.heightsM);state.terrain.maxM=Math.max(...state.terrain.heightsM);}
        if(!Array.isArray(state.windRoseBins)||state.windRoseBins.length!==16||!state.windRoseBins.every(v=>Number.isFinite(v)&&v>=0))state.windRoseBins=null;
        if (!state.mapColors || typeof state.mapColors !== "object") state.mapColors = {};
        if (!Number.isFinite(Number(state.siteRadiusM)) || Number(state.siteRadiusM) <= 0) state.siteRadiusM = 500;
        if (state.siteClipShape !== "circle" && state.siteClipShape !== "square") state.siteClipShape = "square";
        replaceSceneLayers(savedLayers, state.docName || filename.toUpperCase(),{restore:true,panX:rest.panX,panY:rest.panY,siteEvidence:rest.siteEvidence});
        recomputeContours(); recomputeSlopeAspect(); recomputeHydrology(); recomputeFloodRisk(); renderScene();
        document.dispatchEvent(new Event("site-project-loaded"));
        showToast("Project JSON loaded"); return;
      }
      if (data && Array.isArray(data.elements)) {
        if (/runtime error|timed out|out of memory|incomplete/i.test(data.remark||"")) throw new Error("Incomplete Overpass file. The previous scene has been kept.");
        const bounds = inferBoundsFromOSM(data.elements);
        if (!bounds) throw new Error("Overpass JSON has no geometry (include 'out geom;').");
        const { layers, counts } = parseOSMElements(data.elements, bounds.centerLat, bounds.centerLon, bounds.radiusM, "square", getSelectedFilters());
        if (!layers.some(l=>l.primitives.length))throw new Error("No features match the selected layers.");
        replaceSceneLayers(layers, filename.toUpperCase(), { diagramTitle: filename.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Imported Overpass OSM", siteRadiusM: Math.round(bounds.radiusM), siteClipShape: "square", geoLat: bounds.centerLat, geoLon: bounds.centerLon, resetTerrain: true });
        setOsmStatus(`Imported: ${counts.buildings} buildings, ${counts.roads} roads, ${counts.rails||0} rail lines, ${counts.footpaths} paths, ${(counts.parking||0)+(counts.plazas||0)} hardscape features, ${counts.green} green spaces, ${counts.beaches || 0} beaches and ${counts.water} water features. ${coverageNote(layers,bounds.radiusM,"square")}`, "ok");
        showToast(`Imported Overpass JSON (${counts.buildings} buildings)`); return;
      }
      const features = data.type === "FeatureCollection" ? data.features : (data.type === "Feature" ? [data] : []);
      if (!features.length) throw new Error("Unrecognized JSON format.");
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity, coordCount = 0;
      let firstLon=null;
      const sc = c => { if (Array.isArray(c) && c.length >= 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && Math.abs(Number(c[0])) <= 180 && Math.abs(Number(c[1])) <= 90) { const lo=Number(c[0]),y=Number(c[1]);if(firstLon===null)firstLon=lo;const x=firstLon+wrapLon(lo-firstLon); minLon = Math.min(minLon, x); maxLon = Math.max(maxLon, x); minLat = Math.min(minLat, y); maxLat = Math.max(maxLat, y); coordCount++; } };
      const visitCoords = value => { if (!Array.isArray(value)) return; if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") { sc(value); return; } value.forEach(visitCoords); };
      const visitGeometry = g => { if (!g) return; if (g.type === "GeometryCollection") (g.geometries || []).forEach(visitGeometry); else visitCoords(g.coordinates); };
      features.forEach(f => visitGeometry(f?.geometry));
      const declaredCrs = String(data.crs?.properties?.name || data.crs?.name || "").toUpperCase();
      const crsIsWgs84 = !declaredCrs || /(EPSG[:/ ]?4326|CRS84|OGC:CRS84)/.test(declaredCrs);
      const isDeg = crsIsWgs84 && coordCount > 0 && (maxLon - minLon) < 2 && (maxLat - minLat) < 2;
      const midLat = isDeg ? (minLat + maxLat) / 2 : 0, cosLat = isDeg ? Math.cos((midLat * Math.PI) / 180) : 1;
      const siteMeta=data.axocad_site;
      const preserveSite=siteMeta&&[siteMeta.lat,siteMeta.lon,siteMeta.radius_m].every(Number.isFinite)&&siteMeta.radius_m>0&&Math.abs(siteMeta.lat)<90&&Math.abs(siteMeta.lon)<=180&&siteMeta.radius_m<1000000;
      const proj = c => preserveSite ? [wrapLon(c[0]-siteMeta.lon)*111320*Math.cos(siteMeta.lat*Math.PI/180),(c[1]-siteMeta.lat)*111320] : isDeg ? [(firstLon+wrapLon(c[0]-firstLon))*111320*cosLat,c[1]*111320] : [c[0], c[1]];
      const cleanGeoRing=ring=>{
        if(!Array.isArray(ring))return [];
        const out=[];
        for(const pt of ring){
          if(!Array.isArray(pt)||!Number.isFinite(pt[0])||!Number.isFinite(pt[1]))return [];
          const q=proj(pt),prev=out.at(-1);
          if(!prev||Math.hypot(q[0]-prev[0],q[1]-prev[1])>1e-8)out.push(q);
        }
        if(out.length>1&&Math.hypot(out[0][0]-out.at(-1)[0],out[0][1]-out.at(-1)[1])<1e-8)out.pop();
        return repairSiteRing(out);
      };
      const layersMap = Object.create(null);
      const getL = n => { if (!layersMap[n]) { const m = classifyLayerName(n); layersMap[n] = { name: n, kind: m.kind, desc: "GeoJSON", color: m.color, fill: m.fill, visible: true, opacity: 1, extrude: m.extrude, solidOnly: m.solidOnly, primitives: [] }; } return layersMap[n]; };
      features.forEach(f => {
        if (!f?.geometry) return;
        const p = f.properties || {};
        const textTags = [p.class, p.subclass, p.kind, p.type, p.feature_type, p.landcover, p.natural, p.landuse, p.highway, p.waterway].filter(Boolean).join(" ").toLowerCase();
        const geoLanduse = String(p.landuse || "").toLowerCase();
        const geoNatural = String(p.natural || "").toLowerCase();

        const geoLandcover = String(p.landcover || "").toLowerCase();
        const site = classifySite(p);
        const geoGreen = site.isGreen || /\b(farmland|farm|pasture|meadow|grassland|grass|forest|woodland|wood|scrub|vegetation|greenfield|orchard|vineyard|allotments|bare.rock|bare.ground|scree|mud)\b/.test(textTags);
        const geoWater = site.isWaterA || site.isWaterL || (!geoGreen && /\b(water|river|lake|reservoir|sea|ocean|pond|canal|stream)\b/.test(textTags));
        const geoGreenCombined = `${geoLanduse} ${geoNatural} ${geoLandcover}`;
        const geoGreenFill = /bare_ground|bare_rock|scree|rock|stone|gravel|earth|mud/.test(geoGreenCombined) ? "#c5b69f"
          : /wetland|marsh|reedbed|bog|fen/.test(geoGreenCombined) ? "#91ad9b"
          : /forest|wood|tree|plantation|shrub|scrub|heath|moor|fell/.test(geoGreenCombined) ? "#89a780"
          : /farmland|farm|pasture|meadow|orchard|vineyard|crop|allotment/.test(geoGreenCombined) ? "#b5c493" : "#a5c391";
        const geoPath=site.isFootpath || /\b(trail|hiking|footpath|path|bridleway|track|footway|cycleway)\b/.test(textTags);
        const geoTree=/^(tree|shrub|tree_row)$/.test(p.natural)||p.barrier==="hedge";
        const geoLine=/LineString$/.test(f.geometry.type);
        const railLine=geoLine&&/^(rail|light_rail|tram|narrow_gauge|funicular|monorail|subway|preserved|disused|abandoned|construction|proposed)$/.test(p.railway||p.kind);
        const buried=!!p.buried||p.location==="underground"||!!(p.tunnel&&p.tunnel!=="no")||p.railway==="subway"&&p.location!=="surface"&&p.buried!==false;
        if(buried&&geoLine&&!railLine&&(geoPath||site.isRoad||p.kind==="road"||p.kind==="footpath"))return;
        const railMeta=railLine?{railway:p.railway||"rail",railStatus:p.rail_status||"active",buried,grade:Number(p.grade??p.layer)||0,
          gauge:p.gauge,service:p.service,usage:p.usage,embankment:!!p.embankment,referenceOnly:!!p.reference_only||buried||!!(p.rail_status&&p.rail_status!=="active")||/^(abandoned|disused|construction|proposed)$/.test(p.railway)}:{};
        const inferredName = p.building || p["building:part"] ? "A-MASS"
          : railLine ? "C-RAIL" : p.railway==="platform"?(geoLine?"C-PATH":"L-PLAZ")
          : geoTree ? "L-PARK"
          : geoPath && !site.isPlaza ? "C-PATH"
          : !geoLine && (site.isParking || /\b(car.?park|parking)\b/.test(textTags)) ? "L-PARKING"
          : geoWater ? "C-WATR"
          : site.isPlaza ? "L-PLAZ"
          : site.isFootpath || /\b(trail|hiking|footpath|path|bridleway|track)\b/.test(textTags) ? "C-PATH"


          : (p.highway || /road|street|highway|carriageway/.test(textTags)) ? "C-ROAD"
          : geoGreen ? "L-PARK"
          : (/^(beach|sand|shingle)$/.test(String(p.natural || p.landcover || "").toLowerCase()) || /\b(beach|sand|shingle)\b/.test(textTags)) ? "L-BEACH"
          : (site.isPlaza||/plaza|square|pedestrian area|hardscape/.test(textTags)) ? "L-PLAZ" : "GIS-DATA";
        const n = railLine?"Rails":(geoPath || geoLine) && /car.?park|parking/i.test(String(p.layer||"")) ? inferredName : typeof p.layer==="string" && p.layer.trim() && !Number.isFinite(Number(p.layer)) ? p.layer : inferredName;
        const lyr = getL(n), g = f.geometry;
        if (n === "L-PARKING" || /CAR.?PARK|PARKING/.test(String(n).toUpperCase())) lyr.kind = "parking";
        const bm = (p.building || p["building:part"]) ? getBuildingMetrics(p, 10) : null;
        const hVal = bm ? bm.totalH : Math.max(0,Number(p.height_m)||0);
        const extra = bm ? { minH: bm.minH, roofH: bm.roofH, roofShape: bm.roofShape, roofOrient: bm.roofOrient, roofDir: bm.roofDir, wallColor: bm.wallColor, roofColor: bm.roofColor } : {
          buildingShape:p.building_shape,structure:p.structure,structuralParent:p.structural_parent,minH:Math.max(0,Number(p.min_height_m)||0),roofH:Math.max(0,Number(p.roof_height_m)||0),
          roofDir:Number.isFinite(p.roof_direction)?p.roof_direction:null,roofShape:p.roof_shape||"flat",roofOrient:p.roof_orientation||"along"};
        if(geoTree && (g.type==="Point"||g.type==="MultiPoint")){
          const info=canopyDiameter(p);
          for(const xy of g.type==="Point"?[g.coordinates]:g.coordinates){
            const [x,y]=proj(xy);
            lyr.primitives.push({type:"poly",closed:true,canopy:true,treeCrown:true,fill:"#759e75",estimatedWidth:info.estimatedWidth,points:canopyRing(x,y,info.widthM/2)});
          }
          return;
        }
        const addGeoPolygon = rings => {
          if (!rings?.[0] || rings[0].length < 3) return;
          const outer = cleanGeoRing(rings[0]);
          if(outer.length<3||!isSimpleRing(outer))return;
          const holes = rings.slice(1).map(cleanGeoRing).filter(r=>r.length>=3&&isSimpleRing(r)&&pointInPoly(...r[0],outer));
          lyr.primitives.push({ type: "poly", closed: true, h: hVal, ...extra, surfaceClass:p.surface_class,surfaceType:p.surface_type,surfaceMaterial:p.surface, ...(p.tree_crown?{treeCrown:true,canopy:true}:{}), estimatedCover:!!p.estimated_cover, coverageEvidence:["agreement","single-source","mixed"].includes(p.coverage_evidence)?p.coverage_evidence:undefined, coverageResolutionM:Number.isFinite(p.coverage_resolution_m)&&p.coverage_resolution_m>=10?p.coverage_resolution_m:undefined, estimatedWidth:!!p.width_estimated, estimatedHeight:bm?.estimatedHeight??!!p.height_estimated,estimatedRoof:bm?.estimatedRoof??!!p.roof_estimated,buildingPart:!!p.building_part,heightBasis:bm?.heightBasis||p.height_basis,generalized:!!p.generalized, waterType:p.water_type, sourceRef:p.source_ref,bridge:!!p.bridge&&p.bridge!=="no",source:p.source,sourceIds:Array.isArray(p.source_ids)?p.source_ids:[], ...(lyr.kind==="green" && geoGreen ? { fill: geoGreenFill } : {}), points: outer, ...(holes.length ? { holes } : {}) });
        };
        if(geoLine && (geoWater || geoTree)){
          const meta=geoTree?canopyDiameter(p):channelWidth({...p,waterway:p.waterway||p.kind||p.class,width:p.width_m||p.width});
          for(const line of g.type==="LineString"?[g.coordinates]:g.coordinates)
            if(line.length>1)lyr.primitives.push({type:"polyline",points:line.map(proj),...meta,linearCover:geoTree?"trees":"channel"});
          return;
        }
        if (g.type === "Polygon") addGeoPolygon(g.coordinates);
        else if (g.type === "MultiPolygon") g.coordinates.forEach(addGeoPolygon);
        else if (g.type === "LineString" && g.coordinates.length >= 2) lyr.primitives.push({ type: "polyline", ...railMeta,deckMinM:parseOsmLengthMeters(p.deck_min_m)??undefined,deckElevationM:Number.isFinite(p.deck_elevation_m)?p.deck_elevation_m:undefined,widthM: parseOsmLengthMeters(p.width_m??p.width) || (railLine?3:geoWater ? getOsmWaterWidthM(p) : getOsmRoadWidthM(p)), points: g.coordinates.map(proj),sourceRef:p.source_ref,bridge:!!p.bridge&&p.bridge!=="no",source:p.source,sourceIds:Array.isArray(p.source_ids)?p.source_ids:[],generalized:!!p.generalized,estimatedWidth:!!p.width_estimated||railLine&&!parseOsmLengthMeters(p.width_m??p.width) });
        else if (g.type === "MultiLineString") g.coordinates.forEach(line => line?.length >= 2 && lyr.primitives.push({ type: "polyline", ...railMeta,deckMinM:parseOsmLengthMeters(p.deck_min_m)??undefined,deckElevationM:Number.isFinite(p.deck_elevation_m)?p.deck_elevation_m:undefined,widthM: parseOsmLengthMeters(p.width_m??p.width) || (railLine?3:geoWater ? getOsmWaterWidthM(p) : getOsmRoadWidthM(p)), points: line.map(proj),sourceRef:p.source_ref,bridge:!!p.bridge&&p.bridge!=="no",source:p.source,sourceIds:Array.isArray(p.source_ids)?p.source_ids:[],generalized:!!p.generalized,estimatedWidth:!!p.width_estimated }));
        else if (g.type === "GeometryCollection") (g.geometries || []).forEach(geom => { if (geom.type === "Polygon") addGeoPolygon(geom.coordinates); else if (geom.type === "MultiPolygon") geom.coordinates.forEach(addGeoPolygon); else if (geom.type === "LineString" && geom.coordinates.length >= 2) lyr.primitives.push({ type: "polyline", ...railMeta,deckMinM:parseOsmLengthMeters(p.deck_min_m)??undefined,deckElevationM:Number.isFinite(p.deck_elevation_m)?p.deck_elevation_m:undefined,widthM: parseOsmLengthMeters(p.width_m??p.width) || (railLine?3:geoWater ? getOsmWaterWidthM(p) : getOsmRoadWidthM(p)), points: geom.coordinates.map(proj) }); else if (geom.type === "MultiLineString") geom.coordinates.forEach(line => line?.length >= 2 && lyr.primitives.push({ type: "polyline", ...railMeta,deckMinM:parseOsmLengthMeters(p.deck_min_m)??undefined,deckElevationM:Number.isFinite(p.deck_elevation_m)?p.deck_elevation_m:undefined,widthM: parseOsmLengthMeters(p.width_m??p.width) || (railLine?3:geoWater ? getOsmWaterWidthM(p) : getOsmRoadWidthM(p)), points: line.map(proj),sourceRef:p.source_ref,bridge:!!p.bridge&&p.bridge!=="no",source:p.source,sourceIds:Array.isArray(p.source_ids)?p.source_ids:[],generalized:!!p.generalized,estimatedWidth:!!p.width_estimated })); });
      });
      const layers = Object.values(layersMap).filter(l => l.primitives.length > 0);
      let importedRadius;
      if(preserveSite){
        validateLayers(layers);importedRadius=siteMeta.radius_m;
        const scale=48/importedRadius;
        for(const l of layers)for(const p of l.primitives){
          const transform=([x,y])=>[x*scale,-y*scale];
          p.points=p.points.map(transform);
          if(p.holes)p.holes=p.holes.map(h=>h.map(transform));
          for(const key of ["h","minH","roofH"])if(p[key])p[key]*=scale;
        }
      }else importedRadius=normalizeLayersBounds(layers,true);
      if(!importedRadius)throw new Error("No usable GeoJSON geometry.");
      for(const layer of layers){
        const lines=layer.primitives.filter(p=>p.linearCover);
        if(!lines.length)continue;
        const areas=layer.primitives.filter(p=>!p.linearCover);
        layer.primitives=areas.concat(buildBufferedWaterwayAreas(lines,importedRadius,"square",layer.kind==="water"?areas:[],layer.kind==="green"));
      }
      replaceSceneLayers(layers, filename.toUpperCase(), { diagramTitle: filename.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Imported GeoJSON", resetTerrain:true, siteRadiusM: importedRadius, siteClipShape: preserveSite&&siteMeta.shape==="circle"?"circle":"square", ...(preserveSite?{geoLat:siteMeta.lat,geoLon:siteMeta.lon}:isDeg ? { geoLat: midLat, geoLon: wrapLon((minLon + maxLon) / 2) } : {}) });
      showToast(`Loaded ${layers.length} GeoJSON layers`);
    }

    function parseOBJ(text, filename) {
      const verts = [], layersMap = Object.create(null); let cur = "OBJ-MESH";
      const getL = n => { if (!layersMap[n]) { const m = classifyLayerName(n); layersMap[n] = { name: n, kind: m.kind, desc: "OBJ Group", color: m.color, fill: m.fill, visible: true, opacity: 1, extrude: false, solidOnly: false, primitives: [] }; } return layersMap[n]; };
      text.split(/\r?\n/).forEach(line => {
        const p = line.trim().split(/\s+/);
        if (p[0] === "v") verts.push([parseFloat(p[1]), parseFloat(p[3] ?? p[2])]);
        else if (p[0] === "o" || p[0] === "g") cur = p[1] || cur;
        else if (p[0] === "f" && p.length >= 4) { const pts = p.slice(1).map(tok => verts[(i=>i<0?verts.length+i:i-1)(parseInt(tok.split("/")[0],10))]).filter(Boolean); if (pts.length >= 3) getL(cur).primitives.push({ type: "poly", closed: true, points: pts }); }
      });
      const layers = Object.values(layersMap).filter(l => l.primitives.length > 0);
      if (!layers.length) throw new Error("No faces found in OBJ.");
      normalizeLayersBounds(layers); replaceSceneLayers(layers, filename.toUpperCase(), { diagramTitle: filename.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Imported 3D OBJ", resetTerrain:true, siteClipShape: "square" });
      showToast(`Loaded OBJ (${layers.length} groups)`);
    }

    function parseSTL(buffer, filename) {
      const prims = [], view = new DataView(buffer);
      const isBin = buffer.byteLength >= 84 && (84 + view.getUint32(80, true) * 50 === buffer.byteLength);
      if (isBin) {
        const count = view.getUint32(80, true); let off = 84;
        for (let i = 0; i < Math.min(count, 12000); i++) { off += 12; const pts = []; for (let v = 0; v < 3; v++) { pts.push([view.getFloat32(off, true), view.getFloat32(off + 4, true)]); off += 12; } off += 2; prims.push({ type: "poly", closed: true, points: pts }); }
      } else {
        let cur = [];
        new TextDecoder().decode(buffer).split(/\r?\n/).forEach(l => {
          const m = l.trim().match(/^vertex\s+(-?\d*\.?\d+(?:e[-+]?\d+)?)\s+(-?\d*\.?\d+(?:e[-+]?\d+)?)/i);
          if (m) { cur.push([parseFloat(m[1]), parseFloat(m[2])]); if (cur.length === 3) { prims.push({ type: "poly", closed: true, points: cur }); cur = []; } }
        });
      }
      if (!prims.length) throw new Error("No triangles found in STL.");
      const layers = [{ name: "STL-MESH", kind: "other", desc: `${prims.length} Facets`, color: "#334155", visible: true, opacity: 1, extrude: false, solidOnly: false, primitives: prims }];
      normalizeLayersBounds(layers); replaceSceneLayers(layers, filename.toUpperCase(), { diagramTitle: filename.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Imported STL Mesh", resetTerrain:true, siteClipShape: "square" });
      showToast(`Loaded STL (${prims.length} facets)`);
    }

    function parseImage(file) {
      const r = new FileReader();
      r.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const off = document.createElement("canvas"); off.width = 120; off.height = clamp(Math.round((img.height / img.width) * 120),20,2400);
          const oc = off.getContext("2d"); oc.drawImage(img, 0, 0, off.width, off.height);
          const data = oc.getImageData(0, 0, off.width, off.height).data, thresh = +document.getElementById("sl-thresh").value, prims = [];
          for (let y = 0; y < off.height; y += 2) {
            let start = -1;
            for (let x = 0; x < off.width; x++) {
              const i = (y * off.width + x) * 4, lum = data[i+3]<128?255:0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              if (lum < thresh && start < 0) start = x;
              if (start >= 0 && (lum >= thresh || x === off.width - 1)) { const end=lum>=thresh?x-1:x;if(end-start>=1)prims.push({type:"line",x1:start,y1:y,x2:end,y2:y});start=-1; }
            }
          }
          const layers = [{ name: "RASTER-TRACE", kind: "other", desc: "Local Trace", color: "#0f172a", visible: true, opacity: 1, extrude: false, solidOnly: false, primitives: prims }];
          normalizeLayersBounds(layers); replaceSceneLayers(layers, file.name.toUpperCase(), { diagramTitle: file.name.replace(/\.[^.]+$/, "").toUpperCase(), diagramSub: "Raster Vector Trace", resetTerrain:true, siteClipShape: "square" });
          showToast(`Vectorized ${prims.length} segments`);
        };
        img.onerror=()=>showToast("Image decode failed. Current drawing retained.",true);
        img.src = ev.target.result;
      };
      r.readAsDataURL(file);
    }

    function handleFile(file) {
      if (!file) return; cancelActiveFetch(true);
      const ext = file.name.split(".").pop().toLowerCase();
      if (["png", "jpg", "jpeg", "bmp"].includes(ext)) return parseImage(file);
      if (ext === "stl") { const r = new FileReader(); r.onload = e => { try { parseSTL(e.target.result, file.name); } catch (err) { showToast(`STL error: ${err.message}`, true); } }; return r.readAsArrayBuffer(file); }
      const r = new FileReader();
      r.onload = e => {
        try {
          if (ext === "dxf") parseDXF(e.target.result, file.name);
          else if (ext === "geojson" || ext === "json") parseAnyJSON(e.target.result, file.name);
          else if (ext === "obj") parseOBJ(e.target.result, file.name);
          else showToast(`Unsupported file: .${ext}`, true);
        } catch (err) { showToast(`Parse error: ${err.message}`, true); }
      };
      r.readAsText(file);
    }

