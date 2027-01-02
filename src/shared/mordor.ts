import { cirithAsh } from "./cirithUngol.ts";
export const DOOM_CAMP={x:4656,z:4092} as const;

// World metres, clockwise on a north-up map. Follow the northern and western
// crests, then close the open eastern plain beyond the Sea of Nurnen.
export const mordorRim = {
  cloud:[
    [2810,3420], [4430,1710], [4980,1120], [5520,1040], [6120,1400], [6300,1930],
    [7740,2110], [7440,2830], [7130,4080], [7220,4900],
    [6900,5630], [5960,6120], [5200,6280], [3660,6220],
    [3360,5780], [3160,4880], [2990,4280],
  ],

  // The anvil extends over the ridges. Keep the weather on the ground
  // inside the pass and off the western approaches to Minas Ithil.
  ground:[
    [3190,2550], [3670,2310], [4800,2320], [5120,1120], [5680,1060], [6300,2100],
    [7740,2110], [7440,2830], [7130,4080], [7220,4900],
    [6900,5630], [5960,6120], [5200,6280], [3660,6220],
    [3110,5780], [3310,4880], [3100,4000], [3210,3400],
  ]
} as const;

export function mordorCoverage(preset:string|undefined,x:number,z:number) {
  if(preset!=="middle-earth" || x<2920 || x>7920 || z<1080 || z>6460) return 0;
  const f=.5+Math.max(-.5,Math.min(.5,mordorRimDistance(x,z,mordorRim.ground)/360));
  return Math.max(cirithAsh(x,z),f*f*(3-2*f));
}

// Positive metres inland. Both terrain and cloud fades straddle the crest.
export function mordorRimDistance(x:number,z:number,rim:readonly (readonly [number,number])[]=mordorRim.cloud){
  let inside=false, distance=Infinity;
  for(let i=0;i<rim.length;i++){
    const [a,b]=rim[i], [c,d]=rim[(i+1)%rim.length];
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

// Keep a faint conducting channel between the three return strokes.
function pulse(age:number,peak:number){
  const delta=age-peak;
  return Math.max(0,1-Math.abs(delta)/(delta<0 ? .023 : .059));
}

export function flashEnvelope(age:number){
  if(age<0 || age>=.37)return 0;
  return Math.max(Math.min(.065,(.37-age)*1.1),pulse(age,0),
    .86*pulse(age,.084),.72*pulse(age,.16),.82*pulse(age,.274));
}
