import { island } from "./heightmap.ts";
import { rivendellArrivals, rivendellSites, rivendellTemplates, rivendellWorld, RIVENDELL_Y, RIVENDELL_YAW } from "./rivendell.ts";
import type { WorldState } from "./schema.ts";

export function seedRivendell(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island?.grid.shire)return false;
  // Landmark 18 predates the build. Installed templates survive user removals.
  const templates=rivendellTemplates.filter(t=>!state.templates.some(old=>old.id===t.id));
  if(!templates.length)return false;
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const sites=rivendellSites.filter(s=>!existing.has(s.id));
  const council=rivendellArrivals[1];
  const addMark=!state.landmarks.some(m=>m.id===council.id);
  if(state.templates.length+templates.length>128 || state.objects.length+sites.length>4000 ||
    addMark && state.landmarks.length>=200)return false;
  const now=new Date().toISOString();
  state.templates.push(...structuredClone(templates));
  for(const site of sites){
    state.objects.push({id:site.id,templateId:site.id,name:site.name,position:{...rivendellWorld(site),y:RIVENDELL_Y},
      rotation:{x:0,y:Math.sin(RIVENDELL_YAW/2),z:0,w:Math.cos(RIVENDELL_YAW/2)},scale:{x:1,y:1,z:1},
      props:{starter:true,grabbable:false},createdAt:now,updatedAt:now});
  }
  if(addMark)state.landmarks.push({id:council.id,name:council.name,position:{...rivendellWorld(council.at),y:RIVENDELL_Y}});
  return true;
}
