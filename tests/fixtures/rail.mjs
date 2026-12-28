import {synthetic} from './synthetic.mjs';
// Deliberately synthetic. Coordinates describe metres relative to a local centre.
export function railway(){
  const site=synthetic(0,0);
  site.name="Rail junction · synthetic";
  let i=2000;
  function add(tags,xy){
    site.elements.push({type:"way",id:++i,tags,geometry:xy.map(([x,y])=>({lon:x/111320,lat:y/111320}))});
  }
  const rail={railway:"rail",gauge:"1435"};
  add({...rail,usage:"main",width:"3.5"},[[-130,25],[130,25]]);
  add(rail,[[130,25],[-130,25]]);
  add(rail,[[-140,31],[130,31]]);
  add({...rail,service:"siding"},[[-80,31],[-50,31],[-24,44],[17,44]]);
  add({...rail,service:"yard"},[[-54,31],[-24,50],[17,50]]);
  add({...rail,service:"crossover"},[[-105,25],[-85,31]]);
  add({railway:"light_rail"},[[-31,-24],[30,-24]]);
  add({railway:"tram",highway:"residential"},[[-41,-16],[46,-16]]);
  add({railway:"narrow_gauge",gauge:"760"},[[-110,-114],[12,-112]]);
  add({...rail,bridge:"yes",layer:"2"},[[20,-72],[20,-38]]);
  add({...rail,tunnel:"yes",layer:"-1"},[[-60,3],[90,3]]);
  add({railway:"subway"},[[-60,4],[90,4]]);
  add({railway:"disused"},[[-60,10],[90,10]]);
  add({railway:"proposed"},[[-60,14],[90,14]]);
  add({railway:"construction"},[[-60,16],[90,16]]);
  add({railway:"abandoned",highway:"path"},[[-60,19],[90,19]]);
  add({railway:"station",building:"train_station",height:"9"},[[-52,60],[-22,60],[-22,80],[-52,80],[-52,60]]);
  add({railway:"platform",surface:"concrete"},[[-37,34],[40,34],[40,37],[-37,37],[-37,34]]);
  return site;
}
