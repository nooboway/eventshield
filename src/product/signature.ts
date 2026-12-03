export function decodeSignature(value:string){
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
 if(!value||value.length>88)throw Error('Invalid submission identifier')
 let n=0n
 for(const c of value){const digit=alphabet.indexOf(c);if(digit<0)throw Error('Invalid submission identifier');n=n*58n+BigInt(digit)}
 const bytes:number[]=[]
 while(n){bytes.push(Number(n%256n));n/=256n}
 return Uint8Array.from([...new Array(value.match(/^1*/)?.[0].length??0).fill(0),...bytes.reverse()])
}

