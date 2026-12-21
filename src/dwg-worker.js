// Bundled only at build time. Run on demand in an isolated, offline worker.
import {CadDocument, DwgWriter, ACadVersion, LwPolyline, LwPolylineVertex, XY, XYZ, Layer, Color, Face3D, Line} from '@node-projects/acad-ts';

self.onmessage=({data:{paths,faces,lines,layers,credits,units,bounds}})=>{
  try{
    const doc=new CadDocument(),table=new Map();
    doc.header.version=ACadVersion.AC1015;
    doc.header.insUnits=units;
    doc.header.modelSpaceExtMin=new XYZ(...bounds[0]);
    doc.header.modelSpaceExtMax=new XYZ(...bounds[1]);
    doc.summaryInfo.comments=credits.join(' | ');
    doc.summaryInfo.author='AxoCad v'+AXO_VERSION;
    for(const [name,colour,weight] of layers){
      const layer=new Layer(name);
      layer.color=new Color(colour);
      if(weight!=null)layer.lineWeight=weight;
      doc.layers.add(layer);
      table.set(name,layer);
    }
    const add=(entity,name)=>{
      entity.layer=table.get(name);
      doc.modelSpace.entities.add(entity);
    };
    for(const path of paths){
      const curve=new LwPolyline(path.points.map(([x,y])=>new LwPolylineVertex(new XY(x,y))));
      curve.isClosed=path.closed;
      add(curve,path.layer);
    }
    for(const {points,layer} of faces){
      const face=new Face3D();
      [face.firstCorner,face.secondCorner,face.thirdCorner]=points.map(p=>new XYZ(...p));
      face.fourthCorner=face.thirdCorner;
      add(face,layer);
    }
    for(const {a,b,layer} of lines){
      const line=new Line();line.startPoint=new XYZ(...a);line.endPoint=new XYZ(...b);
      add(line,layer);
    }
    const bytes=DwgWriter.writeToBuffer(doc);
    self.postMessage({bytes},[bytes.buffer]);
  }catch(error){self.postMessage({error:error.message});}
};
