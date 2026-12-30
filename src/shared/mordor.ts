// World metres, clockwise on a north-up map. Follow the northern and western
// crests, then close the open eastern plain beyond the Sea of Nurnen.
export const mordorRim = [
  [3190,2550], [3670,2310], [4800,2320], [6300,2100],
  [6770,2390], [6830,3230], [7130,4080], [7220,4900],
  [6900,5630], [5960,6120], [5200,6280], [3660,6220],
  [3110,5780], [3310,4880], [3100,4000], [3210,3400],
] as const;

export function mordorCoverage(preset:string|undefined,x:number,z:number) {
  if(preset!=="middle-earth" || x<2920 || x>7400 || z<1920 || z>6460) return 0;
  const f=.5+Math.max(-.5,Math.min(.5,mordorRimDistance(x,z)/360));
  return f*f*(3-2*f);
}

// Positive metres inland. The cloud profile needs distance beyond the
// narrow terrain transition to shape the crown above the ridges.
export function mordorRimDistance(x:number,z:number){
  let inside=false, distance=Infinity;
  for(let i=0;i<mordorRim.length;i++){
    const [a,b]=mordorRim[i], [c,d]=mordorRim[(i+1)%mordorRim.length];
    const dx=c-a, dz=d-b;
    if((b>z)!==(d>z) && x<a+(z-b)*dx/dz) inside=!inside;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    distance=Math.min(distance,(x-a-t*dx)**2+(z-b-t*dz)**2);
  }
  return (inside?1:-1)*Math.sqrt(distance);
}

export function strikeRandom(seed:number,index:number){
  let state=seed^Math.imul(index,0x9e3779b9);
  return ()=>{
    state=(state+0x6d2b79f5)|0;
    let n=Math.imul(state^(state>>>15),1|state);
    n^=n+Math.imul(n^(n>>>7),61|n);
    return ((n^(n>>>14))>>>0)/4294967296;
  };
}

// Jitter each six-second slot independently. Adjacent gaps are 3–9 s,
// and seeking after a suspended XR session costs at most two samples.
export function mordorStrike(seed:number,index:number){
  const random=strikeRandom(seed,index);
  const time=(index+1)*6+(random()-.5)*3;
  const nearDoom=random()<.55;
  // The summit masks discharges on the far slope from both approaches.
  // Follow the exposed northwest shoulder and western flank.
  const u=random(),v=random();
  const x=nearDoom?3400+u*360:3700+u*2880;
  const z=nearDoom?2670+(1-u)*490+v*300:2830+v*2640;
  return {index,time,x,z,shape:Math.floor(random()*4294967296)};
}

export function strikeAt(seed:number,seconds:number){
  const index=Math.floor((seconds+1.5)/6)-1;
  if(index<0)return null;
  const candidate=mordorStrike(seed,index);
  return candidate.time<=seconds?candidate:index>0?mordorStrike(seed,index-1):null;
}

export function flashEnvelope(age:number){
  if(age<0 || age>=.52)return 0;
  return Math.max(0,1-age*6,.72-Math.abs(age-.16)*2 - Math.max(0,.16-age)*9);
}
