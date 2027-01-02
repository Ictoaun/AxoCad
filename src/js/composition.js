    // View, sheet and SVG all use the same logical pixels. Only the final
    // drawing transform uses DPI. Never take an SVG measurement by character count.
    let labelPen,measuredLabels;
    function labelWidth(width){
      const scale=clamp(state.calloutScale||100,75,130)/100;
      const layers=state.layers.filter(l=>l.visible);
      const key=JSON.stringify([state.fontFamily,scale,state.showCalloutSub,layers.map(l=>[l.name,l.desc])]);
      if(key!==measuredLabels?.key){
        const pen=labelPen??=document.createElement("canvas").getContext("2d");
        let w=0;
        for(const l of layers){
          pen.font="700 "+10.5*scale+"px "+state.fontFamily;
          w=Math.max(w,pen.measureText(String(l.name).replace(/^\d+\s+/,"")).width);
          if(state.showCalloutSub){
            pen.font=9.5*scale+"px "+state.fontFamily;
            w=Math.max(w,pen.measureText((l.desc||"").trim()).width);
          }
        }
        measuredLabels={key,w:Math.max(122*scale,Math.ceil(w)+28*scale)};
      }
      return Math.min(measuredLabels.w,Math.max(88,Math.min(252,width*.31)));
    }
    function calloutGutter(w){
      if(!["left","right"].includes(state.calloutSide))return 0;
      return Math.min(.5*w,labelWidth(w)+clamp(state.calloutInset??36,6,120));
    }

    // Least-squares displacement under a minimum separation. Pool only the
    // rows in conflict. Isolated anchors keep horizontal leaders.
    function labelCenters(anchors,low,high,gap,focus,assembled){
      const n=anchors.length;
      const step=Math.min((high-low)/Math.max(n-1,1),gap);
      if(assembled){
        const start=clamp(focus-step*(n-1)/2,low,high-step*(n-1));
        return anchors.map((_,i)=>start+i*step);
      }
      const blocks=[];
      anchors.forEach((value,i)=>{
        let sum=value-i*step,count=1;
        while(blocks.length&&blocks.at(-1).mean>sum/count){
          const prev=blocks.pop();sum+=prev.sum;count+=prev.count;
        }
        blocks.push({sum,count,mean:sum/count});
      });
      const result=[];
      for(const {mean,count} of blocks){
        const start=clamp(mean,low,high-step*(n-1));
        for(let j=0;j<count;j++)result.push(start+result.length*step);
      }
      return result;
    }

    // Bounds use the projected plate and actual roof extents. A tall spire
    // or an oblique camera can put the visual centre far from a plate corner.
    function drawingEnvelope(layers,project){
      const base=explodedTerrainBase(),drape=isTerrainDraped(),t=state.terrain;
      const top=drape?0:base+Math.max(0,layers.length-1)*state.explosion*.8;
      let left=Infinity,topY=Infinity,right=-Infinity,bottom=-Infinity;
      const add=(x,y,z)=>{
        const p=project(x,y,z);
        left=Math.min(left,p.x);right=Math.max(right,p.x);
        topY=Math.min(topY,p.y);bottom=Math.max(bottom,p.y);
      };
      const raised=t.enabled&&t.heightsM&&t.showMesh;
      for(const [x,y] of cadSitePlate()){
        add(x,y,raised||(!state.explosion&&state.showPlates&&state.solidRim&&state.plateOpacity)?-2.4:0);
        add(x,y,drape?sampleTerrainSlabZ(x,y):top);
      }
      if(raised){
        for(const edge of terrainRim(true))for(const q of edge)add(...q);
        if(drape)for(const [x,y] of terrainLayout(t.gridSize).xy)add(x,y,sampleTerrainSlabZ(x,y));
      }
      if(state.extrude)layers.forEach((l,i)=>{
        if(!l.extrude)return;
        for(const p of l.primitives)if(p.h&&p.points){
          const z=(drape?terrainBuildingDatum(p).max:base+i*state.explosion*.8)+p.h*state.heightScale;
          for(const [x,y] of p.points)add(x,y,z);
        }
      });
      return {left,right,top:topY,bottom,mid:project(0,0,top/2+(drape?(t.maxM-t.minM)*.35*t.reliefScale/getMetersPerSlab():0)).y};
    }
