import * as T from "three";
import type { WeatherState } from "../shared/atmosphere.ts";

// One reusable mesh for the entire bolt. Each fork has a bright core and a
// translucent fringe, both visible in stereo without postprocessing.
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

  strike(cloud:{x:number;y:number;z:number}, warm=false, random=this.random) {
    const {x,y,z}=cloud;
    this.bolt.position.set(x,y,z);
    this.bolt.rotation.y=Math.atan2(-x,-z);
    const core=warm ? [1,.89,.58] : [.78,.9,1];
    const fringe=warm ? [.14,.027,.002] : [.012,.035,.11];
    let count=0;
    let forkDirection=warm && random()<.5 ? -1 : 1;
    const branch=(u:number,v:number,steps:number,dx:number,width:number)=>{
      for(let i=0;i<steps;i++) {
        const next=u+dx*(warm ? .65 : 1)+(random()-.5)*(warm ? 3 : 6);
        const down=v-(2+random()*2)*(warm && dx!==0 ? 1.45 : 1);
        const w=width*(1-(warm ? .56 : .8)*i/steps);
        for(const halo of [true,false]) {
          const color=halo ? fringe : core;
          const r=halo ? w*4 : w;
          // Share horizontal joints so consecutive additive segments
          // meet cleanly, even on a foreshortened slope strike.
          for(const [a,b] of [[u-r,v],[u+r,v],[next+r,down],[next+r,down],[next-r,down],[u-r,v]]) {
            this.positions.setXYZ(count,a,b,0);
            this.colors.setXYZ(count,color[0],color[1],color[2]);
            count++;
          }
        }
        u=next;
        v=down;
        if(dx===0 && i%9===4 && i<31){
          // Alternate warm forks to keep the silhouette open from either side.
          const drift=warm ? forkDirection*(1.35+random()*.85) : (random()<.5?-2:2);
          branch(u,v,9,drift,warm ? .26 : .17);
          forkDirection*=-1;
        }
      }
      return -v;
    };
    const length=branch(0,0,48,0,.36);
    this.bolt.geometry.setDrawRange(0,count);
    this.positions.needsUpdate=this.colors.needsUpdate=true;
    return length;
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
