// Street coordinates look north (+Z), so positive X is on the viewer's left.
export const cafe={x:112,z:158,radius:46,entryZ:138};
export const cafeName="Christmas Café Island";
export const cafeDesigns=[
  ["cafe-shop","Holly Lane Café"],["cafe-porch","Snowdrop House"],
  ["cafe-inn","Mulberry Inn"],["cafe-chapel","Winter Chapel"],
  ["cafe-maple","Fairy Light Maple Tree"],["cafe-elm","Snowbound Elm Tree"],
  ["cafe-fence","Garland Picket Fence"],["cafe-lamp","Gaslight Lantern"],
  ["cafe-spruce","Ribbon & Star Tree"]
] as const;

export function lane(t:number) {
  const a=Math.max(0,Math.min(1,(t-7)/28));
  return -4.5*Math.sin(Math.PI*a)**2;
}
export function cafeLayout() {
  const pieces:{id:string;templateId:string;x:number;z:number;yaw:number;scale:number}[]=[];
  function add(kind:string,x:number,t:number,yaw=0,scale=1) {
    const templateId="cafe-"+kind;
    pieces.push({id:templateId+"-"+pieces.length,templateId,x:cafe.x+x,z:cafe.entryZ+t,yaw,scale});
  }
  add("shop",4.65,17.5);
  add("spruce",1.45,12.6,0,.87);
  add("maple",.6,16.7,.32,1.29);
  add("chapel",-13,25,-.59,1.14);
  add("porch",10.9,6,1.23);
  add("inn",-11,6.6,-1.16);
  add("inn",5,27,.45,.9);
  add("porch",3,37,-.15,.8);
  add("porch",-7.5,38,.36,.87);
  add("inn",-15,13,-1.15,.83);
  for (const side of [-1,1]) {
    for(const t of [1,5,9]) add("fence",side*3.22,t,side<0?Math.PI:0);
    for(const t of [25,29,33]) add("fence",lane(t)+side*3.3,t,(side<0?Math.PI:0)+Math.atan((lane(t+2)-lane(t-2))/4));
    for(const t of [13,21,30,37]) {
      if(side===1 && t===13) continue;
      add("lamp",lane(t)+side*2.65,t);
    }
    add("maple",side*5.25,6.8,side*1.6,1.04);
    add("elm",side*4.8,-1,side*2,.88);
    add("elm",side*10.5,13,side,.91);
    add("maple",lane(24)+side*4.7,24,side*1.2,.87);
    add("elm",lane(32)+side*4.7,32,side*2.8,.93);
    add("spruce",side*6.8,9.4,0,.61);
  }
  for(let i=0;i<15;i++){
    const a=i*2*Math.PI/15;
    add("elm",25*Math.cos(a),20+25*Math.sin(a),a,.8+.24*Math.cos(i*5));
  }
  return pieces;
}
