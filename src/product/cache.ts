const entries=new Map<string,{until:number;value:Promise<unknown>}>()
export function cached<T>(key:string,ttl:number,load:()=>Promise<T>):Promise<T>{
 const item=entries.get(key)
 if(item&&item.until>Date.now())return item.value as Promise<T>
 if(entries.size>=512)entries.delete(entries.keys().next().value!)
 const value=load().catch(e=>{if(entries.get(key)?.value===value)entries.delete(key);throw e})
 entries.set(key,{until:Date.now()+ttl,value})
 return value
}
