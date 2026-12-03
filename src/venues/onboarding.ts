import {PublicKey} from '@solana/web3.js'
import {phoenix} from './phoenix'

const base='https://perp-api.phoenix.trade/v1/exchange/'
const onboarder='EzkM8YbCkBLaCqX2cdxtMyxfTLpKui3mWQWnhe5w2P4Z'
type Instruction={programAddress:string;data:ArrayLike<number>;accounts:readonly {address:string;role:number}[]}
export function verifyOnboarding(instructions:Instruction[], registration:Instruction){
 const [register,grant]=instructions
 if(instructions.length!==2||!grant||!register||!same(register,registration))throw Error('Unexpected Phoenix registration')
 const [program,log,config,,,trader]=registration.accounts
 const expected:Instruction={programAddress:registration.programAddress,
   data:[207,170,17,21,53,35,88,151,6,0,0,0,0,1,1,1,3,1,2,1,4,1,5,1],
   accounts:[program,log,config,{address:onboarder,role:2},
     {address:'6UCimUpRW2CGh3ESJm3S59c4WcCaVLYcpPPbbrfX2nzr',role:1},trader,
     {address:'HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK',role:1},
     {address:'2U32rSzzrQS3eVmGHsnbw5kcqKF3wQXpHGd3hMq5YJok',role:1}]}
 if(!same(grant,expected))throw Error('Unsupported Phoenix capability grant or signer')
 return {onboarder,trader:trader.address}
}
function same(a:Instruction,b:Instruction){
 return a.programAddress===b.programAddress&&Buffer.from(a.data).equals(Buffer.from(b.data))&&a.accounts.length===b.accounts.length&&
 a.accounts.every((account,i)=>account.address===b.accounts[i].address&&account.role===b.accounts[i].role)
}
async function post(path:string,body:object){
 const response=await fetch(base+path,{method:'POST',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)})
 if(!response.ok)throw Error('Phoenix '+path+' HTTP '+response.status)
 return response.json()
}
export async function buildOnboarding(owner:string){
 const traderAuthority=new PublicKey(owner).toBase58()
 const context={traderAuthority,txFeePayer:traderAuthority,maxPositions:128,traderPdaIndex:0,traderSubaccountIndex:0}
 const registration=await phoenix().register(owner)
 const built=await post('build-register-ixs',{traderAuthority,txFeePayer:traderAuthority,maxPositions:128})
 const instructions:Instruction[]=built.instructions.map((ix:{programId:string;data:number[];keys:{pubkey:string;isSigner:boolean;isWritable:boolean}[]})=>({
   programAddress:ix.programId,data:ix.data,accounts:ix.keys.map(k=>({address:k.pubkey,role:Number(k.isSigner)*2+Number(k.isWritable)}))
 }))
 const verified=verifyOnboarding(instructions,registration)
 if(built.traderOnboarder!==verified.onboarder||built.traderPda!==verified.trader||built.txFeePayer!==owner||built.includeRegisterTrader!==true||built.maxPositions!==128)throw Error('Unexpected Phoenix onboarding metadata')
 return {instructions,context,...verified}
}
export async function submitOnboarding(wire:string,context:object){
 if(process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED!=='true')throw Error('Execution disabled')
 const result=await post('send-register-ixs',{...context,transaction:wire})
 if(typeof result.signature!=='string'||!result.signature)throw Error('Phoenix onboarding outcome unknown')
 return result.signature as string
}
