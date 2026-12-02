/** Reserve request starts across Next route bundles in this process. */
const shared = globalThis as typeof globalThis & {eventShieldJupiterNext?:number}
export async function reserveJupiterRequest(){
  const now=Date.now()
  const start=Math.max(now,shared.eventShieldJupiterNext??0)
  if(start-now>12000)throw Error('Jupiter request queue full. Refresh shortly.')
  shared.eventShieldJupiterNext=start+1050
  if(start>now)await new Promise(resolve=>setTimeout(resolve,start-now))
}
