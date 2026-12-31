    // Source extents only route requests. No bounding box is itself paving evidence.
    function pavingRequests(lat,lon,radius){
      const dy=radius/111320,dx=dy/Math.cos(lat*Math.PI/180);
      const [w,s,e,n]=[lon-dx,lat-dy,lon+dx,lat+dy].map(q=>q.toFixed(7));
      const bbox=[w,s,e,n].join(",");
      if(e>3.3&&w<7.25&&n>50.73&&s<53.6){
        // BGT includes historical versions. Also inspect dates, status,
        // material and level client-side before using any polygon.
        const api="https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/";
        return ["wegdeel/items?functie=parkeervlak",
          "onbegroeidterreindeel/items?fysiek_voorkomen=open%20verharding",
          "onbegroeidterreindeel/items?fysiek_voorkomen=gesloten%20verharding"].map((path,i)=>({
            id:"bgt",collection:["parking","unit paving","sealed paving"][i],
            url:api+path+"&bbox="+bbox+"&f=json&limit=500&filter=eind_registratie%20IS%20NULL"
          }));
      }
      if(e>-74.26&&w< -73.69&&n>40.49&&s<40.93){
        const where="intersects(the_geom, 'POLYGON (("+[w+" "+s,e+" "+s,e+" "+n,w+" "+n,w+" "+s].join(", ")+"))')";
        return [{id:"nyc",collection:"parking",url:"https://data.cityofnewyork.us/resource/7cgt-uhhz.geojson?$where="+encodeURIComponent(where)+"&$limit=500"}];
      }
      return [];
    }
    async function readPaving(lat,lon,radius,signal){
      return Promise.all(pavingRequests(lat,lon,radius).map(async({id,collection,url})=>{
        const stats={id,collection},start=performance.now();
        try{
          const data=await boundedPayload(url,signal,16000,"json",9000000);
          if(data?.type!=="FeatureCollection"||!Array.isArray(data.features)||data.features.length>500)
            throw Error("Invalid surface response");
          Object.assign(stats,{received:data.features.length,
            partial:!!data.links?.some(l=>l.rel==="next")||data.features.length===500,
            responseTime:data.timeStamp||null});
          return {stats,features:data.features};
        }catch(e){stats.error=String(e.message).slice(0,120);return {stats,features:[]};}
        finally{stats.ms=Math.round(performance.now()-start);}
      }));
    }

    // Runs in the existing geometry worker. Return additions only. Invalid
    // or unavailable secondary sources can never replace the primary scene.
    function recoverPaving({bundles,blockers,lat,lon,radius,shape}){
      const plate=buildClipPolygon(48,shape),scale=48/radius,fx=111320*scale*Math.cos(lat*Math.PI/180);
      const faceArea=p=>(Math.abs(signedPolyArea(p.points))-(p.holes||[]).reduce((v,h)=>v+Math.abs(signedPolyArea(h)),0))/(scale*scale);
      const refs=new Set(),items=[],reports=[],reportsByName=new Map();
      for(const {stats,features} of bundles){
        const report={...stats,inactive:0,unsupported:0,invalid:0,duplicate:0,outside:0,accepted:0,pieces:0,addedM2:0,examples:[]};
        reports.push(report);reportsByName.set(stats.collection,report);
        const dutch=stats.id==="bgt",parking=stats.collection==="parking";
        for(const feature of features){
          const p=feature?.properties||{},g=feature?.geometry;
          if(dutch&&(p.status!=="bestaand"||p.eind_registratie||p.termination_date||String(p.in_onderzoek)==="true")||
             !dutch&&!["New","Updated","Unchanged"].includes(p.status)){report.inactive++;continue;}
          if(dutch?(p.relatieve_hoogteligging!==0||!["open verharding","gesloten verharding"].includes(p.fysiek_voorkomen)||
              (parking?p.functie!=="parkeervlak":!!p.functie)||!p.lokaal_id):String(p.feat_code)!=="5000"){
            report.unsupported++;continue;
          }
          const polys=g?.type==="Polygon"?[g.coordinates]:g?.type==="MultiPolygon"?g.coordinates:null;
          if(!Array.isArray(polys)||!polys.length){report.invalid++;continue;}
          let ref;
          if(dutch)ref="bgt:"+p.lokaal_id;
          else{
            // The NYC GeoJSON projection omits the row ID. This stable local
            // fingerprint is only a lookup aid, never an official identifier.
            const token=JSON.stringify(g.coordinates);
            let h=0;for(let j=0;j<token.length;j++)h=(Math.imul(h,31)+token.charCodeAt(j))>>>0;
            ref="nyc:geometry-"+h.toString(16);
          }
          if(refs.has(ref)){report.duplicate++;continue;}
          refs.add(ref);
          for(const raw of polys){
            try{
              if(!Array.isArray(raw)||!raw.length)throw Error();
              const rings=raw.map(r=>{
                if(r.length<4||r.length>30000||r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])throw Error();
                const clean=repairSiteRing(r.map(([x,y])=>{
                  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-lon)>1||Math.abs(y-lat)>1)throw Error();
                  return [(x-lon)*fx,(lat-y)*111320*scale];
                }));
                if(!isSimpleRing(clean))throw Error();
                return clean;
              });
              if(rings.slice(1).some(h=>!pointInPoly(...h[0],rings[0])))throw Error();
              const pieces=clipFaces(rings[0],rings.slice(1),plate,true);
              if(!pieces.length){report.outside++;continue;}
              for(const part of pieces)items.push({...part,type:"poly",closed:true,regionalSurface:true,
                sourceIds:[stats.id],sourceRef:ref,collection:stats.collection,
                source:dutch?"PDOK · BGT":"NYC OTI · Planimetric Parking Lot",
                sourceDate:dutch?p.tijdstip_registratie:null,surfaceType:parking?"parking":"hardstanding",
                surfaceMaterial:dutch?p.fysiek_voorkomen:undefined});
            }catch{report.invalid++;}
          }
        }
      }
      // Preserve explicit openings in higher-priority paving, even where
      // the second map has a single unsplit boundary.
      const remaining=items.slice(),audit={};
      reconcileGround([remaining],blockers,radius,audit,"paving");
      const accepted=new Set(),added=[];
      for(const p of remaining){
        const area=faceArea(p),report=reportsByName.get(p.collection);
        if(p.surfaceConflict||area<.05)continue;
        if(p.groundTrim){
          const [points,...holes]=p.sourceBoundary;
          const length=p.points.reduce((v,a,i)=>v+Math.hypot(a[0]-p.points.at(i-1)[0],a[1]-p.points.at(i-1)[1]),0)/scale;
          if(area<.5||area<.03*faceArea({points,holes})||2*area/length<.25)continue;
          p.estimatedBoundary=true;
        }
        if(!accepted.has(p.sourceRef)){report.accepted++;accepted.add(p.sourceRef);}
        report.pieces++;report.addedM2+=area;added.push(p);
      }
      const distinct=new Set();
      for(const p of items)if(!distinct.has(p.sourceRef)){
        distinct.add(p.sourceRef);
        const r=reportsByName.get(p.collection);
        if(!accepted.has(p.sourceRef)){
          r.blockedOrSliver=(r.blockedOrSliver||0)+1;
          if(r.examples.length<12)r.examples.push(p.sourceRef);
        }
      }
      for(const r of reports)r.addedM2=+r.addedM2.toFixed(3);
      return {layers:[{kind:"parking",primitives:added.filter(p=>p.surfaceType==="parking")},
        {kind:"plaza",primitives:added.filter(p=>p.surfaceType!=="parking")}],counts:{reports,audit}};
    }

    async function addRegionalPaving(site,bundles,lat,lon,radius,shape,signal){
      if(!bundles.length)return;
      const blockers=[];
      for(const l of site.layers)for(const p of l.primitives){
        if(l.kind==="building"&&bundles[0].stats.id==="bgt")continue; // Ground-level BGT material geometry independently supports continuity.
        if(p.type!=="poly"||p.bridge||p.minH>0||p.schematicWheel||p.treeCrown||p.canopy)continue;
        blockers.push({points:p.points,type:"poly",holes:["parking","plaza"].includes(l.kind)?[]:p.holes});
      }
      const input={regional:true,bundles,lat,lon,radius,shape,blockers};
      const result=await prepareSiteGeometry([input],signal);
      if(signal.aborted)return;
      validateLayers(result.layers.map(l=>({...l,name:l.kind,color:"#e6d7b9"})));
      const audit=site.counts.hardscapeAudit??={};
      audit.regional=result.counts.reports;
      audit.regionalClipping=result.counts.audit;
      for(const {kind,primitives} of result.layers){
        const l=site.layers.find(l=>l.kind===kind);
        if(l&&primitives.length)l.primitives=l.primitives.concat(primitives);
      }
      updateFusedCounts(site);
    }
