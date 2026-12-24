// The counters face the village tree, leaving an aisle down the middle.
export const market = [
  { name:"Cocoa", x:-1, z:169, color:0xa81f34 },
  { name:"Toys", x:3.65, z:171, color:0x17634b },
  { name:"Baubles", x:8.35, z:171, color:0x29447c },
  { name:"Candles", x:13, z:169, color:0x722654 },
].map((stall,i)=>({...stall,id:"xmas-market-"+i,yaw:Math.atan2(6-stall.x,158-stall.z)}));
