import * as T from "three";
import { destinations, type Destination } from "../shared/portal.ts";

export function buildDoor(target:Destination) {
  const root=new T.Group();
  root.name="Portal to "+destinations[target];
  root.rotation.y=Math.PI/4;
  const light=target==="object-mall" ? 0x70fff2 : 0xffda82;
  const bronze=new T.MeshStandardMaterial({color:0xa96a30,metalness:.62,roughness:.32});
  const basalt=new T.MeshStandardMaterial({color:0x142337,roughness:.43,metalness:.35});
  const glow=new T.MeshBasicMaterial({color:light,toneMapped:false});
  const cube=new T.BoxGeometry();
  function block(x:number,y:number,w:number,h:number,d:number,mat:T.Material) {
    const mesh=new T.Mesh(cube,mat);
    mesh.position.set(x,y,0);
    mesh.scale.set(w,h,d);
    root.add(mesh);
    return mesh;
  }
  for (const side of [-1,1]) {
    block(1.31*side,1.05,.36,2.9,.42,basalt);
    block(1.31*side,.08,.58,.58,.68,bronze);
    block(1.31*side,2.46,.53,.18,.58,bronze);
    for (const r of [1.13,1.31,1.49]) block(r*side,1.14,.038,2.62,.44,r===1.31?bronze:glow);
  }
  for (const [r,width,mat] of [[1.31,.21,basalt],[1.31,.225,bronze],[1.12,.035,glow],[1.51,.027,glow]] as const) {
    const arch=new T.Mesh(new T.TorusGeometry(r,width,10,48,Math.PI),mat);
    arch.position.y=2.5;
    if (mat===bronze) arch.scale.z=.72;
    root.add(arch);
  }
  const shape=new T.Shape();
  shape.moveTo(-1.13,-.25);
  shape.lineTo(1.13,-.25);
  shape.absarc(0,2.5,1.13,0,Math.PI,false);
  shape.closePath();
  const time={value:0};
  const view={value:null as T.Texture|null}, ready={value:0};
  const surface=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time,view,ready,tint:{value:new T.Color(light)}},
    vertexShader:`varying vec2 p;
      void main(){p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p; uniform float time; uniform vec3 tint; uniform sampler2D view; uniform float ready;
      void main(){
        vec2 q=(p-vec2(0.,1.65))*vec2(1.,.63);
        float r=length(q), a=atan(q.y,q.x+.00001);
        float edge=length(vec2(p.x,max(0.,p.y-2.5)));
        float wave=sin(16.*r-2.*time+sin(3.*a+time)+2.*sin(5.*q.y+time));
        float dust=pow(.5+.5*sin(4.*a-13.*r+time+.38*wave),6.);
        vec3 c=vec3(.022,.036,.14)+vec3(.11,.05,.30)*(.5+.5*wave);
        c+=tint*(.32*dust+.23*exp(-5.*r)+.95*pow(edge/1.13,10.));
        vec2 uv=vec2(.5+(gl_FrontFacing?p.x:-p.x)/2.26,(p.y+.25)/3.88);
        float rim=smoothstep(.94,1.13,edge+.018*wave);
        vec3 beyond=texture2D(view,uv).rgb;
        c=mix(c,beyond+tint*(.028*dust+.56*rim),ready*(1.-.32*rim));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  root.add(new T.Mesh(new T.ShapeGeometry(shape,32),surface));
  const canvas=document.createElement("canvas");
  canvas.width=768; canvas.height=192;
  const g=canvas.getContext("2d")!;
  g.fillStyle="#111d30"; g.fillRect(0,0,768,192);
  g.strokeStyle="#d8aa66"; g.lineWidth=5; g.strokeRect(8,8,752,176);
  g.textAlign="center"; g.fillStyle="#ffedce"; g.font="bold 70px Georgia, serif";
  g.fillText(destinations[target],384,90,710);
  g.font="bold 33px sans-serif"; g.fillStyle="#"+light.toString(16);
  g.fillText("WALK THROUGH",384,151,710);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(2.35,.588),new T.MeshBasicMaterial({map,toneMapped:false}));
  sign.position.set(0,2.99,-.26); sign.rotation.y=Math.PI;
  const reverse=sign.clone();
  reverse.position.z=.26; reverse.rotation.y=0;
  root.add(sign,reverse);
  return {root,time,view,ready,target};
}
