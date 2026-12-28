    function makeComponents(ctx){
      const {o,plate,buildings,deckShape,terrain,parts,bridges,schedule,sheet,warnings,mm,point,progress}=ctx;
      function seat(poly){
        const h=poly[0].map(q=>terrain.findLast(s=>fabInside(s.shape,...q))).map(s=>s?s.bottom+s.thickness:ctx.foundation);
        return [Math.min(...h),Math.max(...h)];
      }
      if(["parts","blocks","stacked"].includes(o.buildings)){
        progress("Scheduling building components");
        let uneven=0;
        buildings.forEach((p,i)=>{
          const id="B"+String(i+1).padStart(4,"0");
          const h=cadRound((p.h||0)*getMetersPerSlab());
          const poly=cadFace(p),[min,max]=seat(poly);
          const t=plateSpec(o,id,"Building",o.buildingStock).thickness;
          const target=h*1000/o.scale,n=Math.max(1,Math.round(target/t));
          if(max-min>.001)uneven++;
          const copies=o.buildings==="stacked"?n:1;
          if(copies*poly.flat().length>2e6)throw Error(id+" needs excessive stock. Increase building ply thickness.");
          let z=max;
          for(let k=0;k<copies;k++){
            const part=sheet(id+(copies>1?"_"+fabNumber(k):""),[poly],o.buildings==="blocks"?Math.max(target,.01):t,null,"Building",z);
            part.building=id;z+=part.thickness;parts.push(part);
          }
          if(Math.abs((z-max)-target)>o.tolerance&&o.buildings==="blocks")warnings.push("Check component overrides against the building height schedule.");
          schedule.push([id,...point(p.points[0]),h,p.estimatedHeight?"estimated":"source or unspecified",copies,cadRound(max-min),max,cadRound(z-max)]);
        });
        if(uneven)warnings.push(uneven+" building footprints cross levels. Check seats and add shims before assembly.");
        if(o.buildings==="blocks")warnings.push("Block outlines specify blank heights. Verify stock availability and machine limits.");
      }
      if(!o.bridges)return;
      if(!deckShape.length){warnings.push("No tagged bridge spans in the visible layers.");return;}
      warnings.push("Bridge details are representative. Check measured bearings, span, assembly clearance and strength.");
      for(const [i,poly] of deckShape.entries()){
        const id="Bridge_"+fabNumber(i),ring=poly[0];
        // Project the actual tagged deck onto its principal direction.
        // A bounding diagonal would systematically overstate short spans.
        const cx=ring.reduce((s,p)=>s+p[0],0)/ring.length,cy=ring.reduce((s,p)=>s+p[1],0)/ring.length;
        let xx=0,xy=0,yy=0;
        for(const [x,y] of ring){xx+=(x-cx)**2;xy+=(x-cx)*(y-cy);yy+=(y-cy)**2;}
        const angle=Math.atan2(2*xy,xx-yy)/2,dx=Math.cos(angle),dy=Math.sin(angle);
        const along=ring.map(([x,y])=>(x-cx)*dx+(y-cy)*dy);
        const end=t=>[cx+t*dx,cy+t*dy];
        const a=end(Math.min(...along)),b=end(Math.max(...along));
        const len=Math.max(...along)-Math.min(...along);
        const L=len*mm,H=o.rail,[min,bearing]=seat(poly);
        let max=bearing;
        for(const old of parts)if(old.grade!=null&&old.grade<ctx.spans[i].grade&&fabMeet(old.shape,[poly]).length)max=Math.max(max,old.bottom+old.thickness);
        const deck=sheet(id+"_Deck",[poly],o.deck,null,"Bridge",max);
        const width=fabArea([poly])*mm/len;
        deck.grade=ctx.spans[i].grade;deck.transport=ctx.spans[i].layer.kind;
        deck.axis=[point(a),point(b)];parts.push(deck);bridges.push([id,...point(a),...point(b),cadRound(L),cadRound(width),min,max,o.bridgeStyle]);
        if(max<=ctx.foundation||max-min>.01)warnings.push(id+" has uneven or missing bearings. Check abutments.");
        if(o.bridgeStyle==="deck")continue;
        if(width<2*o.tolerance||H<o.tolerance||L<4*o.tolerance){
          warnings.push(id+" too narrow for safe detailing. Deck only.");continue;
        }
        function detail(label,shape,t,z){
          const s=sheet(id+"_"+label,mapProfile(shape,([x,y])=>[(x-L/2)/mm,-y/mm]),t,null,"Bridge",z);
          s.local=true;s.parent=deck.id;s.axis=deck.axis;parts.push(s);
        }
        const rib=Math.max(o.tolerance,H*.22),style=o.bridgeStyle;
        if(style==="piers"){
          const h=Math.max(max-ctx.foundation,o.tolerance);
          for(const [k,x] of [.05,.5,.95].entries())detail(k===1?"Pier":"Abutment_"+k,rectProfile(L*x-width/2,0,L*x+width/2,h),o.pier,ctx.foundation);
          warnings.push(id+" pier blanks are trim-to-fit. Check each local bearing.");
        }else{
          let profile=rectProfile(0,0,L,H);
          if(style==="arch"&&H>rib*1.5&&L>4*rib){
            const arch=Array.from({length:33},(_,k)=>[rib+(L-2*rib)*k/32,(H-rib)*Math.sin(Math.PI*k/32)]);
            profile=fabMinus(profile,[[[...arch,[L-rib,-rib],[rib,-rib]]]]);
          }
          if(style==="truss"&&H>3*rib){
            const count=Math.max(1,Math.floor(L/(H*1.4))),pitch=L/count,holes=[];
            for(let j=0;j<count;j++){
              const x=j*pitch+rib,u=x+pitch-2*rib;
              if(u-x>rib)holes.push([[[x,rib],[u,rib],[(u+x)/2,H-rib]]]);
            }
            profile=fabMinus(profile,holes);
          }
          for(const side of ["L","R"])detail(style+"_"+side,profile,o.deck,style==="beam"||style==="arch"?max-H:max+deck.thickness);
          if(["beam","arch"].includes(style)&&max-H<ctx.foundation)warnings.push(id+" side profiles extend below the deck seat. Trim before fitting.");
        }
      }
    }
