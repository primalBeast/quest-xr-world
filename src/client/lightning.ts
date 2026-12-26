import * as T from "three";
import type { WeatherState } from "../shared/atmosphere.ts";

// One reusable mesh for the entire bolt. Each fork has a white core and a
// translucent blue fringe, both visible in stereo without postprocessing.
export class Lightning {
  private readonly positions=new T.BufferAttribute(new Float32Array(120*12*3),3);
  private readonly colors=new T.BufferAttribute(new Float32Array(120*12*3),3);
  readonly bolt=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    vertexColors:true, transparent:true, blending:T.AdditiveBlending,
    depthWrite:false, fog:false, toneMapped:false, side:T.DoubleSide,
  }));
  private delay=0;
  private flash=0;
  private rain:WeatherState|null=null;

  constructor(private random=Math.random) {
    this.bolt.geometry.setAttribute("position",this.positions);
    this.bolt.geometry.setAttribute("color",this.colors);
    this.bolt.visible=false;
    this.bolt.frustumCulled=false;
    this.bolt.material.forceSinglePass=true;
  }

  private strike(cloud:{x:number;y:number;z:number}) {
    const {x,y,z}=cloud;
    this.bolt.position.set(x,y,z);
    this.bolt.rotation.y=Math.atan2(-x,-z);
    let count=0;
    const branch=(u:number,v:number,steps:number,dx:number,width:number)=>{
      for(let i=0;i<steps;i++) {
        const next=u+dx+(this.random()-.5)*6;
        const down=v-2-this.random()*2;
        const w=width*(1-.8*i/steps);
        for(const halo of [true,false]) {
          const r=halo ? w*4 : w;
          for(const [a,b] of [[u-r,v],[u+r,v],[next+r,down],[next+r,down],[next-r,down],[u-r,v]]) {
            this.positions.setXYZ(count,a,b,0);
            if (halo) this.colors.setXYZ(count,.012,.035,.11);
            else this.colors.setXYZ(count,.78,.9,1);
            count++;
          }
        }
        u=next;
        v=down;
        if (dx===0 && i%9===4 && i<31) branch(u,v,9,this.random()<.5?-2:2,.17);
      }
    };
    branch(0,0,48,0,.36);
    this.bolt.geometry.setDrawRange(0,count);
    this.positions.needsUpdate=this.colors.needsUpdate=true;
  }

  update(weather:WeatherState,dt:number,clouds:{x:number;y:number;z:number}[],active:number) {
    if (weather!=="light_rain" && weather!=="rainstorm") {
      this.rain=null;
      this.bolt.visible=false;
      return this.flash=0;
    }
    const storm=weather==="rainstorm";
    if (this.rain!==weather) {
      this.rain=weather;
      this.delay=(storm?5:12)+this.random()*8;
    }
    this.delay-=dt;
    this.flash=Math.max(0,this.flash-dt*2.8);
    if (this.delay<=0) {
      this.strike(clouds[Math.floor(this.random()*active)]);
      this.flash=storm?1:.65;
      this.delay=storm ? 12+this.random()*13 : 35+this.random()*35;
    }
    this.bolt.visible=this.flash>0;
    this.bolt.material.opacity=Math.min(1,1.7*this.flash);
    return this.flash;
  }
}
