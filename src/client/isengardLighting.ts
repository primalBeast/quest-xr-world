import { isengardChimneys, isengardPits } from "../shared/isengard.ts";

export const night={value:0},forgeHeat={value:0},pitHeat={value:0};
export const hearths=isengardChimneys.map(({x,z})=>({x,y:1.3,z:z+2.9}));
export const mouths=isengardPits.map(({x,z,radius,depth},i)=>{
  const yaw=[0,.9,-1.4,.32,1.3,-.9][i];
  return {x:x-.48*radius*Math.sin(yaw),z:z-.48*radius*Math.cos(yaw),y:1-depth,yaw};
});
