import { anduinMist } from "./osgiliathMaterials.ts";
import * as T from "three";
import { flashEnvelope, mordorRimDistance, mordorStrike, strikeAt, strikeRandom } from "../shared/mordor.ts";
import { Lightning } from "./lightning.ts";

// Draw only the exit face so the same shader works from inside the bank.
// The proxy bounds include space for turbulent edges above both ranges.
const centre=new T.Vector3(5160,975,3780);
const halfSize=new T.Vector3(2800,725,2920);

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
  uniform sampler2D rimMask;
  uniform highp sampler3D lobes;
  uniform vec3 centre,halfSize,haze;
  uniform vec2 origin,strike;
  uniform float flash,day,detail,seconds,anduinMist;
  uniform mat4 projectionMatrix;
  void main(){
    vec3 eye=cameraPosition+vec3(origin.x,0.,origin.y);
    vec3 ray=exitPoint-eye;
    float farM=length(ray);
    vec3 dir=ray/farM;
    // Trace only the chord through the low deck. The rasterized back
    // face gives the exit, even when the camera starts in the cloud.
    vec3 entry=((centre-eye)*sign(dir)-halfSize)/max(abs(dir),vec3(.000001));
    float nearM=max(0.,max(entry.x,max(entry.y,entry.z)));
    float span=farM-nearM;
    if(span<=0.)discard;

    vec2 wind=seconds*vec2(.0015,.00062);

    vec3 drift=vec3(wind.x,seconds*.00083,wind.y);
    // Accumulate extinction and the visible surface's weighted position.
    // Map interval boundaries t to .6t + .4t² to favour the near surface.
    float foothills=1.-smoothstep(120.,390.,length(eye.xz-vec2(3190.,3470.)));
    float alpha=0.,depth=0.;
    float shading=0.;
    for(int i=0;i<9;i++){
      float t=float(i)/9.;
      float stepM=span*(.6+.8*(t+.5/9.))/9.;
      float d=nearM+span*t*(.6+.4*t)+.5*stepM;
      vec3 p=eye+dir*d;
      vec2 maskUV=.5+.5*(p.xz-centre.xz)/halfSize.xz;
      float inland=textureLod(rimMask,maskUV,0.).r*1275.-180.;
      // Stay inside the signed mask's 180 m exterior margin.
      if(inland<=-120.)continue;
      // Compress only the vertical axis so rolls run along both ranges.
      float noise=textureLod(lobes,p/vec3(3300.,520.,3300.)-drift,0.).r-.49;
      float fold=textureLod(lobes,p.zxy/vec3(1850.,1850.,215.)+drift*1.4,0.).r-.49;
      // Let the upper rolls spread over the flanks of the ranges.
      // Keep the base full in the interior, around the bolt roots, and over the tower.
      float tower=length(p.xz-vec2(5380.,1420.));
      float wrap=1.-smoothstep(220.,1180.,tower);
      float flank=smoothstep(570.,1200.,abs(p.x-p.z-740.))*(1.-wrap);
      float inset=flank*165.*(1.-smoothstep(920.,1350.,p.y));
      float roll=clamp(noise*310.+fold*165.,-240.,120.);
      float bank=smoothstep(0.,184.+foothills*330.,inland-inset+roll);
      // Gorgoroth keeps the 1,180 m deck. Around Barad-dur the canopy drops
      // so the horns enter the underside. A pocket over the crown keeps a
      // summit camera below the cloud, and the near-camera fade stays.
      float base=mix(1180.,292.,wrap);
      base=max(base,mix(324.,base,smoothstep(18.,58.,tower)));
      float dip=mix(90.,22.,wrap);
      float edge=min(p.y-base+noise*dip,1540.-p.y+noise*95.+fold*48.);
      float density=bank*smoothstep(-50.,70.,edge);
      density=min(1.,density*(1.+.55*wrap));
      // A walker on the high Mordor ground stays under the deck.
      density*=smoothstep(2.,24.,d);
      float absorb=min(1.,density*min(stepM/97.,1.35));
      float weight=(1.-alpha)*absorb;
      // Blend lighting per sample. Evaluating the folds at an averaged
      // position smears them along the ray where the depth changes fast.
      float fine=0.;
      if(detail>0. && weight>.001){
        fine=textureLod(lobes,p/vec3(650.,120.,650.)-drift*2.3,0.).r-.49;
      }
      shading+=(fold+.87*noise+fine*detail*.61)*weight;
      depth+=d*weight;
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

    float density=shading/alpha;
    // Roll off the extremes smoothly. Clipping creates featureless
    // patches when a strike lights the cloud from within.
    float relief=.49-.92*density;
    relief=.5+(relief-.5)/(1.+abs(relief-.5)*.9);
    float height=smoothstep(960.,1860.,world.y-120.*density);
    vec3 ash=mix(vec3(.014,.014,.016),vec3(.028,.029,.033),height);
    vec3 color=ash*(.12+2.1*relief*relief)*(.42+.58*day);
    vec2 volcano=(world.xz-vec2(3823.9,2995.5))/310.;
    float heat=exp2(-dot(volcano,volcano))*(1.-smoothstep(990.,1330.,world.y));
    color+=vec3(.15,.019,.007)*heat*(.19+relief*relief*1.42);
    // Reflected furnace light on the lower folds east of the saddle.
    float cleft=1.-smoothstep(60.,190.,length(eye.xz-vec2(3810.,3525.)));
    float east=cleft*smoothstep(.24,.87,dir.x)*(1.-smoothstep(.32,.91,dir.y));
    color+=vec3(.17,.041,.011)*east*(.14+relief*relief);
    color=mix(color,haze,.38*foothills*(1.-alpha));
    vec3 delta=(world-vec3(strike.x,1280.,strike.y))/1780.;
    // Light only the underside around the Eye so the canopy stays black.
    float eyeGlow=exp2(-dot((world.xz-vec2(5380.,1420.))/96.,(world.xz-vec2(5380.,1420.))/96.));
    eyeGlow*=smoothstep(250.,292.,world.y)*(1.-smoothstep(330.,430.,world.y));
    color*=1.-.28*eyeGlow;
    color+=vec3(.48,.08,.02)*eyeGlow*(.18+relief*relief);
    // In daylight keep the hot core local so distant strikes don't
    // bleach the entire ceiling. At night light the full bank.
    float pulse=flash*exp2(-dot(delta,delta)*mix(1.,6.,day));
    color+=mix(vec3(1.,.69,.43),vec3(.85,.76,.69),day)*pulse
      *(mix(.21,.035,day)+1.28*relief*relief);
    color=mix(color,haze,.21*smoothstep(3500.,24000.,distanceM));
    color=mix(color,haze,anduinMist*day*(.47+.42*relief));
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }
`;

type Point={x:number;y:number;z:number};
export class MordorStorm {
  readonly group=new T.Group();
  private readonly uniforms={
    rimMask:{value:null as T.DataTexture|null},lobes:{value:null as T.Data3DTexture|null},
    centre:{value:centre},halfSize:{value:halfSize},seconds:{value:0},day:{value:0},
    flash:{value:0},strike:{value:new T.Vector2()},origin:{value:new T.Vector2()},
    anduinMist,detail:{value:1},haze:{value:new T.Color()}
  };
  readonly groundFlash=new T.Uniform(new T.Vector3());
  private readonly lightning=new Lightning();
  private seed=NaN;
  private nextTime=0;
  private current:ReturnType<typeof strikeAt>=null;
  private pending:{time:number;distance:number}[]=[];

  // Rasterize the cloud outline once using the terrain distance function.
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

  constructor(){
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
        const y=1460;
        const drop=Math.max(100,y-ground(x,z));
        this.lightning.strike(bolt.position.set(x,y,z),true,strikeRandom(shape,index),drop);
        const distance=Math.hypot(x-player.x,z-player.z,y-drop*.5-player.y);
        if(distance<2400 && seconds-time<.52)this.pending.push({time:time+distance/343,distance});
      }
    }
    for(let i=this.pending.length-1;i>=0;i--){
      const event=this.pending[i];
      if(seconds<event.time)continue;
      if(seconds-event.time<.5)thunder(event.distance);
      this.pending[i]=this.pending[this.pending.length-1];
      this.pending.pop();
    }
    if(!this.current)return 0;
    const {x,z,time}=this.current;
    // On a slow frame the clock can jump past all peaks. Show the
    // return stroke once, without replaying old strikes after a pause.
    const missed=!reset && previousSeconds<time && seconds-previousSeconds<1;
    const age=missed && seconds-time>=.37 ? .16 : seconds-time;
    const flash=u.flash.value=flashEnvelope(age);
    if(!flash)return 0;
    const distance=Math.hypot(x-player.x,z-player.z);
    this.groundFlash.value.set(x,z,flash);
    bolt.renderOrder=player.y>bolt.position.y?0:2;
    bolt.rotation.y=Math.atan2(player.x-x,player.z-z);
    // Keep the conducting channel readable between peaks without lifting
    // the surrounding cloud or changing the distance fade.
    this.lightning.illuminate(age,Math.sqrt(flash)*(1-T.MathUtils.smoothstep(distance,4800,7200)));
    return flash*(.22+.78/(1+(distance/900)**2));
  }
}
