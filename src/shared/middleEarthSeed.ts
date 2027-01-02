import { FIELD_ORCS } from "./fieldOrcs.ts";
import { seedMinasMorgul } from "./minasMorgulSeed.ts";
import { seedOsgiliath } from "./osgiliathSeed.ts";
import { seedCirithUngol } from "./cirithUngolSeed.ts";
import { seedFangorn } from "./fangornSeed.ts";
import { seedWeathertop } from "./weathertopSeed.ts";
import { seedBree } from "./breeSeed.ts";
import { seedErebor } from "./ereborSeed.ts";
import { seedMinasTirith } from "./minasTirithSeed.ts";
import { seedRivendell } from "./rivendellSeed.ts";
import { seedBlackGate } from "./blackGateSeed.ts";
import { seedBaradDur } from "./baradDurSeed.ts";
import { seedIsengard } from "./isengardSeed.ts";
import { seedHelmsDeep } from "./helmsDeepSeed.ts";
import { island } from "./heightmap.ts";
import { DOOM_CAMP } from "./mordor.ts";
import { isOrcWalkable, MORDOR_ORCS, orcTemplate } from "./mordorOrcs.ts";
import type { WorldState } from "./schema.ts";
import { seedShire } from "./shireSeed.ts";
import { seatShireBridge } from "./shire.ts";
import { chunkKey, sampleHeight } from "./terrain.ts";

export function seedMiddleEarth(state:WorldState){
  const bridgeSeated=state.biomeRules.preset==="middle-earth" && seatShireBridge(state.objects);
  const shireChanged=seedShire(state);
  const mordorChanged=seedMordorOrcs(state);
  const fieldChanged=seedFieldOrcs(state);
  const helmsChanged=seedHelmsDeep(state);
  const isengardChanged=seedIsengard(state);
  const baradDurChanged=seedBaradDur(state);
  const gateChanged=seedBlackGate(state);
  const valleyChanged=seedRivendell(state);
  const cityChanged=seedMinasTirith(state);
  const mountainChanged=seedErebor(state);
  const breeChanged=seedBree(state);
  const ruinsChanged=seedWeathertop(state);
  const forestChanged=seedFangorn(state);
  const cirithChanged=seedCirithUngol(state);
  const osgiliathChanged=seedOsgiliath(state);
  return seedMinasMorgul(state) || osgiliathChanged || cirithChanged || forestChanged || ruinsChanged || breeChanged || mountainChanged || cityChanged || valleyChanged || gateChanged || baradDurChanged || isengardChanged || helmsChanged || fieldChanged || mordorChanged || shireChanged || bridgeSeated;
}

export function seedFieldOrcs(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island)return false;
  if(!state.templates.some(t=>t.id===orcTemplate.id))return false;
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const missing=FIELD_ORCS.filter((_,index)=>!existing.has("field-orc-"+index));
  const campMarked=state.landmarks.some(m=>m.id==="orc-camp");
  if(!missing.length && campMarked)return false;
  if(state.objects.length+missing.length>4000 || (!campMarked && state.landmarks.length>=200))return false;
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  const height=(x:number,z:number)=>sampleHeight(x,z,state.biomeRules,edits);
  const now=new Date().toISOString();
  const additions:WorldState["objects"]=[];
  for(const profile of missing){
    const index=FIELD_ORCS.indexOf(profile);
    const {x,z}=profile.camp;
    const y=height(x,z);
    if(!(y>state.biomeRules.waterLevel+.25))return false;
    additions.push({id:"field-orc-"+index,name:profile.name,templateId:orcTemplate.id,
      position:{x,y,z},rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1},
      props:{starter:true,orcIndex:MORDOR_ORCS.length+index,orcSeed:profile.seed,orcPlace:profile.place},
      createdAt:now,updatedAt:now});
  }
  state.objects.push(...additions);
  if(!campMarked){
    const {x,z}=DOOM_CAMP;
    state.landmarks.push({id:"orc-camp",name:"Orc Camp",position:{x,y:height(x,z),z}});
  }
  return additions.length>0 || !campMarked;
}

export function seedMordorOrcs(state:WorldState){
  if(state.biomeRules.preset!=="middle-earth" || !island)return false;
  const addTemplate=!state.templates.some(t=>t.id===orcTemplate.id);
  if(addTemplate && state.templates.length>=128)return false;
  if(state.landmarks.some(m=>m.id==="mordor-orcs")){
    if(addTemplate)state.templates.push(structuredClone(orcTemplate));
    return addTemplate;
  }
  const existing=new Set([...state.objects.map(o=>o.id),...state.portalAway??[]]);
  const missing=MORDOR_ORCS.filter(p=>!existing.has("mordor-"+p.id));
  if(state.objects.length+missing.length>4000 || state.landmarks.length>=200)return false;
  const edits=new Map(state.terrainChunks.map(c=>[chunkKey(c.chunkX,c.chunkZ),c]));
  const height=(x:number,z:number)=>sampleHeight(x,z,state.biomeRules,edits);
  const now=new Date().toISOString();
  // Stage the entire migration before changing the save, including edited camps.
  const additions:WorldState["objects"]=[];
  const occupied=state.objects.filter(o=>o.templateId===orcTemplate.id).map(o=>o.position);
  for(const p of missing){
    const index=MORDOR_ORCS.indexOf(p);
    const angle=index*Math.PI/2;
    let found=false;
    for(let i=0;i<64;i++){
      const radius=3+Math.floor(i/8)*2;
      const x=p.camp.x+radius*Math.sin(angle+i*Math.PI/4);
      const z=p.camp.z+radius*Math.cos(angle+i*Math.PI/4);
      if(!isOrcWalkable(x,z,height) || height(x,z)<=state.biomeRules.waterLevel+.25 ||
        occupied.some(pos=>Math.hypot(pos.x-x,pos.z-z)<2))continue;
      additions.push({id:"mordor-"+p.id,name:p.name,templateId:orcTemplate.id,
        position:{x,y:height(x,z),z},rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1},
        props:{starter:true,orcIndex:index,orcSeed:p.seed},createdAt:now,updatedAt:now});
      occupied.push(additions[additions.length-1].position);
      found=true;
      break;
    }
    if(!found)return false;
  }
  if(addTemplate)state.templates.push(structuredClone(orcTemplate));
  state.objects.push(...additions);
  const {x,z}=MORDOR_ORCS[0].camp;
  state.landmarks.push({id:"mordor-orcs",name:"Mordor Orcs",position:{x,y:height(x,z),z}});
  return true;
}
