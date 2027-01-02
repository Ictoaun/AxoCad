    // =========================================================================
    // 8. SCENE MANAGEMENT, SAMPLE SITE & LAYER STACK UI
    // =========================================================================
    function syncPaper(){
      for(const field of document.querySelectorAll("[data-paper]")){
        const value=state[field.dataset.paper];
        if(field.type==="checkbox")field.checked=value;
        else field.value=value;
      }
      canvas.style.backgroundImage=state.backgroundMode==="transparent"?"conic-gradient(#edf0f3 25%,white 0 50%,#edf0f3 0 75%,white 0)":"none";
      canvas.style.backgroundSize="18px 18px";
      const toggle=(id,on)=>document.getElementById(id).style.display=on?"":"none";
      toggle("paper-custom",state.backgroundMode==="custom");
      toggle("paper-edge",state.rimOutline);
      toggle("callout-order",!state.preserveCallouts);
    }
    function syncControlsFromState() {
      syncPaper();
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
      const setChk = (id, b) => { const el = document.getElementById(id); if (el) el.checked = Boolean(b); };

      setVal("sheet-margin",state.sheetMarginMM);
      setVal("sheet-denom",state.planScale||"");
      describeSheet();
      setVal("sl-exp", state.explosion); setTxt("val-exp", `${Math.round(state.explosion)}`);
      setVal("sl-yaw", state.yaw); setTxt("val-yaw", `${Math.round(state.yaw)}°`);
      setVal("sl-pitch", state.pitch); setTxt("val-pitch", `${Math.round(state.pitch)}°`);
      setVal("sl-fov", state.perspFov); setTxt("val-fov", `${Number(state.perspFov).toFixed(1)}×`);
      document.getElementById("fov-wrap").style.display = state.projection === "persp" ? "block" : "none";
      setVal("sl-zoom", Math.round(state.zoom * 100)); setTxt("val-zoom", `${Math.round(state.zoom * 100)}%`);
      setVal("sl-lw", state.lineweight); setTxt("val-lw", Number(state.lineweight).toFixed(1));
      setVal("sl-hscale", state.heightScale); setTxt("val-hscale", `${Number(state.heightScale).toFixed(1)}×`);
      setVal("sl-rail-weight",state.railTickWeight??68);setTxt("val-rail-weight",(state.railTickWeight??68)+"%");
      setVal("sl-rail-line", state.railLineWidth); setTxt("val-rail-line", state.railLineWidth+" px");
      setVal("sl-rail-spacing", state.railSpacing); setTxt("val-rail-spacing", state.railSpacing+" m");
      setVal("sl-rail-tick", state.railTickLength); setTxt("val-rail-tick", state.railTickLength+" px");
      setVal("sl-road-wscale", state.roadWidthScale); setTxt("val-road-wscale", `${Number(state.roadWidthScale).toFixed(2)}×`);
      setVal("sel-proj", state.projection); setVal("sel-theme", state.theme); setVal("sel-font", state.fontFamily);
      setVal("sel-callout", state.calloutSide); setVal("sel-callout-sort", state.calloutSort || "anchor"); setVal("sel-callout-arrange", state.calloutArrange || "stack"); setVal("sel-png-scale", String(state.pngScale || 2));
      syncCalloutPlacementControls();
      setChk("chk-callout-leaders", state.showCalloutLeaders !== false);
      setVal("sel-callout-leader-style", state.calloutLeaderStyle || "elbow"); setVal("sel-callout-align", state.calloutAlign || "center");
      setVal("sl-callout-gap", state.calloutGap ?? 10); setTxt("val-callout-gap", `${Math.round(state.calloutGap ?? 10)} px`);
      setVal("sl-callout-inset", state.calloutInset ?? 36); setTxt("val-callout-inset", `${Math.round(state.calloutInset ?? 36)} px`);
      setVal("sl-callout-leader-width", state.calloutLeaderWidth ?? 1); setTxt("val-callout-leader-width", Number(state.calloutLeaderWidth ?? 1).toFixed(1));
      setVal("sl-callout-opacity", state.calloutOpacity ?? 92); setTxt("val-callout-opacity", `${Math.round(state.calloutOpacity ?? 92)}%`);
      setVal("sl-plate-opacity", state.plateOpacity ?? 16); setTxt("val-plate-opacity", `${Math.round(state.plateOpacity ?? 16)}%`);
      setChk("chk-export-frame", state.exportFrame !== false);
      setVal("sl-export-frame-inset", state.exportFrameInset ?? 16); setTxt("val-export-frame-inset", `${Math.round(state.exportFrameInset ?? 16)} px`);
      setVal("inp-diagram-title", state.diagramTitle || ""); setVal("inp-diagram-sub", state.diagramSub || "");

      setChk("chk-extrude", state.extrude); setChk("chk-roofs", state.showRoofs);
      setChk("chk-unified-roads", state.showUnifiedRoads); setChk("chk-osm-colors", state.useOsmColors);
      setChk("chk-north-arrow", state.showNorthArrow); setChk("chk-callout-sub", state.showCalloutSub);
      setChk("chk-plates", state.showPlates); setChk("chk-guides", state.showGuides);
      setChk("chk-satellite-water",state.showSatelliteWater!==false); setChk("chk-trees", state.showTreeDots!==false);
      setChk("chk-green-outlines", state.greenOutlines); setChk("chk-title-block", state.showTitleBlock);
      setChk("chk-scale-bar", state.showScaleBar); setChk("chk-diagram-sub",state.showDiagramSubtitle!==false);
      setVal("sel-info-corner",state.infoCorner||"auto"); setVal("sel-credit-corner",state.creditCorner||"left");

      setChk("chk-sun-real", state.sunReal); setVal("inp-sun-date", state.sunDate); setVal("inp-sun-tz", state.sunTz);
      setVal("sl-sun-time", state.sunTime); setTxt("val-sun-time", fmtHours(state.sunTime));
      setVal("sl-sun-az", state.sunManualAz); setTxt("val-sun-az", `${Math.round(state.sunManualAz)}°`);
      setVal("sl-sun-alt", state.sunManualAlt); setTxt("val-sun-alt", `${Math.round(state.sunManualAlt)}°`);
      setChk("chk-heliodon", state.showHeliodon); setChk("chk-shadows", state.showShadows);
      setVal("sel-shadow-mode", state.shadowMode); setVal("sl-shad-op", Math.round(state.shadowOpacity * 100)); setTxt("val-shad-op", `${Math.round(state.shadowOpacity * 100)}%`);
      syncSunControlsVisibility();

      setChk("chk-topo-enable", state.terrain.enabled); setChk("chk-topo-mesh", state.terrain.showMesh);
      setChk("chk-topo-contours", state.terrain.showContours); setChk("chk-topo-wire", state.terrain.showWireframe);
      setChk("chk-drape", state.terrain.drape); setVal("sl-relief", state.terrain.reliefScale); setTxt("val-relief", `${Number(state.terrain.reliefScale).toFixed(1)}×`);
      setVal("sel-contour-iv", String(state.terrain.contourIntervalM)); setVal("sel-topo-res", String(state.terrain.gridSize));

      setVal("sel-analysis", state.analysisOverlay); setVal("sel-heatmap-style", state.heatmapStyle);
      document.querySelectorAll(".quick-overlay").forEach(btn => btn.classList.toggle("active", btn.dataset.overlay === state.analysisOverlay));
      document.querySelectorAll("[data-flood-mode]").forEach(btn => btn.classList.toggle("active", btn.dataset.floodMode === state.floodMode));
      document.getElementById("flood-surge-wrap").style.display = state.floodMode === "surge" ? "flex" : "none";
      document.getElementById("flood-pluvial-wrap").style.display = state.floodMode === "pluvial" ? "flex" : "none";
      setVal("sl-flood-lvl", state.floodLevelM); setTxt("val-flood-lvl", `+${Number(state.floodLevelM).toFixed(2)}m`);
      setVal("sel-rain-event", String(state.rainEventMmH)); setTxt("val-rain-mm", `${state.rainEventMmH} mm/h`);
      setChk("chk-flow-paths", state.showFlowPaths); setChk("chk-flood-bldg-tint", state.floodFlagBldgs);
      setChk("chk-bldg-heatmap", state.bldgHeatmap); setChk("chk-wind", state.showWind);
      setVal("sl-wind-dir", state.windDirDeg); setTxt("val-wind-dir", `${state.windDirDeg}° ${compassLabel(state.windDirDeg)}`);
      setVal("sl-wind-spd", state.windSpeedMs); setTxt("val-wind-spd", `${state.windSpeedMs}`);
      setChk("chk-walk-rings", state.showWalkRings); setChk("chk-legend", state.showLegend);
      setChk("chk-section-enable", state.showSection);
      document.getElementById("section-controls").style.display = state.showSection ? "grid" : "none";
      document.getElementById("section-panel").classList.toggle("open", state.showSection);
      setVal("sl-sec-ang", state.sectionAngle); setTxt("val-sec-ang", `${state.sectionAngle}°`);
      setVal("sl-sec-off", state.sectionOffset); setTxt("val-sec-off", `${Math.round(state.sectionOffset * getMetersPerSlab())}m`);

      updateHudUI(); updateSunReadouts(); updateTerrainReadouts(); updateExportStats(); renderWindRose();
    }

    function syncSunControlsVisibility() {
      document.getElementById("sun-real-controls").style.display = state.sunReal ? "flex" : "none";
      document.getElementById("sun-manual-controls").style.display = state.sunReal ? "none" : "flex";
    }

    function updateHudUI() {
      document.getElementById("hud-mode-orbit").classList.toggle("active", state.cameraMode === "orbit");
      document.getElementById("hud-mode-pan").classList.toggle("active", state.cameraMode === "pan");
      viewport.classList.toggle("mode-orbit", state.cameraMode === "orbit");
      document.getElementById("hud-proj-toggle").textContent = state.projection === "persp" ? "Persp" : (state.projection === "mil" ? "Mil" : (state.projection === "dim" ? "Dim" : "Iso"));
      document.getElementById("hud-proj-toggle").classList.toggle("active", state.projection === "persp");
      hudStatsEl.textContent = `${Math.round(state.yaw)}° / ${Math.round(state.pitch)}°`;
      document.getElementById("btn-assemble-toggle").textContent = state.explosion > 0 ? "Assemble" : "Explode";
    }

    function resetTerrainForNewSite() {
      activeDemRequestId++;
      activeWindRequestId++;
      const t = state.terrain;
      t.enabled = false; t.interpolatedNodes=0; t.stillWater=null; t.heightsM = null; t.minM = 0; t.maxM = 0; t.mode = "none";
      t.sourceLabel = "No DEM loaded";
      state.analysisOverlay = "none"; state.showFlowPaths = false; state.showWind = false; state.windRoseBins = null;
      state.windDirDeg = 235; state.windSpeedMs = 6;
      const windBtn = document.getElementById("btn-fetch-wind");
      windBtn.disabled = false; windBtn.textContent = "Fetch Real Wind Rose";
      document.getElementById("sl-wind-dir").value = 235;
      document.getElementById("val-wind-dir").textContent = "235° SW";
      document.getElementById("sl-wind-spd").value = 6;
      document.getElementById("val-wind-spd").textContent = "6";
      invalidateTerrainCaches();
      document.getElementById("chk-topo-enable").checked = false;
      document.getElementById("topo-source-tag").textContent = t.sourceLabel;
      document.getElementById("st-elev-min").textContent = "—";
      document.getElementById("st-elev-max").textContent = "—";
      document.getElementById("st-elev-rel").textContent = "—";
      document.getElementById("st-slope-ok").textContent = "—";
      document.getElementById("st-slope-avg").textContent = "—";
      document.getElementById("st-aspect-opt").textContent = "—";
      document.getElementById("st-flood-pct").textContent = "—";
      document.getElementById("st-flood-depth").textContent = "—";
      document.getElementById("st-flood-bldgs").textContent = "—";
      document.getElementById("flood-risk-badge").textContent = "Terrain needed";
      document.getElementById("flood-analysis-note").textContent = "Load a real DEM or generate terrain before running flood screening.";
      document.getElementById("analysis-quality-note").textContent = "Solar and wind use flat ground until elevation data is loaded. Fetch a DEM for terrain and flood studies.";
      document.getElementById("wind-rose-caption").textContent = "Wind data belongs to the active site. Fetch a new wind rose for this location.";
      renderWindRose();
    }

    function validateLayers(layers){
      const point=q=>Array.isArray(q)&&q.length>=2&&Number.isFinite(q[0])&&Number.isFinite(q[1]);
      const ring=(q,min)=>Array.isArray(q)&&q.length>=min&&q.every(point);
      for(const l of layers){
        if(!l||typeof l.name!=="string"||!Array.isArray(l.primitives)|| (l.opacity!==undefined&&!Number.isFinite(l.opacity)))throw new Error("Invalid layer definition. Current drawing retained.");
        for(const p of l.primitives){
          if(!p||typeof p!=="object")throw new Error("Invalid primitive.");
          if(p.type==="poly"||p.type==="polyline"){
            if(!ring(p.points,p.type==="poly"?3:2)|| (p.holes!==undefined&&(!Array.isArray(p.holes)||!p.holes.every(h=>ring(h,3)))))throw new Error("Invalid polygon coordinates. Current drawing retained.");
          }else if(p.type==="line"&&![p.x1,p.y1,p.x2,p.y2].every(Number.isFinite))throw new Error("Invalid line coordinates.");
          for(const key of ["h","minH","roofH","widthM","w"])if(p[key]!==undefined&&(!Number.isFinite(p[key])||p[key]<0))throw new Error("Invalid feature dimensions.");
        }
      }
    }
    function sitePresentationLayers(input,restore=false){
      const layers=input.slice();
      const paved=layers.filter(l=>["hardscape","parking","plaza"].includes(l.kind));
      if(paved.length&&!(paved.length===1&&paved[0].kind==="hardscape")){
        // Prefer a deliberate, visible style. Stable priority breaks ties independently of stack order.
        const score=l=>8*Number(l.visible!==false)+4*Number(!!l.customColor)+["plaza","parking","hardscape"].indexOf(l.kind);
        const ranked=paved.slice().sort((a,b)=>score(b)-score(a));
        const chosen=ranked[0],primitives=paved.flatMap(l=>l.primitives.map(p=>({...p,
          surfaceClass:p.surfaceClass||l.kind,surfaceType:p.surfaceType||l.kind})));
        const merged={...chosen,name:"Hardscape",kind:"hardscape",primitives,desc:primitives.length+" Paved areas",
          visible:paved.some(l=>l.visible!==false),solidOnly:true,extrude:false};

        if(restore){
          merged.legacyStyles=paved.map(({primitives,...style})=>style);
          for(const map of [state.calloutOffsets,state.calloutPositions])if(map){
            const key=getCalloutPositionKey(merged);
            for(const l of ranked)if(map[getCalloutPositionKey(l)]){map[key]??=map[getCalloutPositionKey(l)];break;}
          }
        }
        for(let i=layers.length-1;i>=0;i--)if(paved.includes(layers[i])){
          if(layers[i]===paved[0])layers[i]=merged;else layers.splice(i,1);
        }
      }
      for(const l of layers)if(l.kind==="hardscape"&&!l.customColor)
        Object.assign(l,{color:"#a68d64",fill:"#e6d7b9"});
      // Normalise the old default order once. Custom stacks retain their
      // positions and a saved offset stays with its named layer.
      const path=layers.findIndex(l=>l.kind==="footpath"),road=layers.findIndex(l=>l.kind==="road");
      if(path>=0&&road===path+1&&layers.filter(l=>l.kind==="road"||l.kind==="footpath").length===2)
        [layers[path],layers[road]]=[layers[road],layers[path]];
      if(layers.length===7&&["building","road","footpath","hardscape","green","beach","water"].every(k=>layers.some(l=>l.kind===k))){
        layers.splice(Math.max(path,road)+1,0,{name:"Rails",kind:"rail",color:"#776282",fill:null,
          desc:"0 Railway tracks",visible:false,opacity:1,extrude:false,solidOnly:false,customColor:false,primitives:[]});
      }
      return layers;
    }

    function replaceSceneLayers(newLayers, docName, meta = {}) {
      if(Array.isArray(newLayers)){
        validateLayers(newLayers);
        newLayers=sitePresentationLayers(newLayers,meta.restore);
      }
      if(activeFetchCtrl)cancelActiveFetch(true);
      if(meta.resetTerrain&&state.printSettings)state.printSettings.parts={};
      if(!meta.restore){state.labelLayout=null;state.sheetFrames=[];}
      state.siteEvidence=meta.siteEvidence||null;
      state.layers = Array.isArray(newLayers) ? newLayers : [];
      state.docName = docName || "UNTITLED"; state.panX = Number.isFinite(meta.panX)?meta.panX:0; state.panY = Number.isFinite(meta.panY)?meta.panY:10;
      if (meta.diagramTitle !== undefined) state.diagramTitle = meta.diagramTitle;
      if (meta.diagramSub !== undefined) state.diagramSub = meta.diagramSub;
      const provenance=getSceneSourceIds(state.layers);
      state.dataSources=Array.isArray(meta.dataSources)?meta.dataSources.filter(id=>Object.hasOwn(SOURCE_CATALOG,id)):provenance.length?provenance:meta.resetTerrain?[]:(Array.isArray(state.dataSources)?state.dataSources:[]);
      if(!state.dataSources.length&&/OpenStreetMap/i.test(state.diagramSub||""))state.dataSources=["osm"];
      if (meta.siteRadiusM !== undefined) state.siteRadiusM = meta.siteRadiusM;
      if (meta.siteClipShape !== undefined) state.siteClipShape = meta.siteClipShape === "circle" ? "circle" : "square";
      if (meta.geoLat !== undefined) { state.geoLat = meta.geoLat; state.sunTz = Math.round((meta.geoLon ?? state.geoLon) / 15); }
      if (meta.geoLon !== undefined) { state.geoLon = meta.geoLon; state.sunTz = Math.round(meta.geoLon / 15); }
      if (meta.resetTerrain) { resetTerrainForNewSite(); state.calloutOffsets={};state.calloutGroupOffset={x:0,y:0}; }
      invalidateTerrainCaches(); invalidateRoadCache();
      docNameEl.textContent = state.docName;
      updateLayerList(); syncControlsFromState();
      if(meta.fit)fitDrawing();else renderScene();
    }

    function normalizeLayersBounds(layers,physicalHeights=false) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      layers.forEach(l => l.primitives.forEach(p => {
        if (p.type === "line") { minX = Math.min(minX, p.x1, p.x2); maxX = Math.max(maxX, p.x1, p.x2); minY = Math.min(minY, p.y1, p.y2); maxY = Math.max(maxY, p.y1, p.y2); }
        else if (p.points) p.points.forEach(pt => { minX = Math.min(minX, pt[0]); maxX = Math.max(maxX, pt[0]); minY = Math.min(minY, pt[1]); maxY = Math.max(maxY, pt[1]); });
      }));
      validateLayers(layers);
      if (!Number.isFinite(minX)) return;
      const scale = 96 / Math.max(maxX - minX || 1, maxY - minY || 1), cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const tx = x => (x - cx) * scale, ty = y => -(y - cy) * scale;
      layers.forEach(l => l.primitives.forEach(p => {
        if (p.type === "line") { p.x1 = tx(p.x1); p.y1 = ty(p.y1); p.x2 = tx(p.x2); p.y2 = ty(p.y2); }
        else if (p.points) {
          p.points = p.points.map(pt => [tx(pt[0]), ty(pt[1])]);
          if (p.holes) p.holes = p.holes.map(h => h.map(pt => [tx(pt[0]), ty(pt[1])]));
          if (p.h && !p.hPreScaled) {
            const sf = scale * (physicalHeights?1:0.65);
            p.h = physicalHeights?p.h*sf:clamp(p.h * sf, 1.0, 28);
            if (p.minH) p.minH = Math.min(p.h - 0.3, p.minH * sf);
            if (p.roofH) p.roofH = Math.min(p.h * 0.72, p.roofH * sf);
          }
        }
      }));
      return 48/scale;
    }

    const expandedLayers=new WeakSet();
    function updateLayerList() {
      layerListEl.innerHTML = "";
      if (!state.layers.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "font-size:11.5px;color:var(--muted);text-align:center;padding:18px 10px;border:1.5px dashed var(--border);border-radius:8px;";
        empty.textContent = "Scene is empty. Load Sample, fetch OSM in Map, or drop a file.";
        layerListEl.appendChild(empty); return;
      }
      [...state.layers].reverse().forEach((layer, revIdx) => {
        const realIdx = state.layers.length - 1 - revIdx;
        const isArea = ["green", "hardscape", "plaza", "water", "parking", "beach"].includes(layer.kind);
        const colorVal = layer.kind==="hardscape"&&!layer.customColor?(THEMES[state.theme]||THEMES.vellum).defaultPlaza:(layer.color && /^#[0-9a-f]{6}$/i.test(layer.color)) ? layer.color : "#334155";
        const item = document.createElement("div"); item.className = "layer-item";
        item.innerHTML = `
          <div class="layer-head">
            <div class="layer-left">
              <input type="checkbox" ${layer.visible ? "checked" : ""} data-idx="${realIdx}" class="chk-vis" />
              <input type="color" value="${colorVal}" data-idx="${realIdx}" class="layer-color-input" />
              <input type="text" value="${escapeXml(layer.name)}" data-idx="${realIdx}" class="layer-name-input" />
            </div>
            <span class="layer-meta">${layer.primitives.length}</span>
            <button type="button" class="layer-toggle ghost" aria-expanded="false">•••</button>
          </div>
          <div class="layer-options" hidden>
          <div class="row" style="justify-content:space-between;">
            <input type="text" value="${escapeXml(layer.desc ?? "")}" placeholder="Layer note" data-idx="${realIdx}" class="layer-desc-input" />
            ${isArea ? `<button type="button" class="icon-btn btn-solid-toggle ${layer.solidOnly ? "active" : ""}" data-idx="${realIdx}">${layer.solidOnly ? "Solid" : "Line"}</button>` : ""}
            <input type="range" min="0.1" max="1" step="0.05" value="${layer.opacity ?? 1}" data-idx="${realIdx}" class="sl-op" style="width:${isArea ? 56 : 72}px;" />
          </div>
<div class="layer-actions">
              <button type="button" class="icon-btn btn-up" data-idx="${realIdx}" ${realIdx === state.layers.length - 1 ? "disabled" : ""}>↑ Up</button>
              <button type="button" class="icon-btn btn-down" data-idx="${realIdx}" ${realIdx === 0 ? "disabled" : ""}>↓ Down</button>
              <button type="button" class="icon-btn del btn-del" data-idx="${realIdx}">Remove</button>
            </div>
          </div>`;
        const option=item.querySelector(".layer-options"),button=item.querySelector(".layer-toggle");
        function expand(open){
          option.hidden=!open;button.setAttribute("aria-expanded",open);
          if(open)expandedLayers.add(layer);else expandedLayers.delete(layer);
        }
        expand(expandedLayers.has(layer));button.onclick=()=>expand(option.hidden);
        for(const [selector,label] of Object.entries({".chk-vis":"Show",".layer-color-input":"Colour",".layer-name-input":"Name",
          ".layer-toggle":"Options",".layer-desc-input":"Note",".sl-op":"Opacity",".btn-up":"Move up",".btn-down":"Move down",".btn-del":"Remove"})){
          const node=item.querySelector(selector);node.title=label+" · "+layer.name;node.setAttribute("aria-label",node.title);
        }
        layerListEl.appendChild(item);
      });
      layerListEl.querySelectorAll(".chk-vis").forEach(el => el.addEventListener("change", e => { state.layers[+e.target.dataset.idx].visible = e.target.checked; invalidateTerrainCaches(); invalidateRoadCache(); updateExportStats(); renderScene(); }));
      layerListEl.querySelectorAll(".layer-color-input").forEach(el => el.addEventListener("input", e => { const l = state.layers[+e.target.dataset.idx]; l.color = e.target.value; l.customColor = true; if (["green", "hardscape", "plaza", "water", "parking", "beach"].includes(l.kind)) l.fill = e.target.value; scheduleScene(); }));
      layerListEl.querySelectorAll(".layer-name-input").forEach(el => el.addEventListener("input", e => { state.layers[+e.target.dataset.idx].name = e.target.value; scheduleScene(); }));
      layerListEl.querySelectorAll(".layer-desc-input").forEach(el => el.addEventListener("input", e => { state.layers[+e.target.dataset.idx].desc = e.target.value; scheduleScene(); }));
      layerListEl.querySelectorAll(".btn-solid-toggle").forEach(el => el.addEventListener("click", e => { const l = state.layers[+e.target.dataset.idx]; l.solidOnly = !l.solidOnly; updateLayerList(); renderScene(); }));
      layerListEl.querySelectorAll(".btn-up").forEach(el => el.addEventListener("click", e => { const i = +e.target.dataset.idx; if (i < state.layers.length - 1) { [state.layers[i], state.layers[i + 1]] = [state.layers[i + 1], state.layers[i]]; updateLayerList(); renderScene(); } }));
      layerListEl.querySelectorAll(".btn-down").forEach(el => el.addEventListener("click", e => { const i = +e.target.dataset.idx; if (i > 0) { [state.layers[i], state.layers[i - 1]] = [state.layers[i - 1], state.layers[i]]; updateLayerList(); renderScene(); } }));
      layerListEl.querySelectorAll(".btn-del").forEach(el => el.addEventListener("click", e => { state.layers.splice(+e.target.dataset.idx, 1); invalidateTerrainCaches(); invalidateRoadCache(); updateLayerList(); updateExportStats(); renderScene(); }));
      layerListEl.querySelectorAll(".sl-op").forEach(el => el.addEventListener("input", e => { state.layers[+e.target.dataset.idx].opacity = +e.target.value; scheduleScene(); }));
    }

    function loadSampleSite() {
      cancelActiveFetch(true);
      state.calloutOffsets={};state.calloutGroupOffset={x:0,y:0};state.analysisOverlay="none";state.siteClipShape="square";state.dataSources=[];state.siteEvidence=null;
      state.siteRadiusM = 120; state.geoLat = 57.5867; state.geoLon = -3.8689; state.sunTz = 0; state.explosion = 0;
      const sampleLayers = [
        {
          name: "C-WATR", kind: "water", desc: "River & Quay Edge", color: "#0284c7", fill: "#7bc6ec",
          visible: true, opacity: 1, extrude: false, solidOnly: true,
          primitives: [{ type: "poly", closed: true, points: [[-48, -34], [-10, -27], [25, -39], [48, -24], [48, -41], [24,-45], [-12,-40], [-48, -44]] }]
        },
        {
          name: "L-PARK", kind: "green", desc: "Parks & Greens", color: "#9fd4ab", fill: "#9fd4ab",
          visible: true, opacity: 1, extrude: false, solidOnly: true,
          primitives: [
            { type: "poly", closed: true, points: [[-44, -18], [-22, -18], [-22, 1], [-44, 1]] },
            { type: "poly", closed: true, points: [[-4, -16], [18, -16], [18, 4], [-4, 4]] }
          ]
        },
        {
          name: "C-ROAD", kind: "road", desc: "Unified Street Network", color: "#334155",
          visible: true, opacity: 1, extrude: false, solidOnly: false,
          primitives: [
            { type: "polyline", widthM: 8.5, w: 1.4, points: [[-48, 14], [13, 14]] },
            { type: "polyline", widthM: 8.5, w: 1.4, points: [[31, 14], [48, 14]] },
            { type: "polyline", widthM: 6.0, w: 1.0, points: [[-14, -26], [-14, 46]] },
            { type: "polyline", widthM: 5.5, w: 1.0, points: [[22, -24], [22, 5]] },
            { type: "polyline", widthM: 5.5, w: 1.0, points: [[22, 23], [22, 46]] },
            // Roundabout ring to showcase seamless boolean union with zero overlapping wedges!
            { type: "polyline", widthM: 5.0, w: 0.9, points: [
              [22 + 9, 14], [22 + 6.4, 14 + 6.4], [22, 14 + 9], [22 - 6.4, 14 + 6.4],
              [22 - 9, 14], [22 - 6.4, 14 - 6.4], [22, 14 - 9], [22 + 6.4, 14 - 6.4], [22 + 9, 14]
            ]}
          ]
        },
        {
          name: "A-MASS", kind: "building", desc: "3D Site Massing", color: "#0f172a", fill: "#ffffff",
          visible: true, opacity: 1, extrude: true, solidOnly: false,
          primitives: [
            { type: "poly", closed: true, h: 12, roofH: 3.6, roofShape: "gabled", points: [[-42, 24], [-26, 24], [-26, 38], [-42, 38]] },
            { type: "poly", closed: true, h: 9.5, roofH: 2.8, roofShape: "hipped", points: [[-4, 26], [11, 26], [11, 38], [-4, 38]] },
            { type: "poly", closed: true, h: 17, points: [[34, 24], [46, 24], [46, 38], [34, 38]] },
            { type: "poly", closed: true, h: 7.5, roofH: 2.5, roofShape: "skillion", points: [[30, -14], [44, -14], [44, 2], [30, 2]] },
            { type: "poly", closed: true, h: 13.5, roofH: 5.2, roofShape: "pyramidal", points: [[2, -16], [16, -16], [16, -2], [2, -2]] }
          ]
        }
      ];
      const patch = points=>({type:"poly",closed:true,points});
      sampleLayers.push(
        {kind:"parking",color:"#a68d64",fill:"#e6d7b9",primitives:[patch([[-46,18],[-21,18],[-21,42],[-46,42],[-46,39],[-24,39],[-24,23],[-46,23]])]},
        {kind:"plaza",color:"#8a96a5",fill:"#dfe4ec",primitives:[patch([[26,-18],[46,-18],[46,8],[31,8],[26,3]])]},
        {kind:"beach",color:"#b89a62",fill:"#e7d3a4",primitives:[patch([[-48,-34],[-10,-27],[25,-39],[48,-24],[48,-21],[24,-33],[-10,-22],[-48,-28]])]},
        {kind:"footpath",color:"#7d8794",fill:null,primitives:[
          [[-47,-23],[-12,-20],[24,-28],[46,-19]],[[-34,-21.9],[-34,-10],[-20,-3],[-20,14]],[[7,-24],[0,-18],[0,5],[8,14]]
        ].map(points=>({type:"polyline",widthM:2.2,isFootpath:true,highway:"path",points}))}
      );
      // Purpose-built offline fixture. No features from this scene go into live sites.
      const street=sampleLayers.find(l=>l.kind==="road").primitives;
      street.push({type:"polyline",widthM:6,points:[[-14,-48],[-14,-42]]},
        {type:"polyline",widthM:6,points:[[-14,-42],[-14,-26]],bridge:true,grade:1});
      const homes=sampleLayers.find(l=>l.kind==="building").primitives;
      for(let i=0;i<6;i++){
        const x=-44+i*3.5;
        homes.push({...patch([[x,3],[x+3.5,3],[x+3.5,9],[x,9]]),h:3.2,roofShape:"gabled",roofH:1});
      }
      const tracks=[],track=(points,bridge=false)=>tracks.push({type:"polyline",railway:"rail",widthM:3,
        grade:bridge?1:0,bridge,points});
      for(const x of [-10,-8]){
        track([[x,-48],[x,-42]]);
        track([[x,-42],[x,-25]],true);
        track([[x,-25],[x,14],[x,18],[x+.25,22],[x+1,26],[x+1.5,30],[x+1.5,48]]);
      }
      track([[-10,18],[-10.8,21],[-13,24],[-17,28],[-19,31],[-20,36],[-20,48]]);
      sampleLayers.push({kind:"rail",color:"#776282",primitives:tracks,solidOnly:false});
      for(const layer of sampleLayers)if(layer.visible===undefined)Object.assign(layer,{visible:true,opacity:1,extrude:false,solidOnly:layer.kind!=="footpath"});
      const sampleByKind = new Map(sampleLayers.map(layer => [layer.kind, layer]));
      const category = (name, kind, color, fill, desc) => {
        const layer = sampleByKind.get(kind)??{kind,color,fill,primitives:[],opacity:1,solidOnly:false,customColor:false,extrude:false};
        layer.name = name;
        if (!layer.desc) layer.desc = `${layer.primitives.length} ${desc}`;
        if (!layer.primitives.length) layer.visible = false;
        return layer;
      };
      const orderedSampleLayers = [
        category("Water", "water", "#0284c7", "#7bc6ec", "Water Features"),
        category("Beach", "beach", "#b89a62", "#e7d3a4", "Beach / Sand Areas"),
        category("Green Space", "green", "#6f9f79", "#9fd4ab", "Green Spaces"),
        category("Plaza", "plaza", "#8a96a5", "#dfe4ec", "Public Squares"),
        category("Car parks", "parking", "#a68d64", "#e6d7b9", "Car Parks"),
        category("Paths", "footpath", "#7d8794", null, "Paths / Cycleways"),
        category("Roads", "road", "#637184", null, "Road Network"),
        category("Rails", "rail", "#776282", null, "Railway tracks"),
        category("Buildings", "building", "#0f172a", "#ffffff", "Buildings")
      ];
      state.layers = sitePresentationLayers(orderedSampleLayers);
      // Fixed, deliberately synthetic estuary. The water occupies the level
      // lower terrace, with a rising inland ridge and a shallow depression.
      activeDemRequestId++;
      const n=33;
      const elevation=Array.from({length:n*n},(_,i)=>{
        const x=(i%n)*100/(n-1)-50,y=Math.floor(i/n)*100/(n-1)-50;
        return Math.max(0,y+20)*(.16+.072*Math.cos(x*.081)+.04*Math.sin(y*.14))
          +6*Math.exp(-((x+23)**2+(y-25)**2)/220);
      });
      finalizeTerrainGrid(elevation,n,"Synthetic estuary · not surveyed","custom");
      replaceSceneLayers(state.layers, "SAMPLE_SITE_PLAN.DXF", {
        diagramTitle: "SAMPLE SITE PLAN", diagramSub: "Synthetic demonstration · Eight layers · Not surveyed",
        siteRadiusM: 120, siteClipShape: "square", geoLat: 57.5867, geoLon: -3.8689
      });
    }

