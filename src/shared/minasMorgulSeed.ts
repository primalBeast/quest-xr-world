import { gate, morgulTemplate, morgulArrivals, morgulSites } from "./minasMorgul.ts";
import { island } from "./heightmap.ts";
import type { WorldState } from "./schema.ts";

export function seedMinasMorgul(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire)return false;
  // Arrival marks are the migration record. Never respawn a removed district.
  if(!state.templates.some(t=>t.id===morgulTemplate) ||
    morgulArrivals.every(a=>state.landmarks.some(m=>m.id===a.id)))return false;
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const sites=morgulSites.filter(s=>!existing.has(s.id));
  const marks=morgulArrivals.filter(a=>!state.landmarks.some(m=>m.id===a.id || m.name===a.name));
  if(state.objects.length+sites.length>4000 ||
    state.landmarks.length+marks.length>200)return false;
  const now=new Date().toISOString();
  for(const {id,name,x,y,z} of sites){
    state.objects.push({id,templateId:morgulTemplate,name,position:{x,y,z},rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1},
      props:{starter:true,grabbable:false,...(id===gate?{open:true}:{})},createdAt:now,updatedAt:now});
  }
  for(const {id,name,at} of marks)state.landmarks.push({id,name,position:{...at}});
  return !!(sites.length || marks.length);
}
