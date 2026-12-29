import { island } from "./heightmap.ts";
import { defaultPhysics, writePhysics } from "./physics.ts";
import { bag, bridge, buildings, inn, mill, SHIRE_X, SHIRE_Z, shireTemplates, sceneryTemplates, scenerySites, shireArrival, shireView } from "./shire.ts";
import { chunkKey, sampleHeight } from "./terrain.ts";
import type { WorldObject, WorldState } from "./schema.ts";

// Independent markers prevent upgrades from resurrecting deleted Pass 1 objects.
export function seedShire(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire ||
    state.landmarks.some(m=>m.id==="shire-gardens"))return false;
  const installed=state.landmarks.some(m=>m.id==="shire-field");
  const templates=[...shireTemplates,...sceneryTemplates].filter(t=>!state.templates.some(old=>old.id===t.id));
  const sites=installed?scenerySites.slice(2):[...buildings,...scenerySites];
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const missing=sites.filter(b=>!existing.has(b.id));
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  function ground(x:number,z:number){
    x+=SHIRE_X;z+=SHIRE_Z;
    return {x,y:sampleHeight(x,z,state.biomeRules,edits),z};
  }
  const {x,z}=shireArrival;
  const position=ground(x-SHIRE_X,z-SHIRE_Z);
  const spawn=state.landmarks.find(m=>m.id==="spawn");
  const changed=!spawn || spawn.position.x!==x || spawn.position.z!==z;
  if(spawn)Object.assign(spawn,{name:"Shire Lane",position});
  else state.landmarks.unshift({id:"spawn",name:"Shire Lane",position});
  const mark=state.landmarks.find(m=>m.name==="The Shire");
  if(mark)Object.assign(mark,shireView(position.y));
  if(state.templates.length+templates.length>128 || state.objects.length+missing.length>4000)return changed;
  state.templates.push(...structuredClone(templates));
  for(const b of scenerySites.slice(0,2)){
    const tree=state.objects.find(o=>o.id===b.id && o.templateId==="oak-tree");
    if(tree)tree.templateId="shire-"+b.kind;
  }
  const now=new Date().toISOString();
  for(const b of missing){
    const {id,name,scale:s,yaw}=b;
    const position=ground(b.x,b.z);
    if(b===bridge)position.y=b.y;
    const templateId="kind" in b?"shire-"+b.kind:id;
    const o:WorldObject={id,templateId,name,position,rotation:{x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},
      scale:{x:s,y:s,z:s},props:{starter:true},createdAt:now,updatedAt:now};
    const body=defaultPhysics(templateId,name);
    body.mass*=s**3;
    writePhysics(o,body);
    state.objects.push(o);
  }
  if(!installed)for(const b of [bag,inn,mill,{id:"shire-field",name:"Party Field",x:-6,z:-15}]){
    state.landmarks.push({id:b.id,name:b.name,position:ground(b.x,b.z)});
  }
  state.landmarks.push({id:"shire-gardens",name:"Kitchen Gardens",position:ground(11,48)});
  return true;
}
