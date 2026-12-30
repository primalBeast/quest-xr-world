import * as T from "three";
import { flashEnvelope, mordorRimDistance, mordorStrike, strikeAt, strikeRandom } from "../shared/mordor.ts";
import { Lightning } from "./lightning.ts";

// Draw only the exit face so the same shader works from inside the bank.
// The proxy bounds include space for turbulent edges above both ranges.
const centre=new T.Vector3(5150,2250,4190);
const halfSize=new T.Vector3(2310,1810,2350);

// Bake overlapping, tileable lobes once on entering Middle-earth. A
// single-channel 64³ tile costs 256 KiB and avoids stretching a plane
// of noise along rays that skim the wall.
function billows(){
  const size=64, random=strikeRandom(915,0);
  const data=new Uint8Array(size**3),layer=new Uint8Array(data.length);
  for(const [radius,amplitude] of [[12,133],[6,78],[3,44]]){
    layer.fill(0);
    for(let i=0;i<(size/radius)**3*.47;i++){
      const cx=random()*size,cy=random()*size,cz=random()*size;
      const r=radius*(.64+.42*random());
      for(let z=Math.ceil(cz-r);z<=cz+r;z++)for(let y=Math.ceil(cy-r);y<=cy+r;y++){
        const row=((z&63)*size+(y&63))*size;
        const yz=(z-cz)**2+(y-cy)**2;
        if(yz>=r*r)continue;
        for(let x=Math.ceil(cx-r);x<=cx+r;x++){
          const index=row+(x&63);
          const cap=1.-(yz+(x-cx)**2)/(r*r);
          if(cap>0)layer[index]=Math.max(layer[index],amplitude*Math.sqrt(cap));
        }
      }
    }
    for(let i=0;i<data.length;i++)data[i]+=layer[i];
  }
  const texture=new T.Data3DTexture(data,size,size,size);
  texture.format=T.RedFormat;
  texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping;
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

const vertexShader=`
  centroid varying vec3 exitPoint;
  void main(){
    exitPoint=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

const fragmentShader=`
  centroid varying vec3 exitPoint;
  uniform sampler2D field,rimMask;
  uniform highp sampler3D lobes;
  uniform vec3 centre,halfSize,haze;
  uniform vec2 origin,strike;
  uniform float flash,day,detail,seconds;
  uniform mat4 projectionMatrix;
  void main(){
    vec3 eye=cameraPosition+vec3(origin.x,0.,origin.y);
    vec3 ray=exitPoint-eye;
    float farM=length(ray);
    vec3 dir=ray/farM;
    // Start on a common sphere. Using each ray's box entry stretches
    // the billows into vertical streaks where a view grazes the rim.
    float nearM=length(max(abs(eye-centre)-halfSize,vec3(0.)));

    vec2 wind=seconds*vec2(.0015,.00062);

    vec3 drift=vec3(wind.x,seconds*.00083,wind.y);
    // Accumulate extinction and the visible surface's weighted position.
    // Concentrate samples near the eye and shade the integrated layer once.
    float alpha=0.,depth=0.,mass=0.;
    float shading=0.;
    for(int i=0;i<9;i++){
      // Keep sample spacing independent of the exit face. Otherwise
      // grazing rays stretch a single sample into a long horizontal band.
      float t=float(i);
      float stepM=235.+56.*t;
      float d=nearM+t*(207.+28.*t)+.5*stepM;
      if(d>farM)break;
      vec3 p=eye+dir*d;
      vec2 maskUV=.5+.5*(p.xz-centre.xz)/halfSize.xz;
      float inland=textureLod(rimMask,maskUV,0.).r*1275.-180.;
      if(inland<=-175.)continue;
      float noise=textureLod(lobes,p/vec3(2880.,1580.,2880.)-drift,0.).r-.49;
      // Keep a solid wall along both ranges. Erode the silhouette
      // within the rim transition, with larger rolls at the crown.
      float rise=smoothstep(-110.,540.,inland);
      float bevel=max(0.,1650.-p.y)*.32;
      float roll=noise*680.-bevel+85.;
      float bank=smoothstep(-175.,150.,inland+roll*smoothstep(-175.,30.,inland));
      float base=880.+160.*rise;
      float shoulders=smoothstep(0.,1550.,abs((p.x-3190.)-(p.z-2550.)));
      float top=2030.+530.*rise+520.*shoulders;
      float edge=max(base-p.y-noise*500.,p.y-top-noise*760.);
      float density=bank*(1.-smoothstep(-110.,160.,edge));
      float absorb=min(1.,density*density*stepM/200.);
      float weight=(1.-alpha)*absorb;
      float fold=textureLod(lobes,p.zxy/1340.+drift*1.4,0.).r-.49;
      shading+=fold*weight;
      depth+=d*weight;
      mass+=noise*weight;
      alpha+=weight;
      if(alpha>.995)break;
    }
    if(alpha<.003)discard;
    float distanceM=depth/alpha;
    vec3 world=eye+dir*distanceM;
    // Test the cloud against terrain at the sampled depth, not the back
    // of the proxy, which could be kilometres behind the mountains.
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*dir*distanceM,1.);
    gl_FragDepth=.5+.5*clip.z/clip.w;

    float density=(shading+.87*mass)/alpha;
    float slope=0.;
    if(detail>0.){
      vec3 fine=texture2D(field,(world.xz+world.y*vec2(.54,-.93))/1230.-wind*2.3).rgb-.5;
      density+=detail*fine.r*.51;
      slope+=detail*dot(fine.gb,vec2(.38,-.33));
    }
    float relief=clamp(.49-1.06*density+.74*slope,0.,1.);
    float height=smoothstep(980.,2080.,world.y-460.*density);
    vec3 ash=mix(vec3(.024,.025,.028),vec3(.038,.041,.046),height);
    vec3 color=ash*(.17+2.4*relief*relief)*(.47+.53*day);
    vec2 volcano=(world.xz-vec2(3823.9,2995.5))/570.;
    float heat=exp2(-dot(volcano,volcano))*(1.-smoothstep(1190.,2030.,world.y));
    color+=vec3(.15,.019,.007)*heat*(.07+relief*relief*1.15);
    vec3 delta=(world-vec3(strike.x,1570.,strike.y))/1780.;
    // In daylight keep the hot core local so distant strikes don't
    // bleach the entire ceiling. At night light the full bank.
    float pulse=flash*exp2(-dot(delta,delta)*mix(1.,6.,day));
    color+=mix(vec3(1.,.69,.43),vec3(.85,.76,.69),day)*pulse
      *(mix(.21,.035,day)+1.28*relief*relief);
    color=mix(color,haze,.21*smoothstep(3500.,24000.,distanceM));
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }
`;

type Point={x:number;y:number;z:number};
export class MordorStorm {
  readonly group=new T.Group();
  private readonly uniforms={
    rimMask:{value:null as T.DataTexture|null},lobes:{value:null as T.Data3DTexture|null},
    centre:{value:centre},halfSize:{value:halfSize},field:{value:null as T.Texture|null},seconds:{value:0},day:{value:0},
    flash:{value:0},strike:{value:new T.Vector2()},origin:{value:new T.Vector2()},
    detail:{value:1},haze:{value:new T.Color()}
  };
  readonly groundFlash=new T.Uniform(new T.Vector3());
  private readonly lightning=new Lightning();
  private seed=NaN;
  private nextTime=0;
  private current:ReturnType<typeof strikeAt>=null;
  private pending:{time:number;distance:number}[]=[];

  // Rasterize the same signed-distance falloff used by terrain once.
  // Sampling at texel centres keeps the mask aligned across origin shifts.
  private footprint(){
    const size=128,data=new Uint8Array(size*size);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const x=centre.x+halfSize.x*((2*i+1)/size-1);
      const z=centre.z+halfSize.z*((2*j+1)/size-1);
      data[j*size+i]=Math.round(T.MathUtils.clamp((mordorRimDistance(x,z)+180)/5,0,255));
    }
    const texture=new T.DataTexture(data,size,size,T.RedFormat);
    texture.minFilter=texture.magFilter=T.LinearFilter;
    texture.needsUpdate=true;
    return texture;
  }

  constructor(field:T.Texture){
    this.uniforms.field.value=field;
    const proxy=new T.BoxGeometry(2*halfSize.x,2*halfSize.y,2*halfSize.z)
      .translate(centre.x,centre.y,centre.z);
    const clouds=new T.Mesh(proxy,new T.ShaderMaterial({
      uniforms:this.uniforms,vertexShader,fragmentShader,side:T.BackSide,
      transparent:true,depthWrite:false,toneMapped:false
    }));
    // Composite after transparent lakes, keeping opaque terrain depth.
    clouds.renderOrder=1;
    this.lightning.bolt.renderOrder=2;
    this.group.add(clouds,this.lightning.bolt);
    this.group.visible=false;
  }

  update(seed:number|undefined,seconds:number,player:Point,origin:{x:number;z:number},
    sunY:number,horizon:T.Color,ground:(x:number,z:number)=>number,thunder:(distance:number)=>void){
    this.groundFlash.value.z=0;
    this.group.visible=seed!==undefined;
    const reset=seed===undefined || seed!==this.seed || seconds<this.uniforms.seconds.value;
    if(reset){
      this.current=null;
      this.nextTime=0;
      this.pending.length=0;
      if(seed===undefined){this.seed=NaN;return 0;}
      this.seed=seed;
    }
    this.group.position.set(-origin.x,0,-origin.z);
    const u=this.uniforms;
    u.rimMask.value??=this.footprint();
    u.lobes.value??=billows();
    u.origin.value.set(origin.x,origin.z);
    const previousSeconds=u.seconds.value;
    u.seconds.value=seconds;
    u.haze.value.copy(horizon);
    u.day.value=T.MathUtils.smoothstep(sunY,-.17,.21);
    u.detail.value=1-T.MathUtils.smoothstep(Math.hypot(player.x-centre.x,player.z-centre.z),4500,8500);
    const bolt=this.lightning.bolt;
    bolt.visible=false;
    u.flash.value=0;
    if(seconds>=this.nextTime){
      const strike=strikeAt(seed,seconds);
      this.nextTime=mordorStrike(seed,(strike?.index??-1)+1).time;
      if(strike){
        this.current=strike;
        const {x,z,time,index,shape}=strike;
        u.strike.value.set(x,z);
        const length=this.lightning.strike({x,y:1850,z},true,strikeRandom(shape,index));
        const drop=Math.max(100,1850-ground(x,z));
        bolt.scale.set(21,drop/length,1);
        const distance=Math.hypot(x-player.x,z-player.z,1850-drop*.5-player.y);
        if(distance<2400 && seconds-time<.52)this.pending.push({time:time+distance/343,distance});
      }
    }
    for(let i=this.pending.length-1;i>=0;i--){
      const event=this.pending[i];
      if(seconds<event.time)continue;
      if(seconds-event.time<.5)thunder(event.distance);
      this.pending.splice(i,1);
    }
    if(!this.current)return 0;
    const {x,z,time}=this.current;
    // On a slow frame the clock can jump past both peaks. Show the
    // return stroke once, without replaying old strikes after a pause.
    const missed=!reset && previousSeconds<time && seconds-previousSeconds<1;
    const age=seconds-time;
    const flash=u.flash.value=flashEnvelope(missed?Math.min(age,.16):age);
    if(!flash)return 0;
    const distance=Math.hypot(x-player.x,z-player.z);
    this.groundFlash.value.set(x,z,flash);
    bolt.visible=distance<7200;
    bolt.renderOrder=player.y>1900?0:2;
    bolt.rotation.y=Math.atan2(player.x-x,player.z-z);
    bolt.material.opacity=Math.min(1,flash*3)*(1-T.MathUtils.smoothstep(distance,4800,7200));
    return flash*(.22+.78/(1+(distance/900)**2));
  }
}
