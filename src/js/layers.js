    const fabDefaults={scale:500,stock:3,width:1000,length:700,sheetStock:{},base:3,baseCount:1,vertical:1,datum:null,
      mode:"auto",count:8,interval:2,levels:"",plies:"",reserve:0,contours:false,
      treatment:"engrave",depth:3,bed:0,bank:"none",upper:2,lower:2,upperWidth:1,lowerWidth:1,
      bankLines:false,insertStock:0,transparent:true,cutBase:false,waterLine:true,
      buildings:"engrave",buildingStock:1,buildingGuide:true,engrave:true,relief:{},marks:{},actions:{},floors:{},inlayGap:0,
      tolerance:.3,pin:0,pinGap:0,bridges:false,bridgeStyle:"deck",deck:1,rail:2,pier:2,
      registration:false,annotations:false,colours:[1,5,3,6,4],weight:5,weights:[],
      overrides:{},materials:{},library:{},tile:"off",tileWidth:200,tileLength:200,cols:2,rows:2,
      seamX:0,seamY:0,stagger:false,joint:"straight",tab:4,jointGap:0,avoidSeams:false,frame:"off",border:8,frameStock:3,frameCount:1,
      gap:.2,margin:3,spacing:2,kerf:0,rotation:90,nest:"waste",reuse:false,toleranceStock:0,includeDWG:false,adjust:{}};
    const fabOps=["Cut","Engrave","Score","Registration","Assembly"];
    const fabMaterials={Foundation:["MDF","#b5a38a"],Terrain:["Mountboard","#e4dfce"],Insert:["Acrylic","#79bed6"],
      Building:["Balsa","#f6edda"],Bridge:["Plywood","#b58960"],Frame:["MDF","#b5a38a"]};
    const fabNumber=i=>String(i+1).padStart(2,"0");
    function plateSpec(o,id,role,t){
      const override=o.overrides[id]||{},family=o.materials[role]||{};
      const material=override.material||family.material||fabMaterials[role][0];
      const library=o.library[material]||{};
      const get=(k,v)=>override[k]??family[k]??library[k]??v;
      const data={id,role,name:override.name||id.replaceAll("_"," "),material,
        colour:get("colour",fabMaterials[role][1]),thickness:override.thickness??family.thickness??t,
        width:get("width",o.width),length:get("length",o.length),kerf:get("kerf",o.kerf),rotation:get("rotation",o.rotation),
        engrave:override.engrave!==false,register:override.register!==false,tiled:override.tiled!==false};
      if(![data.thickness,data.width,data.length].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(data.kerf)||data.kerf<0||
          ![0,90,180].includes(data.rotation)||!/^#[0-9a-f]{6}$/i.test(data.colour)||typeof material!=="string"||!material.trim())
        throw Error("Check material, colour, rotation, thickness and sheet dimensions for "+id);
      return data;
    }

    // Migrate a treatment as a unit. Never pair one operation with a different depth.
    function hardscapeSettings(settings){
      const keys=["actions","relief","marks","partStock","floors"];
      const source=["hardscape","parking","plaza"].find(k=>keys.some(name=>settings[name]?.[k]!==undefined));
      if(!source||source==="hardscape")return settings;
      const next={...settings};
      for(const name of keys)if(settings[name]){
        const {parking,plaza,...rest}=settings[name];
        if(settings[name][source]!==undefined)rest.hardscape=settings[name][source];
        next[name]=rest;
      }
      return next;
    }
    function activeFabricationOptions(settings){
      settings=hardscapeSettings(settings);
      const o={...fabDefaults,...settings,relief:{...settings.relief},partStock:{...settings.partStock},actions:{...settings.actions}};
      for(const k of ["rail","road","footpath","hardscape","beach","green"]){
        const v=o.relief[k]||(o.actions[k]==="part"?o.partStock[k]:0)||0;
        const op=o.actions[k]??(v>0?"raise":v<0?"recess":o.marks[k]===false?"ignore":"engrave");
        if(!["raise","recess","cut","engrave","score","ignore","insert","part"].includes(op))throw Error("Unknown treatment for "+k);
        o.actions[k]=op;
        if(["raise","recess","insert","part"].includes(op)){
          if(!Number.isFinite(v)||!v)throw Error("Enter a positive depth or thickness for "+k+".");
          if(op==="part"){o.partStock[k]=Math.abs(v);delete o.relief[k];}
          else o.relief[k]=(op==="raise"?1:-1)*Math.abs(v);
        }else delete o.relief[k];
      }
      const reset=(inactive,...keys)=>{if(inactive)for(const key of keys)o[key]=fabDefaults[key];};
      reset(!o.base,"baseCount","cutBase");
      reset(!["recess","open","cut"].includes(o.treatment),"cutBase");
      if(!["engrave","score","cut","parts","blocks","stacked","omit"].includes(o.buildings))throw Error("Choose a building treatment.");
      reset(!o.pin,"pinGap");
      reset(o.mode!=="flat","reserve");
      reset(o.mode!=="count","count");
      reset(o.mode!=="interval","interval");
      reset(!["auto","custom"].includes(o.mode),"vertical");
      reset(o.frame==="off","frameStock","frameCount","border","gap");
      reset(o.tile!=="grid","rows","cols","avoidSeams");
      reset(o.tile!=="size","tileWidth","tileLength");
      reset(o.tile==="off","seamX","seamY","joint","jointGap");
      reset(o.frame==="tiles"||o.tile==="off","stagger");
      reset(o.joint==="straight","tab");
      reset(!o.bridges,"deck","bridgeStyle");
      reset(o.bridgeStyle!=="piers","pier");
      reset(["piers","deck"].includes(o.bridgeStyle),"rail");
      reset(!["parts","stacked"].includes(o.buildings),"buildingStock");
      reset(!["insert","recess"].includes(o.treatment),"bank","bed","depth","bankLines");
      reset(o.treatment!=="insert","insertStock");
      reset(!["above","both"].includes(o.bank),"upper","upperWidth");
      reset(!["below","both"].includes(o.bank),"lower","lowerWidth");
      return o;
    }
    function checkFabricationInput(o){
      for(const k of ["scale","stock","width","length","vertical","tolerance","interval","depth","frameStock","buildingStock","deck","rail","pier","border","tab","tileWidth","tileLength"])
        if(!Number.isFinite(o[k])||o[k]<=0)throw Error("Enter a positive value for "+k);
      for(const k of ["count","upper","lower","rows","cols","baseCount","frameCount"])
        if(!Number.isSafeInteger(o[k])||o[k]<1)throw Error("Enter a positive whole number for "+k);
      for(const k of ["inlayGap","base","pin","pinGap","insertStock","reserve","bed","upperWidth","lowerWidth","margin","spacing","kerf","gap","jointGap","toleranceStock"])
        if(!(Number.isFinite(o[k])&&o[k]>=0))throw Error("Check "+k);
      if(!["straight","tabs","lock"].includes(o.joint)||!["off","auto","grid","size"].includes(o.tile)||!["off","site","tiles"].includes(o.frame)||
        !["insert","open","cut","engrave","score","recess","flush"].includes(o.treatment)||!["none","above","below","both"].includes(o.bank)||
        !["beam","arch","piers","parapet","truss","deck"].includes(o.bridgeStyle))throw Error("Unsupported fabrication option.");
      if(o.colours.length!==5||o.colours.some(k=>!Number.isInteger(k)||k<1||k>7)||o.weights.some(v=>![5,9,13,18,25].includes(v))||![5,9,13,18,25].includes(o.weight))
        throw Error("Check operation colours and line weights");
      if(o.datum!==null&&!Number.isFinite(o.datum))throw Error("Check elevation datum");
      if(!["flat","auto","count","interval","levels","custom"].includes(o.mode))throw Error("Choose a slicing method");
      if(!Object.values(o.relief).every(Number.isFinite))throw Error("Invalid relief");
    }

    // Cache a bounded set of real elevation sections across recalculations.
    // Material styling and sheet changes cannot affect these polygons.
    let sectionCache={};
    function stackPlan(o,master,warnings,progress){
      const flat=o.mode==="flat",t=state.terrain;
      const cache=sectionCache;
      const key=JSON.stringify(master.plate);
      if(cache.grid!==t.heightsM||key!==cache.key){
        Object.assign(cache,{grid:t.heightsM,key,mesh:null,levels:new Map(),points:0});
      }
      const mesh=flat?{min:0,max:0}:(cache.mesh??=siteTerrainMesh(master.plate));
      const datum=flat?0:o.datum??mesh.min,range=mesh.max-datum;
      if(range<0)throw Error("The datum is above the site.");
      const series=s=>s.trim().split(/[,;\s]+/).map(Number);
      const levels=o.mode==="levels"?series(o.levels):[];
      const plies=o.mode==="custom"?series(o.plies):[];
      if(o.mode==="levels"&&(!o.levels.trim()||levels.some((v,i)=>!Number.isFinite(v)||v<datum||v>=mesh.max||(i&&v<=levels[i-1]))))
        throw Error("Use increasing contour elevations from the datum to below "+mesh.max.toFixed(3)+" m.");
      if(plies.some(v=>!Number.isFinite(v)||v<=0))throw Error("Enter stock thicknesses from bottom to top in mm.");
      const step=o.mode==="count"?range/o.count:o.mode==="interval"?o.interval:o.stock*o.scale/1000/o.vertical;
      if(o.mode==="count"&&!range&&o.count>1)throw Error("A level site has one geographical level. Use flat plies for more depth.");
      const limit=flat?1:o.mode==="count"?o.count:levels.length||plies.length||Infinity;
      const prediction=Number.isFinite(limit)?limit:Math.ceil(range/step)+1;
      const estimate=prediction*(2048+64*(t.gridSize||1))+2048*(o.baseCount+o.frameCount+o.upper+o.lower);
      const budget=Math.max(128,Math.min(768,(globalThis.navigator?.deviceMemory||4)*64))*1048576;
      const guard=n=>{if(!Number.isFinite(n)||n>budget)throw Error("Estimated working data exceed "+Math.round(budget/1048576)+" MB. Use fewer levels, a higher datum or thicker stock.");};
      guard(estimate);
      if(estimate>budget/4||prediction*(t.gridSize||1)**2>5500000)warnings.push("Large contour workload. Save your project before packing.");
      const plate=[[master.plate]],rows=[],raw=[],heights=[],depths=[];
      let height=0,hits=0,points=0;
      const pocket=!["engrave","score","flush","open","cut"].includes(o.treatment);
      const bed=Math.max(o.bed,o.treatment==="insert"?plateSpec(o,"Water_Insert","Insert",o.insertStock||o.stock).thickness:0);
      const reserve=Math.max(o.reserve,...Object.values(o.relief).map(v=>-v),flat&&pocket?o.depth+bed:0);
      const spec=()=>plateSpec(o,"Terrain_"+fabNumber(rows.length),"Terrain",o.stock);
      function add(row,shape,z){
        row.z=z;row.bottom=height;height=cadRound(height+row.thickness);
        if(height<=row.bottom)throw Error("Stock thickness is below drawing precision.");
        heights.push(height);rows.push(row);raw.push(shape);
        if(shape!==plate)for(const poly of shape)for(const r of poly)points+=r.length;
        guard(rows.length*2304+points*160);
      }
      guard(reserve/o.stock*2304);
      while(height<reserve-1e-7)add(spec(),plate,null);
      if(!rows.length&&!o.base&&Object.values(o.actions).includes("cut"))
        warnings.push("A through-cut without a foundation leaves an open hole.");
      const padding=rows.length;
      let z=levels[0]??datum;
      for(let i=0;i<limit;i++){
        if(z>mesh.max+1e-8)break;
        if(!(i%4))progress("Slicing "+(i+1)+" / ~"+prediction);
        const row=spec();
        if(plies.length)row.thickness=plies[i];
        let shape=plate;
        if(z>mesh.min){
          if(cache.levels.has(z.toFixed(10))){shape=cache.levels.get(z.toFixed(10));hits++;}
          else{
            shape=sliceDEM(z,master.plate);
            const size=shape.reduce((a,p)=>a+p.reduce((a,r)=>a+r.length,0),0);
            if(cache.points+size>250000){cache.levels.clear();cache.points=0;}
            if(size<250000){cache.levels.set(z.toFixed(10),shape);cache.points+=size;}
          }
        }
        if(!shape.length)break;
        add(row,shape,flat?null:z);
        const next=levels[i+1]??(z+(["custom","auto"].includes(o.mode)?row.thickness*o.scale/1000/o.vertical:step));
        if(next<=z&&i+1<limit)throw Error("Contour interval is below numeric resolution.");
        z=next;
      }
      if(rows.length===padding)throw Error("No terrain at this datum. Lower the first elevation.");
      if(plies.length&&rows.length-padding!==plies.length)throw Error("Some custom plies start above the site. Use fewer plies or a lower datum.");
      const grade=height,gradeCount=rows.length;
      const raise=Math.max(0,...Object.values(o.relief));
      while(height<grade+raise-1e-7)add(spec(),[],null);
      const factors=[];
      for(let i=padding+1;i<gradeCount;i++)factors.push(cadRound(rows[i-1].thickness*o.scale/1000/(rows[i].z-rows[i-1].z)));
      const factorsOut=[...new Set(factors)];
      if(factorsOut.some(x=>Math.abs(x-1)>.0001))warnings.push("Contour spacing changes the physical vertical scale. Check the achieved factors.");
      if(o.mode==="custom"&&z<mesh.max)warnings.push("Custom stack stops below the highest terrain. Additional heights share the final step.");
      if(!flat&&t.mode!=="real")warnings.push("Custom or demonstration elevations. Confirm source and datum.");
      if(!flat&&datum>mesh.min)warnings.push("The datum excludes lower terrain. A complete base may be exposed.");
      if(!flat&&levels[0]>mesh.min)warnings.push("Selected contours omit lower terrain.");
      // Least layer whose top reaches a specified elevation. All masks use
      // this same quantisation, including shelves across a stepped hillside.
      function at(z){
        let l=0,h=heights.length;
        while(l<h){const k=(l+h)>>1;if(heights[k]<z-1e-7)l=k+1;else h=k;}
        return raw[l]||[];
      }
      for(const [key,v] of Object.entries({...o.relief,...(pocket?{water:-o.depth}:{})})){
        if(!v)continue;
        let lo=Infinity,hi=-Infinity,minPlies=Infinity,maxPlies=0;
        for(let i=padding;i<gradeCount;i++){
          const z=heights[i],target=z+v;
          let j=i;
          while(j>=0&&heights[j]>target+1e-7)j--;
          while(j+1<heights.length&&heights[j+1]<=target+1e-7)j++;
          const actual=cadRound((heights[j]||0)-z);
          minPlies=Math.min(minPlies,Math.abs(i-j));maxPlies=Math.max(maxPlies,Math.abs(i-j));
          lo=Math.min(lo,actual);hi=Math.max(hi,actual);
        }
        depths.push({key,requested:v,min:lo,max:hi,minPlies,maxPlies});
        if(Math.abs(lo-v)>.00001||Math.abs(hi-v)>.00001)warnings.push(key+" requested "+v+" mm, achieved "+lo+" to "+hi+" mm where material exists.");
      }
      return {rows,raw,at,heights,mesh,datum,padding,gradeCount,depths,factors:factorsOut,hits,interval:flat?0:levels.length?null:step};
    }
