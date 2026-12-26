import * as T from "three";

// Three curved tubes in one draw. Local -Z points out of the barrel.
// Each strand has an independent phase, a soft edge and travelling light.
function filaments() {
  const geo = new T.BufferGeometry();
  const vertices:number[] = [], indices:number[] = [];
  const steps=44, sides=7;
  for (let strand=0;strand<3;strand++) {
    for(let i=0;i<=steps;i++) for(let j=0;j<sides;j++) {
      const a=vertices.length/3, b=j===sides-1 ? a-j : a+1;
      vertices.push(i/steps,j/sides*Math.PI*2,strand*Math.PI*2/3);
      if (i<steps) indices.push(a,b,a+sides,b,b+sides,a+sides);
    }
  }
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  const mat = new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
    uniforms:{time:{value:0}, span:{value:1}, power:{value:1}, mode:{value:0}},
    vertexShader:`
      uniform float time, span, mode;
      varying float energy, edge;
      void main(){
        float t=position.x, phase=position.z;
        float wave=sin(t*3.14159265);
        float a=phase + t*(mode<0.5 ? 5.2 : 17.0) + sin(time*3.0+t*2.0)*wave;
        float w=sin(t*11.0+phase+time*4.0);
        float r=mode<0.5 ? .044*(1.0-t)+wave*min(.32,span*.09)*(.84+.16*w)
                         : wave*(mode<1.5 ? .045 : .085+.036*w);
        vec2 center=r*vec2(cos(a),sin(a)) + .025*wave*vec2(w,cos(a*2.0-time));
        float pulse=pow(.5+.5*cos(t*19.0+phase+time*10.0),6.0);
        float radius=(mode<0.5 ? .010 : .007)+.009*pulse;
        vec2 normalXY=vec2(cos(position.y),sin(position.y));
        vec3 p=vec3(center+radius*normalXY,-span*t);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        edge=abs(dot(normalMatrix*vec3(normalXY,0.),normalize(-eye.xyz)));
        energy=.28+.58*pulse+.14*w;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float mode, power;
      varying float energy, edge;
      void main(){
        vec3 tint=mode<.5 ? vec3(.05,1.,.73) : mode<1.5 ? vec3(.15,.55,1.) : vec3(1.,.21,.025);
        gl_FragColor=vec4(mix(tint,vec3(1.),energy*energy*.62), power*energy*(.28+.4*edge));
      }`
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;
  return mesh;
}

export function weaponBeam(scene:T.Scene) {
  const group=new T.Group();
  group.name="weapon-beam";
  group.visible=false;
  const strands=filaments();
  const u=strands.material.uniforms;
  const cylinder=new T.CylinderGeometry(1,1,1,10,1,true);
  cylinder.rotateX(Math.PI/2);
  const core=new T.Mesh(cylinder,new T.MeshBasicMaterial({transparent:true,depthWrite:false}));
  const halo=new T.Mesh(cylinder,new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  const flare=new T.Mesh(new T.IcosahedronGeometry(1,1),halo.material);
  const ripple=new T.Mesh(new T.RingGeometry(.91,1,36),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
  }));
  group.add(strands,core,halo,flare,ripple);
  scene.add(group);
  const start=new T.Vector3(), axis=new T.Vector3(0,0,-1);
  const delta=new T.Vector3(), forward=new T.Vector3(), align=new T.Quaternion();
  let life=0;

  function tether() {
    life=0;
    group.visible=strands.visible=true;
    core.visible=halo.visible=flare.visible=ripple.visible=false;
    group.position.set(0,0,-.365);
    group.quaternion.identity();
    u.mode.value=0;

    u.power.value=.82;
  }

  // Capture the shot in world space so turning can't drag the impact point.
  function fire(origin:T.Vector3,direction:T.Vector3,distance:number,heat:boolean) {
    const muzzle=Math.min(distance*.5,heat ? .30 : .41);
    const length=distance-muzzle;
    start.copy(origin).addScaledVector(direction,muzzle);
    group.quaternion.setFromUnitVectors(axis,direction);
    core.visible=halo.visible=flare.visible=ripple.visible=true;
    core.position.z=halo.position.z=-length/2;
    core.scale.set(.012,.012,length);
    halo.scale.set(heat ? .053 : .031,heat ? .053 : .031,length);
    flare.position.z=-length;
    halo.material.color.setHex(heat?0xff4909:0x159eff);
    core.material.color.setHex(heat?0xffed93:0xcaffff);
    ripple.material.color.setHex(heat?0xffb437:0x50faff);
    u.mode.value=heat?2:1;
    u.span.value=length;
    life=.28;
  }

  function update(dt:number,offset:{x:number;z:number},controller?:T.Object3D,target?:T.Vector3) {
    u.time.value=(u.time.value+dt)%(Math.PI*2);
    if (controller && target) {
      tether();
      group.position.applyMatrix4(controller.matrixWorld);
      group.quaternion.setFromRotationMatrix(controller.matrixWorld);
      delta.set(target.x-offset.x,target.y,target.z-offset.z).sub(group.position);
      u.span.value=Math.max(.02,delta.length());
      forward.copy(axis).applyQuaternion(group.quaternion);
      if (delta.lengthSq() > .0001) group.quaternion.premultiply(align.setFromUnitVectors(forward,delta.normalize()));
      return;
    }
    group.visible=life>0;
    if (!group.visible) return;
    group.position.set(start.x-offset.x,start.y,start.z-offset.z);
    const age=.28-life, power=Math.max(0,1-age/.18);
    u.power.value=power*1.6;
    strands.visible=core.visible=halo.visible=power>0;
    core.material.opacity=Math.min(1,power*2);
    halo.material.opacity=power*.58;
    flare.scale.setScalar(.07+.18*Math.sin(Math.min(1,age/.18)*Math.PI));
    ripple.position.z=flare.position.z+.04+age*.34;
    ripple.scale.setScalar(.04+.48*(1-Math.exp(-age*10)));
    ripple.material.opacity=life*3.4;
    life-=dt;
  }
  function clear(){life=0;group.visible=false;}
  return {fire,update,clear};
}
