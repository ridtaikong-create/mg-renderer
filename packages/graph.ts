import type {Manifest,AssetEntry} from './schema.js';
import {requireCondition as check} from './errors.js';
export type AssetCatalog = Record<string,Manifest>;
export function assetEntry(catalog:AssetCatalog,packageId:string,entryId:string):AssetEntry {
  const entry=catalog[packageId]?.entries.find((entry)=>entry.id===entryId);
  check(entry,'ASSET_MISSING','/props',`Missing ${packageId}/${entryId}`);
  return entry;
}
export function uniqueIds(items:{id:string}[],location:string) {
  check(new Set(items.map((item)=>item.id)).size===items.length,'DUPLICATE_ID',location,'IDs must be unique');
}
export function topological<T extends {id:string}>(items:T[],dependencies:(item:T)=>string[],location:string):string[] {
  uniqueIds(items,location);
  const lookup=new Map(items.map((item)=>[item.id,item]));
  const visited=new Set<string>();
  const active=new Set<string>();
  const result:string[]=[];
  function visit(id:string) {
    check(lookup.has(id),'REFERENCE_MISSING',location,`Missing ${id}`);
    check(!active.has(id),'DEPENDENCY_CYCLE',location,`Cycle through ${id}`);
    if (visited.has(id)) return;
    active.add(id);
    for (const dependency of dependencies(lookup.get(id)!)) visit(dependency);
    active.delete(id); visited.add(id); result.push(id);
  }
  for (const item of items) visit(item.id);
  return result;
}
