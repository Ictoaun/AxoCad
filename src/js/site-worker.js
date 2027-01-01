    // Use the same standalone functions on either thread. Only trusted source
    // and static classification constants enter the Blob. All site data travels
    // as structured messages, including downloaded tags and coordinates.
    function siteWorkerCode(){
      const shared=[
        recoverPaving,polygonParts,clipFaces,reconcileGround,riverJunctions,makeSiteIndex,clamp,wrapLon,normalizeOsmColor,signedPolyArea,ensureCCW,
        classifySite,distPtToSeg,rdpOpen,rdpClosed,rasterizeRoadSDF,extractSDFContours,
        getRingInteriorProbe,buildPolygonsWithHoles,footprintPixels,buildClipPolygon,
        clipPolygonToConvex,clipSegment,stitchRelationRings,parseOsmLengthMeters,
        mappedRoadWidth,getOsmRoadWidthM,pointInPoly,getBuildingMetrics,channelWidth,getOsmWaterWidthM,
        buildBufferedWaterwayAreas,canopyDiameter,canopyRing,projectToBoundary,
        boundaryArc,repairSiteRing,isSimpleRing,coastalAreas,coastlineFillConflictsWithLand,
        parseOSMElements
      ];
      return [
        '"use strict";',
        'const polygonEngine=('+polygonEngineFactory.toString()+')();',
        'const OSM_COLOR_NAMES='+JSON.stringify(OSM_COLOR_NAMES)+';',
        'const channelTest='+channelTest+',pathTest='+pathTest+';',
        'const matchesCover='+matchesCover.toString()+';',
        ...shared.map(fn=>fn.toString()),
        'let coverTests;',
        'self.onmessage='+mapSiteInWorker.toString()+';'
      ].join("\n");
    }

    function mapSiteInWorker(event){
      const {args,tests}=event.data;
      try{
        coverTests=tests;
        // Keep one full input for multipolygon relations and directed coasts.
        // Deliver bounded batches so the UI can paint and cancel between them.
        const {layers,counts}=args[0].regional?recoverPaving(args[0]):parseOSMElements(...args);
        const total=layers.reduce((n,l)=>n+l.primitives.length,0);
        self.postMessage({kind:"start",counts,total,layers:layers.map(l=>({...l,primitives:[]}))});
        layers.forEach(({primitives},index)=>{
          for(let i=0;i<primitives.length;i+=384){
            self.postMessage({kind:"batch",index,items:primitives.slice(i,i+384)});
          }
        });
        self.postMessage({kind:"done"});
      }catch(error){self.postMessage({kind:"error",message:String(error.message||error)});}
    }

    function processSiteInWorker(args,signal,progress){
      return new Promise((resolve,reject)=>{
        let worker,url,timeout,result,total,received=0,finished=false;
        const finish=(error,value)=>{
          if(finished)return;
          finished=true;
          clearTimeout(timeout);
          signal?.removeEventListener("abort",cancel);
          worker?.terminate();
          if(url)URL.revokeObjectURL(url);
          if(error)reject(error);else resolve(value);
        };
        const cancel=()=>finish(new DOMException("Site cancelled","AbortError"));
        if(signal?.aborted)return cancel();
        try{
          url=URL.createObjectURL(new Blob([siteWorkerCode()],{type:"text/javascript"}));
          worker=new Worker(url);
          signal?.addEventListener("abort",cancel,{once:true});
          timeout=setTimeout(()=>finish(new Error("Site worker timed out")),90000);
          worker.onerror=e=>{e.preventDefault();finish(new Error(e.message||"Worker unavailable"));};
          worker.onmessageerror=()=>finish(new Error("Invalid worker message"));
          worker.onmessage=({data})=>{
            if(finished)return;
            try{
              if(data.kind==="start"){
                result={layers:data.layers,counts:data.counts};total=data.total;
              }else if(data.kind==="batch"){
                result.layers[data.index].primitives.push(...data.items);
                received+=data.items.length;
                progress?.(received,total);
              }else if(data.kind==="done"&&result&&received===total){
                renderStats.workerJobs++;finish(null,result);
              }else finish(new Error(data.message||"Incomplete map geometry"));
            }catch(error){finish(error);}
          };
          worker.postMessage({args,tests:coverTests});
        }catch(error){finish(error);}
      });
    }

    async function prepareSiteGeometry(args,signal,progress){
      if(signal?.aborted)throw new DOMException("Site cancelled","AbortError");
      if(args[0].regional||args[0].length>=300){
        try{return await processSiteInWorker(args,signal,progress);}
        catch(error){
          if(signal?.aborted)throw error;
          renderStats.workerFallbacks++;
          // file:// or a restrictive content policy may disallow Blob workers.
          await new Promise(resolve=>setTimeout(resolve,0));
          if(signal?.aborted)throw new DOMException("Site cancelled","AbortError");
        }
      }
      return args[0].regional?recoverPaving(args[0]):parseOSMElements(...args);
    }
