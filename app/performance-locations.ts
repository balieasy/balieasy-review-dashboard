import type {Location} from './metrics';
const normalize=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export function matchingLocations(locations:Location[],query:string){
  const words=normalize(query).split(/\s+/);
  return locations.filter(l=>{
    const name=normalize(l.title+' '+l.address);
    return words.every(word=>name.includes(word));
  });
}

export function filterLocations(locations:Location[],ids:string[]){
  const selected=new Set(ids);
  return selected.size?locations.filter(l=>selected.has(l.id)):locations;
}

export function toggleLocations(ids:string[],matches:Location[],select:boolean){
  const next=new Set(ids);
  for(const l of matches){if(select)next.add(l.id);else next.delete(l.id);}
  return [...next];
}
