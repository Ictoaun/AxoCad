    // =========================================================================
    // 10. LEAFLET MAP PICKER & OVERPASS FETCH ENGINE
    // =========================================================================
    let pickerMap = null, pickerMarker = null, pickerCircle = null, pickerRect = null, pickerTileLayer = null;
    const BASEMAPS = {
      street: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      sat: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      topo: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
    };
    const getShapeBounds = (lat, lon, rad) => { const dLat = rad / 111320, dLon = rad / (111320 * Math.cos((lat * Math.PI) / 180)); return [[lat - dLat, lon - dLon], [lat + dLat, lon + dLon]]; };

    document.querySelector('script[src*="leaflet.js"]')?.addEventListener("load",()=>{
      if(document.getElementById("osm-map-picker").offsetWidth && !pickerMap)initMapPicker();
    });
    function initMapPicker() {
      if (pickerMap) return;
      const el = document.getElementById("osm-map-picker");
      if (typeof L === "undefined") { el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:11.5px;color:var(--muted);padding:12px;text-align:center;">Map tiles unavailable offline. Enter coordinates manually.</div>`; return; }
      const lat = Number(document.getElementById("osm-lat").value || 57.5867), lon = Number(document.getElementById("osm-lon").value || -3.8689), rad = +document.getElementById("osm-radius").value || 500, shape = document.getElementById("osm-shape").value || "square";
      el.replaceChildren();
      pickerMap = L.map("osm-map-picker", { zoomControl: true, attributionControl: true }).setView([lat, lon], 14);
      pickerTileLayer = L.tileLayer(BASEMAPS.street, { maxZoom: 18, attribution:"Tiles © Esri" }).addTo(pickerMap);
      pickerCircle = L.circle([lat, lon], { radius: rad, color: "#2563eb", weight: 2, dashArray: "4 4", fillOpacity: 0.12 });
      pickerRect = L.rectangle(getShapeBounds(lat, lon, rad), { color: "#2563eb", weight: 2, dashArray: "4 4", fillOpacity: 0.12 });
      (shape === "square" ? pickerRect : pickerCircle).addTo(pickerMap);
      pickerMarker = L.circleMarker([lat, lon], { radius: 6, color: "#ffffff", fillColor: "#2563eb", fillOpacity: 1, weight: 2 }).addTo(pickerMap);
      pickerMap.on("click", e => { document.getElementById("osm-lat").value = e.latlng.lat.toFixed(6); document.getElementById("osm-lon").value = e.latlng.lng.toFixed(6); syncMapPicker(); });
    }
    function switchBasemap(key) { if (!pickerMap || typeof L === "undefined") return; if (pickerTileLayer) pickerMap.removeLayer(pickerTileLayer); pickerTileLayer = L.tileLayer(BASEMAPS[key] || BASEMAPS.street, { maxZoom: 18, attribution:"Tiles © Esri" }).addTo(pickerMap); }
    function syncMapPicker() {
      if (!pickerMap) return;
      const lat = +document.getElementById("osm-lat").value, lon = +document.getElementById("osm-lon").value, rad = +document.getElementById("osm-radius").value || 500, shape = document.getElementById("osm-shape").value || "square";
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      pickerMarker.setLatLng([lat, lon]); pickerCircle.setLatLng([lat, lon]).setRadius(rad); pickerRect.setBounds(getShapeBounds(lat, lon, rad));
      if (shape === "square") { if (pickerMap.hasLayer(pickerCircle)) pickerMap.removeLayer(pickerCircle); if (!pickerMap.hasLayer(pickerRect)) pickerRect.addTo(pickerMap); }
      else { if (pickerMap.hasLayer(pickerRect)) pickerMap.removeLayer(pickerRect); if (!pickerMap.hasLayer(pickerCircle)) pickerCircle.addTo(pickerMap); }
      pickerMap.setView([lat, lon], pickerMap.getZoom());
    }

    async function fetchWithTimeout(url, opts = {}, ms = 12000) {
      const ctrl = new AbortController(), ps = opts.signal, onAbort = () => ctrl.abort();
      if (ps) { if (ps.aborted) ctrl.abort(); else ps.addEventListener("abort", onAbort, { once: true }); }
      const id = setTimeout(() => ctrl.abort(), ms);
      try {
        const res=await fetch(url, { ...opts, signal: ctrl.signal });
        if(!res.ok)return res;
        const body=await res.text();
        return {ok:res.ok,status:res.status,text:async()=>body,json:async()=>JSON.parse(body)};
      } finally { clearTimeout(id); if (ps) ps.removeEventListener("abort", onAbort); }
    }
    function getDreselEndpoint(lat, lon) {
      if (lat >= 34 && lat <= 72 && lon >= -25 && lon <= 45) return "https://ovp.dresel.systems/api/interpreter";
      if (lat >= 24 && lat <= 75 && lon >= -170 && lon <= -50) return "https://ovp.dresel.systems/api-na/interpreter";
      if (lat >= -60 && lat < 15 && lon >= -90 && lon <= -30) return "https://ovp.dresel.systems/api-sa/interpreter";
      if (lat >= -50 && lat <= 0 && lon >= 110 && lon <= 180) return "https://ovp.dresel.systems/api-oc/interpreter";
      return "https://ovp.dresel.systems/api-as/interpreter";
    }
    function getSelectedFilters() {
      const buildings = document.getElementById("flt-buildings").checked;
      return {
        buildings,
        // Building parts are part of the single Buildings category and are never
        // exposed as a separate filter in the simplified eight-layer workflow.
        bldgParts: buildings,
        roads: document.getElementById("flt-roads").checked,
        footpaths: document.getElementById("flt-paths").checked,
        parking: document.getElementById("flt-hardscape").checked,
        plazas: document.getElementById("flt-hardscape").checked,

        green: document.getElementById("flt-green").checked,
        beaches: document.getElementById("flt-beach").checked,
        water: document.getElementById("flt-water").checked,
        rails: document.getElementById("flt-rails").checked,
        inactiveRails: document.getElementById("flt-inactive").checked,
        buriedRails: document.getElementById("flt-buried").checked
      };
    }
    // Query and import use the same vocabulary. Linear features take precedence over materials.
    const coverRules = {
      green: {
        landuse: "grass|grassland|forest|woodland|meadow|pasture|farmland|farm|greenfield|recreation_ground|village_green|allotments|orchard|vineyard|plant_nursery|plantation|scrub|cemetery|greenery|flowerbed|horticulture|paddy|rice_field|agriculture|arable|grazing|garden|park|gardens|residential_garden|lawn|flower_bed|grass_strip|green_space|grass_verge|field|crop|cropland|cropping|field_crops|market_garden|plant_nursery_field|agroforestry|paddock|wood|hedge|hop_garden|horticultural|tree_nursery|orchards|community_garden|allotment_garden|grassland_with_trees|grass_bank|coppice|silviculture|forest_plantation|fruit_trees|tree_farm|grass_strip|grassy_verge|orchard_meadow|market_garden|forest_nursery|wildflower_meadow",
        natural: "wood|woodland|forest|grass|grassland|heath|scrub|shrub|wetland|shrubbery|moor|moorland|fell|tundra|meadow|alpine_meadow|bush|bushes|shrubs|trees|meadowland|flowerbed|vegetation|grass_field|marsh|bog|fen|reedbed|bare_ground|bare_rock|scree|rock|stone|gravel|earth|mud",
        landcover: "grass|grassland|trees|tree|shrub|shrubs|bushes|scrub|heath|moss|herbaceous|meadow|vegetation|farmland|farm|pasture|forest|wood|woodland|orchard|vineyard|plantation|crop|crops|bare_ground|bare_rock|scree|rock|stone|gravel|earth|mud|tundra|wetland|flowers|flowerbed|lawn|greenery|agriculture|arable|grass_and_herbs|garden|gardens|hedge|bush|plants|shrubs_and_grass|grass_verge|garden_grass|cropland|tree_canopy|herbs|green_space|grass_and_trees|field|paddock|reedbed|reed|moss_and_lichen|herbaceous_vegetation|low_vegetation|tree_cover|broadleaved|coniferous|mixed_forest|permanent_crops|tree_rows|hedgerow|tree_group|orchards|deciduous_forest|evergreen_forest|grassland_with_trees|flower_bed|grass_strip|hedges|hedgerows|shrubbery|tree_row|broadleaf|conifer|tree_plantation|grass_bank|flower_garden|trees_and_grass|shrubland|mixed_woodland|wooded_grassland|perennial_crops|evergreen_needleleaf_forest|herbaceous_cover|coppice|wildflowers|crops_and_grass|grass_and_shrubs|pastureland|kitchen_garden|community_garden",
        leisure: "park|garden|pitch|playground|nature_reserve|golf_course|common|recreation_ground|dog_park|village_green",
        garden:"yes|private|residential|domestic|front|back|front_garden|back_garden|rear|community|allotment|botanical|ornamental|flower|kitchen|vegetable",
        "garden:type":"residential|private|front|back|domestic|community|botanical|ornamental|kitchen|flower|allotment|allotment_garden|kitchen_garden|residential_garden",
        "garden:use":"residential|private|domestic|community|allotment|ornamental|vegetable",
        "garden:style":"cottage|flower_garden|landscape|formal|vegetable",
        wetland:"marsh|reedbed|swamp|bog|fen|mangrove|saltmarsh|salt_marsh|wet_meadow|reed_bed|marshland", golf: "green|fairway|rough|tee", amenity:"grave_yard", surface:"grass|grassland|turf|lawn|grass_paver|grass_pavers|grass_grid|grass_and_dirt|vegetation|meadow|plants|woodchips|mulch", "surface:material":"grass|turf"
      },
      water: {
        natural:"water|bay|lake|pond|sea|ocean|lagoon|strait", landcover:"water|open_water",
        water:"sea|ocean|lake|pond|fishpond|waterhole|water_hole|canal_basin|retention_pond|reservoir|lagoon|river|canal|basin|bay|oxbow|moat|ditch|lock|swimming_pool|wastewater|stream|pool|reflecting_pool|stream_pool|harbour|dock|salt_pond|fish_pond|tidal_channel|mill_pond|millpond|marina|artificial_lake|boating_lake|backwater|quarry_lake|estuary|yes",
        landuse:"reservoir|salt_pond", man_made:"reservoir", leisure:"swimming_pool", amenity:"fountain", waterway:"riverbank|dock", basin:"retention", reservoir_type:"water_storage|drinking_water"
      },
      beaches:{natural:"beach|sand|shingle",landcover:"sand|shingle|beach|sand_beach|pebble_beach",landuse:"beach"},
      parking:{amenity:"parking|parking_space|parking_spaces|motorcycle_parking|car_parking|bicycle_parking|truck_parking|bus_parking|parking_area|loading_bay|loading_dock|car_sharing_parking|motorhome_parking",landuse:"parking|car_park|parking_lot",parking:"surface|parking_lot|car_park|parking_area|surface_parking_lot|loading_bay|truck_parking|surface_parking|street_side|layby|parking_bay|lay_by|surface_lot|park_and_ride"},
      plazas:{place:"square",industrial:"hardstanding|hard_standing|paved_yard|loading_bay|loading_area|service_yard|forecourt",man_made:"hardstanding|paved_area|paved_yard|hard_standing|pavement|loading_bay",landuse:"plaza|hardstanding|paved|forecourt|courtyard|pedestrian|square|hardscape|hard_standing|paved_area|pedestrian_area|public_square|esplanade|promenade|pavement|paved_square|hard_surface|hard_stand|pedestrian_zone|paved_yard|paved_courtyard|paved_plaza|service_yard|loading_bay|loading_area|bus_apron|concrete|asphalt|loading_yard|truck_apron|parking_apron|service_area_paved",leisure:"plaza",amenity:"marketplace",landcover:"paved|concrete|asphalt|paving_stones|pavement|hardstanding|paving|sett|cobblestone|concrete:plates|bricks|impervious",
        surface:"asphalt|asphalt:concrete|concrete:paving_stones|concrete:tiles|stone_pavers|granite_setts|paving_stones:bricks|clinker|concrete|concrete_pavers|pavers|block_paving|paving_stones|sett|cobblestone|concrete:plates|concrete:lanes|paved|unhewn_cobblestone|bricks|stone|concrete_plates|concrete:blocks|paving_slabs|paving_stone|paving|flagstone|stone_plates|tiles|tarmac|chipseal|cobblestone:flattened|brick|paving_stones:20|concrete:slabs|concrete_paving_stones|paving_stones:concrete|paving_stones:stone|granite|concrete_tiles|paving_blocks|asphalt:lanes|stone_paving|paving_stones:lanes|concrete_slabs|concrete_blocks|interlocking_pavers|bitumen|paving_stones:tiles|paving_stones:blocks|concrete:paving_slabs|concrete:panels|stone_tiles|concrete_slab|asphalt_concrete|asphaltic_concrete|setts|brick_paving|concrete_paving|tarmacadam|pavers:concrete",
        "surface:material":"concrete|asphalt|paving_stones|paved|brick|cobblestone|stone","area:highway":"pedestrian|parking_space"}
    };
    const coverTests = Object.fromEntries(Object.entries(coverRules).map(([k,rules]) =>
      [k,Object.entries(rules).map(([key,values])=>[key,new RegExp("^("+values+")$","i")])]));
    const matchesCover = (t,k) => coverTests[k].some(([key,re])=> t[key] && (re.test(t[key]) ||
      key.startsWith("surface") && String(t[key]).includes(";") && String(t[key]).split(";").every(v=>re.test(v.trim()))));
    const channels = "river|canal|stream|ditch|drain|brook|tidal_channel|flowline|creek|mill_leat|leat|watercourse|side_channel";
    const channelTest = new RegExp("^("+channels+")$","i");
    const pathTest = /^(footway|path|cycleway|steps|bridleway|corridor|pedestrian|track|via_ferrata|trail|hiking|footpath|bridalway|boardwalk|ladder|walkway|sidewalk|crossing|trail_link|bridle_path|cycle_path|footpath_link)$/i;
    function classifySite(t) {
      const highwayClass = String(t["area:highway"] || t.highway || "").toLowerCase();
      const isAreaHighway = t.man_made==="bridge" || !!t["area:highway"] || t.area === "yes" || t.type === "multipolygon";
      const isFootpath = pathTest.test(highwayClass) || (!highwayClass && ((t.footway && t.footway!=="no") || (t.cycleway && !["no","none"].includes(t.cycleway)) || /^(hiking|foot|walking|mtb|horse)$/.test(t.route) || (t.designation==="public_right_of_way"&&t.foot==="designated") || !!t.sac_scale || !!t.trail_visibility || /^(public_footpath|public_bridleway|restricted_byway|permissive_footpath|permissive_bridleway)$/.test(t.designation)));
      // A parking designation is direct evidence of use, not necessarily
      // of asphalt. Never project an underground lot or a line onto the land.
      const atGrade=(!t.abandoned||t.abandoned==="no") && t.disused!=="yes" && t.construction!=="yes" && t.location!=="elevated" && !(t.bridge&&t.bridge!=="no") && !(Number(t.level)<0) && !/^(underground|rooftop|indoor|roof|underwater)$/.test(t.location||"") &&
        !/^(underground|multi-storey|rooftop|underground_garage|garage|indoor)$/.test(t.parking||"") &&
        t.indoor!=="yes" && t.tunnel!=="yes" && t.area!=="no";
      const facility=(!highwayClass||highwayClass==="service"&&isAreaHighway)&&matchesCover(t,"parking");
      const parkingArea=/^(parking|parking_space|parking_bay|parking_lane|loading_bay)$/.test(highwayClass)&&isAreaHighway;
      const isParking=atGrade && t.man_made!=="bridge" && !isFootpath && !t.route && !t.railway && (parkingArea||
        facility&&(!highwayClass||highwayClass==="service"&&isAreaHighway&&t.service!=="parking_aisle"));
      const isCoastline = t.natural === "coastline";
      const isWaterL = channelTest.test(t.waterway) && (!t.tunnel || t.tunnel==="no") && t.covered !== "yes";
      const isBeach = !highwayClass && !isParking && matchesCover(t,"beaches");
      const isWaterA = !highwayClass && !isCoastline && !isParking && !isBeach && !/^(farmland|forest|meadow|grass|pasture|orchard|farm|vineyard)$/.test(t.landuse) &&
        (matchesCover(t,"water") || (isWaterL && isAreaHighway));
      const isRoad = !!highwayClass && !isFootpath && !isParking && !/^(proposed|construction|abandoned|disused|platform|bus_stop|no)$/.test(highwayClass);
      const area = !highwayClass && !isFootpath && !isWaterL && !isCoastline && !isWaterA && !isBeach && !t.railway && (!t.barrier || t.barrier==="hedge" || t.barrier==="fence" || t.barrier==="wall" || t.barrier==="retaining_wall") && (!t.boundary || matchesCover(t,"green")) && !t.aeroway && t.area !== "no" && !matchesCover(t,"parking");
      // An area tagged as a pedestrian bridge is a deck, even if its
      // paving material would otherwise qualify as plaza evidence.
      const deck=t.man_made==="bridge"||t.location==="elevated"||!!(t.bridge&&t.bridge!=="no");
      const isPlaza = !isParking && atGrade && !deck &&
        !/^(grass|grassland|lawn|turf|sand|earth|dirt|mud|unpaved)$/.test(t.surface)&&
        ((highwayClass === "pedestrian" && (isAreaHighway || t.place === "square")) ||
        (area && (!t.barrier || t.area==="yes" || t.leisure==="playground" || t.amenity==="marketplace" || t.place==="square" || /^(industrial|commercial|retail|depot|yard)$/.test(t.landuse)) && matchesCover(t,"plazas")));
      const isGreen = area && !isPlaza && (matchesCover(t,"green") || (t.barrier==="hedge" && t.area==="yes") || (t.crop && t.crop!=="no" && t.landuse!=="farmyard")) && !/^(artificial_turf|rubber|plastic|synthetic|sand|gravel)$/.test(t.surface);
      return {highwayClass,isParking,isCoastline,isWaterL,isBeach,isWaterA,isFootpath,isRoad,isPlaza,isGreen,
        isRoadArea:isRoad && isAreaHighway && !isParking && !isPlaza, isFootpathArea:isFootpath && isAreaHighway && !isPlaza && !isParking};
    }

    function buildOverpassQuery(lat, lon, radiusM, filters, light = false) {
      // Extend only area searches. A field may enclose the site with every vertex outside it.
      const box = r => {
        const y=r/111320, x=y/Math.max(0.0001,Math.cos(lat*Math.PI/180));
        return longitudeIntervals(lon-x,lon+x).map(([w,e])=>[Math.max(-90,lat-y),w,Math.min(90,lat+y),e].map(n=>n.toFixed(7)).join(","));
      };
      const local=box(radiusM+Math.min(100,Math.max(30,radiusM*.1))), context=box(radiusM+Math.min(450,Math.max(180,radiusM*0.35))), wide=box(radiusM+1200);
      const clauses=[];
      const add=(selector,bounds=local,types=["way","relation"])=>types.forEach(type=>bounds.forEach(b=>clauses.push(type+selector+"("+b+");")));
      if(filters.buildings){add('["building"]');
        add('["attraction"~"^(big_wheel|ferris_wheel)$"]');
        add('["man_made"~"^(tower|communications_tower|water_tower|chimney|cooling_tower)$"]');
        if(filters.bldgParts!==false){
          add('["building:part"]');add('["type"="building"]',local,["relation"]);
        }}
      if(filters.rails){
        add('["railway"~"^(rail|light_rail|tram|narrow_gauge|funicular|monorail|preserved|subway|disused|abandoned|proposed|construction)$"]',context,["way"]);
        if(filters.inactiveRails)for(const k of ["disused","abandoned","proposed","construction"])add('["'+k+':railway"]',context,["way"]);
      }
      if(filters.parking)add('["area:highway"~"^(parking|parking_space|parking_bay|parking_lane|loading_bay)$"]');
      if(filters.plazas||filters.parking){
        add('["amenity"~"^(parking|parking_entrance|bicycle_parking|motorcycle_parking|loading_bay)$"]',local,["node"]);
        add('["area"="yes"][!"building"][!"highway"][!"railway"]',local,["way"]);
        add('["leisure"~"^(playground|pitch|schoolyard)$"]["surface"]');
        add('["barrier"]["surface"][!"highway"][!"building"]',local,["way"]);
        // Collect context for the evidence report only. Zoning isn't a material.
        add('["landuse"~"^(brownfield|industrial|commercial|retail|depot|yard)$"]',local,["way"]);
        add('["surface"]["area"="yes"][!"building"]');
      }
      if(filters.plazas||filters.footpaths)add('["railway"="platform"]');
      if(filters.roads||filters.footpaths||filters.plazas){
        add('["highway"]',local,["way"]); add('["area:highway"]'); add('["highway"]["type"="multipolygon"]',local,["relation"]);
      }
      if(filters.footpaths){
        add('["footway"][!"highway"]',local,["way"]);
        add('["cycleway"][!"highway"]',local,["way"]);
        for(const tag of ['["designation"="public_right_of_way"]["foot"="designated"]','["route"~"^(hiking|walking|foot|mtb|horse)$"]','["sac_scale"]','["trail_visibility"]','["designation"~"^(public_footpath|public_bridleway|restricted_byway|permissive_footpath|permissive_bridleway)$"]'])
          add(tag,local,["way"]);
      }
      if(filters.green){
        add('["crop"][!"building"]',context);
        add('["natural"~"^(tree|shrub)$"]',box(radiusM+18),["node"]);
        add('["natural"~"^(tree_row|hedge)$"]',box(radiusM+18),["way"]);
        add('["barrier"="hedge"]',box(radiusM+10),["way"]);
        add('["landcover"~"^(tree_row|hedgerow)$"]',local,["way"]);
      }
      if(filters.water){
        add('["natural"="coastline"]',wide,["way"]);
        add('["waterway"~"^('+channels+')$"]',context,["way"]);
        add('["waterway"~"^('+channels+')$"]["type"="multipolygon"]',context,["relation"]);
      }
      const grouped=new Map();
      for(const [group,rules] of Object.entries(coverRules)) if(filters[group]){
        for(const [key,values] of Object.entries(rules)) grouped.set(key,[...(grouped.get(key)||[]),values]);
      }
      for(const [key,values] of grouped){
        const material=key.startsWith("surface");
        if(light&&material){
          add('["'+key+'"][!"highway"][!"building"][!"barrier"]',local);
          continue;
        }
        add('["'+key+'"~"^('+values.join("|")+')'+(material?'(;.*)?':'')+'$",i]' +(material?'[!"highway"][!"building"][!"barrier"]':""),material?local:light?context:["natural","landcover","landuse","water"].includes(key)?wide:context);
      }
      return '[out:json][timeout:'+(light?55:40)+'];\n(\n'+(clauses.join("\n")||'node(0);')+'\n);\nout geom;';
    }
    function compactSiteQuery(lat,lon,radius){
      const dy=(radius+120)/111320,dx=dy/Math.max(.0001,Math.cos(lat*Math.PI/180));
      const selectors=['way["highway"]','way["railway"]','way["waterway"]',
        'way[~"^(footway|cycleway|trail_visibility|sac_scale)$"~"."]',
        'node["amenity"~"parking|loading_bay"]','way["area"="yes"]',
        'way[~"^(area:highway|building|building:part|natural|landuse|landcover|leisure|parking|surface|surface:material|industrial|man_made|garden|water)$"~"."]',
        'way["amenity"~"parking|marketplace|loading_bay"]','way["place"="square"]',
        'relation["type"="multipolygon"]','node["natural"~"^(tree|shrub)$"]'];
      return '[out:json][timeout:25];('+longitudeIntervals(lon-dx,lon+dx).map(([w,e])=>{
        const box=[Math.max(-90,lat-dy),w,Math.min(90,lat+dy),e].map(v=>v.toFixed(6)).join(",");
        return selectors.map(s=>s+"("+box+");").join("");
      }).join("")+');out tags geom;';
    }
    function getOverpassMirrors(lat, lon) {
      const mode = document.getElementById("osm-server").value;
      const map = { private: { name: "Private.coffee", url: "https://overpass.private.coffee/api/interpreter" }, dresel: { name: "Dresel", url: getDreselEndpoint(lat, lon) }, vk: { name: "VK Maps", url: "https://maps.vk.com/osm/tools/overpass/api/interpreter" }, fossgis: { name: "FOSSGIS", url: "https://overpass-api.de/api/interpreter" } };
      if (mode === "custom") { const u = document.getElementById("osm-custom-url").value.trim(); return u ? [{ name: "Custom", url: u }] : []; }
      if(mode !== "auto" && map[mode])return [map[mode],...Object.entries(map).filter(([k])=>k!==mode).map(([,v])=>v)];
      if((lat>=34&&lat<=72&&lon>=-25&&lon<=45)||(lat>=24&&lat<=75&&lon>=-170&&lon<=-50)||(lat>=-50&&lat<=0&&lon>=110&&lon<=180))return [map.dresel,map.private,map.fossgis,map.vk];
      return Object.values(map);
    }

    async function findLocation() {
      const q = document.getElementById("osm-search").value.trim(); if (!q) return;
      cancelActiveFetch(true);
      const reqId = activeRequestId; activeFetchCtrl = new AbortController(); const signal = activeFetchCtrl.signal;
      setOsmStatus(`Searching "${q}"...`);
      const cm = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (cm) { document.getElementById("osm-lat").value = parseFloat(cm[1]).toFixed(6); document.getElementById("osm-lon").value = parseFloat(cm[2]).toFixed(6); syncMapPicker(); return setOsmStatus(`Moved to ${cm[1]}, ${cm[2]}`, "ok"); }
      const done = (lat, lon, lbl) => { if (reqId !== activeRequestId || signal.aborted) return; document.getElementById("osm-lat").value = lat.toFixed(6); document.getElementById("osm-lon").value = lon.toFixed(6); syncMapPicker(); setOsmStatus(`Found: ${lbl}`, "ok"); activeFetchCtrl = null; };
      for (const fn of [
        async () => { const r = await fetchWithTimeout(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&format=json`, { signal }, 6000); const d = await r.json(); if (d.results?.[0]) return [d.results[0].latitude, d.results[0].longitude, [d.results[0].name, d.results[0].country].filter(Boolean).join(", ")]; },
        async () => { const r = await fetchWithTimeout(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=1`, { signal }, 6000); const d = await r.json(); if (d.features?.[0]) { const [lo, la] = d.features[0].geometry.coordinates; return [la, lo, d.features[0].properties.name || q]; } },
        async () => { const r = await fetchWithTimeout(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, { signal }, 6000); const d = await r.json(); if (d?.[0]) return [parseFloat(d[0].lat), parseFloat(d[0].lon), d[0].display_name.split(",").slice(0, 2).join(", ")]; }
      ]) { try { const hit = await fn(); if (hit) return done(...hit); } catch (_) { if (reqId !== activeRequestId || signal.aborted) return; } }
      setOsmStatus(`Could not find "${q}".`, "err"); activeFetchCtrl = null;
    }

    async function fetchOSMData() {
      const lat = +document.getElementById("osm-lat").value, lon = +document.getElementById("osm-lon").value;
      const reqR = +document.getElementById("osm-radius").value || 500, shape = document.getElementById("osm-shape").value || "square";
      if(!document.getElementById("osm-lat").value || !document.getElementById("osm-lon").value)return setOsmStatus("Enter both coordinates before fetching.","err");
      const filters=getSelectedFilters(),mirrors=getOverpassMirrors(lat,lon);
      if(!Object.values(FILTER_FOR_KIND).some(k=>filters[k]))return setOsmStatus("Select at least one site layer before fetching data.","err");
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>=89.99||Math.abs(lat)+reqR/111320>=90||lon< -180||lon>180||!Number.isFinite(reqR)||reqR<50||reqR>2500||!mirrors.length)return setOsmStatus("Check coordinates, site radius and server URL.","err");
      cancelActiveFetch(true);
      const reqId=activeRequestId;activeFetchCtrl=new AbortController();const signal=activeFetchCtrl.signal;
      const current=()=>reqId===activeRequestId&&!signal.aborted;
      const needsSurface=filters.green||filters.water||filters.beaches||filters.parking||filters.plazas;
      const queryFilters=needsSurface?{...ALL_SITE_FILTERS,buriedRails:filters.buriedRails,inactiveRails:filters.inactiveRails}:filters;
      // Always retain mapped footprints as exclusion masks, even when their display
      // layer was deselected. This prevents estimated grass painting over hidden houses.
      const cacheKey=mirrors[0].url+JSON.stringify([lat,lon,reqR,shape,queryFilters]);
      const cached=osmCache.get(cacheKey),fresh=cached&&Date.now()-cached.time<300000;
      const diag=[],tileAudit=fresh&&cached.tiles?cached.tileAudit||{}:{},vectorAudit={},osAudit=[],failedProviders=[];
      let tileState=null,coverState=null;
      const frame=(filters.buildings||filters.green||filters.roads)&&gbFrame(lat,lon,reqR);
      // Overlap the first regional request with the worldwide sources, but
      // never decompress multiple large OS members in parallel.
      const regional=async area=>{
        try{return {data:await loadBritishArea(frame,area,signal,filters.buildings,filters.green,filters.roads)};}
        catch(error){return {error};}
      };
      const paving=filters.parking||filters.plazas?readPaving(lat,lon,reqR,signal):Promise.resolve([]);
      const firstArea=frame&&regional(frame.areas[0]),woods=[];
      const tiles=(fresh&&cached.tiles?Promise.resolve(cached.tiles):readVectorTiles(lat,lon,reqR,signal,tileAudit)).then(v=>(tileState=v,v)).catch(()=>null);
      const cover=(filters.green||filters.water?fresh&&cached.raster?Promise.resolve(cached.raster):readFusedCover(lat,lon,reqR,signal):Promise.resolve(null)).then(v=>(coverState=v,v)).catch(()=>null);
      const start=performance.now();
      setFetchingUI(true,"Gathering site data from multiple sources…");
      try{
        let sourceDate=fresh?cached.sourceDate:null;
        let elements=fresh?cached.elements:null,src=fresh?(cached.source||"OSM")+" (cached)":"",lastErr="No complete OSM response";
        // Bound total detailed-vector retrieval. A healthy regional source is tried first.
        // Some browsers or gateways reject form POSTs. Keep a compact GET
        // available for the same selected mirror after a transport failure.
        const rejectedPost=new Set(),limited=new Set();
        let reduced=false;
        for(const light of [false,true]){
          if(elements||!current())break;
          const q=buildOverpassQuery(lat,lon,reqR,queryFilters,light);
          for(const m of mirrors){
            if(!current())return;
            if(limited.has(m.url))continue;
            const left=85000-(performance.now()-start);if(left<3500)break;
            const t0=performance.now();
            try{
              const timeout=Math.min(left,light&&tileState?.length?9000:light?35000:reqR>1000?42000:25000);
              const get=light&&rejectedPost.has(m.url)&&!m.url.includes("?")&&reqR<=1250;
              const res=get?await fetchWithTimeout(m.url+"?data="+encodeURIComponent(compactSiteQuery(lat,lon,reqR)),{signal},timeout):
                await fetchWithTimeout(m.url,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},body:"data="+encodeURIComponent(q),signal},timeout);
              if(res.status===429||res.status===403)limited.add(m.url);
              if(res.status===405||res.status===413||res.status===414)rejectedPost.add(m.url);
              if(!res.ok)throw Error("HTTP "+res.status);
              const txt=await res.text();
              if(!txt.trim().startsWith("{"))throw Error(/runtime error/i.test(txt)?"Overpass runtime error":"Non-JSON response");
              const parsed=JSON.parse(txt);
              if(!Array.isArray(parsed.elements))throw Error("Response has no elements array");
              const remark=String(parsed.remark||"");
              if(/runtime error|timed?\s*out|timeout|out of memory|query run out|rate limit|too many requests|incomplete result/i.test(remark))throw Error("Incomplete response: "+remark);
              if(!current())return;
              if(parsed.elements.length&&parsed.elements.every(e=>!e?.geometry?.length&&!e?.members?.length&&e?.type!=="node"))throw Error("Missing geometry");
              if(!parsed.elements.length)throw Error("No detailed features returned");
              sourceDate=parsed.osm3s?.timestamp_osm_base||null;
              reduced=light;elements=parsed.elements;src=m.name+(get?" (compact)":"");diag.push("["+m.name+"] "+elements.length+" elements ("+Math.round(performance.now()-t0)+"ms)");break;
            }catch(error){if(error instanceof TypeError)rejectedPost.add(m.url);lastErr=error.message||"Network error";failedProviders.push({name:m.name,error:lastErr.slice(0,160)});diag.push("["+m.name+"] "+lastErr);if(!current())return;}
            // If detailed search has been unsuccessful for a reasonable time and
            // a complete tile backup is already ready, use it rather than waiting minutes.
            if(tileState?.length&&performance.now()-start>42000)break;
          }
          if(elements||performance.now()-start>82000||light)break;
        }
        if(!current())return;
        setFetchingUI(true,"Preparing mapped features…");
        let result=null,vector=null,note=[],usedDetailed=elements!==null;
        if(reduced)note.push("Reduced detailed query used. Surface-only tags and distant area boundaries may be incomplete.");
        // Overlap detailed geometry with vector and land-cover retrieval. Only
        // commit a complete, validated result to keep exports atomic on cancel.
        const detailed=usedDetailed?prepareSiteGeometry([elements,lat,lon,reqR,shape,queryFilters],signal,(done,total)=>{
          if(current())loaderTextEl.textContent="Preparing site · "+done+" / "+total+" features";
        }).catch(error=>{
          if(current()){diag.push("Detailed geometry validation failed: "+error.message);usedDetailed=false;elements=null;}
          return null;
        }):null;
        result=await detailed;
        if(!current())return;
        setFetchingUI(true,"Checking vector and land-cover data…");
        const [tileData,raster]=await Promise.all([tiles,cover]);
        if(!current())return;
        try{if(tileData)vector=makeVectorResult(tileData,lat,lon,reqR,shape);}
        catch(error){diag.push("Vector backup validation failed: "+error.message);}
        if(!result)result=parseOSMElements([],lat,lon,reqR,shape,ALL_SITE_FILTERS);
        const detailedHasFeatures=result.layers.some(l=>l.primitives.length);
        const detailedCounts=Object.fromEntries(result.layers.map(l=>[l.kind,l.primitives.length]));
        const vectorCounts=Object.fromEntries((vector?.layers||[]).map(l=>[l.kind,l.primitives.length]));
        if(result.counts.incompleteRings)note.push(result.counts.incompleteRings+" incomplete multipolygon chains. Check boundaries.");
        if(vector&&detailedHasFeatures&&filters.buildings&&vectorCounts.building>20&&vectorCounts.building>2*detailedCounts.building)
          note.push("Detailed source has fewer than half as many building pieces as the vector tiles. Check missing blocks or differences in granularity.");
        if(vector){
          vectorAudit.tileBuildings=vector.tileBuildings;
          if(vector.tileBuildings?.unresolved)note.push(vector.tileBuildings.unresolved+" ambiguous building overlaps in backup tiles. Check generalised footprints.");
          if(!detailedHasFeatures){
            // Use the vector backup as mapped geometry when no detailed source is usable.
            result=vector;
            note.push("Generalized OpenFreeMap vector backup used; measurements may be approximate.");
          }else{
            try{
              const n=fuseVectorSurfaces(result,vector,reqR,shape,queryFilters,vectorAudit,true);
              if(n)note.push(n+" supplementary features from OpenFreeMap.");
            }catch(e){
              vectorAudit.error=String(e.message).slice(0,150);
              note.push("Incomplete tile comparison. Detailed features retained.");
            }
          }
          diag.push("OpenFreeMap: "+tileData.length+" tiles at zoom "+tileData[0].z);
        }else diag.push("OpenFreeMap vector backup unavailable.");
        if(tileAudit.failed?.length)note.push("Partial vector coverage · "+tileAudit.failed.length+" of "+tileAudit.requested+" tiles missing.");
        if(tileAudit.zoom===13)note.push("Reduced vector detail at zoom 13. Check small buildings.");
        if(frame){
          for(const area of frame.areas){
            if(!current())return;
            const audit={area};osAudit.push(audit);
            setFetchingUI(true,"Checking OS OpenMap Local · "+area+"…");
            try{
              const {data,error}=await (area===frame.areas[0]?firstArea:regional(area));
              if(error)throw error;
              if(!current())return;
              const backup=britishCandidates(frame,data.records,area,data.edition,reqR,shape);
              const n=supplementMissingBuildings(result,backup,reqR,audit);
              Object.assign(audit,{bytes:data.cached?0:data.size,cached:!!data.cached,edition:data.edition,rejected:backup.rejected});
              audit.skipped=data.skipped||[];
              let combined=n;
              for(const extra of data.extra||[]){
                const kind=extra.name==="Woodland"?"green":extra.name==="Road"?"road":"building";
                const other=britishCandidates(frame,extra.records,area,extra.edition,reqR,shape,kind);
                const info=audit[extra.name]={edition:extra.edition,rejected:other.rejected};
                if(kind==="road"){
                  info.candidates=other.layers[0].primitives.length;
                  info.accepted=supplementMissingTransport(result,other,reqR,{roads:true},true);
                  info.omitted=info.candidates-info.accepted;
                  info.contextRecords=extra.candidates||0;
                  if(info.accepted)note.push(info.accepted+" generalised OS road links. Widths estimated.");
                }else if(kind==="green")woods.push({other,info});
                else{
                  if(extra.name==="Glasshouse")for(const p of other.layers[0].primitives){
                    p.structure="glasshouse";p.h=3*48/reqR;
                  }
                  combined+=supplementMissingBuildings(result,other,reqR,info);
                }
              }
              if(combined)note.push("OS "+area+" · "+combined+" supplementary building outlines. Generalised blocks, approximate alignment.");
              if(audit.skipped.length)diag.push("OS "+area+" · "+audit.skipped.join(", "));
            }catch(e){
              if(!current())return;
              audit.error=e.message;note.push("OS "+area+" unavailable. Existing sources retained.");diag.push("OS "+area+" · "+e.message);
            }
          }
        }
        // Buildings occlude supported paving only in assembled views and exposed-area calculations.
        if(detailedHasFeatures && result.counts.hardscapeAudit?.clippedCandidates){
          const late=result.layers.filter(l=>l.kind==="water")
            .flatMap(l=>l.primitives.filter(p=>p.generalized&&!(p.minH>0)));
          if(late.length){
            const surfaces=result.layers.filter(l=>["parking","plaza"].includes(l.kind)).map(l=>l.primitives);
            reconcileGround(surfaces,late,reqR,result.counts.hardscapeAudit,"supplement");
            updateFusedCounts(result);
          }
        }
        const bundles=await paving;
        if(!current())return;
        if(bundles.length){
          try{
            setFetchingUI(true,"Checking regional parking and paving…");
            await addRegionalPaving(result,bundles,lat,lon,reqR,shape,signal);
            if(!current())return;
            for(const r of result.counts.hardscapeAudit.regional){
              const label=r.id+" · "+r.collection;
              if(r.error||r.partial)note.push(label+(r.error?" unavailable":" partial")+". Other sources retained.");
              diag.push(label+" · "+(r.error||r.accepted+" source features, "+Math.round(r.addedM2)+" m² added"));
            }
          }catch(e){
            if(!current())return;
            (result.counts.hardscapeAudit??={}).regionalError=String(e.message).slice(0,120);
            note.push("Regional paving check incomplete. Other sources retained.");
          }
        }
        if(vector&&detailedHasFeatures){
          try{
            const n=supplementVectorAreas(result,vector,reqR,shape,queryFilters,vectorAudit);
            if(n)note.push(n+" vector surface fragments recovered.");
          }catch(e){vectorAudit.surfaceError=String(e.message).slice(0,150);}
          if(vectorAudit.surfaceError)note.push("Some supplementary surfaces could not be verified. Detailed coverage retained.");
        }
        // Keep all detailed and tile evidence ahead of generalised woodland.
        for(const {other,info} of woods){
          const n=supplementVectorAreas(result,other,reqR,shape,{green:true},info,"osgb");
          if(n)note.push(n+" generalised woodland fragments from OS OpenMap Local.");
        }
        if(raster)diag.push("Satellite classification: "+raster.provider+" · "+raster.size+"×"+raster.size+" samples · "+raster.agree+" agreeing, "+raster.single+" single-source, "+raster.conflict+" conflicting, "+(raster.unknown+raster.ambiguous)+" unknown/ambiguous cells. Approximate, not an accuracy score.");
        else if(filters.green||filters.water)diag.push("Satellite classification unavailable.");
        if(filters.green||filters.water)try{
          const green=filters.green?await prepareGreenEvidence(raster,result.layers,reqR,shape,signal):undefined;
          if(!current())return;
          note.push(addEstimatedCover(result,raster,reqR,shape,filters,green));
        }
        catch(error){diag.push("Land-cover processing failed: "+error.message);note.push("Mapped geometry retained.");}
        retainSelectedLayers(result,filters);validateLayers(result.layers);
        if(!current())return;
        const {layers,counts}=result;
        for(const layer of sitePresentationLayers(layers)){
          if(layer.kind==="hardscape"?!filters.parking&&!filters.plazas:!filters[FILTER_FOR_KIND[layer.kind]])continue;
          const items=layer.primitives;
          let detailed=0,vectorCount=0,satellite=0,widths=0;
          for(const p of items){
            if(p.generalized)vectorCount++;
            else if(p.estimatedCover)satellite++;
            else detailed++;
            if(p.estimatedWidth)widths++;
          }
          diag.push(layer.name+" · "+(items.length?detailed+" detailed, "+vectorCount+" vector backup, "+satellite+" satellite"+(widths?" · "+widths+" estimated widths":""):"no features returned"));
        }
        if(!layers.some(l=>l.primitives.length)){
          setFetchingUI(false);activeFetchCtrl=null;return setOsmStatus("No usable site features from available sources. Existing drawing preserved. "+lastErr,"err",diag);
        }
        if(!detailedHasFeatures&&!vector)note.unshift(osAudit.some(a=>a.accepted||a.Road?.accepted||a.ImportantBuilding?.accepted||a.Glasshouse?.accepted)?"Partial site · OS OpenMap Local fallback. Check coverage.":"Partial site · no building footprints or transport geometry were available.");
        else if(!usedDetailed)note.unshift("Detailed OSM server unavailable.");
        if(counts.retrieved)diag.unshift(counts.retrieved+" OSM elements received, including context outside the boundary. "+(counts.nonSolidEnvelopes||0)+" outlines represented by mapped parts.");
        if(counts.heightDisputes)note.push(counts.heightDisputes+" tower outlines disagree with the mapped part heights. Parts retained.");
        if(counts.shapeFallbacks)note.push(counts.shapeFallbacks+" incomplete curved structures use footprint massing.");
        if(counts.schematicWheels||counts.unresolvedStructures)note.push((counts.schematicWheels||0)+" schematic wheels, "+(counts.unresolvedStructures||0)+" incomplete wheel outlines omitted. No schematic fabrication parts.");
        for(const a of osAudit)if(a.Road)diag.push("OS "+a.area+" · "+a.Road.accepted+" of "+a.Road.candidates+" local road links added. Others too close, obstructed or short.");
        if(counts.rasterFallback)note.push("Complex cover uses the conservative raster mask.");
        if(counts.repairedAreas||counts.rejectedAreas)note.push("Geometry check: "+counts.repairedAreas+" recovered, "+counts.rejectedAreas+" rejected.");
        if(!fresh&&!reduced&&detailedHasFeatures&&usedDetailed&&elements.length<30000){
          if(osmCache.size>=4)osmCache.delete(osmCache.keys().next().value);
          osmCache.set(cacheKey,{time:Date.now(),elements,tiles:tileAudit.failed?.length?null:tileData,tileAudit,raster,source:src,sourceDate});
        }
        const siteLabel=(document.getElementById("osm-search").value||"SITE").trim();
        const sourceIds=getSceneSourceIds(layers);
        setFetchingUI(false);activeFetchCtrl=null;
        replaceSceneLayers(layers,"OSM_"+siteLabel.toUpperCase().slice(0,14)+"_"+reqR+"M",{diagramTitle:siteLabel.toUpperCase(),diagramSub:reqR*2+"m site · "+(detailedHasFeatures?src:vector?"Vector fallback":"Satellite only"),dataSources:sourceIds,siteEvidence:{
            detailed:!!detailedHasFeatures,reducedQuery:reduced,vectorTiles:tileData?.length||0,provider:src,sourceDate,failedProviders,
            detailedCounts,vectorCounts,vectorCoverage:tileAudit,
            hardscape:(filters.parking||filters.plazas)?counts.hardscapeAudit:null,
            receivedElements:elements?.length??null,representedOutlines:counts.nonSolidEnvelopes||0,heightDisputes:counts.heightDisputes||0,shapeFallbacks:counts.shapeFallbacks||0,
            schematicWheels:counts.schematicWheels||0,incompleteStructures:counts.unresolvedStructures||0,
            rasterFallback:!!counts.rasterFallback,
            exclusions:{incompleteRings:counts.incompleteRings||0,invalidWays:counts.invalidWays||0,
              buildingsBelow005m2:counts.subthreshold||0,hiddenRailways:counts.excludedRails||0,hiddenTransport:counts.hiddenTransport||0},
            buildingRecovery:{automatic:true,vector:vectorAudit,osOpenMapLocal:osAudit},
            warnings:note.slice(),
            duplicates:counts.duplicates||0,repaired:counts.repairedAreas||0,partRepairs:counts.partRepairs||0,
            rejected:counts.rejectedAreas||0,geometryConflicts:counts.conflicts||0,
            satellite:raster?{provider:raster.provider,agree:raster.agree,single:raster.single,conflict:raster.conflict,unknown:raster.unknown,ambiguous:raster.ambiguous}:null
          },siteRadiusM:reqR,siteClipShape:shape,geoLat:lat,geoLon:lon,resetTerrain:true,fit:true});
        setOsmStatus("Loaded "+counts.buildings+" buildings, "+counts.roads+" roads, "+(counts.rails||0)+" rail lines, "+counts.footpaths+" paths, "+(counts.parking+counts.plazas)+" hardscape features, "+counts.green+" green areas, "+counts.beaches+" beaches and "+counts.water+" water features. "+coverageNote(layers,reqR,shape)+" "+note.join(" "),"ok",diag);
        showToast("Loaded "+siteLabel+" ("+counts.buildings+" buildings)");
        if(document.getElementById("chk-auto-dem").checked)await fetchRealDEM(lat,lon,reqR);
      }catch(error){
        if(!current())return;
        setFetchingUI(false);activeFetchCtrl=null;setOsmStatus("Site generation failed. Existing scene retained. "+error.message,"err",diag);
      }
    }


    // Counts describe source evidence, not surveyed positional accuracy.
    function geographicalReport(){
      const layers=state.layers,scope=state.siteEvidence,t=state.terrain;
      const categories=layers.map(l=>{
        const r={layer:l.name,visible:l.visible,total:l.primitives.length,mapped:0,estimated:0,conflicting:0,unknown:0,
          supplementary:0,estimatedBridgeLevels:0,estimatedHeights:0,estimatedWidths:0,estimatedRoofs:0,boundaryTrims:0,generalised:0,invalidRings:0,sourceIds:[],references:[]};
        if(l.kind==="hardscape"){
          r.surfaceTypes=Object.create(null);
          r.areasByEvidenceM2={material:0,useOnly:0,estimated:0,conflicting:0,unknown:0};
          r.areasBySourceM2=Object.create(null);
          try{
            const transport=cadTransport(layers,cadSitePlate(),1,true);
            r.surfaceBalance=hardscapeAreas(layers.map(a=>!transport[a.kind]?a:{...a,
              primitives:transport[a.kind].map(([points,...holes])=>({type:"poly",points,holes}))}),getMetersPerSlab());
          }catch{r.areaWarning="Exposed area unavailable. Check transport and surface geometry.";}
          r.areaBasis="Clipped plan areas by evidence before occlusion. Exposed union excludes loaded ground buildings, water and transport. Widths can be estimated.";
          r.surfaceEvidence={material:0,useOnly:0,conflict:0,generalised:0,unspecified:0};
          r.reconciliation=scope?.hardscape||null;
          r.supplement=scope?.buildingRecovery?.vector?.surfaces||null;
        }
        if(l.kind==="rail")Object.assign(r,{referencesOnly:0,bridges:0,statuses:{}});
        const sources=new Set(),refs=new Set(),volumes=new Set();
        if(l.kind==="building")r.structureChecks={parts:0,openings:0,nonPositiveSpans:0,
          duplicateExtrusions:0,profiles:0,heightConflicts:0,
          scope:"Exact matching plan rings and heights before meshing. Intersecting volumes require separate review."};
        for(const p of l.primitives){
          for(const id of p.sourceIds||[])sources.add(id);
          if(p.sourceRef)refs.add(p.sourceRef);
          if(r.structureChecks&&p.type==="poly"){
            const a=r.structureChecks;
            if(p.buildingPart)a.parts++;
            a.openings+=p.holes?.length||0;
            if(p.h!=null&&!(p.h>(p.minH||0)))a.nonPositiveSpans++;
            if(p.buildingShape==="sphere")a.profiles++;
            if(p.heightBasis==="conflict")a.heightConflicts++;
            const key=JSON.stringify([p.points,p.holes||[],p.h,p.minH||0,p.roofShape,p.roofH,p.buildingShape]);
            if(volumes.has(key))a.duplicateExtrusions++;
            volumes.add(key);
          }
          if(l.kind==="rail"){
            if(p.referenceOnly)r.referencesOnly++;
            if(p.bridge)r.bridges++;
            const key=["active","disused","abandoned","construction","proposed"].includes(p.railStatus)?p.railStatus:"unspecified";
            r.statuses[key]=(r.statuses[key]||0)+1;
          }
          if(r.surfaceTypes){
            const basis=p.generalized?"generalised":p.surfaceConflict?"conflict":p.surfaceMaterial?"material":p.surfaceType?"useOnly":"unspecified";
            r.surfaceEvidence[basis]++;
            if(p.type==="poly"){
              const key=p.surfaceConflict?"conflicting":p.estimatedCover||p.estimatedBoundary||p.generalized?"estimated":p.surfaceMaterial?"material":p.surfaceType?"useOnly":"unknown";
              const a=(Math.abs(signedPolyArea(p.points))-(p.holes||[]).reduce((v,h)=>v+Math.abs(signedPolyArea(h)),0))*getMetersPerSlab()**2;
              r.areasByEvidenceM2[key]+=a;
              const source=p.sourceIds?.join("+")||"unspecified";
              r.areasBySourceM2[source]=(r.areasBySourceM2[source]||0)+a;
            }
            const key=p.surfaceType||p.surfaceClass||"unspecified";
            r.surfaceTypes[key]=(r.surfaceTypes[key]||0)+1;
          }
          if(p.generalized||p.estimatedCover||p.regionalSurface)r.supplementary++;
          if(p.boundaryTrimM2||p.tileTrimM2||p.groundTrim)r.boundaryTrims++;
          if(p.bridge)r.estimatedBridgeLevels++;
          if(p.estimatedHeight)r.estimatedHeights++;
          if(p.estimatedWidth)r.estimatedWidths++;
          if(p.schematicWheel)r.schematicWheels=(r.schematicWheels||0)+1;
          if(p.estimatedRoof)r.estimatedRoofs++;
          if(p.generalized)r.generalised++;
          if(p.type==="poly"&&![p.points,...(p.holes||[])].every(isSimpleRing))r.invalidRings++;
          if(p.surfaceConflict||p.widthConflict||p.heightBasis==="conflict")r.conflicting++;
          else if(p.estimatedCover||p.estimatedBoundary||p.estimatedHeight||p.estimatedWidth||p.generalized||p.estimatedRoof||p.schematicWheel)r.estimated++;
          else if(p.regionalSurface||p.sourceIds?.includes("osm"))r.mapped++;
          else r.unknown++;
        }
        r.sourceIds=[...sources];r.references=[...refs];return r;
      });
      const total=k=>categories.reduce((n,r)=>n+r[k],0);
      const osRows=scope?.buildingRecovery?.osOpenMapLocal;
      const osAdded=Array.isArray(osRows)?osRows.reduce((n,o)=>n+(Number(o?.accepted)||0)+(Number(o?.ImportantBuilding?.accepted)||0)+(Number(o?.Glasshouse?.accepted)||0),0):0;
      const partial=scope?.vectorCoverage?.failed?.length||0;
      const hard=scope?.hardscape;
      const added=hard?.regional?.reduce((v,r)=>v+(r.addedM2||0),0);
      const summary=(added?Math.round(added)+" m² of regional Hardscape added. ":"")+
        (hard?.unmatchedPoints?hard.unmatchedPoints+" OSM parking points without a matched OSM boundary. ":"")+
        (hard?.unverifiedParcels?hard.unverifiedParcels+" parcels with no mapped surface material. ":"")+
        (hard?.unresolved?hard.unresolved+" surface conflicts retained for review. ":"")+
        (osAdded?osAdded+" supplementary OS outlines. ":"")+
        (partial?partial+" missing vector tiles. ":"")+total("mapped")+" mapped · "+total("estimated")+" estimated · "+total("conflicting")+" conflicting · "+total("unknown")+" unknown features. "+
        (scope?.satellite?scope.satellite.conflict+" conflicting satellite cells. ":"")+
        coverageNote(layers,state.siteRadiusM,state.siteClipShape);
      return {version:"__AXO_VERSION__",site:state.docName,summary,scope:"All loaded layers. A mapped feature with an inferred dimension counts as estimated. Raster cells are separate from feature counts. No independent survey.",accuracyM:null,
        categories,emptyOrFiltered:categories.filter(r=>!r.total).map(r=>r.layer),
        completeness:"Unknown. Counts refer to clipped pieces, including parts. Sources can share the same original mapping.",
        bridgeElevation:"Terrain envelopes and relative grade separation are estimates. Elevation tags require a compatible vertical datum.",
        recoveredByLayer:categories.map(r=>[r.layer,r.supplementary]),acquisition:scope,credits:sourceCredits(state.dataSources),terrain:t.heightsM?{source:t.sourceLabel,mode:t.mode,
          gridSize:t.gridSize,nodeSpacingM:getMetersPerSlab()*100/(t.gridSize-1),interpolatedNodes:t.interpolatedNodes||0,accuracyM:null,
          stillWaterEstimates:t.stillWater?.estimates||[],adjustedInteriorNodes:t.stillWater?.original?.length||0}:null};
    }
