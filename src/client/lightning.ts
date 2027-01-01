import * as T from "three";
import type { WeatherState } from "../shared/atmosphere.ts";
import { flashEnvelope } from "../shared/mordor.ts";

const vertexShader=`
  attribute vec3 previous, following;
  attribute vec4 profile;
  uniform vec4 viewport;
  varying vec4 channel;

  // Homogeneous differences give the projected direction without dividing
  // by a neighbour's depth when it crosses the eye plane.
  vec2 direction(vec4 a,vec4 b){
    vec2 d=(b.xy*a.w-a.xy*b.w)*viewport.zw;
    return d*inversesqrt(max(dot(d,d),1.e-12));
  }
  void main(){
    mat4 mvp=projectionMatrix*modelViewMatrix;
    vec4 p=mvp*vec4(position,1.);
    vec2 a=direction(mvp*vec4(previous,1.),p);
    vec2 b=direction(p,mvp*vec4(following,1.));
    vec2 tangent=a+b;
    if(dot(tangent,tangent)<.001)tangent=b;
    tangent*=inversesqrt(max(dot(tangent,tangent),.00001));
    float miter=1./max(.6,max(dot(tangent,a),dot(tangent,b)));
    vec2 normal=vec2(-tangent.y,tangent.x);
    p.xy+=normal*miter*profile.x*2.*p.w/viewport.zw;
    gl_Position=p;
    channel=profile;
  }
`;

const fragmentShader=`
  uniform float intensity,age;
  varying vec4 channel;
  void main(){
    float d=abs(channel.x);
    float r=d/max(.48,channel.y);
    float core=exp2(-1.32*r*r);
    float halo=exp2(-.105*d*d)*(1.-smoothstep(4.,7.,d));
    vec3 tint=mix(vec3(.38,.62,1.),vec3(.46,.28,1.),smoothstep(1.,5.,d));
    float reveal=smoothstep(channel.w-.018,channel.w,age);
    // Scale before additive blending so the hot centre can still reach
    // white on weaker return strokes, even on normalized framebuffers.
    vec3 light=vec3(.83,.94,1.)*core*2.65+tint*halo*.57;
    gl_FragColor=vec4(light*(intensity*channel.z*reveal),0.);
  }
`;

