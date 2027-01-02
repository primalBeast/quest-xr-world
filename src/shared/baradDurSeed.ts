import { island } from "./heightmap.ts";
import { BARAD_DUR_YAW, baradDurArrivals, baradDurSites, baradDurTemplates, baradDurWorld } from "./baradDur.ts";
import type { WorldState } from "./schema.ts";
import { chunkKey, sampleHeight } from "./terrain.ts";

export function seedBaradDur(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire)return false;
  // The installed template set also survives deletion of both destinations.
  if(state.landmarks.some(m=>baradDurArrivals.some(a=>a.id===m.id)) ||
    baradDurTemplates.every(t=>state.templates.some(old=>old.id===t.id)))return false;
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const sites=baradDurSites.filter(s=>!existing.has(s.id));
  const templates=baradDurTemplates.filter(t=>!state.templates.some(old=>old.id===t.id));
  if(state.templates.length+templates.length>128 || state.objects.length+sites.length>4000 ||
    state.landmarks.length+baradDurArrivals.length>200)return false;
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  function ground(point:{x:number;z:number}){
    const {x,z}=baradDurWorld(point);
    return {x,y:sampleHeight(x,z,state.biomeRules,edits),z};
  }
  const now=new Date().toISOString();
  state.templates.push(...structuredClone(templates));
  for(const site of sites){
    state.objects.push({id:site.id,templateId:site.id,name:site.name,position:ground(site),
      rotation:{x:0,y:Math.sin(BARAD_DUR_YAW/2),z:0,w:Math.cos(BARAD_DUR_YAW/2)},scale:{x:1,y:1,z:1},
      props:{starter:true,grabbable:false},createdAt:now,updatedAt:now});
  }
  for(const {id,name,at} of baradDurArrivals)state.landmarks.push({id,name,position:ground(at)});
  return true;
}
