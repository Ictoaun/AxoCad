
    // =========================================================================
    // 1. THEMES, STATE, DOM REFS & CORE HELPERS
    // =========================================================================
    const THEMES = {
      vellum: {
        isDark: false, bg: "#f6f8fb", terrainBase: "#e8edf3", skirtColor: "#cbd5e1",
        plateFill: "rgba(255,255,255,0.72)", plateStroke: "#94a3b8",
        contourMajor: "rgba(51,65,85,0.52)", contourMinor: "rgba(100,116,139,0.26)",
        guideColor: "rgba(100,116,139,0.40)", shadowColor: "#0f172a",
        defaultGreen: "#9fd4ab", defaultPlaza: "#e6d7b9", defaultWater: "#7bc6ec", defaultBeach: "#e7d3a4",
        railSurface: "#776282", roadSurface: "#d7dee7", roadEdge: "#718096",
        footpathSurface: "#c5b59d", footpathEdge: "#a0aab6",
        compass: "#1e293b", leader: "#475569", calloutBg: "#ffffff",
        calloutBorder: "#cbd5e1", calloutText: "#0f172a", calloutSub: "#475569"
      },
      atelier: {
        isDark: false, bg: "#f6f1e8", terrainBase: "#ebe3d4", skirtColor: "#cfc3ad",
        plateFill: "rgba(252,248,240,0.72)", plateStroke: "#9c8e78",
        contourMajor: "rgba(92,74,56,0.56)", contourMinor: "rgba(128,107,84,0.26)",
        guideColor: "rgba(120,104,84,0.40)", shadowColor: "#3b2e22",
        defaultGreen: "#aac79c", defaultPlaza: "#e1d8c8", defaultWater: "#89b7c9", defaultBeach: "#e8d5ad",
        railSurface: "#8b6252", roadSurface: "#d9d0c2", roadEdge: "#887a68",
        footpathSurface: "#ccbda6", footpathEdge: "#b0a28f",
        compass: "#4a3a2a", leader: "#6c5844", calloutBg: "#fcf9f2",
        calloutBorder: "#c8b9a1", calloutText: "#2c2218", calloutSub: "#6c5844"
      },
      monochrome: {
        isDark: false, bg: "#ffffff", terrainBase: "#f2f3f5", skirtColor: "#d4d4d4",
        plateFill: "rgba(255,255,255,0.76)", plateStroke: "#737373",
        contourMajor: "rgba(23,23,23,0.58)", contourMinor: "rgba(82,82,82,0.24)",
        guideColor: "rgba(82,82,82,0.40)", shadowColor: "#171717",
        defaultGreen: "#dcdcdc", defaultPlaza: "#e5e5e5", defaultWater: "#bdbdbd", defaultBeach: "#eeeeee",
        railSurface: "#5b5b5b", roadSurface: "#dedede", roadEdge: "#626262",
        footpathSurface: "#c1c1c1", footpathEdge: "#898989",
        compass: "#171717", leader: "#404040", calloutBg: "#ffffff",
        calloutBorder: "#a3a3a3", calloutText: "#0a0a0a", calloutSub: "#525252"
      },
      blueprint: {
        isDark: true, bg: "#0b2545", terrainBase: "#13355f", skirtColor: "#0a1c34",
        plateFill: "rgba(19,53,95,0.54)", plateStroke: "rgba(125,211,252,0.55)",
        contourMajor: "rgba(186,230,253,0.58)", contourMinor: "rgba(125,211,252,0.24)",
        guideColor: "rgba(125,211,252,0.40)", shadowColor: "#030b18",
        defaultGreen: "#1d5b68", defaultPlaza: "#1b4475", defaultWater: "#0284c7", defaultBeach: "#8b7e52",
        railSurface: "#92cff9", roadSurface: "#244c73", roadEdge: "#78b9df",
        footpathSurface: "#345b7d", footpathEdge: "#93c5fd",
        compass: "#bae6fd", leader: "#7dd3fc", calloutBg: "#0d2b52",
        calloutBorder: "rgba(125,211,252,0.5)", calloutText: "#f0f9ff", calloutSub: "#93c5fd"
      },
      obsidian: {
        isDark: true, bg: "#0b0f16", terrainBase: "#161d29", skirtColor: "#0d131c",
        plateFill: "rgba(18,24,34,0.62)", plateStroke: "rgba(148,163,184,0.42)",
        contourMajor: "rgba(148,163,184,0.52)", contourMinor: "rgba(100,116,139,0.26)",
        guideColor: "rgba(148,163,184,0.34)", shadowColor: "#000000",
        defaultGreen: "#1d4b3a", defaultPlaza: "#1f2937", defaultWater: "#0369a1", defaultBeach: "#746445",
        railSurface: "#bbabcb", roadSurface: "#303b4d", roadEdge: "#708198",
        footpathSurface: "#3d4a5d", footpathEdge: "#8293a9",
        compass: "#e2e8f0", leader: "#94a3b8", calloutBg: "#111827",
        calloutBorder: "#334155", calloutText: "#f1f5f9", calloutSub: "#94a3b8"
      }
    };

    const paperDefaults = {
      backgroundMode:"white", backgroundColor:"#ffffff", solidRim:true,
      rimOutline:true, rimColor:"#64748b", rimWeight:0.65, preserveCallouts:false
    };
    function drawingPaper(){
      return state.backgroundMode==="transparent" ? null :
        state.backgroundMode==="custom" && /^#[0-9a-f]{6}$/i.test(state.backgroundColor) ? state.backgroundColor : "#ffffff";
    }
    const state = {
      ...paperDefaults, labelLayout:null, sheetFrames:[], sheetMarginMM:0, planScale:0,
      layers: [],
      docName: "SAMPLE_SITE_PLAN.DXF",
      diagramTitle: "SAMPLE SITE PLAN",
      diagramSub: "3D Site Analysis & Topography Study",
      dataSources: [],siteEvidence:null,printSettings:null,
      siteRadiusM: 120,
      siteClipShape: "square",
      geoLat: 57.5867,
      geoLon: -3.8689,
      uiTheme: "light",
      cameraMode: "orbit",
      projection: "iso",
      yaw: 40,
      pitch: 32,
      perspFov: 1.0,
      zoom: 1.05,
      panX: 0,
      panY: 10,
      explosion: 0,
      lineweight: 1.0,
      heightScale: 1.0,
      roadWidthScale: 1.0,
      railLineWidth: .85, railSpacing: 12, railTickLength: 4, railTickWeight: 68,
      theme: "vellum",
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      calloutSide: "right",
      calloutX: 80,
      calloutY: 45,
      calloutScale: 100,
      calloutArrange: "auto", calloutOffsets: {}, calloutGroupOffset: {x:0,y:0},
      calloutPositions: {},
      calloutSort: "layer",
      calloutLeaderStyle: "elbow",
      calloutAlign: "center",
      calloutGap: 10,
      calloutInset: 36,
      calloutLeaderWidth: 1.0,
      calloutOpacity: 92,
      showCalloutSub: false,
      showCalloutLeaders: true,
      plateOpacity: 16,
      exportFrame: true,
      exportFrameInset: 16,
      extrude: true,
      showRoofs: true,
      showUnifiedRoads: true,
      useOsmColors: true,
      showNorthArrow: true,
      showPlates: true,
      showGuides: true,
      greenOutlines: true,
      showTitleBlock: true,
      showTreeDots: true,
      showSatelliteWater: true,
      showDiagramSubtitle: true,
      infoCorner: "auto",
      creditCorner: "left",
      showScaleBar: true,
      pngScale: 2,
      sunReal: true,
      sunDate: "2026-06-21",
      sunTime: 14.5,
      sunTz: 0,
      sunManualAz: 215,
      sunManualAlt: 38,
      showHeliodon: false,
      showShadows: true,
      shadowMode: "instant",
      shadowOpacity: 0.28,
      analysisOverlay: "none",
      heatmapStyle: "smooth",
      floodMode: "surge",
      floodLevelM: 3.0,
      rainEventMmH: 50,
      showFlowPaths: false,
      floodFlagBldgs: true,
      bldgHeatmap: false,
      showWind: false,
      windDirDeg: 235,
      windSpeedMs: 6,
      windRoseBins: null,
      showWalkRings: false,
      fabrication:null,
      showSection: false,
      sectionAngle: 0,
      sectionOffset: 0,
      showLegend: true,
      terrain: {
        enabled: true,
        mode: "coastal",
        gridSize: 25,
        heightsM: null,interpolatedNodes:0,stillWater:null,
        minM: 0,
        maxM: 14,
        reliefScale: 1.2,
        contourIntervalM: 2,
        showMesh: true,
        showContours: true,
        showWireframe: false,
        drape: true,
        sourceLabel: "Coastal Valley"
      }
    };

    const projectDefaults=JSON.parse(JSON.stringify(state));

    // DOM Refs
    const viewport = document.getElementById("viewport");
    const canvas = document.getElementById("axo-canvas");
    const ctx = canvas.getContext("2d");
    const sectionCanvas = document.getElementById("section-canvas");
    const secCtx = sectionCanvas.getContext("2d");
    const docNameEl = document.getElementById("doc-name");
    const layerListEl = document.getElementById("layer-list");
    const osmStatusEl = document.getElementById("osm-status");
    const demStatusEl = document.getElementById("dem-status");
    const loaderEl = document.getElementById("viewport-loader");
    const loaderTextEl = document.getElementById("loader-text");
    const hudStatsEl = document.getElementById("hud-stats");
    const toastEl = document.getElementById("toast");

    // Offscreen caches
    const terrainTexCanvas = document.createElement("canvas");
    const terrainTexCtx = terrainTexCanvas.getContext("2d");
    const shadowCanvas = document.createElement("canvas");
    const shadowCtx = shadowCanvas.getContext("2d");

    // Computed analysis caches
    let cachedContours = [];
    let cachedSlopeData = null;      // Horn 3x3 slope, aspect, normals + stats
    let cachedHydro = null;          // Priority-flood filled, sinkDepth, flowDir, accumM2, TWI, streams
    let cachedFloodGrid = null;      // Active flood depth (m), flooded mask, isolated-low mask, stats
    let cachedFloodKey = "";
    let cachedFloodRiskBldgs = new Set();
    let cachedSolar = null;          // { hoursGrid, kwhGrid, meanHrs, meanKwh, peakKwh }
    let cachedSolarKey = "";
    let cachedWindGrid = null;       // Shelter/exposure multiplier grid (N-1 x N-1)
    let cachedWindKey = "";
    let cachedTerrainTexKey = "";
    let cachedRoadUnion = null;      // { carriagePolys, footPolys, key }

    let lastCalloutLayout = null;
    let lastCalloutHitAreas = [];
    let calloutDragState = null;

    let sunAnimTimer = null;
    let toastTimer = null;
    let activeFetchCtrl = null;
    let activeRequestId = 0;
    let activeDemRequestId = 0;
    let activeWindRequestId = 0;
    const osmCache = new Map();

    function showToast(msg, isErr = false) {
      toastEl.textContent = msg;
      toastEl.className = "show" + (isErr ? " err" : "");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastEl.className = ""; }, 3500);
    }

    function escapeXml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
    }

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function simplifyPolylineDP(points, tolerance = 0.1) {
      if (!Array.isArray(points) || points.length <= 2) return points || [];
      const sqTol = Math.max(0, Number(tolerance) || 0) ** 2;
      if (sqTol <= 1e-10) return points;
      const keep = new Uint8Array(points.length); keep[0] = 1; keep[points.length - 1] = 1;
      const stack = [[0, points.length - 1]];
      while (stack.length) {
        const [first, last] = stack.pop();
        const a = points[first], b = points[last], dx = b[0] - a[0], dy = b[1] - a[1];
        const lenSq = dx * dx + dy * dy;
        let maxSq = sqTol, index = -1;
        for (let i = first + 1; i < last; i++) {
          const p = points[i];
          let t = lenSq > 1e-12 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq : 0;
          t = clamp(t, 0, 1);
          const qx = a[0] + t * dx, qy = a[1] + t * dy;
          const dSq = (p[0] - qx) ** 2 + (p[1] - qy) ** 2;
          if (dSq > maxSq) { maxSq = dSq; index = i; }
        }
        if (index >= 0) { keep[index] = 1; stack.push([first, index], [index, last]); }
      }
      const out = [];
      for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
      return out.length >= 2 ? out : [points[0], points[points.length - 1]];
    }

    function simplifyClosedRingDP(points, tolerance = 0.1) {
      if (!Array.isArray(points) || points.length <= 4) return points || [];
      const closed = Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) < 1e-8;
      const loop = closed ? points : [...points, points[0]];
      const simple = simplifyPolylineDP(loop, tolerance);
      const out = simple.length > 1 && Math.hypot(simple[0][0] - simple[simple.length - 1][0], simple[0][1] - simple[simple.length - 1][1]) < 1e-8 ? simple.slice(0, -1) : simple;
      return out.length >= 3 ? out : points;
    }

    function hexToRgb(hex) {
      const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
      if (!m) return [128, 128, 128];
      const n = parseInt(m[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function rgbToHex(r, g, b) {
      const c = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
      return `#${c(r)}${c(g)}${c(b)}`;
    }

    function hexToRgba(hex, alpha = 1) {
      const [r, g, b] = hexToRgb(hex);
      return `rgba(${r},${g},${b},${alpha})`;
    }

    function shadeHex(hex, factor) {
      if (!hex || !hex.startsWith("#")) return hex;
      const [r, g, b] = hexToRgb(hex);
      return rgbToHex(r * factor, g * factor, b * factor);
    }

    function wrapLon(lon){return ((lon+180)%360+360)%360-180;}
    function longitudeIntervals(west,east){
      if(east-west>=360)return [[-180,180]];
      const w=wrapLon(west),e=w+east-west;
      return e>180?[[w,180],[-180,e-360]]:[[w,e]];
    }
    function getMetersPerSlab() {
      const r = Number(state.siteRadiusM);
      return (Number.isFinite(r) && r > 0 ? r : 120) / 48;
    }

    function getCalloutPositionKey(layer, index = 0) {
      return `${String(layer?.kind || "layer")}|${String(layer?.name || index)}`;
    }

    function syncCalloutPlacementControls() {
      const free = state.calloutSide === "float";
      const wrap = document.getElementById("callout-float-controls");
      if (wrap) wrap.style.display = free ? "flex" : "none";
      const sx = document.getElementById("sl-callout-x"), sy = document.getElementById("sl-callout-y");
      if (sx) sx.value = Math.round(state.calloutX ?? 80);
      if (sy) sy.value = Math.round(state.calloutY ?? 45);
      const vx = document.getElementById("val-callout-x"), vy = document.getElementById("val-callout-y");
      const ss = document.getElementById("sl-callout-scale"), vs = document.getElementById("val-callout-scale");
      if (vx) vx.textContent = `${Math.round(state.calloutX ?? 80)}%`;
      if (vy) vy.textContent = `${Math.round(state.calloutY ?? 45)}%`;
      if (ss) ss.value = Math.round(state.calloutScale ?? 100);
      if (vs) vs.textContent = `${Math.round(state.calloutScale ?? 100)}%`;
    }

    function copyTextFallback(text) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }

    function setStatusBox(el, msg, type = "", logLines = []) {
      el.innerHTML = "";
      el.className = "status-box show" + (type ? " " + type : "");
      const sum = document.createElement("span");
      sum.className = "status-summary";
      sum.textContent = msg;
      el.appendChild(sum);
      if (logLines && logLines.length) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "status-details-btn";
        btn.textContent = `Show details (${logLines.length})`;
        const pre = document.createElement("div");
        pre.className = "status-log";
        pre.textContent = logLines.join("\n");
        btn.addEventListener("click", () => {
          const open = pre.classList.toggle("open");
          btn.textContent = open ? "Hide details" : `Show details (${logLines.length})`;
        });
        el.appendChild(btn);
        el.appendChild(pre);
      }
    }

    function setOsmStatus(msg, type = "", logLines = []) { setStatusBox(osmStatusEl, msg, type, logLines); }
    function setDemStatus(msg, type = "", logLines = []) { setStatusBox(demStatusEl, msg, type, logLines); }

    function cancelActiveFetch(silent = false) {
      activeRequestId++;
      if (activeFetchCtrl) { try { activeFetchCtrl.abort(); } catch (_) {} activeFetchCtrl = null; }
      setFetchingUI(false);
      if (!silent) setOsmStatus("Cancelled.");
    }

    function setFetchingUI(isFetching, label = "Loading...") {
      document.getElementById("btn-osm-fetch").disabled = isFetching;
      document.getElementById("btn-osm-cancel").style.display = isFetching ? "inline-flex" : "none";
      loaderEl.classList.toggle("show", isFetching);
      loaderTextEl.textContent = label;
    }

    function classifyLayerName(name) {
      const n = (name || "").toUpperCase();
      if (/BUILD|MASS|WALL|ARCH|HOUSE|ROOF|BLDG|STRUCT/.test(n)) {
        return { kind: "building", color: "#0f172a", fill: "#ffffff", extrude: true, solidOnly: false };
      }
      if (/CAR.?PARK|PARKING|PARK.?SURFACE/.test(n)) {
        return { kind: "parking", color: "#a68d64", fill: "#e6d7b9", extrude: false, solidOnly: true };
      }
      if (/PARK|GREEN|GRASS|NATURE|VEG|LAND|FOREST|WOOD|GARDEN|TREE|PLNT/.test(n)) {
        return { kind: "green", color: "#9fd4ab", fill: "#9fd4ab", extrude: false, solidOnly: true };
      }
      if (/PLAZ|SQUAR|PAVE|HARD/.test(n)) {
        return { kind: "plaza", color: "#dfe4ec", fill: "#dfe4ec", extrude: false, solidOnly: true };
      }
      if (/WATER|RIVER|LAKE|SEA|CANAL|POND|OCEAN|WATR/.test(n)) {
        return { kind: "water", color: "#0284c7", fill: "#7bc6ec", extrude: false, solidOnly: true };
      }
      if (/BEACH|SHINGLE|SAND/.test(n)) return {kind:"beach",color:"#b89a62",fill:"#e7d3a4",extrude:false,solidOnly:true};
      if (/RAILWAY|^C-RAIL|^RAIL|TRAM/.test(n)) {
        return { kind: "rail", color: "#64748b", fill: null, extrude: false, solidOnly: false };
      }
      if (/FOOT|PATH|WALK|CYCLE|TRAIL|TRACK|BRIDLE/.test(n)) {
        return { kind: "footpath", color: "#64748b", fill: null, extrude: false, solidOnly: false };
      }
      if (/ROAD|STREET|HIGHWAY|CURB|TRAIL|TRANS/.test(n)) {
        return { kind: "road", color: "#334155", fill: null, extrude: false, solidOnly: false };
      }
      return { kind: "other", color: "#475569", fill: null, extrude: false, solidOnly: false };
    }

    function compassLabel(deg) {
      const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
      return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
    }

    function fmtHours(h) {
      const wrapped = ((h % 24) + 24) % 24;
      const hh = Math.floor(wrapped);
      const mm = Math.round((wrapped - hh) * 60) % 60;
      return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }

    function windSpeedToBeaufort(ms) {
      const thresholds = [0.5, 1.5, 3.3, 5.5, 7.9, 10.7, 13.8, 17.1, 20.7, 24.4, 28.4, 32.6];
      for (let i = 0; i < thresholds.length; i++) if (ms <= thresholds[i]) return i;
      return 12;
    }


    const filteredLayers=new WeakMap(),sourceLayer=new WeakMap();
    function presentationLayers(){
      if(state.showTreeDots!==false&&state.showSatelliteWater!==false)return state.layers;
      return state.layers.map(l=>{
        const green=l.kind==="green"&&state.showTreeDots===false;
        const water=l.kind==="water"&&state.showSatelliteWater===false;
        if(!green&&!water)return l;
        let entry=filteredLayers.get(l);
        if(!entry||entry.source!==l.primitives||entry.size!==l.primitives.length){
          const primitives=l.primitives.filter(p=>water?p.waterType!=="satellite-classified water":!(p.treeCrown||(p.canopy&&(!p.source||/^Mapped (tree|shrub)$/.test(p.source)))));
          entry={source:l.primitives,size:l.primitives.length,primitives,layer:{}};
          filteredLayers.set(l,entry);sourceLayer.set(entry.layer,l);
        }
        return Object.assign(entry.layer,l,{primitives:entry.primitives});
      });
    }