// 64 main segments, six 8-segment forks, three 4-segment twigs.
// An optional 16-segment cloud channel and two 5-segment forks fill the cap.
const segments=150, paths=13, stride=13;
export class Lightning {
  private readonly data=new T.InterleavedBuffer(new Float32Array((segments+paths)*2*stride),stride)
    .setUsage(T.DynamicDrawUsage);
  private readonly index=new T.BufferAttribute(new Uint16Array(segments*6),1).setUsage(T.DynamicDrawUsage);
  private readonly uniforms={
    viewport:{value:new T.Vector4()},intensity:{value:0},age:{value:0}
  };
  readonly bolt=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({
    uniforms:this.uniforms,vertexShader,fragmentShader,transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,
    depthWrite:false,fog:false,toneMapped:false,side:T.DoubleSide,
  }));
  private points=0;
  private indices=0;
  private delay=0;
  private age=Infinity;
  private rain:WeatherState|null=null;

  constructor(private random=Math.random) {
    const geometry=this.bolt.geometry;
    geometry.setAttribute("position",new T.InterleavedBufferAttribute(this.data,3,0));
    geometry.setAttribute("previous",new T.InterleavedBufferAttribute(this.data,3,3));
    geometry.setAttribute("following",new T.InterleavedBufferAttribute(this.data,3,6));
    geometry.setAttribute("profile",new T.InterleavedBufferAttribute(this.data,4,9));
    geometry.setIndex(this.index);
    geometry.setDrawRange(0,0);
    this.bolt.visible=false;
    this.bolt.frustumCulled=false;
    this.bolt.material.forceSinglePass=true;
    this.bolt.onBeforeRender=renderer=>{
      renderer.getCurrentViewport(this.uniforms.viewport.value);
    };
  }

  // Subdivide directly in the first vertex of each pair. Keep progress
  // monotonic along the fall (or across the deck) to avoid hooked spikes.
  private path(random:()=>number,parent:number,n:number,dx:number,dy:number,dz:number,
    width:number,power:number,start=0,duration=0){
    const base=this.points, step=2*stride, first=base*step, last=first+n*step;
    const v=this.data.array, indices=this.index.array;
    for(let k=0;k<3;k++)v[first+k]=base?v[parent*step+k]:0;
    v[last]=v[first]+dx;
    v[last+1]=v[first+1]+dy;
    v[last+2]=v[first+2]+dz;
    for(let divisions=1;divisions<n;divisions*=2){
      for(let j=0;j<divisions;j++){
        const lo=Math.floor(n*j/divisions),hi=Math.floor(n*(j+1)/divisions);
        if(hi-lo<2)continue;
        const mid=(lo+hi)>>1,t=(mid-lo)/(hi-lo);
        const a=first+step*lo,b=first+step*hi,m=first+step*mid;
        const span=(hi-lo)/n;
        const jitter=(random()-.5)*span*(.85+.21*Math.log2(divisions));
        // Displace across the path in both axes so even a shallow
        // fork has sharp bends. Keep the trunk's vertical step fixed.
        v[m]=v[a]+(v[b]-v[a])*t+jitter*dy*.62;
        v[m+1]=v[a+1]+(v[b+1]-v[a+1])*t-jitter*dx*(duration ? .32 : .42);
        v[m+2]=v[a+2]+(v[b+2]-v[a+2])*t+(random()-.5)*span*(duration?dx*.55:dy*.22);
      }
    }
    for(let i=0;i<=n;i++){
      const p=first+i*step,t=i/n;
      const taper=base?1-.88*t*t:1-.18*t;
      for(let side=0;side<2;side++){
        const offset=p+side*stride;
        for(let k=0;k<3;k++){
          v[offset+k]=v[p+k];
          v[offset+3+k]=v[i?p-step+k:p+k];
          v[offset+6+k]=v[i<n?p+step+k:p+k];
        }
        v[offset+9]=(side?1:-1)*7*taper**.35;
        v[offset+10]=width*taper;
        v[offset+11]=power*(base?1-t*t:1);
        v[offset+12]=start+duration*t;
      }
      if(i===n)break;
      const a=2*(base+i);
      indices[this.indices++]=a;
      indices[this.indices++]=a+1;
      indices[this.indices++]=a+2;
      indices[this.indices++]=a+2;
      indices[this.indices++]=a+1;
      indices[this.indices++]=a+3;
    }
    this.points+=n+1;
    return base;
  }

  strike(cloud:{x:number;y:number;z:number}, mordor=false, random=this.random, drop=144) {
    const {x,y,z}=cloud;
    this.bolt.position.set(x,y,z);
    this.bolt.rotation.y=Math.atan2(-x,-z);

    this.points=this.indices=0;
    this.path(random,0,64,0,-drop,0,.96,1);
    let sign=random()<.5?-1:1;
    for(let i=0;i<6;i++){
      // Start on an outward bend so the first steps separate cleanly.
      let root=4+i*8+Math.floor(random()*3);
      const limit=root+3;
      for(let j=root+1;j<=limit;j++){
        if(sign*(this.data.array[j*2*stride]-this.data.array[root*2*stride])>0)root=j;
      }
      const length=drop*(.14+random()*.08);
      // Aim away from the trunk at the fork's end elevation, even
      // when the trunk itself bends towards this side.
      const end=root+Math.round(64*length/drop);
      const xAtTip=this.data.array[end*2*stride]-this.data.array[root*2*stride];
      const spread=Math.max(length*.55,sign*xAtTip+length*(.72+random()*.53));
      const fork=this.path(random,root,8,sign*spread,-length,
        (random()-.5)*length,.84,.94);
      if(i%2===0)this.path(random,fork+2+Math.floor(random()*3),4,-sign*length*.26,
        -length*.47,length*.24,.63,.78);
      sign=-sign;
    }
    if(mordor && random()<1/3){
      const reach=sign*(370+random()*270);
      const web=this.path(random,0,16,reach,-64,reach*.28,1,1,0,.18);
      this.path(random,web+5,5,reach*.23,-45,-reach*.26,.76,.88,.18*5/16,.08);
      this.path(random,web+10,5,reach*.31,24,reach*.35,.74,.86,.18*10/16,.09);
    }
    this.bolt.geometry.setDrawRange(0,this.indices);
    this.data.needsUpdate=this.index.needsUpdate=true;
    return drop;
  }

  illuminate(age:number,intensity:number){
    this.uniforms.age.value=age;
    this.uniforms.intensity.value=intensity;
    this.bolt.visible=intensity>0;
  }

  update(weather:WeatherState,dt:number,clouds:{x:number;y:number;z:number}[],active:number) {
    if (weather!=="light_rain" && weather!=="rainstorm") {
      this.rain=null;
      this.age=Infinity;
      this.bolt.visible=false;
      return 0;
    }
    const storm=weather==="rainstorm";
    if (this.rain!==weather) {
      this.rain=weather;
      this.delay=(storm?5:12)+this.random()*8;
    }
    this.delay-=dt;
    this.age+=dt;
    if (this.delay<=0 && active>0) {
      this.strike(clouds[Math.floor(this.random()*active)]);
      this.age=0;
      this.delay=storm ? 12+this.random()*13 : 35+this.random()*35;
    }
    const flash=flashEnvelope(this.age)*(storm?1:.65);
    this.illuminate(this.age,flash);
    return flash;
  }
}
