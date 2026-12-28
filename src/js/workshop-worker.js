    // The worker reads only the compiled program. Imported project strings,
    // locations and manufacturing settings are always structured messages.
    const workshopSource=document.currentScript?.textContent||"";
    function workshopCode(){
      const between=(a,b)=>workshopSource.split(a)[1].split(b)[0];
      return [
        '"use strict";',between("/*clip-start*/","/*clip-end*/"),
        'const polygonEngine=('+polygonEngineFactory.toString()+')();',
        'let state,cachedContours,master,job;',
        'const presentationLayers=()=>state.layers,sourceCredits=()=>state.credits.slice();',
        'const getUnifiedRoadSurfaces=()=>{throw Error("Transport union failed. Check the source geometry.")};',
        ...[planDXF,drawingBounds,escapeXml,clamp,signedPolyArea,ensureCCW,pointInPoly,projectToBoundary,canopyRing,makeSiteIndex,masterSite,
          cadTransport,checkCAD,getMetersPerSlab,siteTerrainMesh,sampleTerrainM,clipPolyToTerrainGrid,
          clipPolygonToConvex,buildClipPolygon,repairSiteRing,polygonParts,isSimpleRing].map(f=>f.toString()),
        ...Object.entries({cadRound,cadKey,cadEdge,cadSitePlate,cadFace,faceBounds}).map(([k,f])=>"const "+k+"="+f+";"),
        between("/*fab-start*/","/*fab-end*/"),
        between("/*zip-start*/","/*zip-end*/"),
        between("/*serial-"+"start*/","/*serial-"+"end*/"),
        'self.onmessage='+workshopMessage.toString()+';'
      ].join("\n");
    }
    function workshopMessage({data}){
      const progress=message=>self.postMessage({message});
      try{
        if(data.packageName){
          if(!job)throw Error("Recalculate before exporting.");
          if(data.o)job.o.includeDWG=job.report.settings.includeDWG=data.o.includeDWG;
          progress("Encoding profiles and assembly guide");
          const bytes=fabPackage(job,data.packageName,data.extra);
          self.postMessage({bytes},[bytes.buffer]);return;
        }
        if(data.site){
          state=data.site;cachedContours=data.site.contours;master=null;
          progress("Preparing mapped boundaries");master=masterSite();
        }
        if(!master)throw Error("Refresh the site and try again.");
        job=fabricate(data.o,master,progress);
        self.postMessage({job});
      }catch(e){self.postMessage({error:e.message||String(e)});}
    }
    function fabricationSession(){
      let worker,signature,abort;
      const close=()=>{
        worker?.terminate();worker=null;signature=null;
        abort?.(new Error("Calculation cancelled."));abort=null;
      };
      function run(o,key,progress,packageName=null,extra={}){
        if(abort)close();
        return new Promise((resolve,reject)=>{
          if(!worker){
            const url=URL.createObjectURL(new Blob([workshopCode()],{type:"text/javascript"}));
            try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
          }
          abort=reject;
          worker.onerror=e=>{abort=null;close();reject(Error(e.message||"Worker failed. Recalculate from the saved settings."));};
          worker.onmessage=({data})=>{
            if(data.message)return progress(data.message);
            abort=null;
            if(data.error){signature=null;reject(Error(data.error));}
            else{signature=key;resolve(data.bytes||data.job);}
          };
          const {siteRadiusM,siteClipShape,geoLat,geoLon,terrain}=state;
          const site=key===signature?null:{siteRadiusM,siteClipShape,geoLat,geoLon,terrain,
            siteEvidence:state.siteEvidence,layers:presentationLayers().filter(l=>l.visible),credits:sourceCredits(state.dataSources),contours:cachedContours};
          worker.postMessage({site,o,packageName,extra});
        });
      }
      return {run,close,pack:(name,extra,progress,options=null)=>run(options,signature,progress,name,extra)};
    }
