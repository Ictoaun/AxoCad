    // =========================================================================
    // 11. UI EVENTS, LIGHT/DARK MODE, LOOK-AROUND CONTROLS & STARTUP
    // =========================================================================
    function switchTab(tabKey) {
      document.querySelectorAll(".tab-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.tab === tabKey);
        b.setAttribute("aria-selected",b.dataset.tab===tabKey);
      });
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tabKey}`));
      document.getElementById("sidebar").classList.remove("collapsed");
      if (tabKey === "map") setTimeout(() => { initMapPicker(); if (pickerMap) { pickerMap.invalidateSize(); syncMapPicker(); } }, 80);
      if (tabKey === "io"){updateExportStats();}
      renderScene();
    }
    document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

    for(const btn of document.querySelectorAll(".tab-btn")){
      btn.setAttribute("role","tab");btn.setAttribute("aria-controls","tab-"+btn.dataset.tab);
      btn.setAttribute("aria-selected",btn.classList.contains("active"));
    }
    for(const btn of document.querySelectorAll("[data-pane]")){
      btn.setAttribute("aria-controls",btn.dataset.pane);
      btn.onclick=()=>{
        for(const b of btn.parentElement.children){
          b.setAttribute("aria-pressed",btn===b);
          document.getElementById(b.dataset.pane).hidden=btn!==b;
        }
        if(!btn.closest(".pane"))btn.closest(".tab-panel").scrollTop=0;
      };
    }
    for(const label of document.querySelectorAll(".col > label:not([for])")){
      const field=label.nextElementSibling;
      if(field?.id&&field.matches("input,select,textarea"))label.htmlFor=field.id;
    }

    document.getElementById("btn-ui-theme").addEventListener("click", () => {
      state.uiTheme = state.uiTheme === "light" ? "dark" : "light";
      document.documentElement.dataset.ui = state.uiTheme;
      document.getElementById("icon-ui-theme").innerHTML = state.uiTheme === "dark"
        ? `<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>`
        : `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`;
      if (state.showSection && lastSectionSeg) renderSectionProfile(lastSectionSeg);
    });

    document.getElementById("btn-toggle-panel").addEventListener("click", () => { document.getElementById("sidebar").classList.toggle("collapsed"); setTimeout(renderScene, 40); });
    document.getElementById("btn-hdr-export3d").addEventListener("click", () => switchTab("io"));
    document.getElementById("btn-hdr-svg").addEventListener("click", exportSVG);
    document.getElementById("btn-hdr-png").addEventListener("click", exportPNG);
    document.getElementById("sel-png-scale").addEventListener("change", e => { state.pngScale = +e.target.value || 2; });

    document.querySelectorAll("[data-cad]").forEach(btn=>btn.addEventListener("click",async()=>{
      btn.disabled=true;
      try{await exportCadFile(btn.dataset.cad,btn.dataset.format);}
      finally{btn.disabled=false;}
    }));
    document.querySelectorAll("select[id^=sheet-]").forEach(el=>el.addEventListener("change",describeSheet));
    for(const [id,key,max] of [["margin","sheetMarginMM",40],["denom","planScale",Infinity]]){
      const el=document.getElementById("sheet-"+id);
      el.onchange=()=>{
        state[key]=clamp(+el.value||0,0,max);
        el.value=state[key]||(!Number.isFinite(max)?"":"0");
        describeSheet();
      };
    }
    for(const i of [0,1])document.getElementById("sheet-view-"+i).onclick=()=>{
      try{
        const view=captureFrame();
        if(!Array.isArray(state.sheetFrames))state.sheetFrames=[];
        state.sheetFrames[i]=view;
        describeSheet();showToast("View "+(i?"B":"A")+" saved");
      }catch(error){showToast(error.message,true);}
    };
    document.getElementById("sheet-preview").onclick=()=>{
      const proof=document.getElementById("sheet-proof");
      try{
        const image=paintSheet(previewSpec(selectedSheet()));
        image.style.cssText="display:block;width:100%;margin:8px 0;outline:1px solid #94a3b8";
        proof.replaceChildren(image);
      }catch(error){proof.textContent=error.message;}
    };
    describeSheet();
    document.getElementById("save-sheet").addEventListener("click",async e=>{
      const button=e.currentTarget,spec=selectedSheet(),base=sanitizeFilenameBase();
      button.disabled=true;button.textContent="Rendering…";
      try{
        const file=await encodeSheet(spec);
        downloadBlob(file,base+"_"+spec.paper+"_"+spec.layout+"."+spec.format);
        showToast("Exported "+spec.paper+" sheet at "+spec.dpi+" dpi");
      }catch(error){showToast(error.message,true);}
      finally{button.disabled=false;button.textContent="Export sheet";}
    });

    function exportSVG() {
      try {
        const buf = []; renderScene(buf);
        const svg = buf.join("\n");
        if (!svg.includes("</svg>") || svg.length < 200) throw new Error("The vector drawing is empty.");
        downloadBlob(svg, `${sanitizeFilenameBase()}-presentation.svg`, "image/svg+xml");
        showToast("Exported presentation SVG");
      } catch (err) { showToast(`SVG export failed: ${err.message || "unknown error"}`, true); }
    }
    async function exportPNG() {
      try {
        const rect = viewport.getBoundingClientRect();
        const W = Math.max(200, Math.round(rect.width)), H = Math.max(200, Math.round(rect.height));
        const scale = clamp(Number(document.getElementById("sel-png-scale").value) || 2, 1, 4);
        if (W * H * scale * scale > 64000000) { showToast("PNG export is too large at this resolution. Choose a lower scale.", true); return; }
        const off = document.createElement("canvas"); off.width = W * scale; off.height = H * scale;
        const offCtx = off.getContext("2d", { alpha: false });
        if (!offCtx) throw new Error("Could not allocate the export canvas.");
        renderScene(null, { ctx: offCtx, width: W, height: H, scale });
        const blob = await new Promise(resolve => off.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("Could not encode the PNG image.");
        downloadBlob(blob, `${sanitizeFilenameBase()}-presentation-${scale}x.png`, "image/png");
        showToast(`Exported presentation PNG (${off.width} × ${off.height})`);
      } catch (err) { showToast(`PNG export failed: ${err.message || "unknown error"}`, true); }
    }

    // Quick Shortcuts
    document.getElementById("btn-assemble-toggle").addEventListener("click", () => { state.explosion = state.explosion > 0 ? 0 : 40; fitDrawing(); });
    document.querySelectorAll(".quick-overlay").forEach(btn => btn.addEventListener("click", () => {
      const requested = btn.dataset.overlay;
      if (!["none","wind","solar"].includes(requested) && !state.terrain.heightsM?.length) {
        showToast("Load a real DEM or generate terrain before running analysis.", true); return;
      }
      state.analysisOverlay = requested;
      if (!state.terrain.heightsM && requested!=="none") showToast("Flat-ground estimate. Elevation data unavailable.");
      if (state.analysisOverlay === "flood") recomputeFloodRisk();
      if (state.analysisOverlay === "solar") getSolarAnalysis();
      if (state.analysisOverlay === "wind") getWindShelterGrid();
      cachedTerrainTexKey = ""; syncControlsFromState(); renderScene();
    }));
    document.getElementById("quick-toggle-shadow").addEventListener("click", () => { state.showShadows = !state.showShadows; syncControlsFromState(); renderScene(); });
    document.getElementById("quick-toggle-section").addEventListener("click", () => { state.showSection = !state.showSection; syncControlsFromState(); renderScene(); });
    document.getElementById("btn-section-close").addEventListener("click", () => { state.showSection = false; syncControlsFromState(); renderScene(); });
    document.getElementById("btn-section-svg").addEventListener("click", () => {
      if (!lastSectionSeg) return;
      const buf = []; renderSectionProfile(lastSectionSeg, buf);
      downloadBlob(buf.join("\n"), `${sanitizeFilenameBase()}_section.svg`, "image/svg+xml");
      showToast("Exported Section A–A' SVG");
    });
    document.getElementById("btn-reset-sample").addEventListener("click", loadSampleSite);
    document.getElementById("btn-clear-scene").addEventListener("click", () => { cancelActiveFetch(true); replaceSceneLayers([], "EMPTY", { diagramTitle: "", diagramSub: "", resetTerrain:true }); });

    // Flood Controls
    document.querySelectorAll("[data-flood-mode]").forEach(btn => btn.addEventListener("click", () => {
      state.floodMode = btn.dataset.floodMode;
      if(!state.terrain.heightsM?.length){recomputeFloodRisk();showToast("Flood screening requires elevation data.",true);return;}
      state.analysisOverlay = "flood";
      recomputeFloodRisk(); cachedTerrainTexKey = ""; syncControlsFromState(); renderScene();
    }));
    document.getElementById("btn-show-flood-overlay").addEventListener("click", () => {
      if(!state.terrain.heightsM?.length){recomputeFloodRisk();showToast("Flood screening requires elevation data.",true);return;}
      state.analysisOverlay = "flood";
      recomputeFloodRisk(); cachedTerrainTexKey = ""; syncControlsFromState(); renderScene();
    });
    document.getElementById("sel-rain-event").addEventListener("change", e => {
      state.rainEventMmH = +e.target.value || 50;
      document.getElementById("val-rain-mm").textContent = `${state.rainEventMmH} mm/h`;
      recomputeFloodRisk(); cachedTerrainTexKey = ""; renderScene();
    });
    document.getElementById("chk-flow-paths").addEventListener("change", e => { state.showFlowPaths = e.target.checked; renderScene(); });
    document.getElementById("chk-flood-bldg-tint").addEventListener("change", e => { state.floodFlagBldgs = e.target.checked; renderScene(); });

    // Sliders
    const bindSl = (id, vid, fmt, fn) => {
      const el = document.getElementById(id), ve = document.getElementById(vid);
      el.addEventListener("input", () => { const v = parseFloat(el.value); ve.textContent = fmt(v); fn(v); scheduleScene(); });
    };
    bindSl("sl-exp", "val-exp", v => `${v}`, v => { state.explosion = v; updateHudUI(); });
    bindSl("sl-yaw", "val-yaw", v => `${Math.round(v)}°`, v => { state.yaw = v; updateHudUI(); });
    bindSl("sl-pitch", "val-pitch", v => `${Math.round(v)}°`, v => { enableTilt(); state.pitch = v; updateHudUI(); });
    bindSl("sl-fov", "val-fov", v => `${v.toFixed(1)}×`, v => { state.perspFov = v; });
    bindSl("sl-zoom", "val-zoom", v => `${Math.round(v)}%`, v => { zoomBy(v * 0.01/state.zoom); });
    bindSl("sl-lw", "val-lw", v => v.toFixed(1), v => { state.lineweight = v; });
    bindSl("sl-hscale", "val-hscale", v => `${v.toFixed(1)}×`, v => { state.heightScale = v; invalidateTerrainCaches(); updateSiteKPIs(); });
    bindSl("sl-rail-weight", "val-rail-weight", v => v+"%", v => { state.railTickWeight=v; });
    bindSl("sl-rail-line", "val-rail-line", v => v+" px", v => { state.railLineWidth = v; });
    bindSl("sl-rail-spacing", "val-rail-spacing", v => v+" m", v => { state.railSpacing = v; });
    bindSl("sl-rail-tick", "val-rail-tick", v => v+" px", v => { state.railTickLength = v; });
    bindSl("sl-road-wscale", "val-road-wscale", v => `${v.toFixed(2)}×`, v => { state.roadWidthScale = v; invalidateRoadCache(); });
    bindSl("sl-sun-time", "val-sun-time", v => fmtHours(v), v => { state.sunTime = v; updateSunReadouts(); });
    bindSl("sl-sun-az", "val-sun-az", v => `${Math.round(v)}°`, v => { state.sunManualAz = v; updateSunReadouts(); });
    bindSl("sl-sun-alt", "val-sun-alt", v => `${Math.round(v)}°`, v => { state.sunManualAlt = v; updateSunReadouts(); });
    bindSl("sl-shad-op", "val-shad-op", v => `${Math.round(v)}%`, v => { state.shadowOpacity = v * 0.01; });
    bindSl("sl-relief", "val-relief", v => `${v.toFixed(1)}×`, v => { state.terrain.reliefScale = v; invalidateTerrainCaches(); recomputeContours(); recomputeSlopeAspect(); recomputeHydrology(); recomputeFloodRisk(); updateTerrainReadouts(); });
    bindSl("sl-flood-lvl", "val-flood-lvl", v => `+${v.toFixed(2)}m`, v => { state.floodLevelM = v; recomputeFloodRisk(); cachedTerrainTexKey = ""; });
    bindSl("sl-wind-dir", "val-wind-dir", v => `${v}° ${compassLabel(v)}`, v => { state.windDirDeg = v; cachedWindKey = ""; cachedTerrainTexKey = ""; renderWindRose(); });
    bindSl("sl-wind-spd", "val-wind-spd", v => `${v}`, v => { state.windSpeedMs = v; renderWindRose(); });
    bindSl("sl-sec-ang", "val-sec-ang", v => `${v}°`, v => { state.sectionAngle = v; });
    bindSl("sl-sec-off", "val-sec-off", v => `${Math.round(v * getMetersPerSlab())}m`, v => { state.sectionOffset = v; });
    document.getElementById("sl-thresh").addEventListener("input", e => { document.getElementById("val-thresh").textContent = e.target.value; });
    document.getElementById("osm-radius").addEventListener("input", e => { document.getElementById("val-radius").textContent = `${e.target.value}m`; syncMapPicker(); });

    // Solar, Wind, Terrain & Drafting Toggles
    document.getElementById("chk-sun-real").addEventListener("change", e => { state.sunReal = e.target.checked; syncSunControlsVisibility(); updateSunReadouts(); renderScene(); });
    document.getElementById("inp-sun-date").addEventListener("change", e => { state.sunDate = e.target.value; invalidateTerrainCaches(); updateSunReadouts(); renderScene(); });
    document.getElementById("inp-sun-tz").addEventListener("change", e => { state.sunTz = +e.target.value || 0; invalidateTerrainCaches(); updateSunReadouts(); renderScene(); });
    document.querySelectorAll(".sun-date-preset").forEach(btn => btn.addEventListener("click", () => {
      state.sunDate = `${(state.sunDate || "2026-06-21").slice(0, 4)}-${btn.dataset.md}`;
      document.getElementById("inp-sun-date").value = state.sunDate;
      invalidateTerrainCaches(); updateSunReadouts(); renderScene();
    }));
    document.getElementById("btn-sun-play").addEventListener("click", toggleSunPlay);
    document.getElementById("pill-sun-play").addEventListener("click", toggleSunPlay);
    document.getElementById("btn-sun-noon").addEventListener("click", () => {
      const s = computeSolarPosition(state.geoLat, state.geoLon, state.sunDate, 12, state.sunTz);
      state.sunTime = Math.round(s.noonLocal * 4) / 4;
      document.getElementById("sl-sun-time").value = state.sunTime; document.getElementById("val-sun-time").textContent = fmtHours(state.sunTime);
      updateSunReadouts(); renderScene();
    });
    document.getElementById("chk-heliodon").addEventListener("change", e => { state.showHeliodon = e.target.checked; renderScene(); });
    document.getElementById("chk-shadows").addEventListener("change", e => { state.showShadows = e.target.checked; cachedTerrainTexKey = ""; renderScene(); });
    document.getElementById("sel-shadow-mode").addEventListener("change", e => { state.shadowMode = e.target.value; if (state.shadowMode !== "instant") getSolarAnalysis(); cachedTerrainTexKey = ""; renderScene(); });
    document.getElementById("btn-fetch-wind").addEventListener("click", fetchRealWindRose);
    document.getElementById("chk-topo-enable").addEventListener("change", e => {
      state.terrain.enabled = e.target.checked;

      cachedTerrainTexKey = ""; syncControlsFromState(); updateExportStats(); renderScene();
    });
    document.getElementById("btn-fetch-dem").addEventListener("click", () => fetchRealDEM(state.geoLat, state.geoLon, state.siteRadiusM || 500));
    document.getElementById("btn-gen-proc").addEventListener("click", () => {
      generateProceduralTerrain(document.getElementById("sel-topo-proc").value, +document.getElementById("sel-topo-res").value);
      setDemStatus(`Generated procedural ${state.terrain.sourceLabel} terrain.`, "ok"); renderScene();
    });
    document.getElementById("sel-contour-iv").addEventListener("change", e => { state.terrain.contourIntervalM = +e.target.value || 2; recomputeContours(); renderScene(); });
    document.getElementById("sel-topo-res").addEventListener("change", e => {
      document.getElementById("auto-dem-grid").checked=false;
      const N = +e.target.value || 25;
      if (state.terrain.mode === "real") fetchRealDEM(state.geoLat, state.geoLon, state.siteRadiusM || 500, N);
      else if(!state.terrain.heightsM?.length){
        state.terrain.gridSize=N;invalidateTerrainCaches();renderScene();
      }else if(state.terrain.mode==="custom"){
        e.target.value=String(state.terrain.gridSize);showToast("Imported elevation data keeps its original resolution.");
      }else{generateProceduralTerrain(state.terrain.mode,N);renderScene();}
    });
    document.getElementById("chk-topo-mesh").addEventListener("change", e => { state.terrain.showMesh = e.target.checked; renderScene(); });
    document.getElementById("chk-topo-contours").addEventListener("change", e => { state.terrain.showContours = e.target.checked; renderScene(); });
    document.getElementById("chk-topo-wire").addEventListener("change", e => { state.terrain.showWireframe = e.target.checked; renderScene(); });
    document.getElementById("chk-terrain-gpu").addEventListener("change",e=>{
      if(e.target.checked)preferGPU=true;else disableTerrainGPU();
      renderScene();
    });
    document.getElementById("chk-drape").addEventListener("change", e => { state.terrain.drape = e.target.checked; renderScene(); });
    document.getElementById("sel-analysis").addEventListener("change", e => {
      const requested = e.target.value;
      if (!["none","wind","solar"].includes(requested) && !state.terrain.heightsM?.length) {
        e.target.value = "none"; state.analysisOverlay = "none";
        document.getElementById("analysis-quality-note").textContent = "Analysis is unavailable until you load a real DEM or generate procedural terrain.";
        showToast("Load terrain before selecting an analysis overlay.", true); renderScene(); return;
      }
      state.analysisOverlay = requested;
      if (!state.terrain.heightsM && requested!=="none") showToast("Flat-ground estimate. Elevation data unavailable.");
      if (state.analysisOverlay === "flood") recomputeFloodRisk();
      if (state.analysisOverlay === "solar") getSolarAnalysis();
      if (state.analysisOverlay === "wind") getWindShelterGrid();
      document.querySelectorAll(".quick-overlay").forEach(btn => btn.classList.toggle("active", btn.dataset.overlay === state.analysisOverlay));
      cachedTerrainTexKey = ""; renderScene();
    });
    document.getElementById("sel-heatmap-style").addEventListener("change", e => { state.heatmapStyle = e.target.value; cachedTerrainTexKey = ""; renderScene(); });
    document.getElementById("chk-bldg-heatmap").addEventListener("change", e => { state.bldgHeatmap = e.target.checked; renderScene(); });
    document.getElementById("chk-wind").addEventListener("change", e => { state.showWind = e.target.checked; renderScene(); });
    document.getElementById("chk-walk-rings").addEventListener("change", e => { state.showWalkRings = e.target.checked; renderScene(); });
    document.getElementById("chk-section-enable").addEventListener("change", e => { state.showSection = e.target.checked; syncControlsFromState(); renderScene(); });
    document.getElementById("chk-legend").addEventListener("change", e => { state.showLegend = e.target.checked; renderScene(); });

    // Drafting Options
    document.querySelectorAll(".cam-preset").forEach(btn => btn.addEventListener("click", () => { state.yaw = +btn.dataset.yaw; state.pitch = +btn.dataset.pitch; state.projection = btn.dataset.proj; fitDrawing(); }));
    document.querySelectorAll(".cam-dir").forEach(btn => btn.addEventListener("click", () => { state.yaw = +btn.dataset.yaw; fitDrawing(); }));
    document.getElementById("sel-proj").addEventListener("change", e => { state.projection = e.target.value; syncControlsFromState(); renderScene(); });
    document.querySelectorAll("[data-paper]").forEach(field=>field.addEventListener("input",()=>{
      const k=field.dataset.paper;
      state[k]=field.type==="checkbox"?field.checked:field.type==="number"?clamp(+field.value,.15,2):field.value;
      if(k==="preserveCallouts")state.labelLayout=null;
      if(field.type!=="number")syncPaper();
      scheduleScene();
    }));
    document.getElementById("reset-paper").addEventListener("click",()=>{
      Object.assign(state,paperDefaults,{preserveCallouts:state.preserveCallouts});syncPaper();renderScene();
    });
    document.getElementById("sel-theme").addEventListener("change", e => { state.theme = e.target.value; updateLayerList(); cachedTerrainTexKey = ""; renderScene(); });
    document.getElementById("sel-font").addEventListener("change", e => { state.fontFamily = e.target.value; renderScene(); });
    document.getElementById("sel-callout").addEventListener("change", e => { state.calloutSide = e.target.value; syncCalloutPlacementControls(); scheduleScene(); });
    document.getElementById("sel-callout-sort").addEventListener("change", e => { state.calloutSort = e.target.value === "layer" ? "layer" : "anchor"; renderScene(); });
    document.getElementById("sel-callout-arrange").addEventListener("change", e => { state.calloutArrange = e.target.value; renderScene(); });
    document.getElementById("sl-callout-scale").addEventListener("input", e => { state.calloutScale = clamp(Number(e.target.value) || 100, 75, 130); syncCalloutPlacementControls(); scheduleScene(); });
    document.getElementById("sel-callout-leader-style").addEventListener("change", e => { state.calloutLeaderStyle = e.target.value; renderScene(); });
    document.getElementById("sel-callout-align").addEventListener("change", e => { state.calloutAlign = e.target.value; renderScene(); });
    document.getElementById("sl-callout-gap").addEventListener("input", e => { state.calloutGap = +e.target.value; document.getElementById("val-callout-gap").textContent = `${state.calloutGap} px`; scheduleScene(); });
    document.getElementById("sl-callout-inset").addEventListener("input", e => { state.calloutInset = +e.target.value; document.getElementById("val-callout-inset").textContent = `${state.calloutInset} px`; scheduleScene(); });
    document.getElementById("sl-callout-leader-width").addEventListener("input", e => { state.calloutLeaderWidth = +e.target.value; document.getElementById("val-callout-leader-width").textContent = state.calloutLeaderWidth.toFixed(1); scheduleScene(); });
    document.getElementById("sl-callout-opacity").addEventListener("input", e => { state.calloutOpacity = +e.target.value; document.getElementById("val-callout-opacity").textContent = `${state.calloutOpacity}%`; scheduleScene(); });
    document.getElementById("sl-plate-opacity").addEventListener("input", e => { state.plateOpacity = +e.target.value; document.getElementById("val-plate-opacity").textContent = `${state.plateOpacity}%`; scheduleScene(); });
    document.getElementById("chk-export-frame").addEventListener("change", e => { state.exportFrame = e.target.checked; });
    document.getElementById("sl-export-frame-inset").addEventListener("input", e => { state.exportFrameInset = +e.target.value; document.getElementById("val-export-frame-inset").textContent = `${state.exportFrameInset} px`; });
    document.getElementById("sl-callout-x").addEventListener("input", e => { state.calloutX = +e.target.value; syncCalloutPlacementControls(); scheduleScene(); });
    document.getElementById("sl-callout-y").addEventListener("input", e => { state.calloutY = +e.target.value; syncCalloutPlacementControls(); scheduleScene(); });
    document.getElementById("btn-callout-group").addEventListener("click",()=>{
      state.calloutGroupOffset={x:0,y:0};state.calloutAlign="center";state.calloutY=50;
      state.labelLayout=null;syncControlsFromState();renderScene();
    });
    document.getElementById("btn-callout-reset").addEventListener("click", () => { state.labelLayout=null;state.preserveCallouts=false;state.calloutArrange="auto";state.calloutAlign="center"; state.calloutX = 80; state.calloutY = 45; state.calloutPositions = {}; state.calloutOffsets={};state.calloutGroupOffset={x:0,y:0}; syncControlsFromState(); renderScene(); });
    document.getElementById("inp-diagram-title").addEventListener("input", e => { state.diagramTitle = e.target.value; scheduleScene(); });
    document.getElementById("inp-diagram-sub").addEventListener("input", e => { state.diagramSub = e.target.value; scheduleScene(); });
    document.getElementById("chk-extrude").addEventListener("change", e => { state.extrude = e.target.checked; renderScene(); });
    document.getElementById("chk-roofs").addEventListener("change", e => { state.showRoofs = e.target.checked; renderScene(); });
    document.getElementById("chk-unified-roads").addEventListener("change", e => { state.showUnifiedRoads = e.target.checked; renderScene(); });
    document.getElementById("chk-osm-colors").addEventListener("change", e => { state.useOsmColors = e.target.checked; renderScene(); });
    document.getElementById("chk-north-arrow").addEventListener("change", e => { state.showNorthArrow = e.target.checked; renderScene(); });
    document.getElementById("chk-callout-sub").addEventListener("change", e => { state.showCalloutSub = e.target.checked; renderScene(); });
    document.getElementById("chk-callout-leaders").addEventListener("change", e => { state.showCalloutLeaders = e.target.checked; renderScene(); });
    document.getElementById("chk-plates").addEventListener("change", e => { state.showPlates = e.target.checked; renderScene(); });
    document.getElementById("chk-guides").addEventListener("change", e => { state.showGuides = e.target.checked; renderScene(); });
    document.getElementById("chk-green-outlines").addEventListener("change", e => { state.greenOutlines = e.target.checked; renderScene(); });
    document.getElementById("chk-title-block").addEventListener("change", e => { state.showTitleBlock = e.target.checked; renderScene(); });
    document.getElementById("chk-scale-bar").addEventListener("change", e => { state.showScaleBar = e.target.checked; renderScene(); });

    // Camera HUD
    document.getElementById("chk-satellite-water").addEventListener("change",e=>{state.showSatelliteWater=e.target.checked;renderScene();});
    document.getElementById("chk-trees").addEventListener("change",e=>{state.showTreeDots=e.target.checked;renderScene();});
    document.getElementById("chk-diagram-sub").addEventListener("change",e=>{state.showDiagramSubtitle=e.target.checked;renderScene();});
    document.getElementById("sel-info-corner").addEventListener("change",e=>{state.infoCorner=e.target.value;renderScene();});
    document.getElementById("sel-credit-corner").addEventListener("change",e=>{state.creditCorner=e.target.value;renderScene();});
    function enableTilt(){
      // Military projection has a fixed vertical scale.
      if(state.projection==="mil"){state.projection="iso";document.getElementById("sel-proj").value="iso";}
    }
    const resetCamera = () => { state.panX = 0; state.panY = 10; state.zoom = 1.05; state.yaw = 40; state.pitch = 32; state.projection = "iso"; syncControlsFromState(); renderScene(); };
    const orbitBy = (dy, dp = 0) => { if(dp)enableTilt(); state.yaw = ((state.yaw + dy) % 360 + 360) % 360; state.pitch = clamp(state.pitch + dp, 1, 90); document.getElementById("sl-yaw").value = Math.round(state.yaw); document.getElementById("val-yaw").textContent = `${Math.round(state.yaw)}°`; document.getElementById("sl-pitch").value = Math.round(state.pitch); document.getElementById("val-pitch").textContent = `${Math.round(state.pitch)}°`; updateHudUI(); scheduleScene(); };
    const zoomBy = (f,clientX,clientY) => {
      const box=viewport.getBoundingClientRect(),zoom=clamp(state.zoom*f,.05,24);
      const gutter=calloutGutter(box.width)*({right:-.5,left:.5}[state.calloutSide]||0);
      const x=(clientX==null?0:clientX-box.left-box.width/2)-gutter;
      const y=clientY==null?0:clientY-box.top-box.height/2;
      state.panX=x+(state.panX-x)*zoom/state.zoom;
      state.panY=y+(state.panY-y)*zoom/state.zoom;
      state.zoom=zoom;
      document.getElementById("sl-zoom").value = Math.round(state.zoom * 100); document.getElementById("val-zoom").textContent = `${Math.round(state.zoom * 100)}%`; scheduleScene(); };
    document.getElementById("btn-reset-view").addEventListener("click", resetCamera);
    document.getElementById("hud-mode-orbit").addEventListener("click", () => { state.cameraMode = "orbit"; updateHudUI(); });
    document.getElementById("hud-mode-pan").addEventListener("click", () => { state.cameraMode = "pan"; updateHudUI(); });
    document.getElementById("hud-rot-l").addEventListener("click", () => orbitBy(-15, 0));
    document.getElementById("hud-rot-r").addEventListener("click", () => orbitBy(15, 0));
    document.getElementById("hud-tilt-u").addEventListener("click", () => orbitBy(0, 8));
    document.getElementById("hud-tilt-d").addEventListener("click", () => orbitBy(0, -8));
    document.getElementById("hud-proj-toggle").addEventListener("click", () => { state.projection = state.projection === "persp" ? "iso" : "persp"; syncControlsFromState(); renderScene(); });
    document.getElementById("hud-top").addEventListener("click", () => { state.yaw = 0; state.pitch = 90; state.projection = "iso"; fitDrawing(); });
    document.getElementById("hud-zoom-out").addEventListener("click", () => zoomBy(0.84));
    document.getElementById("hud-zoom-in").addEventListener("click", () => zoomBy(1.19));
    document.getElementById("hud-fit").addEventListener("click", fitDrawing);

    // Map Controls
    document.getElementById("btn-map-street").addEventListener("click", () => switchBasemap("street"));
    document.getElementById("btn-map-sat").addEventListener("click", () => switchBasemap("sat"));
    document.getElementById("btn-map-topo").addEventListener("click", () => switchBasemap("topo"));
    document.getElementById("osm-shape").addEventListener("change", syncMapPicker);
    document.getElementById("flt-buildings").addEventListener("change",syncMapPicker);
    for(const id of ["osm-lat","osm-lon"])document.getElementById(id).addEventListener("input",syncMapPicker);
    syncMapPicker();
    document.getElementById("osm-lat").addEventListener("change", syncMapPicker);
    document.getElementById("osm-lon").addEventListener("change", syncMapPicker);
    document.getElementById("osm-server").addEventListener("change", e => { document.getElementById("osm-custom-url-wrap").style.display = e.target.value === "custom" ? "block" : "none"; });
    document.getElementById("btn-osm-cancel").addEventListener("click", () => cancelActiveFetch(false));
    document.getElementById("btn-loader-cancel").addEventListener("click", () => cancelActiveFetch(false));
    document.getElementById("btn-osm-select-all").addEventListener("click", () => {
      ["flt-buildings", "flt-rails", "flt-roads", "flt-paths", "flt-hardscape", "flt-green", "flt-beach", "flt-water"].forEach(id => { document.getElementById(id).checked = true; });
      syncMapPicker();
    });
    document.getElementById("btn-osm-clear-filters").addEventListener("click", () => {
      ["flt-buildings", "flt-rails", "flt-roads", "flt-paths", "flt-hardscape", "flt-green", "flt-beach", "flt-water"].forEach(id => { document.getElementById(id).checked = false; });
      syncMapPicker();
    });
    document.getElementById("btn-osm-find").addEventListener("click", findLocation);
    document.getElementById("osm-search").addEventListener("keydown", e => { if (e.key === "Enter") findLocation(); });
    document.getElementById("btn-osm-fetch").addEventListener("click", fetchOSMData);
    document.querySelectorAll(".osm-preset").forEach(btn => btn.addEventListener("click", () => {
      document.getElementById("osm-search").value = btn.dataset.name; document.getElementById("osm-lat").value = btn.dataset.lat; document.getElementById("osm-lon").value = btn.dataset.lon;
      syncMapPicker(); fetchOSMData();
    }));
    document.getElementById("btn-osm-turbo").addEventListener("click", () => {
      window.open(`https://overpass-turbo.eu/?Q=${encodeURIComponent(buildOverpassQuery(Number(document.getElementById("osm-lat").value || 57.5867), Number(document.getElementById("osm-lon").value || -3.8689), +document.getElementById("osm-radius").value || 500, getSelectedFilters(), false))}&R`, "_blank", "noopener");
    });
    document.getElementById("btn-osm-copy-ql").addEventListener("click", () => {
      showToast(copyTextFallback(buildOverpassQuery(Number(document.getElementById("osm-lat").value || 57.5867), Number(document.getElementById("osm-lon").value || -3.8689), +document.getElementById("osm-radius").value || 500, getSelectedFilters(), false)) ? "Overpass QL copied" : "Copy failed");
    });

    // Export Buttons (RB removed per user request)
    document.getElementById("sel-export-scale").addEventListener("change", updateExportStats);
    document.getElementById("btn-exp-dae").addEventListener("click", exportColladaDAE);
    document.getElementById("btn-exp-dxf3d").addEventListener("click", () => exportDXF(true));
    document.getElementById("btn-exp-dxf2d").addEventListener("click", () => exportDXF(false));
    document.getElementById("btn-exp-obj").addEventListener("click", exportOBJandMTL);
    document.getElementById("btn-exp-stl").addEventListener("click", exportBinarySTL);
    document.getElementById("btn-exp-gltf").addEventListener("click", exportGLTF);
    document.getElementById("btn-exp-geojson").addEventListener("click", exportGeoJSON);
    document.getElementById("btn-exp-svg").addEventListener("click", exportSVG);
    document.getElementById("btn-exp-png").addEventListener("click", exportPNG);
    document.getElementById("btn-save-json").addEventListener("click", () => { downloadBlob(JSON.stringify(state, null, 2), `${sanitizeFilenameBase()}.json`, "application/json"); showToast("Saved project JSON"); });

    // Paste Modal
    const pasteModal = document.getElementById("paste-modal"), pasteTextarea = document.getElementById("paste-textarea");
    document.getElementById("btn-osm-paste-json").addEventListener("click", () => { pasteModal.classList.add("open"); pasteTextarea.focus(); });
    document.getElementById("btn-paste-cancel").addEventListener("click", () => pasteModal.classList.remove("open"));
    pasteModal.addEventListener("click", e => { if (e.target === pasteModal) pasteModal.classList.remove("open"); });
    document.getElementById("btn-paste-import").addEventListener("click", () => {
      try { parseAnyJSON(pasteTextarea.value.trim(), "PASTED_OSM.JSON"); pasteTextarea.value = ""; pasteModal.classList.remove("open"); }
      catch (err) { showToast(`Import error: ${err.message}`, true); }
    });

    // Pointer Controls (Orbit / Pan / Touch Pinch+Rotate)
    let dragging = false, actionMode = "orbit", lastX = 0, lastY = 0, lastPinchDist = null, lastPinchAngle = null;
    let pinchCentre;
    const activePointers = new Map();
    viewport.addEventListener("contextmenu", e => e.preventDefault());
    viewport.addEventListener("pointerdown", e => {
      if (e.target.closest("#viewport-hud") || e.target.closest("#viewport-loader") || e.target.closest("#viewport-top-pill") || e.target.closest("#section-panel")) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1 && e.button === 0 && state.calloutSide !== "none") {
        const vr = viewport.getBoundingClientRect(), px = e.clientX - vr.left, py = e.clientY - vr.top;
        const hit=[...lastCalloutHitAreas].reverse().find(a=>px>=a.x&&px<=a.x+a.w&&py>=a.y&&py<=a.y+a.h);
        const box=lastCalloutLayout;
        if(hit&&box){
          const single=state.calloutArrange==="individual"?!e.shiftKey:e.shiftKey;
          if(single){
            calloutDragState={mode:"single",offset:state.calloutOffsets?.[hit.key],key:hit.key,startX:e.clientX,startY:e.clientY,originX:hit.x,originY:hit.y,w:hit.w,h:hit.h};
          }else{
            calloutDragState={mode:"group",startX:e.clientX,startY:e.clientY,originX:box.x,originY:box.y,w:box.w,h:box.h,inset:box.edgeInset,gx:box.appliedGX||0,gy:box.appliedGY||0};
          }
          dragging=true;actionMode="callouts";lastX=e.clientX;lastY=e.clientY;
          viewport.style.cursor="grabbing";try{viewport.setPointerCapture(e.pointerId);}catch(_){}
          e.preventDefault();return;
        }
      }
      if (activePointers.size === 2) {
        const [a, b] = [...activePointers.values()];
        pinchCentre=[(a.x+b.x)/2,(a.y+b.y)/2];
        lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y); lastPinchAngle = Math.atan2(b.y - a.y, b.x - a.x); dragging = false; calloutDragState = null; return;
      }
      dragging = true;
      actionMode = e.button === 1 ? "pan" : (e.button === 2 || e.shiftKey ? (state.cameraMode === "orbit" ? "pan" : "orbit") : state.cameraMode);
      lastX = e.clientX; lastY = e.clientY;
    });
    viewport.addEventListener("dblclick",e=>{
      const r=viewport.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
      const hit=lastCalloutHitAreas.find(a=>x>=a.x && x<=a.x+a.w && y>=a.y && y<=a.y+a.h);
      if(hit){
        if(e.shiftKey||state.calloutArrange==="individual"){delete state.calloutOffsets[hit.key];delete state.calloutPositions[hit.key];}
        else{state.calloutGroupOffset={x:0,y:0};state.calloutOffsets={};state.calloutPositions={};}
        scheduleScene();
      }
    });
    window.addEventListener("pointermove", e => {
      if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const [a, b] = [...activePointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
        const centre=[(a.x+b.x)/2,(a.y+b.y)/2];
        if(lastPinchDist>10&&dist>10){
          zoomBy(dist/lastPinchDist,...pinchCentre);
          state.panX+=centre[0]-pinchCentre[0];state.panY+=centre[1]-pinchCentre[1];
        }
        pinchCentre=centre;
        if (lastPinchAngle !== null) { let da = ((ang - lastPinchAngle) * 180) / Math.PI; if (da > 180) da -= 360; if (da < -180) da += 360; if (Math.abs(da) < 25) orbitBy(da, 0); }
        lastPinchDist = dist; lastPinchAngle = ang; return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      if (actionMode === "callouts" && calloutDragState) {
        const vr = viewport.getBoundingClientRect();
        const drag = calloutDragState;
        if (drag.mode === "single") {
          const inset = lastCalloutLayout?.edgeInset ?? 12;
          const nextX = clamp(drag.originX + (e.clientX - drag.startX), inset, Math.max(inset, vr.width - drag.w - inset));
          const nextY = clamp(drag.originY + (e.clientY - drag.startY), 56, Math.max(56, vr.height - drag.h - 56));
          const xSpan = Math.max(1, vr.width - drag.w - inset * 2);
          const ySpan = Math.max(1, vr.height - drag.h - 112);
          state.calloutPositions = state.calloutPositions && typeof state.calloutPositions === "object" ? state.calloutPositions : {};
          if(state.calloutArrange!=="individual"||!state.preserveCallouts&&!state.calloutPositions[drag.key]){
            state.calloutOffsets ||= {};
            state.calloutOffsets[drag.key]={x:(Number(drag.offset?.x)||0)+(nextX-drag.originX)/vr.width,y:(Number(drag.offset?.y)||0)+(nextY-drag.originY)/vr.height};
          }else state.calloutPositions[drag.key] = {
            x: clamp((nextX - inset - (lastCalloutLayout?.appliedGX||0)) / xSpan * 100, 0, 100),
            y: clamp((nextY - 56 - (lastCalloutLayout?.appliedGY||0)) / ySpan * 100, 0, 100)
          };
        } else {
          const inset = drag.inset;
          const nextX = clamp(drag.originX + (e.clientX - drag.startX), inset, Math.max(inset, vr.width - drag.w - inset));
          const nextY = clamp(drag.originY + (e.clientY - drag.startY), 56, Math.max(56, vr.height - drag.h - 56));
          state.calloutGroupOffset={x:(drag.gx+nextX-drag.originX)/vr.width,y:(drag.gy+nextY-drag.originY)/vr.height};
        }
        syncCalloutPlacementControls(); scheduleScene();
      } else if (actionMode === "orbit") orbitBy(dx * 0.45, dy * 0.35);
      else { state.panX += dx; state.panY += dy; scheduleScene(); }
    });
    const endPtr = e => {
      if(!activePointers.delete(e.pointerId))return;
      if(activePointers.size===1){
        const p=activePointers.values().next().value; lastX=p.x;lastY=p.y;dragging=true;actionMode="pan";
      }
      if (activePointers.size < 2) { lastPinchDist = null; lastPinchAngle = null; }
      if (!activePointers.size) { dragging = false; calloutDragState = null; viewport.style.cursor = ""; }
    };
    window.addEventListener("pointerup", endPtr); window.addEventListener("pointercancel", endPtr);
    viewport.addEventListener("wheel", e => { if(e.target.closest("#viewport-hud,#section-panel"))return; e.preventDefault(); zoomBy(Math.exp(clamp(-e.deltaY*(e.deltaMode ? .04 : .0015),-.5,.5)),e.clientX,e.clientY); }, { passive: false });

    window.addEventListener("keydown", e => {
      if (document.querySelector("dialog[open]")||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") orbitBy(-8, 0);
      else if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") orbitBy(8, 0);
      else if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") orbitBy(0, 5);
      else if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") orbitBy(0, -5);
      else if (e.key.toLowerCase() === "r") resetCamera();
      else if (e.key === "+" || e.key === "=") zoomBy(1.12);
      else if (e.key === "-") zoomBy(0.89);
    });

    // Dropzone & File Inputs
    const fileInput = document.getElementById("file-input"), jsonInput = document.getElementById("json-input");
    document.getElementById("btn-open-file").addEventListener("click", () => fileInput.click());
    document.getElementById("btn-import-json").addEventListener("click", () => jsonInput.click());
    fileInput.addEventListener("change", e => { handleFile(e.target.files[0]); e.target.value = ""; });
    jsonInput.addEventListener("change", e => {
      const f = e.target.files[0]; e.target.value = ""; if (!f) return;
      const r = new FileReader(); r.onload = ev => { try { parseAnyJSON(ev.target.result, f.name); } catch (err) { showToast(`JSON error: ${err.message}`, true); } }; r.readAsText(f);
    });
    const dz = document.getElementById("dropzone"), overlay = document.getElementById("drop-overlay");
    dz.addEventListener("click", () => fileInput.click());
    window.addEventListener("dragover", e => { e.preventDefault(); overlay.classList.add("show"); dz.classList.add("drag"); });
    window.addEventListener("dragleave", e => { if (e.target === document.body || !e.relatedTarget) { overlay.classList.remove("show"); dz.classList.remove("drag"); } });
    window.addEventListener("drop", e => { e.preventDefault(); overlay.classList.remove("show"); dz.classList.remove("drag"); if (e.dataTransfer?.files[0]) handleFile(e.dataTransfer.files[0]); });

    // Responsive Initialization
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(scheduleScene).observe(viewport);
    window.addEventListener("resize", scheduleScene);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",loadSampleSite,{once:true});
    else loadSampleSite();
      setupWorkshop();
