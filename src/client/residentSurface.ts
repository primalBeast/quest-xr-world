import * as T from "three";

export type Point=[number,number,number];
export type Ring=[y:number,rx:number,rz:number,z?:number,x?:number];
export type Weight<BoneName>=BoneName|((y:number,x:number)=>[BoneName,BoneName,number]);
export type Sculpt=(p:T.Vector3,color:T.Color,angle:number,row:number)=>void;
const tau=Math.PI*2;

// All dimensions are in thousandths of standing height, facing +Z.
// Rings share indices around the seam and terminate in single pole vertices.
export class ResidentSurface<BoneName extends string,Finish> {
  positions:number[]=[]; colors:number[]=[]; uv:number[]=[]; indices:number[]=[];
  joints:number[]=[]; weights:number[]=[]; blink:number[]=[];
  readonly scale:number;
  readonly names:BoneName[];
  constructor(scale:number,names:BoneName[],readonly tile:(finish:Finish)=>number){this.scale=scale;this.names=names;}
  rings(bone:Weight<BoneName>,color:number,finish:Finish,n:number,rows:Ring[],sculpt?:Sculpt){
    const t=this.tile(finish);
    let prev=0,count=0;
    rows.forEach(([y,w,d,z=0,x=0],j)=>{
      const start=this.positions.length/3, size=w||d?n:1;
      for(let i=0;i<size;i++){
        const a=tau*i/n;
        const p=new T.Vector3(x+w*Math.sin(a),y,z+d*Math.cos(a));
        const c=new T.Color(color);
        sculpt?.(p,c,a,j);
        const [b,next,f]=typeof bone==="string"?[bone,bone,0]:bone(p.y,p.x);
        this.joints.push(this.names.indexOf(b),this.names.indexOf(next),0,0);
        this.weights.push(1-f,f,0,0);
        this.positions.push(...p.multiplyScalar(this.scale).toArray());
        this.colors.push(...c.toArray());
        this.blink.push(0,0,0);
        this.uv.push((t%4+.5+.43*Math.sin(a))/4,(3-Math.floor(t/4)+.07+.86*j/(rows.length-1))/4);
      }
      if(j)for(let i=0;i<n;i++){
        const l=prev+i%count,r=prev+(i+1)%count,u=start+i%size,v=start+(i+1)%size;
        if(count>1)this.indices.push(l,r,u);
        if(size>1)this.indices.push(r,v,u);
      }
      prev=start;count=size;
    });
  }
  oval(b:Weight<BoneName>,c:number,f:Finish,[x,y,z]:Point,[w,h,d]:Point,n=6,k=2,sculpt?:Sculpt){
    const rows:Ring[]=[[y-h,0,0,z,x]];
    for(let i=1;i<=k;i++){
      const a=Math.PI*i/(k+1);
      rows.push([y-h*Math.cos(a),w*Math.sin(a),d*Math.sin(a),z,x]);
    }
    rows.push([y+h,0,0,z,x]);
    this.rings(b,c,f,n,rows,sculpt);
  }
  // Tapered sweep between arbitrary anchors, including horizontal trim.
  rod(b:Weight<BoneName>,c:number,f:Finish,from:Point,to:Point,r:number,end=r,n=5){
    const origin=new T.Vector3(...from),delta=new T.Vector3(...to).sub(origin);
    const len=delta.length();
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    this.rings(b,c,f,n,[[-r*.4,0,0],[0,r,r],[len,end,end],[len+end*.4,0,0]],
      p=>p.applyQuaternion(q).add(origin));
  }
  build(blink=false){
    const g=new T.BufferGeometry();
    g.setIndex(this.indices);
    for(const [key,data,width] of [["position",this.positions,3],["color",this.colors,3],["uv",this.uv,2],
      ["skinWeight",this.weights,4]] as const)g.setAttribute(key,new T.Float32BufferAttribute(data,width));
    g.setAttribute("skinIndex",new T.Uint16BufferAttribute(this.joints,4));
    if(blink){
      g.morphTargetsRelative=true;
      g.morphAttributes.position=[new T.Float32BufferAttribute(this.blink,3)];
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

export function label(name:string){
  let map:T.CanvasTexture|null=null;
  if(typeof document!=="undefined"){
    const canvas=document.createElement("canvas");
    canvas.width=512;canvas.height=80;
    const ctx=canvas.getContext("2d");
    if(ctx){
      ctx.font="600 40px Georgia, serif";
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.strokeStyle="#291a10";ctx.lineWidth=7;ctx.lineJoin="round";
      ctx.strokeText(name,256,40,490);ctx.fillStyle="#fff4d5";ctx.fillText(name,256,40,490);
      map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    }
  }
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  sprite.scale.set(.84,.131,1);sprite.visible=false;sprite.name=name;
  return sprite;
}
