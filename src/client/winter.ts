import * as T from "three";
import { CHRISTMAS_ISLAND as island } from "../shared/terrain.ts";

const resolution=1536, span=56;
const ppm=resolution/span;

// Only compressed texels need to be revisited when the next layer settles.
export class Powder {
  readonly marks=new Uint8Array(resolution*resolution);
  readonly texture=new T.DataTexture(this.marks,resolution,resolution,T.RedFormat);
  readonly cover={value:0};
  private active=new Set<number>();
  private last?:{x:number;z:number};
  private stride=0;
  private side=1;
  private elapsed=0;
  constructor(private center:{x:number;z:number}=island){
    this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    this.texture.needsUpdate=true;
  }
  reset(){
    this.active.clear();
    this.marks.fill(0);
    this.texture.needsUpdate=true;
    this.last=undefined;
    this.elapsed=this.stride=this.cover.value=0;
    this.side=1;
  }
  advance(dt:number,flurry:boolean){
    const amount=dt*(flurry?2.5:1);
    this.cover.value=Math.min(1,this.cover.value+amount/100);
    this.elapsed+=amount;
    if(this.elapsed<1) return;
    const filled=Math.floor(this.elapsed);
    this.elapsed-=filled;
    if(!this.active.size) return;
    for(const k of this.active){
      this.marks[k]=Math.max(0,this.marks[k]-filled*4);
      if(!this.marks[k]) this.active.delete(k);
    }
    this.texture.needsUpdate=true;
  }
  walk(x:number,z:number,grounded:boolean){
    const previous=this.last;
    this.last=grounded?{x,z}:undefined;
    if(!grounded || !previous) { this.stride=0; return; }
    const dx=x-previous.x,dz=z-previous.z,dist=Math.hypot(dx,dz);
    if(dist>1) { this.stride=0; return; }
    if(dist<.0005) return;
    const fx=dx/dist,fz=dz/dist;
    for(let d=.55-this.stride;d<=dist;d+=.55) {
      this.stamp(previous.x+fx*d,previous.z+fz*d,fx,fz);
      this.side*=-1;
    }
    this.stride=(this.stride+dist)%.55;
  }
  private stamp(x:number,z:number,fx:number,fz:number) {
    const cx=(x-this.center.x-fz*.106*this.side)*ppm+resolution/2;
    const cz=(z-this.center.z+fx*.106*this.side)*ppm+resolution/2;
    for(let j=Math.floor(cz)-6;j<=cz+6;j++) for(let i=Math.floor(cx)-6;i<=cx+6;i++){
      if(i<0||i>=resolution||j<0||j>=resolution) continue;
      const along=((i+.5-cx)*fx+(j+.5-cz)*fz)/ppm;
      const across=((j+.5-cz)*fx-(i+.5-cx)*fz)/ppm;
      const toe=Math.hypot((along-.058)/.103,across/.08);
      const heel=Math.hypot((along+.101)/.062,across/.067);
      const ratio=Math.min(toe,heel);
      if(ratio>1.13) continue;
      const k=j*resolution+i;
      const depth=(1.13-ratio)*3.3;
      this.marks[k]=Math.max(this.marks[k],Math.round(Math.min(1,depth)*(220+33*Math.cos(77*along))));
      this.active.add(k);
    }
    this.texture.needsUpdate=true;
  }
}

export function snowfall(count=5200) {
  // Static seeds, shared by both eyes. Wrap each trajectory above the island.
  const seeds=new Float32Array(count*3);
  for(let i=0;i<seeds.length;i++) seeds[i]=Math.random();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.BufferAttribute(seeds,3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:{value:0},drift:{value:0},intensity:{value:0}},
    vertexShader:`
      uniform float time,drift,intensity;
      varying float alpha;
      void main(){
        float phase=position.x*113. + position.z*63.;
        float seed=fract(phase*13.71);
        float size=.45+.55*seed;
        float fall=mod(position.y*23.-time*(.58+size*.82),23.);
        vec2 p=position.xz*64.;
        p.x+=drift*(.75+seed*.5)+sin(phase+time*.84)*.46;
        p.y+=cos(time*.67+phase)*.38+drift*.23;
        p=mod(p,64.)-32.;
        vec4 view=modelViewMatrix*vec4(p.x,fall+1.,p.y,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(size*32./max(.5,-view.z),1.,11.);
        alpha=(1.-smoothstep(22.,31.,length(p)))*smoothstep(.35,1.8,-view.z)
             *(1.-smoothstep(19.,23.,fall))*(.38+size*.38)*intensity;
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.84,.92,1.,alpha*(1.-smoothstep(.07,.5,r)));
        #include <colorspace_fragment>
      }`
  });
  const points=new T.Points(geometry,material);
  points.renderOrder=4;
  points.frustumCulled=false;
  points.raycast=()=>{};
  return points;
}
