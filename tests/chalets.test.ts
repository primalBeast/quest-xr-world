import * as T from "three";
import {it,expect,vi} from "vitest";
import {chalet,chaletDetail} from "../src/client/chalets.ts";
import {syncPosts} from "../src/client/collapse.ts";

it("keeps five distinct cached houses, independently damageable frames and lighter distant views",()=>{
  const loader=vi.spyOn(T.TextureLoader.prototype,"load").mockReturnValue(new T.Texture());
  try {
    const houses=Array.from({length:5},(_,i)=>chalet(i));
    expect(new Set(houses.map(h=>h.name)).size).toBe(5);
    expect(loader).toHaveBeenCalledExactlyOnceWith("/chalet.webp");
    for(const [i,house] of houses.entries()) {
      const posts=house.children.filter(c=>c.userData.post!==undefined);
      expect(posts).toHaveLength(4);
      syncPosts(house,5);
      expect(posts.filter(c=>c.visible)).toHaveLength(2);
      const fresh=chalet(i);
      expect(fresh.children.every(c=>c.visible)).toBe(true);
      expect(house.getObjectByName("West roof")).toBeTruthy();
      expect(house.getObjectByName("East roof")).toBeTruthy();
      const roof=house.getObjectByName("East roof") as T.Mesh;
      expect(roof.geometry).toBe((fresh.getObjectByName("East roof") as T.Mesh).geometry);
      expect(house.children.length).toBeLessThan(20);
      const count=()=>house.children.reduce((n,c)=>{
        const g=(c as T.Mesh).geometry;
        return n+Math.min(g.index!.count,g.drawRange.count)/3;
      },0);
      chaletDetail(house,40);
      const far=count();
      expect(far).toBeGreaterThan(0);
      chaletDetail(house,8);
      expect(count()).toBeGreaterThan(far*2);
      expect(count()).toBeLessThan(20000);
      expect(new T.Box3().setFromObject(house).max.y).toBeGreaterThan(3.8);
    }
  } finally {loader.mockRestore();}
});
