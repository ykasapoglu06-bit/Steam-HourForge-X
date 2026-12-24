import { expect, it } from "vitest";
import { gameBatch, batchCount, gameRotation } from "../src/all-games.js";

it.each([0, 1, 31, 32])("balances every prefix of a 35-game rotation with %i pins", pins => {
  const games = Array.from({ length: 35 }, (_, i) => i + 1);
  const priorities = games.slice(0, pins);
  const rotating = games.slice(pins);
  const counts = new Map(rotating.map(id => [id, 0]));
  const rotation = gameRotation(games, priorities, true);
  for (let round = 0; round < rotating.length; round++) {
    const group = rotation.group(round);
    expect(group).toHaveLength(32);
    expect(new Set(group).size).toBe(32);
    expect(group.slice(0, pins)).toEqual(priorities);
    for (const id of group.slice(pins)) counts.set(id, counts.get(id)! + 1);
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
  }
  for (const count of counts.values()) expect(count).toBe(32 - pins);
  if (!pins) expect(rotation.group(2)[0]).toBe(30);
});

it("continues from the first surviving unpinned game in the previous order", () => {
  const games = [800, 301, 175, 910, 27, ...Array.from({ length: 35 }, (_, i) => i + 1)];
  const order = gameRotation(games, [], true).orderFrom(0);
  const changed = gameRotation([999, ...games.slice(1)], [301, 175], true, order);
  expect(changed.group(0).slice(0, 4)).toEqual([301, 175, 910, 27]);
  expect(changed.group(0)).toHaveLength(32);
  expect(gameRotation([], [], true, order).group(1)).toEqual([]);
  expect(gameBatch([8, 8, 3], 8, [3, 9], true)).toEqual([3, 8]);
});

it("rotates every owned game without exceeding 32 concurrent games", () => {
  const games = Array.from({ length: 35 }, (_, i) => i + 1);
  expect(gameBatch(games, 0)).toEqual(games.slice(0, 32));
  expect(gameBatch(games, 1)).toEqual([33, 34, 35, ...games.slice(0,29)]);
  expect(gameBatch(games, 2)).toEqual(games.slice(0, 32));
  expect(gameBatch([], 0)).toEqual([]);
});

it("keeps pinned games active in every batch and rotates all remaining games", () => {
  const games = Array.from({ length: 65 }, (_, i) => i + 1);
  expect(gameBatch(games, 0, [1, 64])).toEqual([1, 64, ...Array.from({ length: 30 }, (_, i) => i + 2)]);
  expect(gameBatch(games, 1, [1, 64])).toEqual([1, 64, ...Array.from({ length: 30 }, (_, i) => i + 32)]);
  expect(gameBatch(games, 2, [1, 64])).toEqual([1, 64, 62, 63, 65, ...Array.from({length:27},(_,i)=>i+2)]);
  expect(batchCount(games, [1, 64])).toBe(3);
  expect(gameBatch(games, 3, [1, 64])).toEqual(gameBatch(games, 0, [1, 64]));
});

it("deduplicates pinned games, ignores unavailable IDs and never exceeds 32", () => {
  const games = Array.from({ length: 35 }, (_, i) => i + 1);
  expect(gameBatch(games, 0, [1, 1, 999])).toHaveLength(32);
  expect(gameBatch(games, 0, [1, 1, 999]).filter(id => id === 1)).toHaveLength(1);
  expect(gameBatch(games, 0, games.slice(0, 32))).toEqual(games.slice(0, 32));
  expect(batchCount(games, games.slice(0, 32))).toBe(1);
});

it.each([0,1,4,31,32,33,35,38,65,204])('fills every rotating group for a library of %s games',size=>{
 const games=Array.from({length:size},(_,i)=>i+1);
 for(const pins of [[],games.slice(0,3)]){
  const seen=new Set<number>();
  for(let batch=0;batch<Math.max(1,batchCount(games,pins));batch++){
   const group=gameBatch(games,batch,pins);
   expect(group).toHaveLength(Math.min(32,size));expect(new Set(group).size).toBe(group.length);
   for(const id of pins)expect(group).toContain(id);
   for(const id of group){expect(games).toContain(id);seen.add(id);}
  }
  expect([...seen].sort((a,b)=>a-b)).toEqual(games);
 }
});
