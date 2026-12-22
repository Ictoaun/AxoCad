import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
export async function loadNairn(p){
 const f=JSON.parse(gunzipSync(readFileSync('tests/fixtures/nairn.json.gz')));
 const terrain=JSON.parse(readFileSync('tests/fixtures/nairn-dem.json'));
 await p.evaluate(async({f,terrain})=>{
   const {elements,lat,lon,radius}=f;
   const parsed=parseOSMElements(elements,lat,lon,radius,'square');
    const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
    const tiles=f.vector.tiles.map(({z,x,y,base64})=>({z,x,y,layers:readMVT(bytes(base64))}));
    const raster=async source=>{
      const bmp=await createImageBitmap(new Blob([bytes(f.raster[source].base64)],{type:'image/png'}));
      const canvas=document.createElement('canvas');canvas.width=bmp.width;canvas.height=bmp.height;
      const pen=canvas.getContext('2d');pen.drawImage(bmp,0,0);bmp.close();
      return {size:canvas.width,source,classes:classifyRaster({size:canvas.width,pixels:pen.getImageData(0,0,canvas.width,canvas.height).data},source==='io'?IO_PALETTE:ESA_PALETTE)};
    };
    const fused=fuseClassifications(await raster('io'),await raster('esa'));
    fuseVectorSurfaces(parsed,makeVectorResult(tiles,lat,lon,radius,'square'),radius,'square',ALL_SITE_FILTERS);
    addEstimatedCover(parsed,fused,radius,'square',ALL_SITE_FILTERS);
   replaceSceneLayers(parsed.layers,'Nairn',{siteRadiusM:radius,resetTerrain:true});
   Object.assign(state,{geoLat:lat,geoLon:lon,dataSources:['osm','tiles','io','esa'],siteClipShape:'square'});
   finalizeTerrainGrid(terrain.heights,terrain.n,terrain.source,'real');
   Object.assign(state.terrain,{enabled:true,drape:true});
 },{f,terrain});
}
