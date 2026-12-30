import { GANDALF_ID, gandalfPlaces, gandalfTemplate, isGandalfWalkable } from "./shireGandalf.ts";
import { dry } from "./shireFooting.ts";
import { daytimeSpot, hobbitTemplate, SHIRE_HOBBITS } from "./shireHobbits.ts";
import { island } from "./heightmap.ts";
import { defaultPhysics, writePhysics } from "./physics.ts";
import { bag, bridge, buildings, inn, mill, SHIRE_X, SHIRE_Z, shireTemplates, sceneryTemplates, scenerySites, shireArrival, shireView } from "./shire.ts";
import { chunkKey, sampleHeight } from "./terrain.ts";
import type { WorldObject, WorldState } from "./schema.ts";

// Independent markers prevent upgrades from resurrecting deleted Pass 1 objects.
export function seedShire(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire)return false;
  const changed=seedHobbits(state);
  return seedGandalf(state) || changed;
}

function seedGandalf(state:WorldState){
  const templateId=gandalfTemplate.id;
  const addTemplate=!state.templates.some(t=>t.id===templateId);
  if(addTemplate && state.templates.length>=128)return false;
  if(state.landmarks.some(m=>m.id===templateId)){
    if(addTemplate)state.templates.push(structuredClone(gandalfTemplate));
    return addTemplate;
  }
  const missing=!state.objects.some(o=>o.id===GANDALF_ID || o.templateId===templateId) &&
    !state.portalAway?.includes(GANDALF_ID);
  if(state.landmarks.length>=200 || (missing && state.objects.length>=4000))return false;
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  const ground=(x:number,z:number)=>sampleHeight(x,z,state.biomeRules,edits);
  const start=[{x:8,z:-41},gandalfPlaces.bagEnd,gandalfPlaces.partyTree,...gandalfPlaces.lanes.flat()]
    .find(p=>isGandalfWalkable(p.x,p.z,ground,false));
  if(!start)return false;
  const x=SHIRE_X+start.x,z=SHIRE_Z+start.z,position={x,y:ground(x,z),z};
  const now=new Date().toISOString(),name=gandalfTemplate.name;
  if(addTemplate)state.templates.push(structuredClone(gandalfTemplate));
  if(missing)state.objects.push({id:GANDALF_ID,templateId,name,position,
    rotation:{x:0,y:1,z:0,w:0},scale:{x:1,y:1,z:1},props:{starter:true},createdAt:now,updatedAt:now});
  state.landmarks.push({id:templateId,name,position:{...position}});
  return true;
}

function seedHobbits(state:WorldState){
  const changed=seedVillage(state);
  const installed=state.landmarks.some(m=>m.id==="shire-hobbits");
  const hasTemplate=state.templates.some(t=>t.id===hobbitTemplate.id);
  if(!hasTemplate && state.templates.length>=128)return changed;
  if(installed){
    if(!hasTemplate)state.templates.push(structuredClone(hobbitTemplate));
    return changed || !hasTemplate;
  }
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const missing=SHIRE_HOBBITS.filter(p=>!existing.has("shire-"+p.id));
  if(state.objects.length+missing.length>4000)return changed;
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  const now=new Date().toISOString();
  const ground=(x:number,z:number)=>sampleHeight(x,z,state.biomeRules,edits);
  const fallback=SHIRE_HOBBITS.map(daytimeSpot).find(p=>dry(p.x,p.z,ground,false));
  if(!fallback)return changed;
  if(!hasTemplate)state.templates.push(structuredClone(hobbitTemplate));
  for(const profile of missing){
    const spot=daytimeSpot(profile);
    const start=dry(spot.x,spot.z,ground,false)?spot:fallback;
    const x=SHIRE_X+start.x,z=SHIRE_Z+start.z;
    state.objects.push({id:"shire-"+profile.id,name:profile.name,templateId:hobbitTemplate.id,
      position:{x,y:ground(x,z),z},
      rotation:{x:0,y:Math.sin(spot.yaw/2),z:0,w:Math.cos(spot.yaw/2)},scale:{x:1,y:1,z:1},
      props:{starter:true,hobbitIndex:SHIRE_HOBBITS.indexOf(profile),hobbitSeed:profile.seed},
      createdAt:now,updatedAt:now});
  }
  const {x,z}=shireArrival;
  state.landmarks.push({id:"shire-hobbits",name:"Shire Residents",position:{x,y:ground(x,z),z}});
  return true;
}

function seedVillage(state:WorldState){
  if(state.landmarks.some(m=>m.id==="shire-gardens"))return false;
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
