// Analytic geometry in metres, translated to WGS84 (not real surveyed features).
export function synthetic(lat=52.63,lon=-1.14) {
 const wrap=x=>((x+180)%360+360)%360-180;
 const ll=([x,y])=>({lat:lat+y/111320,lon:wrap(lon+x/(111320*Math.cos(lat*Math.PI/180)))});
 const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
 let id=1000;
 const way=(tags,pts)=>({type:'way',id:++id,tags,geometry:pts.map(ll)});
 const elements=[
  way({building:'yes',height:'12'},rect(-85,45,20,20)),
  way({highway:'residential',width:'8'},[[-150,0],[150,0]]),
  way({highway:'residential',width:'8'},[[0,-150],[0,150]]),
  way({highway:'path',width:'2'},[[-110,-35],[-30,-35],[30,-35],[110,-35]]),
  way({amenity:'parking',surface:'asphalt'},rect(35,40,25,20)),
  way({place:'square',surface:'paving_stones'},rect(68,45,25,20)),
  {type:'relation',id:++id,tags:{type:'multipolygon',landuse:'meadow'},members:[
   {type:'way',ref:201,role:'outer',geometry:rect(-105,-105,40,40).map(ll)},
   {type:'way',ref:202,role:'inner',geometry:rect(-90,-90,10,10).map(ll)}
  ]},
  way({natural:'beach'},rect(50,-105,25,10)),
  way({natural:'water',water:'pond'},rect(80,-105,25,20)),
  way({waterway:'river',width:'12'},[[-150,-55],[150,-55]])
 ];
 return {name:'analytic-eight-layers',lat,lon,radius:120,elements};
}
