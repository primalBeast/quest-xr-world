import { island } from "./heightmap.ts";
import { minasTirithArrivals, minasTirithSites, minasTirithTemplates, minasTirithWorld, MINAS_TIRITH_Y } from "./minasTirith.ts";
import type { WorldState } from "./schema.ts";

export function seedMinasTirith(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire)return false;
  const templates=minasTirithTemplates.filter(t=>!state.templates.some(old=>old.id===t.id));
  if(!templates.length)return false;
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const sites=minasTirithSites.filter(s=>!existing.has(s.id));
  const marks=minasTirithArrivals.filter(a=>!state.landmarks.some(m=>m.id===a.id || m.name===a.name));
  if(state.templates.length+templates.length>128 || state.objects.length+sites.length>4000 ||
    state.landmarks.length+marks.length>200)return false;
  const now=new Date().toISOString();
  state.templates.push(...structuredClone(templates));
  for(const site of sites){
    state.objects.push({id:site.id,templateId:site.id,name:site.name,position:{...minasTirithWorld(site),y:MINAS_TIRITH_Y},
      rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1},
      props:{starter:true,grabbable:false},createdAt:now,updatedAt:now});
  }
  for(const {id,name,at} of marks)state.landmarks.push({id,name,position:{...minasTirithWorld(at),y:MINAS_TIRITH_Y+at.y}});
  return true;
}
